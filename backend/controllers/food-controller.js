const { validationResult } = require('express-validator');
const mongoose = require('mongoose');
const HttpError = require('../models/http-error');
const Food = require('../models/food');
const Receive = require('../models/receive');
const User = require('../models/user');
const Notification = require('../models/notification');

const {
  sendFoodRequestedEmail,
  sendRequestAcceptedEmail,
  sendRequestRejectedEmail,
  sendFoodCollectedEmail,
  sendRatingEmail,
} = require('../utils/emailService');

// ─── Helper: create a notification ───────────────────────────────────────────
const createNotification = async ({ userId, type, message, icon, color, foodId, fromUserId }) => {
  try {
    const notif = new Notification({ userId, type, message, icon, color, foodId: foodId || null, fromUserId: fromUserId || null });
    await notif.save();
  } catch (err) {
    console.log('Notification save error:', err.message);
  }
};

// ─── Add Food (Donate) ────────────────────────────────────────────────────────
const addfood = async (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return next(new HttpError('Invalid inputs passed, please check your data.', 422));
  }
  const { funcname, name, mobile, description, quantity, quality, foodtype, cookedtime, expirytime, address, city, state, lat, lng, Url } = req.body;
  var currentdate = new Date();
  var datetime = currentdate.getDate() + "/" + (currentdate.getMonth() + 1) + "/" + currentdate.getFullYear() + " @ " + currentdate.getHours() + ":" + currentdate.getMinutes() + ":" + currentdate.getSeconds();
  let recId = '';
  let status = true;
  let received = false;

  const addedFood = new Food({
    userId: req.userData.userId,
    recId, funcname, name, mobile, description, quantity, quality, foodtype,
    cookedtime, expirytime, status, received,
    address, city, state, lat, lng, Url, datetime
  });

  try {
    await addedFood.save();
  } catch (err) {
    console.log('Save error:', err.message);
    return next(new HttpError('Adding Food failed, please try again later.', 500));
  }

  res.status(201).json({
    foodId: addedFood.id,
    userId: addedFood.userId,
    funcname: addedFood.funcname,
    name: addedFood.name,
    mobile: addedFood.mobile,
    description: addedFood.description,
    quantity: addedFood.quantity,
    quality: addedFood.quality,
    foodtype: addedFood.foodtype,
    cookedtime: addedFood.cookedtime,
    expirytime: addedFood.expirytime,
    address: addedFood.address,
    status: status,
    received: received,
    city: addedFood.city,
    state: addedFood.state,
    lat: addedFood.lat,
    lng: addedFood.lng,
    Url: addedFood.Url,
    datetime: datetime
  });
};

// ─── Get all available food ───────────────────────────────────────────────────
const getFood = async (req, res, next) => {
  let foods;
  try {
    const now = new Date().toISOString().slice(0, 16);
    foods = await Food.find({
      status: true,
      received: false,
      expirytime: { $gt: now }
    }, '-datetime');
  } catch (err) {
    return next(new HttpError('Fetching food failed, please try again later.', 500));
  }
  res.json({ foods: foods.map(food => food.toObject({ getters: true })) });
};

// ─── View single food ─────────────────────────────────────────────────────────
const viewfood = async (req, res, next) => {
  let food;
  try {
    food = await Food.findOne({ _id: req.body.foodId });
  } catch (err) {
    return next(new HttpError('Fetching food failed, please try again later.', 500));
  }
  if (!food) {
    return next(new HttpError('Food not found.', 404));
  }
  let coor = { lat: food.lat || 0, lng: food.lng || 0 };
  res.json({
    foodId: food.id, userId: food.userId, funcname: food.funcname,
    name: food.name, mobile: food.mobile, description: food.description,
    quantity: food.quantity, quality: food.quality, foodtype: food.foodtype,
    cookedtime: food.cookedtime, expirytime: food.expirytime,
    address: food.address || '', status: food.status, received: food.received,
    city: food.city || '', state: food.state || '', coor: coor, Url: food.Url
  });
};

// ─── Delete food ──────────────────────────────────────────────────────────────
const deletefood = async (req, res, next) => {
  try {
    await Food.deleteOne({ _id: req.body.foodId });
    await Receive.deleteMany({ foodId: req.body.foodId });
    res.json({ message: 'Food deleted successfully' });
  } catch (err) {
    return next(new HttpError('Deleting food failed, please try again later.', 500));
  }
};

