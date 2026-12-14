// Web Push (VAPID) via the web-push library. No Firebase: the browser's own push service delivers.
// Env: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (usually mailto: or the site URL).
let webpush = null;
try { webpush = require('web-push'); } catch (_) { /* dependency not installed yet */ }

function configured() {
  return !!(webpush && process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
}

function setup() {
  if (!configured()) return false;
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:admin@localhost', process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);
  return true;
}

// Send one payload to one subscription. Returns 'sent', 'gone' (unsubscribe it), or 'failed'.
async function sendOne(subscription, payload) {
  if (!setup()) return 'failed';
  try {
    await webpush.sendNotification({ endpoint: subscription.endpoint, keys: subscription.keys }, JSON.stringify(payload), { TTL: 60 * 60 });
    return 'sent';
  } catch (err) {
    if (err && (err.statusCode === 404 || err.statusCode === 410)) return 'gone';
    return 'failed';
  }
}

// Pure logic, unit-tested: which reminders came due inside the look-back window ending at this user's
// local wall-clock now. The scheduler is jittered (up to 15 min on Hobby) and can run late, so an
// exact-minute match would skip reminders; the window catches anything due in the last windowMin minutes.
// Duplicates across overlapping windows are filtered by the caller with lastFired (one fire per day each).
// localNow: Date already shifted into the user's timezone fields. Returns [{ kind, itemId?, key }].
function dueReminders(settings, localNow, { windowMin = 30 } = {}) {
  const due = [];
  const nowMin = localNow.getHours() * 60 + localNow.getMinutes();
  const at = t => {
    if (!t || !t.on) return false;
    const tMin = t.hour * 60 + t.minute;
    const age = (nowMin - tMin + 1440) % 1440;
    return age < windowMin;
  };
  if (settings && settings.daily && at(settings.daily)) due.push({ kind: 'daily', key: 'daily' });
  // Weekly summary fires on Friday (weekday 6 in the mobile app, getDay() 5 = Friday).
  if (settings && settings.weekly && at(settings.weekly) && localNow.getDay() === 5) due.push({ kind: 'weekly', key: 'weekly' });
  if (settings && settings.items) {
    for (const [itemId, t] of Object.entries(settings.items)) if (at(t)) due.push({ kind: 'item', itemId, key: `item:${itemId}` });
  }
  return due;
}

// The dispatch runs hourly (vercel.json "push-dispatch"), and the scheduler may fire up to ~59
// minutes late, so the look-back has to span a full hour plus that slack. Wider than the cadence
// on purpose: a transient failure in one run still gets caught by the next one, and lastFired
// stops the extra run from sending a second copy.
const DISPATCH_WINDOW_MIN = 75;

// Local calendar day stamp, the dedup unit for lastFired.
const dayStamp = localNow => `${localNow.getFullYear()}-${String(localNow.getMonth() + 1).padStart(2, '0')}-${String(localNow.getDate()).padStart(2, '0')}`;

// Same texts as the mobile app (src/notifications.js), so phone and web read the same.
function payloadFor(kind, ctx) {
  if (kind === 'daily') {
    const body = ctx && ctx.total && ctx.open ? `فاضل ${ctx.open} من ${ctx.total} ${ctx.total === 1 ? 'مهمة' : ctx.total === 2 ? 'مهمتين' : ctx.total <= 10 ? 'مهام' : 'مهمة'} النهاردة. افتح أسبوعك.` : 'وقت تراجع أسبوعك وتسجل اللي خلصته.';
    return { title: 'أسبوعي', body, url: '/' };
  }
  if (kind === 'weekly') {
    const body = ctx && ctx.total ? `أنجزت ${ctx.done} من ${ctx.total} خانة هذا الأسبوع (${ctx.percent}%). راجع أسبوعك قبل ما يخلص.` : 'وقت تراجع أسبوعك قبل ما يخلص.';
    return { title: 'ملخص أسبوعك', body, url: '/' };
  }
  return { title: 'تذكير', body: (ctx && ctx.itemName) || 'عندك مهمة في أسبوعك.', url: '/' };
}

module.exports = { configured, sendOne, dueReminders, dayStamp, payloadFor, DISPATCH_WINDOW_MIN };
