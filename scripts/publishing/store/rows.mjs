/** Row mapping: database rows to the objects the pipeline and desk use, and the date helpers they share. */

const DAY = 86_400_000;

export const iso = (value) => new Date(value).toISOString();

export const ago = (days, now = Date.now()) => iso(now - days * DAY);

export const isoOrNull = (value) => (value && Number.isFinite(new Date(value).valueOf()) ? iso(value) : null);

export const sourceRow = (row) =>
  row && {
    ...row,
    excerpts: JSON.parse(row.excerpts),
    passages: row.passages ? JSON.parse(row.passages) : [],
    signals: row.signals ? JSON.parse(row.signals) : {},
    paper: row.paper ? JSON.parse(row.paper) : null,
    ...(row.verdict !== undefined && { verdict: JSON.parse(row.verdict) }),
  };

export const runRow = (row) =>
  row && {
    ...row,
    draft: row.draft ? JSON.parse(row.draft) : null,
    blockers: row.blockers ? JSON.parse(row.blockers) : [],
  };
