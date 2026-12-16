/** Columns added to the store after its first release, applied to existing databases when they open. */

// Columns added after the first release; `migrate` adds any an older database lacks.
export const RUN_COLUMNS = {
  publish_at: 'text',
  edited_by: 'text',
  edit_note: 'text',
  blockers: 'text',
  origin: 'text',
};

// Story clustering (scripts/publishing/stories.mjs): an event's one-line summary, and whether a source covers its
// story or only mentions it (round-ups, release lists).
// origin: where intake found a source (feed:<publisher>, adapter:<name>, search:<provider>, research, editor); only
// feed and adapter items can be a day's hero (research.mjs). signals: popularity the source reports (HN points, HF upvotes).
// paper: an arXiv paper's { id, version, license } (arxiv.mjs), for citing the version and quoting within its licence.
// model_calls: the call's name and token counts, so retries and reservations can be sized from real usage.
export const EXTRA_COLUMNS = {
  events: { summary: 'text', failed_at: 'text' },
  model_calls: { name: 'text', input_tokens: 'integer', output_tokens: 'integer' },
  sources: {
    role: "text not null default 'coverage'",
    passages: 'text',
    origin: 'text',
    signals: 'text',
    paper: 'text',
  },
};

/** Brings an opened database up to date: adds missing run and extra columns, and builds the full-text index once. */
export function migrateSchema(db) {
  const present = new Set(
    db
      .prepare('pragma table_info(runs)')
      .all()
      .map(({ name }) => name),
  );
  for (const [column, type] of Object.entries(RUN_COLUMNS)) {
    if (!present.has(column)) db.exec(`alter table runs add column ${column} ${type}`);
  }
  for (const [table, columns] of Object.entries(EXTRA_COLUMNS)) {
    const have = new Set(
      db
        .prepare(`pragma table_info(${table})`)
        .all()
        .map(({ name }) => name),
    );
    for (const [column, type] of Object.entries(columns)) {
      if (!have.has(column)) db.exec(`alter table ${table} add column ${column} ${type}`);
    }
  }
  // Full-text index over stored sources, for research on a chosen hero (historySearch in research.mjs).
  const fts = db.prepare("select 1 from sqlite_master where name = 'sources_fts'").get();
  if (!fts) {
    db.exec('create virtual table sources_fts using fts5(url unindexed, title, body)');
    db.exec(
      `insert into sources_fts (url, title, body) select url, title, coalesce(passages, excerpts) from sources where excerpts <> '[]'`,
    );
  }
}
