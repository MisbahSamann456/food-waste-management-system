const mongoose = require('mongoose');
const Schema = mongoose.Schema;

const userSchema = new Schema({
  fullname: { type: String, required: true },
  email: { type: String, required: true, unique: true },
  password: { type: String, required: true, minlength: 3 },
  mobile: { type: Number, required: true },
  gender: { type: String, required: true },
  type: { type: String, required: true },
  role: { type: String, enum: ['donor', 'recipient', 'admin'], default: 'donor' },
  isAdmin: { type: Boolean, default: false },
  isBlocked: { type: Boolean, default: false },
  address: { type: String, required: true },
  city: { type: String, required: true },
  state: { type: String, required: true },
  Url: { type: String, required: true },
  resetToken: { type: String },
  expireToken: { type: Date }
}, { timestamps: true });

module.exports = mongoose.model('User', userSchema);