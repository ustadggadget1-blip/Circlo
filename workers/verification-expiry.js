const EXPIRING_WINDOW_DAYS = 3;

export default {
  async scheduled(_controller, env) {
    const expiring = `verified = 1
      AND verified_until IS NOT NULL
      AND datetime(verified_until) > CURRENT_TIMESTAMP
      AND datetime(verified_until) <= datetime('now', '+${EXPIRING_WINDOW_DAYS} days')`;
    const expired = `verified = 1
      AND verified_until IS NOT NULL
      AND datetime(verified_until) <= CURRENT_TIMESTAMP`;

    await env.DB.batch([
      env.DB.prepare(`INSERT OR IGNORE INTO verification_notice_log
        (user_id, event_type, verified_until)
        SELECT id, 'verification_expiring', verified_until
        FROM users WHERE ${expiring}`),
      env.DB.prepare(`INSERT OR IGNORE INTO notifications
        (id, user_id, actor_id, type, entity_type, entity_id, payload_json)
        SELECT
          'verification_expiring:' || u.id || ':' || u.verified_until,
          u.id, NULL, 'verification_expiring', 'user', u.id,
          json_object(
            'message',
            CASE
              WHEN CAST(julianday(date(u.verified_until)) - julianday(date('now')) AS INTEGER) <= 0
                THEN 'Your verification badge expires today. Renew it to keep your badge.'
              WHEN CAST(julianday(date(u.verified_until)) - julianday(date('now')) AS INTEGER) = 1
                THEN 'Your verification badge expires in 1 day. Renew it to keep your badge.'
              ELSE 'Your verification badge expires in ' ||
                CAST(julianday(date(u.verified_until)) - julianday(date('now')) AS INTEGER) ||
                ' days. Renew it to keep your badge.'
            END,
            'verifiedUntil', u.verified_until
          )
        FROM users u
        WHERE ${expiring}
          AND NOT EXISTS (
            SELECT 1 FROM notifications n
            WHERE n.user_id = u.id
              AND n.type = 'verification_expiring'
              AND json_extract(n.payload_json, '$.verifiedUntil') = u.verified_until
          )`),
      env.DB.prepare(`INSERT OR IGNORE INTO verification_notice_log
        (user_id, event_type, verified_until)
        SELECT id, 'verification_expired', verified_until
        FROM users WHERE ${expired}`),
      env.DB.prepare(`INSERT OR IGNORE INTO notifications
        (id, user_id, actor_id, type, entity_type, entity_id, payload_json)
        SELECT
          'verification_expired:' || u.id || ':' || u.verified_until,
          u.id, NULL, 'verification_expired', 'user', u.id,
          json_object(
            'message', 'Your verification badge has expired. Renew your plan to restore it.',
            'verifiedUntil', u.verified_until
          )
        FROM users u
        WHERE ${expired}
          AND NOT EXISTS (
            SELECT 1 FROM notifications n
            WHERE n.user_id = u.id
              AND n.type = 'verification_expired'
              AND json_extract(n.payload_json, '$.verifiedUntil') = u.verified_until
          )`),
      env.DB.prepare(`UPDATE users
        SET verified = 0, updated_at = CURRENT_TIMESTAMP
        WHERE ${expired}`)
    ]);
  },

  async fetch() {
    return new Response("Not found", { status: 404 });
  }
};
