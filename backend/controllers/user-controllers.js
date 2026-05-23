const { validationResult } = require('express-validator');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const Contact = require('../models/contact');
const HttpError = require('../models/http-error');
const User = require('../models/user');
const Food = require('../models/food');
const Receive = require('../models/receive');
const Notification = require('../models/notification');

const {
  sendWelcomeEmail,
  sendPasswordResetEmail,
  sendContactUsEmail,
  sendPromotedToAdminEmail,
} = require('../utils/emailService');

// ─── Regular Signup ───────────────────────────────────────────────────────────
const signup = async (req, res, next) => {
  const error = validationResult(req);
  if (!error.isEmpty()) {
    return next(new HttpError('Invalid inputs passed, please check your data.', 422));
  }

  const { fullname, email, password, mobile, gender, type, role, address, city, state, Url } = req.body;

  let existingUser;
  try {
    existingUser = await User.findOne({ email: email });
  } catch (err) {
    return next(new HttpError('Signing up failed, please try again later.', 500));
  }

  if (existingUser) {
    return next(new HttpError('User exists already, please login instead.', 422));
  }

  let hashedPassword;
  try {
    hashedPassword = await bcrypt.hash(password, 12);
  } catch (err) {
    return next(new HttpError('Could not create user, please try again.', 500));
  }

  const createdUser = new User({
    fullname, email, password: hashedPassword,
    mobile, gender, type, role: role || 'donor',
    address, city, state, Url, isAdmin: false
  });

  try {
    await createdUser.save();

    const welcomeNotif = new Notification({
      userId: createdUser._id,
      type: 'welcome',
      icon: '👋',
      color: '#6f42c1',
      message: "Welcome to We Don't Waste Food! Start donating or requesting food today.",
    });
    await welcomeNotif.save();

    sendWelcomeEmail(createdUser).catch(err => console.log('Welcome email error:', err.message));

  } catch (err) {
    return next(new HttpError(err.message || 'Signing up failed, please try again later.', 500));
  }

  let token;
  try {
    token = jwt.sign(
      { userId: createdUser.id, email: createdUser.email, role: createdUser.role },
      process.env.SECRET_KEY,
      { expiresIn: '1h' }
    );
  } catch (err) {
    return next(new HttpError('Signing up failed, please try again later.', 500));
  }

  res.status(201).json({
    userId: createdUser.id,
    email: createdUser.email,
    role: createdUser.role,
    token: token
  });
};

// ─── Admin Signup (No Secret Code Required) ───────────────────────────────────
const adminSignup = async (req, res, next) => {
  const error = validationResult(req);
  if (!error.isEmpty()) {
    return next(new HttpError('Invalid inputs, please check your data.', 422));
  }

  // ← Secret code check removed
  const { fullname, email, password } = req.body;

  let existingUser;
  try {
    existingUser = await User.findOne({ email });
  } catch (err) {
    return next(new HttpError('Admin signup failed, please try again.', 500));
  }

  if (existingUser) {
    return next(new HttpError('Email already in use. Please login instead.', 422));
  }

  let hashedPassword;
  try {
    hashedPassword = await bcrypt.hash(password, 12);
  } catch (err) {
    return next(new HttpError('Could not create admin, please try again.', 500));
  }

  const createdAdmin = new User({
    fullname,
    email,
    password: hashedPassword,
    mobile: '0000000000',
    gender: 'Male',
    type: 'NGO',
    role: 'admin',
    isAdmin: true,
    address: 'Admin Office',
    city: 'Admin',
    state: 'Admin',
    Url: 'https://ui-avatars.com/api/?name=' + encodeURIComponent(fullname) + '&background=dc3545&color=fff&size=200',
  });

  try {
    await createdAdmin.save();
    sendPromotedToAdminEmail(createdAdmin).catch(err => console.log('Admin email error:', err.message));
  } catch (err) {
    return next(new HttpError(err.message || 'Admin signup failed.', 500));
  }

  let token;
  try {
    token = jwt.sign(
      { email: createdAdmin.email, isAdmin: true, userId: createdAdmin.id },
      process.env.SECRET_KEY,
      { expiresIn: '24h' }
    );
  } catch (err) {
    return next(new HttpError('Admin signup failed.', 500));
  }

  res.status(201).json({ success: true, token, message: 'Admin account created successfully!' });
};