// ─── Receiver requests food → notify donor ───────────────────────────────────
const acceptfood = async (req, res, next) => {
  const { donId, foodId, name, email, mobile, address, exptime } = req.body;
  try {
    let food = await Food.findOne({ _id: foodId });
    if (!food) return next(new HttpError('Food not found.', 404));

    food.status = false;
    food.recId = req.userData.userId;

    const receive = new Receive({
      donId, foodId,
      recId: req.userData.userId,
      name, email, mobile, address, exptime
    });
    await receive.save();
    await food.save();

    const receiver = await User.findById(req.userData.userId);
    const donor    = await User.findById(donId);
    const receiverName = receiver ? receiver.fullname : 'Someone';

    await createNotification({
      userId: donId,
      type: 'request_received',
      message: `📥 ${receiverName} has requested your food: "${food.name}". Please accept or reject.`,
      icon: '📥',
      color: '#f39c12',
      foodId: foodId,
      fromUserId: req.userData.userId
    });

    // Send email to donor + admin
    if (donor && receiver) {
      sendFoodRequestedEmail(donor, receiver, food).catch(err => console.log('Food requested email error:', err.message));
    }

    console.log('Food requested successfully, donor notified');
  } catch (err) {
    console.log('Accept food error:', err.message);
    return next(new HttpError('Accept food failed, please try again later.', 500));
  }
  res.json({ donId, foodId, recId: req.userData.userId, name, email, mobile, address, exptime });
};

// ─── Donor accepts the request ────────────────────────────────────────────────
const confirmRequest = async (req, res, next) => {
  const { foodId } = req.body;
  try {
    const food = await Food.findById(foodId);
    if (!food) return next(new HttpError('Food not found.', 404));

    const donor    = await User.findById(req.userData.userId);
    const receiver = await User.findById(food.recId);
    const donorName = donor ? donor.fullname : 'The donor';

    await createNotification({
      userId: food.recId,
      type: 'request_accepted',
      message: `✅ ${donorName} has accepted your request for "${food.name}"! You can now collect it.`,
      icon: '✅',
      color: '#27ae60',
      foodId: foodId,
      fromUserId: req.userData.userId
    });

    // Send email
    if (donor && receiver) {
      sendRequestAcceptedEmail(receiver, donor, food).catch(err => console.log('Confirm email error:', err.message));
    }

    res.json({ message: 'Request accepted, receiver notified.' });
  } catch (err) {
    console.log('confirmRequest error:', err.message);
    return next(new HttpError('Confirm request failed.', 500));
  }
};

// ─── Donor rejects the request ────────────────────────────────────────────────
const rejectRequest = async (req, res, next) => {
  const { foodId } = req.body;
  try {
    const food = await Food.findById(foodId);
    if (!food) return next(new HttpError('Food not found.', 404));

    const recId    = food.recId;
    const donor    = await User.findById(req.userData.userId);
    const receiver = await User.findById(recId);
    const donorName = donor ? donor.fullname : 'The donor';

    food.status = true;
    food.recId = '';
    await food.save();

    await Receive.deleteOne({ foodId });

    await createNotification({
      userId: recId,
      type: 'request_rejected',
      message: `❌ ${donorName} has rejected your request for "${food.name}". You can try requesting other food.`,
      icon: '❌',
      color: '#e74c3c',
      foodId: foodId,
      fromUserId: req.userData.userId
    });

    // Send email
    if (donor && receiver) {
      sendRequestRejectedEmail(receiver, donor, food).catch(err => console.log('Reject email error:', err.message));
    }

    res.json({ message: 'Request rejected, food is available again.' });
  } catch (err) {
    console.log('rejectRequest error:', err.message);
    return next(new HttpError('Reject request failed.', 500));
  }
};

// ─── View donor's donated food ────────────────────────────────────────────────
const viewdonatedfood = async (req, res, next) => {
  let foods;
  try {
    foods = await Food.find({ userId: req.userData.userId });
  } catch (err) {
    return next(new HttpError('Fetching food failed, please try again later.', 500));
  }
  res.json({ foods: foods.map(food => food.toObject({ getters: true })) });
};

// ─── View receiver's received food ───────────────────────────────────────────
const viewreceivedfood = async (req, res, next) => {
  let receives;
  let foods = [];
  try {
    receives = await Receive.find({ recId: req.userData.userId });
    for (let i = 0; i < receives.length; i++) {
      try {
        let food = await Food.findOne({ _id: receives[i].foodId });
        if (food) foods.push(food.toObject({ getters: true }));
      } catch (err) {
        console.log('Food not found for receive:', receives[i].foodId);
      }
    }
  } catch (err) {
    return next(new HttpError('Fetching food failed, please try again later.', 500));
  }
  res.json({ foods });
};

