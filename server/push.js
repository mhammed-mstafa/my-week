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

// Pure logic, unit-tested: which reminders are due at this user's local wall-clock minute.
// localNow: Date already shifted into the user's timezone fields. Returns [{ kind, itemId? }].
function dueReminders(settings, localNow, { weekHasOpenBoxes = true } = {}) {
  const due = [];
  const h = localNow.getHours(), m = localNow.getMinutes();
  const at = t => t && t.on && t.hour === h && t.minute === m;
  if (settings && settings.daily && at(settings.daily)) due.push({ kind: 'daily' });
  // Weekly summary fires on Friday (weekday 6 in the mobile app, getDay() 5 = Friday).
  if (settings && settings.weekly && at(settings.weekly) && localNow.getDay() === 5) due.push({ kind: 'weekly' });
  if (settings && settings.items) {
    for (const [itemId, t] of Object.entries(settings.items)) if (at(t)) due.push({ kind: 'item', itemId });
  }
  return due;
}

// Same texts as the mobile app (src/notifications.js), so phone and web read the same.
function payloadFor(kind, ctx) {
  if (kind === 'daily') {
    const body = ctx && ctx.total && ctx.open ? `فاضل ${ctx.open} من ${ctx.total} بنود النهاردة. افتح أسبوعك.` : 'وقت تراجع أسبوعك وتسجل اللي خلصته.';
    return { title: 'أسبوعي', body, url: '/' };
  }
  if (kind === 'weekly') {
    const body = ctx && ctx.total ? `أنجزت ${ctx.done} من ${ctx.total} خانة هذا الأسبوع (${ctx.percent}%). راجع أسبوعك قبل ما يخلص.` : 'وقت تراجع أسبوعك قبل ما يخلص.';
    return { title: 'ملخص أسبوعك', body, url: '/' };
  }
  return { title: 'تذكير', body: (ctx && ctx.itemName) || 'عندك بند في أسبوعك.', url: '/' };
}

module.exports = { configured, sendOne, dueReminders, payloadFor };