// ─── Regular Login ────────────────────────────────────────────────────────────
const login = async (req, res, next) => {
  const { email, password } = req.body;

  let existingUser;
  try {
    existingUser = await User.findOne({ email });
  } catch (err) {
    return next(new HttpError('Logging in failed, please try again later.', 500));
  }

  if (!existingUser) {
    return next(new HttpError('Invalid credentials, could not log you in.', 403));
  }

  if (existingUser.isBlocked) {
    return next(new HttpError('Your account has been blocked. Please contact admin.', 403));
  }

  let isValidPassword = false;
  try {
    isValidPassword = await bcrypt.compare(password, existingUser.password);
  } catch (err) {
    return next(new HttpError('Could not log you in, please check your credentials.', 500));
  }

  if (!isValidPassword) {
    return next(new HttpError('Invalid credentials, could not log you in.', 403));
  }

  let token;
  try {
    token = jwt.sign(
      { userId: existingUser.id, email: existingUser.email, role: existingUser.role, isAdmin: existingUser.isAdmin },
      process.env.SECRET_KEY,
      { expiresIn: '1h' }
    );
  } catch (err) {
    return next(new HttpError('Logging in failed, please try again later.', 500));
  }

  res.json({
    userId: existingUser.id,
    email: existingUser.email,
    role: existingUser.role,
    isAdmin: existingUser.isAdmin,
    token: token
  });
};

// ─── Admin Login ──────────────────────────────────────────────────────────────
const adminLogin = async (req, res, next) => {
  const { email, password } = req.body;

  // 1. Check hardcoded .env admin
  if (email === process.env.ADMIN_EMAIL && password === process.env.ADMIN_PASSWORD) {
    const token = jwt.sign({ email, isAdmin: true }, process.env.SECRET_KEY, { expiresIn: '24h' });
    return res.json({ success: true, token });
  }

  // 2. Check database admins
  try {
    const user = await User.findOne({ email, isAdmin: true });
    if (!user) return res.json({ success: false, message: 'Invalid credentials' });

    const isValid = await bcrypt.compare(password, user.password);
    if (!isValid) return res.json({ success: false, message: 'Invalid credentials' });

    const token = jwt.sign(
      { email: user.email, isAdmin: true, userId: user.id },
      process.env.SECRET_KEY,
      { expiresIn: '24h' }
    );
    return res.json({ success: true, token });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Login failed' });
  }
};

// ─── Reset Password ───────────────────────────────────────────────────────────
const resetPassword = (req, res, next) => {
  crypto.randomBytes(32, (err, buffer) => {
    if (err) return next(new HttpError('Token creation failed.', 500));
    const token1 = buffer.toString('hex');
    User.findOne({ email: req.body.email })
      .then(async user => {
        if (!user) return next(new HttpError('No user found with this email.', 422));
        user.resetToken = token1;
        user.expireToken = Date.now() + 3600 * 1000;
        await user.save();
        sendPasswordResetEmail(user, token1).catch(err => console.log('Reset email error:', err.message));
        res.json({ message: 'check your email' });
      })
      .catch(() => next(new HttpError('Reset password failed.', 500)));
  });
};

// ─── New Password ─────────────────────────────────────────────────────────────
const newPassword = (req, res, next) => {
  const newPass = req.body.password;
  const sentToken = req.body.token;
  User.findOne({ resetToken: sentToken, expireToken: { $gt: Date.now() } })
    .then(user => {
      if (!user) return next(new HttpError('Token is invalid or expired.', 422));
      bcrypt.hash(newPass, 12).then(hashedpassword => {
        user.password = hashedpassword;
        user.resetToken = undefined;
        user.expireToken = undefined;
        user.save().then(() => res.json({ message: 'Password updated successfully' }));
      });
    })
    .catch(() => next(new HttpError('New password failed.', 500)));
};

// ─── View Profile ─────────────────────────────────────────────────────────────
const viewProfile = async (req, res, next) => {
  let users;
  try {
    users = await User.findById(req.userData.userId);
    if (!users) return next(new HttpError('User not found.', 404));
  } catch (err) {
    return next(new HttpError('Fetching user failed, please try again later.', 500));
  }
  res.json({
    name: users.fullname, email: users.email, mobile: users.mobile,
    gender: users.gender, type: users.type, role: users.role,
    address: users.address, city: users.city, state: users.state, Url: users.Url
  });
};

// ─── Edit Profile ─────────────────────────────────────────────────────────────
const editProfile = async (req, res, next) => {
  const { fullname, email, mobile, gender, type, address, city, state, Url } = req.body;
  let users;
  try {
    users = await User.findById(req.userData.userId);
    if (!users) return next(new HttpError('User not found.', 404));
    users.fullname = fullname; users.email = email; users.mobile = mobile;
    users.gender = gender; users.type = type; users.address = address;
    users.city = city; users.state = state; users.Url = Url;
    await users.save();
  } catch (err) {
    return next(new HttpError('Edit user profile failed, please try again later.', 500));
  }
  res.json({
    name: users.fullname, email: users.email, mobile: users.mobile,
    gender: users.gender, type: users.type, role: users.role,
    address: users.address, city: users.city, state: users.state, Url: users.Url
  });
};

