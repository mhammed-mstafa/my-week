// Every size limit in one place. The client mirrors some of them (LIMITS) in public/js/config.js.
module.exports = {
  MAX_ITEMS: 100,
  MAX_NAME: 100,
  MAX_TEXT: 300,
  MAX_USER_NAME: 60,
  MAX_EMAIL: 254,
  PASSWORD_MIN: 8,
  PASSWORD_MAX: 128,
  MAX_WEEKS_PER_SAVE: 20,
  // The per-day section (notes, time log, work sessions).
  MAX_DAY_NOTES: 5000,
  MAX_LOG_ROWS: 30,
  MAX_LOG_TEXT: 300,
  MAX_SESSIONS: 40,
  MAX_SESSION_MIN: 240,
  // The time log's daily goal, in minutes (the setting defaults to five hours).
  MAX_DAY_GOAL: 1440,
  DEFAULT_DAY_GOAL: 300,
  MAX_IMPORT_WEEKS: 2000,
  // Admin dashboard.
  ADMIN_PAGE_SIZE: 20,
  ADMIN_MAX_PAGE_SIZE: 50,
  ADMIN_MAX_QUERY: 100,
  ADMIN_AUDIT_PAGE_SIZE: 30,
  ADMIN_MAX_PAGE: 10000,
  ADMIN_TEMP_PASSWORD_LENGTH: 12,
  // A normal save is ~1KB. Only restoring a backup needs more room.
  BODY_LIMIT: '100kb',
  IMPORT_BODY_LIMIT: '4mb',
};
