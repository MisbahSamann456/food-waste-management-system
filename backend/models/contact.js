const mongoose = require('mongoose');

const contactSchema = new mongoose.Schema({
  name:          { type: String, default: 'Guest' },
  email:         { type: String, required: true },
  query:         { type: String, default: 'General' },
  isDonor:       { type: Boolean, default: false },
  isReceiver:    { type: Boolean, default: false },
  aboutYourself: { type: String, default: '' },
  concern:       { type: String, required: true },
  status:        { type: String, default: 'unread' },
}, { timestamps: true });

module.exports = mongoose.model('Contact', contactSchema);