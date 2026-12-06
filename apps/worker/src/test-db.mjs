import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';

export function createTestDb() {
  const sql = new DatabaseSync(':memory:');
  sql.exec(readFileSync(new URL('../migrations/0001_initial.sql', import.meta.url), 'utf8'));
  sql.exec(readFileSync(new URL('../migrations/0002_active_rounds.sql', import.meta.url), 'utf8'));
  sql.exec(readFileSync(new URL('../migrations/0003_social_and_course_stats.sql', import.meta.url), 'utf8'));
  sql.exec(readFileSync(new URL('../migrations/0004_hcp_and_sharing.sql', import.meta.url), 'utf8'));
  sql.exec(readFileSync(new URL('../migrations/0005_favorite_clubs.sql', import.meta.url), 'utf8'));
  return {
    sql,
    prepare(query) {
      return {
        bind(...args) {
          return {
            query,
            args,
            async first() { return sql.prepare(query).get(...args) ?? null; },
            async all() { return { results: sql.prepare(query).all(...args) }; },
            async run() { return sql.prepare(query).run(...args); },
          };
        },
      };
    },
    async batch(statements) {
      sql.exec('BEGIN');
      try {
        const result = statements.map(({ query, args }) => ({ results: sql.prepare(query).all(...args) }));
        sql.exec('COMMIT');
        return result;
      } catch (err) {
        sql.exec('ROLLBACK');
        throw err;
      }
    },
  };
}

export function seedTestUser(db, id, name, email = `${id}@example.com`, image = null) {
  db.sql.prepare(
    'INSERT INTO user (id, name, email, image, created_at, updated_at) VALUES (?, ?, ?, ?, 1, 1)',
  ).run(id, name, email, image);
  return { id, name, email, image };
}
