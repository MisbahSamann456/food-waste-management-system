const mongoose = require('mongoose');
const Schema = mongoose.Schema;

const foodSchema = new Schema({
  userId: { type: mongoose.Types.ObjectId, ref: 'User' },
  recId: { type: String, default: '' },
  funcname: { type: String, required: true },
  name: { type: String, required: true },
  mobile: { type: String, required: true },
  description: { type: String, required: true },
  quantity: { type: String, required: true },
  quality: { type: String, required: true },
  foodtype: { type: String, required: true },
  cookedtime: { type: String, required: true },
  expirytime: { type: String, required: true },
  status: { type: Boolean, required: true },
  received: { type: Boolean, required: true },
  donorAccepted: { type: Boolean, default: null },
  address: { type: String, default: '' },
  city: { type: String, default: '' },
  state: { type: String, default: '' },
  lat: { type: Number, default: 0 },
  lng: { type: Number, default: 0 },
  Url: { type: String, required: true },
  datetime: { type: String, required: true },
  resetToken: { type: String },
  expireToken: { type: Date }
});

module.exports = mongoose.model('Food', foodSchema);