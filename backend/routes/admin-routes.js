const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const User = require('../models/user');
const Food = require('../models/food');
const Receive = require('../models/receive');
const { sendPromotedToAdminEmail, sendPasswordResetEmail } = require('../utils/emailService');

// ─── Admin Auth Middleware ────────────────────────────────────────────────────
const adminAuth = (req, res, next) => {
  try {
    const token = req.headers.authorization.split(' ')[1];
    const decoded = jwt.verify(token, process.env.SECRET_KEY);
    if (decoded.isAdmin) {
      req.adminData = decoded;
      next();
    } else {
      res.status(403).json({ message: 'Not authorized as admin' });
    }
  } catch (err) {
    res.status(403).json({ message: 'Authentication failed' });
  }
};

// ─── Admin Login (DB only) ────────────────────────────────────────────────────
router.post('/login', async (req, res) => {
  const { email, password } = req.body;
  try {
    const user = await User.findOne({ email, isAdmin: true });
    if (!user) return res.json({ success: false, message: 'Invalid credentials' });

    const isValid = await bcrypt.compare(password, user.password);
    if (!isValid) return res.json({ success: false, message: 'Invalid credentials' });

    const token = jwt.sign(
      { email: user.email, isAdmin: true, userId: user._id },
      process.env.SECRET_KEY,
      { expiresIn: '24h' }
    );
    return res.json({ success: true, token, name: user.fullname });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Login failed' });
  }
});

// ─── Admin Forgot Password ────────────────────────────────────────────────────
router.post('/forgot-password', async (req, res) => {
  const { email } = req.body;
  try {
    const user = await User.findOne({ email, isAdmin: true });
    if (!user) return res.json({ success: false, message: 'No admin found with this email.' });

    const token = crypto.randomBytes(32).toString('hex');
    user.resetToken  = token;
    user.expireToken = Date.now() + 3600 * 1000;
    await user.save();

    sendPasswordResetEmail(user, token).catch(err => console.log('Admin reset email error:', err.message));
    res.json({ success: true, message: 'Password reset link sent to your email!' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Reset failed, please try again.' });
  }
});

// ─── Admin Reset Password (after clicking link) ───────────────────────────────
router.post('/reset-password', async (req, res) => {
  const { token, password } = req.body;
  try {
    const user = await User.findOne({ resetToken: token, expireToken: { $gt: Date.now() } });
    if (!user) return res.json({ success: false, message: 'Token is invalid or expired.' });

    user.password    = await bcrypt.hash(password, 12);
    user.resetToken  = undefined;
    user.expireToken = undefined;
    await user.save();
    res.json({ success: true, message: 'Password updated successfully!' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Reset failed.' });
  }
});

// ─── Get Admin Profile ────────────────────────────────────────────────────────
router.get('/profile', adminAuth, async (req, res) => {
  try {
    const userId = req.adminData.userId;
    if (!userId) return res.json({ admin: null, message: 'No userId in token' });

    const admin = await User.findById(userId, '-password');
    if (!admin) return res.status(404).json({ message: 'Admin not found' });

    res.json({ admin });
  } catch (err) {
    res.status(500).json({ message: 'Fetch profile failed' });
  }
});

// ─── Update Admin Profile ─────────────────────────────────────────────────────
router.patch('/profile', adminAuth, async (req, res) => {
  try {
    const userId = req.adminData.userId;
    const { fullname, email, mobile, gender, type, address, city, state } = req.body;

    const admin = await User.findById(userId);
    if (!admin) return res.status(404).json({ message: 'Admin not found' });

    if (fullname) admin.fullname = fullname;
    if (email)    admin.email    = email;
    if (mobile)   admin.mobile   = mobile;
    if (gender)   admin.gender   = gender;
    if (type)     admin.type     = type;
    if (address)  admin.address  = address;
    if (city)     admin.city     = city;
    if (state)    admin.state    = state;

    await admin.save();
    const updated = await User.findById(userId, '-password');
    res.json({ admin: updated, message: 'Profile updated successfully' });
  } catch (err) {
    res.status(500).json({ message: 'Update profile failed' });
  }
});

// ─── Change Admin Password (from dashboard) ───────────────────────────────────
router.post('/profile/change-password', adminAuth, async (req, res) => {
  try {
    const userId = req.adminData.userId;
    const { currentPassword, newPassword } = req.body;

    const admin = await User.findById(userId);
    if (!admin) return res.status(404).json({ message: 'Admin not found' });

    const isValid = await bcrypt.compare(currentPassword, admin.password);
    if (!isValid) return res.json({ success: false, message: 'Current password is incorrect.' });

    if (!newPassword || newPassword.length < 3) {
      return res.json({ success: false, message: 'New password must be at least 3 characters.' });
    }

    admin.password = await bcrypt.hash(newPassword, 12);
    await admin.save();
    res.json({ success: true, message: 'Password changed successfully!' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Password change failed.' });
  }
});

// ─── Get Stats ────────────────────────────────────────────────────────────────
router.get('/stats', adminAuth, async (req, res) => {
  try {
    const Contact = require('../models/contact');
    const users          = await User.countDocuments();
    const foods          = await Food.countDocuments();
    const receives       = await Receive.countDocuments();
    const availableFoods = await Food.countDocuments({ status: true, received: false });
    const requestedFoods = await Food.countDocuments({ status: false, received: false });
    const collectedFoods = await Food.countDocuments({ received: true });
    const donors         = await User.countDocuments({ role: 'donor' });
    const recipients     = await User.countDocuments({ role: 'recipient' });
    let unreadMessages   = 0;
    try { unreadMessages = await Contact.countDocuments({ status: 'unread' }); } catch (e) {}
    res.json({ users, foods, receives, availableFoods, requestedFoods, collectedFoods, donors, recipients, unreadMessages });
  } catch (err) {
    res.status(500).json({ message: 'Stats fetch failed' });
  }
});

// ─── Get All Users ────────────────────────────────────────────────────────────
router.get('/users', adminAuth, async (req, res) => {
  try {
    const users = await User.find({}, '-password');
    res.json({ users });
  } catch (err) {
    res.status(500).json({ message: 'Users fetch failed' });
  }
});

// ─── Delete User ──────────────────────────────────────────────────────────────
router.delete('/users/:id', adminAuth, async (req, res) => {
  try {
    await User.findByIdAndDelete(req.params.id);
    res.json({ message: 'User deleted successfully' });
  } catch (err) {
    res.status(500).json({ message: 'Delete failed' });
  }
});

// ─── Block/Unblock User ───────────────────────────────────────────────────────
router.patch('/users/:id/block', adminAuth, async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ message: 'User not found' });
    user.isBlocked = !user.isBlocked;
    await user.save();
    res.json({ message: user.isBlocked ? 'User blocked' : 'User unblocked', isBlocked: user.isBlocked });
  } catch (err) {
    res.status(500).json({ message: 'Block/unblock failed' });
  }
});

// ─── Promote User to Admin ────────────────────────────────────────────────────
router.patch('/users/:id/promote', adminAuth, async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ message: 'User not found' });
    user.role    = 'admin';
    user.isAdmin = true;
    await user.save();
    sendPromotedToAdminEmail(user).catch(err => console.log('Promote email error:', err.message));
    res.json({ message: `${user.fullname} promoted to Admin`, user });
  } catch (err) {
    res.status(500).json({ message: 'Promote failed' });
  }
});