// ─── Notifications ────────────────────────────────────────────────────────────
const getNotifications = async (req, res, next) => {
  try {
    const userId = req.userData.userId;
    const unseen = await Notification.find({ userId, seen: false }).sort({ createdAt: -1 });
    const seen   = await Notification.find({ userId, seen: true  }).sort({ createdAt: -1 });
    res.json({ notifications: [...unseen, ...seen], unseenCount: unseen.length });
  } catch (err) {
    return next(new HttpError('Fetching notifications failed.', 500));
  }
};

const markNotificationsSeen = async (req, res, next) => {
  try {
    await Notification.updateMany({ userId: req.userData.userId, seen: false }, { seen: true });
    res.json({ message: 'Marked as seen' });
  } catch (err) {
    return next(new HttpError('Marking notifications failed.', 500));
  }
};

const deleteNotification = async (req, res, next) => {
  try {
    await Notification.deleteOne({ _id: req.params.id, userId: req.userData.userId });
    res.json({ message: 'Notification deleted' });
  } catch (err) {
    return next(new HttpError('Deleting notification failed.', 500));
  }
};

// ─── Accept Request ───────────────────────────────────────────────────────────
const acceptRequest = async (req, res, next) => {
  const { foodId, recId, notifId } = req.body;
  try {
    const food     = await Food.findById(foodId);
    if (!food) return next(new HttpError('Food not found.', 404));
    const receiver = await User.findById(recId);
    const donor    = await User.findById(req.userData.userId);

    food.status = false; food.recId = recId;
    await food.save();

    await new Notification({ userId: recId, type: 'request_accepted', icon: '✅', color: '#28a745',
      message: `${donor.fullname} accepted your request for "${food.name}"! Get ready to collect. 🎉`, foodId: food._id }).save();

    if (notifId) await Notification.deleteOne({ _id: notifId });

    await new Notification({ userId: req.userData.userId, type: 'food_accepted', icon: '👍', color: '#28a745',
      message: `You accepted ${receiver.fullname}'s request for "${food.name}".`, foodId: food._id }).save();

    const { sendRequestAcceptedEmail } = require('../utils/emailService');
    sendRequestAcceptedEmail(receiver, donor, food).catch(e => console.log(e.message));

    res.json({ message: 'Request accepted' });
  } catch (err) {
    return next(new HttpError('Accept request failed.', 500));
  }
};

// ─── Reject Request ───────────────────────────────────────────────────────────
const rejectRequest = async (req, res, next) => {
  const { foodId, recId, notifId } = req.body;
  try {
    const food     = await Food.findById(foodId);
    if (!food) return next(new HttpError('Food not found.', 404));
    const donor    = await User.findById(req.userData.userId);
    const receiver = await User.findById(recId);

    food.status = true; food.recId = '';
    await food.save();
    await Receive.deleteOne({ foodId, recId });

    await new Notification({ userId: recId, type: 'request_rejected', icon: '❌', color: '#dc3545',
      message: `${donor.fullname} couldn't fulfil your request for "${food.name}". Try another donation!`, foodId: food._id }).save();

    if (notifId) await Notification.deleteOne({ _id: notifId });

    const { sendRequestRejectedEmail } = require('../utils/emailService');
    sendRequestRejectedEmail(receiver, donor, food).catch(e => console.log(e.message));

    res.json({ message: 'Request rejected' });
  } catch (err) {
    return next(new HttpError('Reject request failed.', 500));
  }
};

// ─── Contact Us ───────────────────────────────────────────────────────────────
const contactUs = async (req, res, next) => {
  const { name, email, query, isDonor, isReceiver, aboutYourself, concern } = req.body;
  if (!email || !concern) {
    return next(new HttpError('Email and concern are required.', 422));
  }
  try {
    const contact = new Contact({
      name: name || 'Guest',
      email,
      query: query || 'General',
      isDonor: isDonor || false,
      isReceiver: isReceiver || false,
      aboutYourself: aboutYourself || '',
      concern
    });
    await contact.save();

    sendContactUsEmail({
      name: name || 'Guest',
      email, query, isDonor,
      isReceiver, aboutYourself,
      concern
    }).catch(err => console.log('Contact email error:', err.message));

    res.json({ message: 'Your message has been sent. We will get back to you soon!' });
  } catch (err) {
    return next(new HttpError('Contact Us failed, please try again.', 500));
  }
};

exports.signup        = signup;
exports.adminSignup   = adminSignup;
exports.adminLogin    = adminLogin;
exports.login         = login;
exports.resetPassword = resetPassword;
exports.newPassword   = newPassword;
exports.viewProfile   = viewProfile;
exports.editProfile   = editProfile;
exports.getNotifications      = getNotifications;
exports.markNotificationsSeen = markNotificationsSeen;
exports.deleteNotification    = deleteNotification;
exports.acceptRequest = acceptRequest;
exports.rejectRequest = rejectRequest;
exports.contactUs     = contactUs;