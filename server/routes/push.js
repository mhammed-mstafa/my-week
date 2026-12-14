// /api/push: Web Push subscriptions, per-user reminder settings, a test send, and the cron dispatch.
// No Firebase: messages go through each browser's own push service, signed with our VAPID keys.
const express = require('express');
const { requireAuth } = require('../middleware/auth');
const PushSubscription = require('../models/PushSubscription');
const NotifySettings = require('../models/NotifySettings');
const Settings = require('../models/Settings');
const Week = require('../models/Week');
const push = require('../push');

const router = express.Router();
const DEFAULTS = { daily: { on: false, hour: 21, minute: 0 }, weekly: { on: false, hour: 20, minute: 0 }, items: {} };

const isTime = t => t && typeof t === 'object' && typeof t.on === 'boolean' && Number.isInteger(t.hour) && t.hour >= 0 && t.hour < 24 && Number.isInteger(t.minute) && t.minute >= 0 && t.minute < 60;
const cleanTime = t => ({ on: !!t.on, hour: t.hour, minute: t.minute });

router.get('/vapid-key', (req, res) => res.json({ key: process.env.VAPID_PUBLIC_KEY || '' }));

router.post('/subscription', requireAuth, async (req, res, next) => {
  try {
    const { endpoint, keys, tz } = req.body || {};
    if (typeof endpoint !== 'string' || !endpoint.startsWith('https://') || endpoint.length > 1000) return res.status(400).json({ error: 'اشتراك غير صالح' });
    if (!keys || typeof keys.p256dh !== 'string' || typeof keys.auth !== 'string' || !keys.p256dh || !keys.auth) return res.status(400).json({ error: 'اشتراك غير صالح' });
    await PushSubscription.findOneAndUpdate(
      { endpoint },
      { userId: req.userId, endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth }, tz: typeof tz === 'string' ? tz.slice(0, 64) : '', ua: String(req.headers['user-agent'] || '').slice(0, 200) },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    res.json({ ok: true });
  } catch (e) { next(e); }
});

router.delete('/subscription', requireAuth, async (req, res, next) => {
  try {
    const { endpoint } = req.body || {};
    if (typeof endpoint === 'string' && endpoint) await PushSubscription.deleteOne({ endpoint, userId: req.userId });
    res.json({ ok: true });
  } catch (e) { next(e); }
});

router.get('/settings', requireAuth, async (req, res, next) => {
  try {
    const doc = await NotifySettings.findOne({ userId: req.userId }).lean();
    res.json(doc ? { daily: doc.daily, weekly: doc.weekly, items: doc.items || {} } : DEFAULTS);
  } catch (e) { next(e); }
});

