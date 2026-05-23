const mongoose = require('mongoose');
const Schema = mongoose.Schema;

const notificationSchema = new Schema({
  userId:  { type: mongoose.Types.ObjectId, ref: 'User', required: true },
  type:    { type: String, required: true },
  message: { type: String, required: true },
  icon:    { type: String, default: '🔔' },
  color:   { type: String, default: '#007bff' },
  seen:    { type: Boolean, default: false },
  foodId:  { type: mongoose.Types.ObjectId, ref: 'Food', default: null },
  recId:   { type: mongoose.Types.ObjectId, ref: 'User', default: null },
}, { timestamps: true });

module.exports = mongoose.model('Notification', notificationSchema);