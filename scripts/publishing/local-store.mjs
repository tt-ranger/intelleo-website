import { DatabaseSync } from 'node:sqlite';
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { editorialDay } from '../lib/articles.mjs';

const SEARCH_PROVIDERS = new Set(['bing', 'you']);
const SEARCH_CAP = 12;
const DAY = 86_400_000;
const iso = (value) => new Date(value).toISOString();
const ago = (days, now = Date.now()) => iso(now - days * DAY);
const isoOrNull = (value) => (value && Number.isFinite(new Date(value).valueOf()) ? iso(value) : null);

const SCHEMA = `
create table if not exists events (
  id text primary key, title text not null, keywords text not null, event_at text,
  first_seen text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')));
create table if not exists sources (
  url text primary key, event_id text references events(id), title text not null, publisher text not null,
  published_at text, source_type text not null, content_hash text not null, excerpts text not null,
  fetched_at text not null);
create index if not exists sources_event_idx on sources(event_id, published_at);
create index if not exists sources_fetch_idx on sources(fetched_at);
create table if not exists assessments (
  url text not null, content_hash text not null, rubric text not null, verdict text not null,
  assessed_at text not null, primary key (url, content_hash, rubric));
create table if not exists budgets (editorial_day text primary key, model_micros integer not null default 0);
create table if not exists model_calls (
  id text primary key, editorial_day text not null, model text not null, reserved_micros integer not null,
  charged_micros integer, provider_id text, started_at text not null);
create table if not exists search_calls (
  editorial_day text not null, provider text not null, used integer not null, primary key (editorial_day, provider));
create table if not exists runs (
  id integer primary key autoincrement, editorial_day text not null, kind text not null, status text not null,
  slug text, branch text, pr integer, draft text, reason text, cost_micros integer,
  started_at text not null, updated_at text not null);
create index if not exists runs_day_idx on runs(editorial_day, kind, status);
create table if not exists curated_briefs (
  id integer primary key autoincrement, created_at text not null, updated_at text not null,
  status text not null, lead_url text not null, source_urls text not null, notes text not null default '',
  format text, run_id integer, reason text);
create table if not exists feed_cache (
  url text primary key, etag text, last_modified text, body text not null, fetched_at text not null);
create table if not exists edit_autosaves (
  key text primary key, base_hash text not null, state text not null, hero text, saved_at text not null);
create table if not exists attempt_briefs (hash text primary key, brief text not null, saved_at text not null);
create table if not exists attempts (
  id integer primary key autoincrement, run_id integer not null, brief_hash text not null, attempt integer not null,
  stage text not null, passed integer not null, feedback text not null, draft text, visuals text, checks text,
  context text not null, started_at text not null, finished_at text not null);
create index if not exists attempts_run_idx on attempts(run_id, id);
create table if not exists article_issues (
  slug text primary key, run_id integer, issues text not null, open text not null, recorded_at text not null);
`;

const sourceRow = (row) =>
  row && {
    ...row,
    excerpts: JSON.parse(row.excerpts),
    passages: row.passages ? JSON.parse(row.passages) : [],
    signals: row.signals ? JSON.parse(row.signals) : {},
    paper: row.paper ? JSON.parse(row.paper) : null,
    ...(row.verdict !== undefined && { verdict: JSON.parse(row.verdict) }),
  };
const runRow = (row) =>
  row && {
    ...row,
    draft: row.draft ? JSON.parse(row.draft) : null,
    blockers: row.blockers ? JSON.parse(row.blockers) : [],
  };