// ─── Open view donated food detail ───────────────────────────────────────────
const openviewdonatefood = async (req, res, next) => {
  let food, donator, receiver, recdetail;
  try {
    food = await Food.findOne({ _id: req.body.foodId });
    if (!food) return next(new HttpError('Food not found.', 404));

    donator = await User.findOne({ _id: req.userData.userId });
    if (!donator) return next(new HttpError('Donator not found.', 404));

    receiver = null;
    recdetail = null;
    if (food.recId && food.recId !== '') {
      try {
        receiver = await User.findOne({ _id: food.recId });
        recdetail = await Receive.findOne({ foodId: req.body.foodId });
      } catch (err) {
        receiver = null;
        recdetail = null;
      }
    }
  } catch (err) {
    console.log('openviewdonatefood error:', err.message);
    return next(new HttpError('Fetching food failed, please try again later.', 500));
  }
  res.send({ food, donator, receiver, recdetail });
};

// ─── Open view received food detail ──────────────────────────────────────────
const openviewreceivedfood = async (req, res, next) => {
  let food, receiver, donator, recdetail;
  try {
    food = await Food.findOne({ _id: req.body.foodId });
    if (!food) return next(new HttpError('Food no longer exists.', 404));

    receiver = await User.findOne({ _id: req.userData.userId });
    if (!receiver) return next(new HttpError('Receiver not found.', 404));

    try { donator = await User.findOne({ _id: food.userId }); } catch (err) { donator = null; }
    try { recdetail = await Receive.findOne({ foodId: req.body.foodId }); } catch (err) { recdetail = null; }

    if (!donator) {
      donator = {
        fullname: 'Unknown Donor', email: 'N/A', mobile: 'N/A',
        gender: 'N/A', type: 'N/A', city: 'N/A', state: 'N/A', Url: ''
      };
    }
  } catch (err) {
    console.log('openviewreceivedfood error:', err.message);
    return next(new HttpError('Fetching food failed, please try again later.', 500));
  }
  res.send({ food, donator, receiver, recdetail });
};

// ─── Mark food as physically received → notify donor ─────────────────────────
const receivedfood = async (req, res, next) => {
  try {
    let food = await Food.findOne({ _id: req.body.foodId });
    if (!food) return next(new HttpError('Food not found.', 404));

    food.received = true;
    await food.save();

    const receiver = await User.findById(req.userData.userId);
    const donor    = await User.findById(food.userId);
    const receiverName = receiver ? receiver.fullname : 'Someone';

    await createNotification({
      userId: food.userId,
      type: 'food_collected',
      message: `🎉 ${receiverName} has collected your food: "${food.name}" — Great work!`,
      icon: '🎉',
      color: '#27ae60',
      foodId: food._id,
      fromUserId: req.userData.userId
    });

    // Send email to donor + admin
    if (donor && receiver) {
      sendFoodCollectedEmail(donor, receiver, food).catch(err => console.log('Collected email error:', err.message));
    }

    console.log('Food received successfully');
  } catch (err) {
    return next(new HttpError('Received food failed.', 500));
  }
  res.json({ message: 'Food received successfully' });
};

// ─── Cancel food request ──────────────────────────────────────────────────────
const cancelledfood = async (req, res, next) => {
  try {
    let food = await Food.findOne({ _id: req.body.foodId });
    if (!food) return next(new HttpError('Food not found.', 404));

    await Receive.deleteOne({ foodId: req.body.foodId });
    food.recId = '';
    food.status = true;
    await food.save();
    console.log('Food request cancelled successfully');
  } catch (err) {
    return next(new HttpError('Cancel food failed.', 500));
  }
  res.json({ message: 'Food request cancelled successfully' });
};

// ─── Contributors ─────────────────────────────────────────────────────────────
const contributors = async (req, res, next) => {
  var Don = [];
  var Rec = [];
  try {
    let donator = await Receive.aggregate([
      { $group: { _id: "$donId", count: { $sum: 1 } } },
      { $sort: { count: -1 } }
    ]);
    for (var i = 0; i < donator.length && i < 3; i++) {
      try {
        let don = await User.findById(donator[i]._id);
        if (don) Don.push({ don, count: donator[i].count });
      } catch (err) { console.log('Donor not found:', donator[i]._id); }
    }
    let receiver = await Receive.aggregate([
      { $group: { _id: "$recId", count: { $sum: 1 } } },
      { $sort: { count: -1 } }
    ]);
    for (var i = 0; i < receiver.length && i < 3; i++) {
      try {
        let rec = await User.findById(receiver[i]._id);
        if (rec) Rec.push({ rec, count: receiver[i].count });
      } catch (err) { console.log('Receiver not found:', receiver[i]._id); }
    }
  } catch (err) {
    return next(new HttpError('Contributors fetch failed.', 500));
  }
  res.send({ Don, Rec });
};

