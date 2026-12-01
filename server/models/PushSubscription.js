const mongoose = require('mongoose');

// One doc per browser subscription (a device/browser pair), so one user can get pushes on the phone and the laptop.
const pushSubscriptionSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  endpoint: { type: String, required: true, unique: true },
  keys: {
    p256dh: { type: String, required: true },
    auth: { type: String, required: true },
  },
  tz: { type: String, default: '' }, // IANA name the browser reported, e.g. Africa/Cairo
  ua: { type: String, default: '' },
}, { timestamps: true, minimize: false });

module.exports = mongoose.models.PushSubscription || mongoose.model('PushSubscription', pushSubscriptionSchema);