// ─── Demote Admin ─────────────────────────────────────────────────────────────
router.patch('/users/:id/demote', adminAuth, async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ message: 'User not found' });
    user.role    = 'donor';
    user.isAdmin = false;
    await user.save();
    res.json({ message: `${user.fullname} demoted`, user });
  } catch (err) {
    res.status(500).json({ message: 'Demote failed' });
  }
});

// ─── Get All Foods ────────────────────────────────────────────────────────────
router.get('/foods', adminAuth, async (req, res) => {
  try {
    const foods = await Food.find();
    const foodsWithDonor = await Promise.all(foods.map(async (food) => {
      let donorName = 'Unknown', receiverName = 'Not yet requested';
      try { const donor = await User.findById(food.userId, 'fullname'); if (donor) donorName = donor.fullname; } catch (e) {}
      try { if (food.recId && food.recId !== '') { const rec = await User.findById(food.recId, 'fullname'); if (rec) receiverName = rec.fullname; } } catch (e) {}
      return { ...food.toObject({ getters: true }), donorName, receiverName };
    }));
    res.json({ foods: foodsWithDonor });
  } catch (err) {
    res.status(500).json({ message: 'Foods fetch failed' });
  }
});

// ─── Delete Food ──────────────────────────────────────────────────────────────
router.delete('/foods/:id', adminAuth, async (req, res) => {
  try {
    await Food.findByIdAndDelete(req.params.id);
    await Receive.deleteMany({ foodId: req.params.id });
    res.json({ message: 'Food deleted successfully' });
  } catch (err) {
    res.status(500).json({ message: 'Delete failed' });
  }
});

// ─── Get All Requests ─────────────────────────────────────────────────────────
router.get('/requests', adminAuth, async (req, res) => {
  try {
    const receives = await Receive.find().sort({ createdAt: -1 });
    const requestsWithDetails = await Promise.all(receives.map(async (receive) => {
      let donorName = 'Unknown', receiverName = 'Unknown', foodName = 'Unknown';
      let donorEmail = '', receiverEmail = '', foodType = '';
      try { const donor = await User.findById(receive.donId, 'fullname email'); if (donor) { donorName = donor.fullname; donorEmail = donor.email; } } catch (e) {}
      try { const rec = await User.findById(receive.recId, 'fullname email'); if (rec) { receiverName = rec.fullname; receiverEmail = rec.email; } } catch (e) {}
      try { const food = await Food.findById(receive.foodId, 'name foodtype received'); if (food) { foodName = food.name; foodType = food.foodtype; } } catch (e) {}
      return { ...receive.toObject({ getters: true }), donorName, donorEmail, receiverName, receiverEmail, foodName, foodType };
    }));
    res.json({ requests: requestsWithDetails });
  } catch (err) {
    res.status(500).json({ message: 'Requests fetch failed' });
  }
});