// ─── Edit food ────────────────────────────────────────────────────────────────
const editfood = async (req, res, next) => {
  const { foodId, name, description, quantity, quality, foodtype, mobile, expirytime } = req.body;
  try {
    let food = await Food.findOne({ _id: foodId });
    if (!food) return next(new HttpError('Food not found.', 404));
    if (name) food.name = name;
    if (description) food.description = description;
    if (quantity) food.quantity = quantity;
    if (quality) food.quality = quality;
    if (foodtype) food.foodtype = foodtype;
    if (mobile) food.mobile = mobile;
    if (expirytime) food.expirytime = expirytime;
    await food.save();
    res.json({ message: 'Food updated successfully', foodId });
  } catch (err) {
    return next(new HttpError('Edit food failed.', 500));
  }
};

// ─── Accept Request (from food routes) ───────────────────────────────────────
const acceptrequest = async (req, res, next) => {
  try {
    let food = await Food.findOne({ _id: req.body.foodId });
    if (!food) return next(new HttpError('Food not found.', 404));

    const recId = food.recId;
    food.donorAccepted = true;
    await food.save();

    const donor    = await User.findById(req.userData.userId);
    const receiver = await User.findById(recId);
    const donorName = donor ? donor.fullname : 'The donor';

    if (recId) {
      const notif = new Notification({
        userId: new mongoose.Types.ObjectId(recId.toString()),
        type: 'request_accepted',
        message: `✅ ${donorName} has accepted your food request for "${food.name}"! Please go collect it.`,
        icon: '✅',
        color: '#27ae60',
        foodId: food._id
      });
      await notif.save();

      // Send email
      if (donor && receiver) {
        sendRequestAcceptedEmail(receiver, donor, food).catch(err => console.log('Accept request email error:', err.message));
      }
    }
  } catch (err) {
    console.log('acceptrequest error:', err.message);
    return next(new HttpError('Accept request failed.', 500));
  }
  res.json({ message: 'Request accepted successfully' });
};

// ─── Reject Request (from food routes) ───────────────────────────────────────
const rejectrequest = async (req, res, next) => {
  try {
    let food = await Food.findOne({ _id: req.body.foodId });
    if (!food) return next(new HttpError('Food not found.', 404));

    const recId    = food.recId;
    const donor    = await User.findById(req.userData.userId);
    const receiver = await User.findById(recId);
    const donorName = donor ? donor.fullname : 'The donor';

    await Receive.deleteOne({ foodId: req.body.foodId });
    food.recId = '';
    food.status = true;
    food.donorAccepted = null;
    await food.save();

    if (recId) {
      const notif = new Notification({
        userId: new mongoose.Types.ObjectId(recId.toString()),
        type: 'request_rejected',
        message: `❌ ${donorName} has rejected your request for "${food.name}". Try requesting other food.`,
        icon: '❌',
        color: '#e74c3c',
        foodId: food._id
      });
      await notif.save();

      // Send email
      if (donor && receiver) {
        sendRequestRejectedEmail(receiver, donor, food).catch(err => console.log('Reject request email error:', err.message));
      }
    }
  } catch (err) {
    console.log('rejectrequest error:', err.message);
    return next(new HttpError('Reject request failed.', 500));
  }
  res.json({ message: 'Request rejected successfully' });
};

// ─── Submit Rating ────────────────────────────────────────────────────────────
const submitRating = async (req, res, next) => {
  const { foodId, rating, review } = req.body;
  try {
    const food     = await Food.findById(foodId);
    if (!food) return next(new HttpError('Food not found.', 404));

    const receiver = await User.findById(req.userData.userId);
    const donor    = await User.findById(food.userId);

    // Save rating to food (add rating field to your Food model if needed)
    food.rating = rating;
    food.review = review || '';
    await food.save();

    // Send email to donor + admin
    if (donor && receiver) {
      sendRatingEmail(donor, receiver, food, rating, review).catch(err => console.log('Rating email error:', err.message));
    }

    res.json({ message: 'Rating submitted successfully' });
  } catch (err) {
    console.log('submitRating error:', err.message);
    return next(new HttpError('Submit rating failed.', 500));
  }
};

exports.acceptrequest = acceptrequest;
exports.rejectrequest = rejectrequest;
exports.editfood = editfood;
exports.viewfood = viewfood;
exports.addfood = addfood;
exports.getFood = getFood;
exports.deletefood = deletefood;
exports.acceptfood = acceptfood;
exports.viewdonatedfood = viewdonatedfood;
exports.viewreceivedfood = viewreceivedfood;
exports.receivedfood = receivedfood;
exports.cancelledfood = cancelledfood;
exports.openviewdonatefood = openviewdonatefood;
exports.openviewreceivedfood = openviewreceivedfood;
exports.contributors = contributors;
exports.confirmRequest = confirmRequest;
exports.rejectRequest = rejectRequest;
exports.submitRating = submitRating;