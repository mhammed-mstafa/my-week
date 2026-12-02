const mongoose = require('mongoose');

// One doc per user: when to push. Mirrors the mobile app's notification settings shape.
const notifySettingsSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  daily: { type: mongoose.Schema.Types.Mixed, default: { on: false, hour: 21, minute: 0 } },
  weekly: { type: mongoose.Schema.Types.Mixed, default: { on: false, hour: 20, minute: 0 } },
  items: { type: mongoose.Schema.Types.Mixed, default: {} }, // itemId -> { on, hour, minute }
  tz: { type: String, default: '' }, // last timezone the client told us
  lastFired: { type: mongoose.Schema.Types.Mixed, default: {} }, // dedup: reminder key -> local 'YYYY-MM-DD' of its last send
}, { timestamps: true, minimize: false });

module.exports = mongoose.models.NotifySettings || mongoose.model('NotifySettings', notifySettingsSchema);