// ─── Get Contacts ─────────────────────────────────────────────────────────────
router.get('/contacts', adminAuth, async (req, res) => {
  try {
    const Contact = require('../models/contact');
    const contacts = await Contact.find().sort({ createdAt: -1 });
    res.json({ contacts });
  } catch (err) {
    res.json({ contacts: [] });
  }
});

// ─── Update Contact Status ────────────────────────────────────────────────────
router.patch('/contacts/:id/status', adminAuth, async (req, res) => {
  try {
    const Contact = require('../models/contact');
    const contact = await Contact.findById(req.params.id);
    if (!contact) return res.status(404).json({ message: 'Contact not found' });
    contact.status = req.body.status;
    await contact.save();
    res.json({ message: 'Status updated', contact });
  } catch (err) {
    res.status(500).json({ message: 'Update failed' });
  }
});

// ─── Delete Contact ───────────────────────────────────────────────────────────
router.delete('/contacts/:id', adminAuth, async (req, res) => {
  try {
    const Contact = require('../models/contact');
    await Contact.findByIdAndDelete(req.params.id);
    res.json({ message: 'Contact deleted' });
  } catch (err) {
    res.status(500).json({ message: 'Delete failed' });
  }
});

// ─── Recent Activity ──────────────────────────────────────────────────────────
router.get('/activity', adminAuth, async (req, res) => {
  try {
    const activities = [];
    const recentUsers = await User.find({}, 'fullname email role createdAt').sort({ createdAt: -1 }).limit(5);
    recentUsers.forEach(u => activities.push({ type: 'signup', icon: '👤', color: '#007bff', message: `${u.fullname} signed up as ${u.role || 'user'}`, email: u.email, time: u.createdAt }));
    const recentFoods = await Food.find({}, 'name foodtype city userId').sort({ _id: -1 }).limit(5);
    for (const food of recentFoods) {
      let donorName = 'Unknown';
      try { const donor = await User.findById(food.userId, 'fullname'); if (donor) donorName = donor.fullname; } catch (e) {}
      activities.push({ type: 'donation', icon: '🍱', color: '#28a745', message: `${donorName} donated "${food.name}" (${food.foodtype}) in ${food.city}`, time: food._id.getTimestamp() });
    }
    const recentReceives = await Receive.find({}).sort({ _id: -1 }).limit(5);
    for (const receive of recentReceives) {
      let receiverName = 'Unknown', foodName = 'Unknown';
      try { const rec = await User.findById(receive.recId, 'fullname'); if (rec) receiverName = rec.fullname; } catch (e) {}
      try { const food = await Food.findById(receive.foodId, 'name'); if (food) foodName = food.name; } catch (e) {}
      activities.push({ type: 'request', icon: '📬', color: '#dc3545', message: `${receiverName} requested "${foodName}"`, time: receive._id.getTimestamp() });
    }
    activities.sort((a, b) => new Date(b.time) - new Date(a.time));
    res.json({ activities: activities.slice(0, 10) });
  } catch (err) {
    res.status(500).json({ message: 'Activity fetch failed' });
  }
});

// ─── Impact Stats ─────────────────────────────────────────────────────────────
router.get('/impact', adminAuth, async (req, res) => {
  try {
    const allFoods       = await Food.find({});
    const collectedFoods = await Food.find({ received: true });
    const totalReceives  = await Receive.countDocuments();
    let totalPersonsFed  = 0;
    collectedFoods.forEach(food => { totalPersonsFed += parseInt(food.quantity) || 0; });
    const kgSaved    = (totalPersonsFed * 0.5).toFixed(1);
    const co2Saved   = (totalPersonsFed * 2.5).toFixed(1);
    const moneySaved = (totalPersonsFed * 50).toFixed(0);
    const foodTypeBreakdown = allFoods.reduce((acc, food) => { acc[food.foodtype] = (acc[food.foodtype] || 0) + 1; return acc; }, {});
    const cityBreakdown     = allFoods.reduce((acc, food) => { if (food.city) acc[food.city] = (acc[food.city] || 0) + 1; return acc; }, {});
    res.json({ totalPersonsFed, kgSaved, co2Saved, moneySaved, totalFoodItems: collectedFoods.length, totalReceives, foodTypeBreakdown, cityBreakdown });
  } catch (err) {
    res.status(500).json({ message: 'Impact fetch failed' });
  }
});

module.exports = router;