router.put('/settings', requireAuth, async (req, res, next) => {
  try {
    const { daily, weekly, items, tz } = req.body || {};
    if (!isTime(daily) || !isTime(weekly)) return res.status(400).json({ error: 'إعدادات غير صالحة' });
    const cleanItems = {};
    for (const [id, t] of Object.entries(items || {})) {
      if (!isTime(t)) return res.status(400).json({ error: 'إعدادات غير صالحة' });
      cleanItems[String(id).slice(0, 64)] = cleanTime(t);
    }
    await NotifySettings.findOneAndUpdate(
      { userId: req.userId },
      { daily: cleanTime(daily), weekly: cleanTime(weekly), items: cleanItems, tz: typeof tz === 'string' ? tz.slice(0, 64) : '' },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    res.json({ ok: true });
  } catch (e) { next(e); }
});

router.post('/test', requireAuth, async (req, res, next) => {
  try {
    if (!push.configured()) return res.status(503).json({ error: 'الإشعارات مش متظبطة على الخادم بعد' });
    const subs = await PushSubscription.find({ userId: req.userId }).lean();
    let sent = 0;
    for (const sub of subs) {
      const r = await push.sendOne(sub, { title: 'أسبوعي', body: 'ده إشعار تجريبي. لو وصلك، إشعارات الموقع شغالة على المتصفح ده.', url: '/' });
      if (r === 'sent') sent++;
      if (r === 'gone') await PushSubscription.deleteOne({ _id: sub._id });
    }
    res.json({ ok: true, sent, devices: subs.length });
  } catch (e) { next(e); }
});

// Called by the scheduler (Vercel cron or an external one like cron-job.org) with the shared secret.
// Fires every reminder whose local time is this minute, so the caller's cadence sets the smallest step.
async function dispatch(req, res) {
  try {
    const secret = process.env.CRON_SECRET || '';
    const given = (req.headers.authorization || '').replace(/^Bearer /i, '') || String(req.query.key || '');
    if (!secret || given !== secret) return res.status(401).json({ error: 'غير مصرح' });
    if (!push.configured()) return res.status(503).json({ error: 'الإشعارات مش متظبطة على الخادم بعد' });

    const { weekKeyOf } = await import('../../public/js/dates.js');
    const { checksOf, dayOn, summarize, elapsedDays } = await import('../../public/js/week.js');
    const { CHECK_DONE } = await import('../../public/js/config.js');

    const now = Date.now();
    const settingsDocs = await NotifySettings.find({ $or: [{ 'daily.on': true }, { 'weekly.on': true }] }).lean();
    const withItems = await NotifySettings.find({ items: { $type: 'object' } }).lean();
    const all = new Map([...settingsDocs, ...withItems].map(d => [String(d._id), d]));

    let sent = 0, gone = 0, users = 0;
    for (const st of all.values()) {
      const anyOn = (st.daily && st.daily.on) || (st.weekly && st.weekly.on) || Object.values(st.items || {}).some(t => t && t.on);
      if (!anyOn) continue;
      const subs = await PushSubscription.find({ userId: st.userId }).lean();
      if (!subs.length) continue;
      const tz = st.tz || subs[0].tz || 'Africa/Cairo';
      let localNow;
      try { localNow = new Date(new Date(now).toLocaleString('en-US', { timeZone: tz })); } catch (_) { localNow = new Date(now); }
      // Look back DISPATCH_WINDOW_MIN minutes: the hourly cadence plus the scheduler's late-run
      // window, so a late or jittered run still catches what came due (worst case ~59 min late).
      // lastFired keeps it to one send per reminder per day, so an overlapping window or a
      // redelivered run never sends twice.
      const today = push.dayStamp(localNow);
      const fired = st.lastFired || {};
      const due = push.dueReminders(st, localNow, { windowMin: push.DISPATCH_WINDOW_MIN }).filter(d => fired[d.key] !== today);
      if (!due.length) continue;
      users++;

      const weekKey = weekKeyOf(localNow);
      const [itemsDoc, weekDoc] = await Promise.all([
        Settings.findOne({ userId: st.userId }).lean(),
        Week.findOne({ userId: st.userId, week: weekKey }).lean(),
      ]);
      const items = (weekDoc && weekDoc.items) || (itemsDoc && itemsDoc.items) || [];
      const week = weekDoc || { checks: {} };
      const dIdx = (localNow.getDay() + 1) % 7; // Saturday-first index
      const tracked = items.filter(i => dayOn(i, dIdx));
      const open = tracked.filter(i => checksOf(week, i.id)[dIdx] !== CHECK_DONE);
      const sm = summarize(items, week, elapsedDays(weekKey, localNow));

      const newFired = { ...fired };
      for (const d of due) {
        const ctx = d.kind === 'daily' ? { total: tracked.length, open: open.length }
          : d.kind === 'weekly' ? { done: sm.done, total: sm.total, percent: sm.percent }
          : { itemName: (items.find(i => String(i.id) === String(d.itemId)) || {}).name };
        const payload = push.payloadFor(d.kind, ctx);
        let delivered = 0;
        for (const sub of subs) {
          const r = await push.sendOne(sub, payload);
          if (r === 'sent') { sent++; delivered++; }
          if (r === 'gone') { gone++; await PushSubscription.deleteOne({ _id: sub._id }); }
        }
        // Mark only a real delivery: a transient failure stays eligible for the next run inside the window.
        if (delivered) newFired[d.key] = today;
      }
      await NotifySettings.updateOne({ _id: st._id }, { $set: { lastFired: newFired } });
    }
    res.json({ ok: true, users, sent, gone });
  } catch (e) { console.error(e); res.status(500).json({ error: 'خطأ في الخادم' }); }
}
router.get('/dispatch', dispatch);
router.post('/dispatch', dispatch);

module.exports = router;