// Columns added after the first release; `migrate` adds any an older database lacks.
const RUN_COLUMNS = { publish_at: 'text', edited_by: 'text', edit_note: 'text', blockers: 'text', origin: 'text' };
// Story clustering (scripts/publishing/stories.mjs): an event's one-line summary, and whether a source covers its
// story or only mentions it (round-ups, release lists).
// origin: where intake found a source (feed:<publisher>, adapter:<name>, search:<provider>, research, editor); only
// feed and adapter items can be a day's hero (research.mjs). signals: popularity the source reports (HN points, HF upvotes).
// paper: an arXiv paper's { id, version, license } (arxiv.mjs), for citing the version and quoting within its licence.
// model_calls: the call's name and token counts, so retries and reservations can be sized from real usage.
const EXTRA_COLUMNS = {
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
// Our own data sources: the only places a hero may come from.
export const OWN_ORIGIN = /^(feed|adapter):/;
// A day's article slot is taken by any of these. Failed, skipped and nixed runs leave it free.
const HOLDS_DAY = "('pending', 'paused', 'opened', 'published')";

/**
 * The editorial workstation's private ledger. Everything here can be rebuilt:
 * sources are re-fetched, budgets restart daily, and rotation history is read
 * from published frontmatter. Losing the file costs at most one day's spend cap.
 */
export class EditorialStore {
  constructor(path = ':memory:', { dailyBudgetMicros = 2_000_000 } = {}) {
    if (!Number.isSafeInteger(dailyBudgetMicros) || dailyBudgetMicros <= 0) throw new Error('Invalid daily budget.');
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec('pragma journal_mode = wal; pragma foreign_keys = on; pragma busy_timeout = 5000;');
    this.db.exec(SCHEMA);
    this.migrate();
    this.dailyBudgetMicros = dailyBudgetMicros;
  }

  close() {
    this.db.close();
  }

  migrate() {
    const present = new Set(
      this.db
        .prepare('pragma table_info(runs)')
        .all()
        .map(({ name }) => name),
    );
    for (const [column, type] of Object.entries(RUN_COLUMNS)) {
      if (!present.has(column)) this.db.exec(`alter table runs add column ${column} ${type}`);
    }
    for (const [table, columns] of Object.entries(EXTRA_COLUMNS)) {
      const have = new Set(
        this.db
          .prepare(`pragma table_info(${table})`)
          .all()
          .map(({ name }) => name),
      );
      for (const [column, type] of Object.entries(columns)) {
        if (!have.has(column)) this.db.exec(`alter table ${table} add column ${column} ${type}`);
      }
    }
    // Full-text index over stored sources, for research on a chosen hero (historySearch in research.mjs).
    const fts = this.db.prepare("select 1 from sqlite_master where name = 'sources_fts'").get();
    if (!fts) {
      this.db.exec('create virtual table sources_fts using fts5(url unindexed, title, body)');
      this.db.exec(
        `insert into sources_fts (url, title, body) select url, title, coalesce(passages, excerpts) from sources where excerpts <> '[]'`,
      );
    }
  }

  transaction(work) {
    this.db.exec('begin immediate');
    try {
      const result = work();
      this.db.exec('commit');
      return result;
    } catch (error) {
      this.db.exec('rollback');
      throw error;
    }
  }

  // Budget ---------------------------------------------------------------

  reserveModel(model, micros, day = editorialDay()) {
    if (!Number.isSafeInteger(micros) || micros <= 0) throw new Error('Invalid model reservation.');
    return this.transaction(() => {
      this.db.prepare('insert or ignore into budgets (editorial_day) values (?)').run(day);
      const charge = this.db
        .prepare('update budgets set model_micros = model_micros + ? where editorial_day = ? and model_micros + ? <= ?')
        .run(micros, day, micros, this.dailyBudgetMicros);
      if (!charge.changes) return null;
      const id = randomUUID();
      this.db
        .prepare('insert into model_calls (id, editorial_day, model, reserved_micros, started_at) values (?,?,?,?,?)')
        .run(id, day, model, micros, iso(Date.now()));
      return id;
    });
  }

  settleModel(id, micros, providerId, { name = null, inputTokens = null, outputTokens = null } = {}) {
    if (!Number.isSafeInteger(micros) || micros < 0) throw new Error('Invalid reported model spend.');
    this.transaction(() => {
      const call = this.db.prepare('select * from model_calls where id = ? and charged_micros is null').get(id);
      if (!call) return;
      this.db
        .prepare(
          'update model_calls set charged_micros = ?, provider_id = ?, name = ?, input_tokens = ?, output_tokens = ? where id = ?',
        )
        .run(micros, providerId, name, inputTokens, outputTokens, id);
      this.db
        .prepare('update budgets set model_micros = model_micros + ? where editorial_day = ?')
        .run(micros - call.reserved_micros, call.editorial_day);
    });
  }

  spentMicros(day = editorialDay()) {
    return this.db.prepare('select model_micros from budgets where editorial_day = ?').get(day)?.model_micros ?? 0;
  }

  reserveSearch(provider, day = editorialDay()) {
    if (!SEARCH_PROVIDERS.has(provider)) throw new Error('Unsupported discovery provider.');
    const result = this.db
      .prepare(
        `
      insert into search_calls (editorial_day, provider, used) values (?, ?, 1)
      on conflict (editorial_day, provider) do update set used = used + 1 where used < ?
    `,
      )
      .run(day, provider, SEARCH_CAP);
    return result.changes > 0;
  }

  // Sources --------------------------------------------------------------

  /** `firstSeen` dates a new story (the history seed dates it by publication, so old stories never look recent). */
  saveSource(source, event, now = Date.now(), { firstSeen = now } = {}) {
    this.transaction(() => {
      this.db
        .prepare('insert or ignore into events (id, title, keywords, first_seen, summary) values (?,?,?,?,?)')
        .run(event.id, event.title, JSON.stringify(event.keywords ?? []), iso(firstSeen), event.summary ?? null);
      if (event.summary)
        this.db.prepare('update events set summary = coalesce(summary, ?) where id = ?').run(event.summary, event.id);
      this.db
        .prepare(
          `
        insert into sources (url, event_id, title, publisher, published_at, source_type, content_hash, excerpts, fetched_at, role, passages, origin, signals, paper)
        values (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
        on conflict (url) do update set event_id=excluded.event_id, title=excluded.title, publisher=excluded.publisher,
          published_at=excluded.published_at, source_type=excluded.source_type, content_hash=excluded.content_hash,
          excerpts=excluded.excerpts, fetched_at=excluded.fetched_at, role=excluded.role, passages=excluded.passages,
          origin=case when sources.origin like 'feed:%' or sources.origin like 'adapter:%' then sources.origin else coalesce(excluded.origin, sources.origin) end,
          signals=coalesce(excluded.signals, sources.signals), paper=coalesce(excluded.paper, sources.paper)
      `,
        )
        .run(
          source.url,
          event.id,
          source.title,
          source.publisher,
          isoOrNull(source.date),
          source.type,
          source.hash,
          JSON.stringify(source.excerpts),
          iso(now),
          source.role === 'mention' ? 'mention' : 'coverage',
          JSON.stringify(source.passages ?? source.excerpts),
          source.origin ?? null,
          source.signals ? JSON.stringify(source.signals) : null,
          source.paper ? JSON.stringify(source.paper) : null,
        );
      // A source our feeds found stays ours (origin) even if a search finds it later.
      this.db.prepare('delete from sources_fts where url = ?').run(source.url);
      this.db
        .prepare('insert into sources_fts (url, title, body) values (?,?,?)')
        .run(source.url, source.title, (source.passages ?? source.excerpts).join('\n'));
    });
  }

  recentEvents(now = Date.now()) {
    return this.db
      .prepare(
        'select id, title, keywords, summary from events where first_seen > ? order by first_seen desc limit 1500',
      )
      .all(ago(10, now))
      .map((row) => ({ ...row, keywords: JSON.parse(row.keywords) }));
  }

  // Conditional-request validators and the last body per feed or API URL (scripts/publishing/stories.mjs).
  getFeedCache(url) {
    const row = this.db.prepare('select etag, last_modified, body from feed_cache where url = ?').get(url);
    return row && { etag: row.etag, lastModified: row.last_modified, body: row.body };
  }

  saveFeedCache(url, { etag, lastModified, body }, now = Date.now()) {
    this.db
      .prepare(
        `insert into feed_cache (url, etag, last_modified, body, fetched_at) values (?,?,?,?,?)
      on conflict(url) do update set etag = excluded.etag, last_modified = excluded.last_modified, body = excluded.body, fetched_at = excluded.fetched_at`,
      )
      .run(url, etag ?? null, lastModified ?? null, body, iso(now));
  }

  recentlyFetched(urls, now = Date.now()) {
    const fetched = this.db.prepare('select 1 from sources where url = ? and fetched_at > ?');
    const since = iso(now - 12 * 3_600_000);
    return new Set(urls.filter((url) => fetched.get(url, since)));
  }

  /**
   * Stored sources matching a full-text query (FTS5 bm25), best first, from the last `days` days. Any word may
   * match. Used to research a hero from our own history.
   */
  searchSources(query, { limit = 12, days = 90, now = Date.now() } = {}) {
    const terms = [
      ...new Set(
        String(query)
          .toLowerCase()
          .match(/[a-z0-9][a-z0-9.+-]{2,}/g) ?? [],
      ),
    ].slice(0, 12);
    if (!terms.length) return [];
    const match = terms.map((term) => `"${term.replace(/"/g, '')}"`).join(' OR ');
    return this.db
      .prepare(
        `
      select s.*, bm25(sources_fts) as rank from sources_fts join sources s on s.url = sources_fts.url
      where sources_fts match ? and s.fetched_at > ? and s.excerpts <> '[]'
      order by rank limit ?
    `,
      )
      .all(match, ago(days, now), limit)
      .map(sourceRow);
  }

  /** Sources by URL with their assessment for `rubric` (a default verdict when unscored), for curated planning. */
  scoredByUrl(rubric, urls) {
    const get = this.db.prepare(`select s.*, a.verdict from sources s left join assessments a
      on a.url = s.url and a.content_hash = s.content_hash and a.rubric = ? where s.url = ?`);
    return urls
      .map((url) => get.get(rubric, url))
      .filter(Boolean)
      .map((row) =>
        sourceRow({
          ...row,
          verdict: row.verdict ?? JSON.stringify({ qualifies: false, scores: {}, syndicated: false }),
        }),
      );
  }

  sourceRole(url) {
    return this.db.prepare('select role from sources where url = ?').get(url)?.role ?? 'coverage';
  }

  sourceEventId(url) {
    return this.db.prepare('select event_id from sources where url = ?').get(url)?.event_id ?? null;
  }

  /** Re-types a stored source, e.g. a hero found to be the organisation's own page ('primary'). */
  setSourceType(url, type) {
    this.db.prepare('update sources set source_type = ? where url = ?').run(type, url);
  }

  setEventTime(id, eventAt) {
    this.db.prepare('update events set event_at = ? where id = ?').run(isoOrNull(eventAt), id);
  }

  /** Sources still to score, newest first. Seeded history (origin `seed:`) is never scored: it is research only. */
  unassessedSources(rubric, limit) {
    return this.db
      .prepare(
        `
      select s.* from sources s
      where s.excerpts <> '[]' and coalesce(s.origin, '') not like 'seed:%' and not exists (
        select 1 from assessments a where a.url = s.url and a.content_hash = s.content_hash and a.rubric = ?)
      order by (s.source_type = 'primary') desc, s.published_at is null, s.published_at desc, s.fetched_at desc
      limit ?
    `,
      )
      .all(rubric, limit)
      .map(sourceRow);
  }

  saveAssessment(url, contentHash, rubric, verdict, now = Date.now()) {
    this.db
      .prepare('insert or ignore into assessments (url, content_hash, rubric, verdict, assessed_at) values (?,?,?,?,?)')
      .run(url, contentHash, rubric, JSON.stringify(verdict), iso(now));
  }

  scoredSources(rubric, now = Date.now()) {
    return this.db
      .prepare(
        `
      select s.*, a.verdict from sources s
      join assessments a on a.url = s.url and a.content_hash = s.content_hash
      where a.rubric = ? and s.published_at is not null and s.excerpts <> '[]'
        and s.fetched_at > ? and s.source_type <> 'community'
      order by s.published_at desc limit 160
    `,
      )
      .all(rubric, ago(30, now))
      .map(sourceRow);
  }

  expire(now = Date.now()) {
    this.transaction(() => {
      // Text is kept 90 days so research can draw on history.
      this.db
        .prepare("update sources set excerpts = '[]', passages = null where fetched_at < ? and excerpts <> '[]'")
        .run(ago(90, now));
      this.db.prepare("delete from sources_fts where url in (select url from sources where excerpts = '[]')").run();
      this.db.prepare('delete from assessments where assessed_at < ?').run(ago(90, now));
      this.db.prepare('delete from sources where fetched_at < ?').run(ago(90, now));
      this.db
        .prepare(
          'delete from events where first_seen < ? and not exists (select 1 from sources s where s.event_id = events.id)',
        )
        .run(ago(90, now));
      this.db.prepare('delete from model_calls where started_at < ?').run(ago(90, now));
      this.db.prepare('delete from attempts where finished_at < ?').run(ago(90, now));
      this.db
        .prepare(
          'delete from attempt_briefs where not exists (select 1 from attempts a where a.brief_hash = attempt_briefs.hash)',
        )
        .run();
    });
  }

  // Attempts -------------------------------------------------------------

  /**
   * One drafting attempt of a run: the stage it reached, whether it passed, the feedback, the draft and visuals it
   * produced, the paid checks' verdicts and the context needed to re-check it later (`replay`). Briefs are stored once.
   */
  saveAttempt(
    runId,
    {
      brief,
      attempt,
      stage,
      passed,
      feedback = [],
      draft = null,
      visuals = null,
      checks = null,
      context = {},
      startedAt,
      finishedAt = Date.now(),
    },
  ) {
    const briefText = JSON.stringify(brief);
    const briefHash = createHash('sha256').update(briefText).digest('hex');
    this.transaction(() => {
      this.db
        .prepare('insert or ignore into attempt_briefs (hash, brief, saved_at) values (?, ?, ?)')
        .run(briefHash, briefText, iso(finishedAt));
      this.db
        .prepare(
          `insert into attempts (run_id, brief_hash, attempt, stage, passed, feedback, draft, visuals, checks, context, started_at, finished_at)
        values (?,?,?,?,?,?,?,?,?,?,?,?)`,
        )
        .run(
          runId,
          briefHash,
          attempt,
          stage,
          passed ? 1 : 0,
          JSON.stringify(feedback),
          draft && JSON.stringify(draft),
          visuals && JSON.stringify(visuals),
          checks && JSON.stringify(checks),
          JSON.stringify(context),
          iso(startedAt ?? finishedAt),
          iso(finishedAt),
        );
    });
  }

  /** A run's attempts in order, with their briefs and what the model calls made during each cost. */
  attemptsFor(runId) {
    return this.db
      .prepare(
        `select a.*, b.brief,
        (select coalesce(sum(coalesce(m.charged_micros, m.reserved_micros)), 0) from model_calls m
          where m.started_at >= a.started_at and m.started_at <= a.finished_at) as cost_micros
      from attempts a join attempt_briefs b on b.hash = a.brief_hash where a.run_id = ? order by a.id`,
      )
      .all(runId)
      .map((row) => ({
        ...row,
        passed: Boolean(row.passed),
        brief: JSON.parse(row.brief),
        feedback: JSON.parse(row.feedback),
        draft: row.draft ? JSON.parse(row.draft) : null,
        visuals: row.visuals ? JSON.parse(row.visuals) : null,
        checks: row.checks ? JSON.parse(row.checks) : null,
        context: JSON.parse(row.context),
      }));
  }

  // Runs -----------------------------------------------------------------

  startRun(day, kind, now = Date.now()) {
    const { lastInsertRowid } = this.db
      .prepare("insert into runs (editorial_day, kind, status, started_at, updated_at) values (?, ?, 'running', ?, ?)")
      .run(day, kind, iso(now), iso(now));
    return Number(lastInsertRowid);
  }

  updateRun(id, fields, now = Date.now()) {
    const allowed = ['status', 'slug', 'branch', 'pr', 'draft', 'reason', 'cost_micros', ...Object.keys(RUN_COLUMNS)];
    const entries = Object.entries(fields).filter(([key]) => allowed.includes(key));
    if (entries.length !== Object.keys(fields).length) throw new Error('Unknown run field.');
    const json = new Set(['draft', 'blockers']);
    const values = entries.map(([key, value]) => (json.has(key) && value ? JSON.stringify(value) : (value ?? null)));
    this.db
      .prepare(`update runs set ${entries.map(([key]) => `${key} = ?`).join(', ')}, updated_at = ? where id = ?`)
      .run(...values, iso(now), id);
  }

  getRun(id) {
    return runRow(this.db.prepare('select * from runs where id = ?').get(id));
  }

  /**
   * A day is taken once its article is drafted and waiting (pending or paused), open or live. Failed, skipped and
   * nixed runs free it, so the day can be retried.
   */
  succeededToday(day, kind) {
    return Boolean(
      this.db
        .prepare(`select 1 from runs where editorial_day = ? and kind = ? and status in ${HOLDS_DAY}`)
        .get(day, kind),
    );
  }

  /** Article runs holding a day's slot (pending, paused, opened or published). */
  dayHolders(day) {
    return this.db
      .prepare(`select * from runs where editorial_day = ? and kind = 'article' and status in ${HOLDS_DAY}`)
      .all(day)
      .map(runRow);
  }

  /** Drafts waiting in the review window (pending or paused), soonest first. */
  pendingRuns() {
    return this.db
      .prepare("select * from runs where status in ('pending', 'paused') order by publish_at, id")
      .all()
      .map(runRow);
  }

  /** Pending drafts whose publish time has come. Paused drafts never fall due. */
  dueRuns(now = Date.now()) {
    return this.db
      .prepare("select * from runs where status = 'pending' and publish_at <= ? order by publish_at, id")
      .all(iso(now))
      .map(runRow);
  }

  /**
   * Issues an article went live with ("Published with errors"): the fact-check and editorial objections it carried,
   * and the gaps the composer could not fix. Recording again replaces the list; a fixed article is cleared.
   */
  recordIssues(slug, { runId = null, issues = [], open = [] }, now = Date.now()) {
    if (!issues.length && !open.length) return this.clearIssues(slug);
    this.db
      .prepare(
        `insert into article_issues (slug, run_id, issues, open, recorded_at) values (?, ?, ?, ?, ?)
      on conflict(slug) do update set run_id = excluded.run_id, issues = excluded.issues, open = excluded.open, recorded_at = excluded.recorded_at`,
      )
      .run(slug, runId, JSON.stringify(issues), JSON.stringify(open), iso(now));
  }

  clearIssues(slug) {
    this.db.prepare('delete from article_issues where slug = ?').run(slug);
  }

  /** Open issues by article slug: Map slug -> `{ runId, issues, open, recordedAt }`. */
  openIssues() {
    return new Map(
      this.db
        .prepare('select * from article_issues')
        .all()
        .map((row) => [
          row.slug,
          {
            runId: row.run_id,
            issues: JSON.parse(row.issues),
            open: JSON.parse(row.open),
            recordedAt: row.recorded_at,
          },
        ]),
    );
  }

  /** Recent runs of any status, newest first, for the desk. */
  recentRuns(limit = 20) {
    return this.db.prepare('select * from runs order by id desc limit ?').all(limit).map(runRow);
  }

  /** Paused drafts older than `days` are given up, so a forgotten pause cannot block the schedule forever. */
  expirePaused(now = Date.now(), days = 7) {
    return this.db
      .prepare(
        "update runs set status = 'nixed', reason = 'Paused for too long.', updated_at = ? where status = 'paused' and updated_at < ?",
      )
      .run(iso(now), ago(days, now)).changes;
  }

  openRuns() {
    return this.db.prepare("select * from runs where status = 'opened' order by id").all().map(runRow);
  }

  /** The run that published an article, for its evidence (sources, claims) when the article is edited later. */
  articleRun(slug) {
    return runRow(
      this.db
        .prepare(
          "select * from runs where kind = 'article' and slug = ? and status in ('opened', 'published') order by id desc limit 1",
        )
        .get(slug),
    );
  }

  /**
   * The latest evidence (sources, claims, figure data) on file for a published article: from the run that published
   * it, or from a later desk edit that changed its sources or figures.
   */
  articleEvidence(slug) {
    const rows = this.db
      .prepare(
        `select draft from runs where slug = ? and draft is not null and (
      (kind = 'article' and status in ('opened', 'published')) or (kind = 'change' and status in ('queued', 'running', 'opened', 'applied')))
      order by id desc`,
      )
      .all(slug);
    for (const { draft } of rows) {
      const evidence = JSON.parse(draft).evidence;
      if (evidence?.brief) return evidence;
    }
    return null;
  }

  /** Changes to published articles (edit, unpublish, republish) not yet merged, oldest first. */
  activeChanges() {
    return this.db
      .prepare("select * from runs where kind = 'change' and status in ('queued', 'running', 'opened') order by id")
      .all()
      .map(runRow);
  }

  /** Recently published automated drafts, newest first, for the corrections check. */
  publishedDrafts(days = 30, now = Date.now()) {
    return this.db
      .prepare(
        `
      select * from runs where status = 'published' and draft is not null and updated_at > ? order by updated_at desc limit 6
    `,
      )
      .all(ago(days, now))
      .map(runRow);
  }

  // Editor autosaves ------------------------------------------------------

  /**
   * Work in progress from the desk editor, one per article (`draft:<id>` or `article:<slug>`): the editor's state and
   * any new header image chosen but not yet saved. `baseHash` is the article text it started from.
   */
  saveAutosave(key, { baseHash, state, hero = null }, now = Date.now()) {
    this.db
      .prepare(
        `insert into edit_autosaves (key, base_hash, state, hero, saved_at) values (?, ?, ?, ?, ?)
      on conflict(key) do update set base_hash = excluded.base_hash, state = excluded.state, hero = excluded.hero, saved_at = excluded.saved_at`,
      )
      .run(key, baseHash, JSON.stringify(state), hero ? JSON.stringify(hero) : null, iso(now));
    return iso(now);
  }

  getAutosave(key) {
    const row = this.db.prepare('select * from edit_autosaves where key = ?').get(key);
    return (
      row && {
        baseHash: row.base_hash,
        state: JSON.parse(row.state),
        hero: row.hero ? JSON.parse(row.hero) : null,
        savedAt: row.saved_at,
      }
    );
  }

  deleteAutosave(key) {
    this.db.prepare('delete from edit_autosaves where key = ?').run(key);
  }

  // Curated briefs -------------------------------------------------------

  /** Saves the editor's selection. `status` is queued (for the next 09:00 draft) or generating (drafted now). */
  addBrief({ leadUrl, sourceUrls, notes = '', format = null, status = 'queued' }, now = Date.now()) {
    const { lastInsertRowid } = this.db
      .prepare(
        'insert into curated_briefs (created_at, updated_at, status, lead_url, source_urls, notes, format) values (?,?,?,?,?,?,?)',
      )
      .run(iso(now), iso(now), status, leadUrl, JSON.stringify(sourceUrls), notes, format);
    return Number(lastInsertRowid);
  }

  getBrief(id) {
    const row = this.db.prepare('select * from curated_briefs where id = ?').get(id);
    return row && { ...row, source_urls: JSON.parse(row.source_urls) };
  }

  /** The oldest brief waiting for a scheduled draft. */
  nextQueuedBrief() {
    const row = this.db.prepare("select id from curated_briefs where status = 'queued' order by id limit 1").get();
    return row ? this.getBrief(row.id) : null;
  }

  updateBrief(id, { status, runId, reason }, now = Date.now()) {
    this.db
      .prepare(
        'update curated_briefs set status = coalesce(?, status), run_id = coalesce(?, run_id), reason = ?, updated_at = ? where id = ?',
      )
      .run(status ?? null, runId ?? null, reason ?? null, iso(now), id);
  }

  recentBriefs(limit = 10) {
    return this.db
      .prepare('select id from curated_briefs order by id desc limit ?')
      .all(limit)
      .map(({ id }) => this.getBrief(id));
  }

  /** Source rows by URL, with excerpts parsed; for scoring a single added source. */
  sourcesByUrl(urls) {
    const get = this.db.prepare('select * from sources where url = ?');
    return urls.map((url) => sourceRow(get.get(url))).filter(Boolean);
  }

  /** The URLs among `urls` already stored, however old. */
  storedUrls(urls) {
    const get = this.db.prepare('select 1 from sources where url = ?');
    return new Set(urls.filter((url) => get.get(url)));
  }

  isAssessed(url, contentHash, rubric) {
    return Boolean(
      this.db
        .prepare('select 1 from assessments where url = ? and content_hash = ? and rubric = ?')
        .get(url, contentHash, rubric),
    );
  }

  /** Marks a story the daily run could not turn into an article, so the next runs try others first. */
  failEvent(id, at = Date.now()) {
    if (id) this.db.prepare('update events set failed_at = ? where id = ?').run(new Date(at).toISOString(), id);
  }

  /** Event IDs whose story failed since `since` (ms). */
  failedEvents(since) {
    return this.db
      .prepare('select id from events where failed_at >= ?')
      .all(new Date(since).toISOString())
      .map(({ id }) => id);
  }

  /** Event IDs already drafted, published or nixed, so a retry never repeats (or revives) a story. */
  // `nixed: false` leaves out stories whose draft the editor nixed, so the editor's own brief can draft them anew.
  usedEvents({ nixed = true } = {}) {
    const statuses = ['pending', 'paused', 'opened', 'published', ...(nixed ? ['nixed'] : [])]
      .map((status) => `'${status}'`)
      .join(', ');
    return this.db
      .prepare(`select draft from runs where status in (${statuses}) and draft is not null`)
      .all()
      .map(({ draft }) => JSON.parse(draft).eventId)
      .filter(Boolean);
  }
}
