'use strict';

/**
 * #631 (DEC-25, ARC-06): the file types already loaded in `system_settings` lose SVG and gain
 * Markdown.
 *
 * An SVG can carry scripts, so `.svg` / `image/svg+xml` leave the allowed lists; `.md` /
 * `text/markdown` join them. The factory values in core (`services/core/src/commands/files/
 * settings.ts`) changed the same way; this migration brings the rows an installation already
 * has.
 *
 * WHAT IT TOUCHES AND WHAT IT DOES NOT:
 * - Only the two keys `file-allowed-extensions` and `file-allowed-mime-types`, and only when the
 *   row exists: without it core uses the factory values, so a row is never created.
 * - A blank list (only spaces and commas) is left untouched: core reads it as the factory
 *   values, and those already changed.
 * - Every other item of each list stays as the operator configured it: same items, same order,
 *   same spelling. The removed items are compared without case; the added ones are appended only
 *   when the list does not have them yet (so running it twice changes nothing).
 * - Files already uploaded are not touched (the requirement leaves them where they are).
 *
 * The `down` does the reverse (SVG back, Markdown out), with the same rules.
 */

const CHANGES = [
  { key: 'file-allowed-extensions', remove: ['.svg'], add: ['.md'] },
  { key: 'file-allowed-mime-types', remove: ['image/svg+xml'], add: ['text/markdown'] },
];

/** Applies one change to a comma-separated list, keeping the rest of it untouched. */
function rewrite(value, remove, add) {
  // A blank list (only spaces and commas) is not a configuration: core reads it as "use the
  // factory values". It stays as it is, so they keep applying.
  if (value.split(',').every((item) => item.trim().length === 0)) return value;
  const removeSet = new Set(remove.map((item) => item.toLowerCase()));
  const items = value
    .split(',')
    .filter((item) => !removeSet.has(item.trim().toLowerCase()));
  const present = new Set(items.map((item) => item.trim().toLowerCase()));
  for (const item of add) {
    if (!present.has(item.toLowerCase())) items.push(item);
  }
  return items.filter((item) => item.trim().length > 0).join(',');
}

function apply(queryInterface, direction) {
  return queryInterface.sequelize.transaction(async (transaction) => {
    for (const change of CHANGES) {
      const [rows] = await queryInterface.sequelize.query(
        'SELECT value FROM system_settings WHERE key = :key FOR UPDATE',
        { replacements: { key: change.key }, transaction }
      );
      if (rows.length === 0) continue;
      const [remove, add] = direction === 'up' ? [change.remove, change.add] : [change.add, change.remove];
      const next = rewrite(rows[0].value, remove, add);
      if (next === rows[0].value) continue;
      await queryInterface.sequelize.query(
        'UPDATE system_settings SET value = :value, updated_at = now() WHERE key = :key',
        { replacements: { key: change.key, value: next }, transaction }
      );
    }
  });
}

module.exports = {
  up: (queryInterface) => apply(queryInterface, 'up'),
  down: (queryInterface) => apply(queryInterface, 'down'),
  // Exported for the migration's test.
  rewrite,
};
