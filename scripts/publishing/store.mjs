import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { EditorialStore } from './local-store.mjs';

export { EditorialStore };

export const hash = (value) => createHash('sha256').update(value).digest('hex');

/** Where the runner keeps its database, lock and logs. Gitignored. */
export const editorialHome = (env = process.env) => env.EDITORIAL_HOME || join(process.cwd(), '.editorial');

export function openStore(env = process.env) {
  const budget = Number(env.DAILY_BUDGET_MICROS ?? 2_000_000);
  return new EditorialStore(join(editorialHome(env), 'editorial.db'), { dailyBudgetMicros: budget });
}

// Function forms used by the model, illustration and source clients, which take the store as `db`.
export const reserveModel = (db, model, micros, day) => db.reserveModel(model, micros, day);
export const settleModel = (db, id, micros, providerId, usage) => db.settleModel(id, micros, providerId, usage);
export const reserveSearch = (db, provider, day) => db.reserveSearch(provider, day);
export const saveSource = (db, source, event) => db.saveSource(source, event);
