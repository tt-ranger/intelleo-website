/** The editorial store's base schema. Columns added later are migrations (migrations.mjs), never edits here. */

export const SCHEMA = `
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
