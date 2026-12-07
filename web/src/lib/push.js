// Notifications plumbing, shared with the production client: the browser subscribes through its own push
// service, the server stores it, and the cron dispatch sends the reminders, so they arrive with the page closed.
export {
  DEFAULT_PUSH_SETTINGS, currentEndpoint, disablePush, enablePush, loadPushSettings, pushPermission, pushSupported,
  savePushSettings, sendTestPush,
} from '@legacy/push.js';

// A reminder time is { hour, minute } in the data and "HH:MM" in an <input type="time">.
export const toTime = t => `${String(t.hour).padStart(2, '0')}:${String(t.minute).padStart(2, '0')}`;
export const fromTime = v => {
  const [h, m] = String(v || '21:00').split(':').map(Number);
  return { hour: h || 0, minute: m || 0 };
};
