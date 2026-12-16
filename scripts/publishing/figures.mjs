/**
 * In-article figures: typed specs from the writer, validated here, drawn as
 * SVG and encoded as WebP. Figures that carry numbers or dates must quote the
 * source passage that states them, like the claim ledger.
 */
import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { clean, numbersIn, quotedSource, throwAll } from './quotes.mjs';

// "paired": two values per row (visible vs hidden, before vs after). "paper": a research paper's own figure, reused
// unchanged where its licence allows (paper-figures.mjs), read from its cached file and always credited.
export const FIGURE_KINDS = [
  'flow',
  'decision',
  'comparison',
  'timeline',
  'quadrant',
  'chart',
  'paired',
  'stat',
  'paper',
];
const SOURCED = new Set(['timeline', 'chart', 'paired', 'stat']);
export const WIDTH = 1200;

const C = {
  bg: '#0E1320',
  panel: '#121828',
  panel2: '#18203A',
  line: '#2A3552',
  text: '#E8ECF4',
  muted: '#8A93AB',
  copper: '#E0935A',
  bright: '#F2B07C',
  rule: '#46557E',
};
const FONT = 'DejaVu Sans, sans-serif';

const xml = (value) =>
  clean(value).replace(
    /[<>&"']/g,
    (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c],
  );

/** Greedy word wrap by an approximate character budget for the given pixel width. */
export function wrap(text, width, size, maxLines = 3) {
  const limit = Math.max(6, Math.floor(width / (size * 0.56)));
  const lines = [];
  let line = '';
  for (const word of clean(text).split(' ')) {
    if (line && line.length + 1 + word.length > limit) {
      lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    lines.length = maxLines;
    lines[maxLines - 1] = `${lines[maxLines - 1].replace(/\s*\S*$/, '')}…`;
  }
  return lines;
}

/** Multi-line <text> block. `anchor` is start|middle; y is the first baseline unless `center` is set. */
function textBlock(
  text,
  { x, y, width, size = 20, color = C.text, weight = 'normal', anchor = 'start', maxLines = 3, center = false },
) {
  const lines = wrap(text, width, size, maxLines);
  const lead = size * 1.28;
  const top = center ? y - ((lines.length - 1) * lead) / 2 + size * 0.35 : y;
  const spans = lines
    .map((line, i) => `<tspan x="${x}" y="${(top + i * lead).toFixed(1)}">${xml(line)}</tspan>`)
    .join('');
  return `<text font-size="${size}" fill="${color}" font-weight="${weight}" text-anchor="${anchor}">${spans}</text>`;
}

const len = (value, min, max) => clean(value).length >= min && clean(value).length <= max;

/**
 * Drops proposed figures that fail their own checks while at least one good figure remains, so one broken figure does
 * not cost a redesign. Returns `{ figures, repairs }`; when no figure passes, the proposal is returned as it is for
 * `validateFigures` to report.
 */
export function repairFigures(figures, sources, { range = FIGURE_RANGE } = {}) {
  if (!Array.isArray(figures)) return { figures, repairs: [] };
  // Figures beyond the template's maximum are dropped, last first.
  const over = figures.length > range[1] ? figures.slice(range[1]) : [];
  const trimmed = over.length ? figures.slice(0, range[1]) : figures;
  const trims = over.map(
    (figure, n) => `Dropped figure ${range[1] + n + 1} (${figure.kind}): at most ${range[1]} figures.`,
  );
  // A template that may go without figures drops any figure that fails; otherwise one must stay.
  if (trimmed.length < Math.max(2, range[0] + 1)) {
    if (range[0] > 0 || !trimmed.length) return { figures: trimmed, repairs: trims };
  }
  figures = trimmed;
  const repairs = [];
  const good = figures.filter((figure, index) => {
    try {
      validateFigures([figure], sources);
      return true;
    } catch (error) {
      repairs.push(`Dropped figure ${index + 1} (${figure.kind}): ${error.message}`);
      return false;
    }
  });
  if (good.length < range[0]) return { figures, repairs: trims };
  return { figures: good, repairs: [...trims, ...repairs] };
}

/** How many figures an article carries when its template does not say: one to three. */
export const FIGURE_RANGE = Object.freeze([1, 3]);

const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four'];

// A comparison cell that states a quantity: it starts with a number ("37%", "~1.2 s", "$4", "3x").
const numericCell = (cell) => /^\s*[~≈<>]?\s*[$€£]?\s*-?\d/.test(cell);
const unitOf = (cell) =>
  clean(cell)
    .replace(/[\d.,~≈<>\s-]/g, '')
    .toLowerCase();

/**
 * Problems with a comparison table's meaning and support: a column must not mix quantities with words, nor quantities
 * in different units, and a row that states a quantity needs a source ID and an exact quote containing its numbers.
 */
export function comparisonProblems(figure, sources) {
  const problems = [];
  const { columns = [], items = [] } = figure;
  columns.forEach((column, at) => {
    const cells = items.map(({ cells = [] }) => clean(cells[at] ?? '')).filter(Boolean);
    const numeric = cells.filter(numericCell);
    if (numeric.length && numeric.length < cells.length)
      problems.push(`column "${column}" mixes numbers and words; keep one kind of value per column.`);
    else if (new Set(numeric.map(unitOf)).size > 1)
      problems.push(`column "${column}" mixes units; use one unit per column.`);
  });
  for (const item of items) {
    const numbers = (item.cells ?? []).filter(numericCell).flatMap((cell) => numbersIn(cell));
    if (!numbers.length) continue;
    if (!quotedSource(item, sources) || !numbers.every((value) => numbersIn(clean(item.excerpt)).includes(value)))
      problems.push(
        `row "${clean(item.label)}" states numbers: give its source ID and an exact quote containing them.`,
      );
  }
  return problems;
}

export function validateFigures(figures, sources, { range = FIGURE_RANGE } = {}) {
  const [min, max] = range;
  if (!Array.isArray(figures) || figures.length < min || figures.length > max) {
    throw new Error(`Supply ${NUMBER_WORDS[min] ?? min} to ${NUMBER_WORDS[max] ?? max} figures.`);
  }
  const problems = [];
  const fail = (index, message) => problems.push(`Figure ${index + 1}: ${message}`);
  // Two of a paper's own figures may sit in one article; drawn figures differ in kind.
  const drawn = figures.filter(({ kind }) => kind !== 'paper');
  if (new Set(drawn.map(({ kind }) => kind)).size !== drawn.length)
    problems.push('Use a different kind for each figure.');
  figures.forEach((figure, index) => {
    const { kind, items = [], columns = [], axes = {} } = figure;
    if (!FIGURE_KINDS.includes(kind)) fail(index, `kind must be one of ${FIGURE_KINDS.join(', ')}.`);
    if (!len(figure.title, 4, 80)) fail(index, 'title must be 4–80 characters.');
    if (!len(figure.caption, 20, 220)) fail(index, 'caption must be 20–220 characters.');
    if (!len(figure.alt, 12, 200)) fail(index, 'alt text must be 12–200 characters.');
    const count = (min, max) => {
      if (items.length < min || items.length > max)
        fail(index, `${kind} needs ${min === max ? min : `${min}–${max}`} items.`);
    };
    const labels = (min, max) =>
      items.forEach((item) => {
        if (!len(item.label, min, max)) fail(index, `${kind} item labels must be ${min}–${max} characters.`);
      });
    const details = (min, max) =>
      items.forEach((item) => {
        if (!len(item.detail, min, max)) fail(index, `${kind} item details must be ${min}–${max} characters.`);
      });
    switch (kind) {
      case 'flow':
        count(2, 5);
        labels(3, 40);
        details(0, 90);
        break;
      case 'decision':
        count(2, 4);
        labels(6, 70);
        details(3, 70);
        break;
      case 'comparison':
        if (columns.length < 2 || columns.length > 4 || columns.some((column) => !len(column, 1, 24))) {
          fail(index, 'comparison needs 2–4 column headings of 1–24 characters.');
        }
        count(2, 6);
        labels(2, 28);
        items.forEach((item) => {
          if (item.cells?.length !== columns.length || item.cells.some((cell) => !len(cell, 1, 48))) {
            fail(index, 'each comparison row needs one 1–48 character cell per column.');
          }
        });
        comparisonProblems(figure, sources).forEach((problem) => fail(index, problem));
        break;
      case 'timeline':
        count(2, 6);
        labels(3, 20);
        details(4, 70);
        break;
      case 'quadrant':
        count(4, 4);
        labels(2, 28);
        details(0, 80);
        if (!len(axes.x, 3, 40) || !len(axes.y, 3, 40))
          fail(index, 'quadrant needs x and y axis labels of 3–40 characters.');
        break;
      case 'chart':
        count(2, 8);
        labels(3, 40);
        if (!len(figure.units, 1, 18)) fail(index, 'chart needs one common unit of 1–18 characters.');
        if (hasReference(figure)) {
          const { reference } = figure;
          if (!len(reference.label, 3, 40)) fail(index, 'a chart reference line needs a label of 3–40 characters.');
          if (
            !quotedSource(reference, sources) ||
            !Number.isFinite(reference.value) ||
            reference.value < 0 ||
            !numbersIn(clean(reference.excerpt)).includes(reference.value)
          ) {
            fail(index, 'a chart reference line needs its value quoted from a source.');
          }
        }
        break;
      case 'paired':
        count(2, 6);
        labels(3, 40);
        if (columns.length !== 2 || columns.some((column) => !len(column, 2, 24)))
          fail(index, 'paired needs two series names of 2–24 characters in columns.');
        if (!len(figure.units, 1, 18)) fail(index, 'paired needs one common unit of 1–18 characters.');
        break;
      case 'paper':
        if (!PAPER_FILE.test(figure.file ?? '') || !len(figure.credit, 20, 400))
          fail(index, "a paper's figure needs its prepared file and credit.");
        break;
      case 'stat':
        count(1, 1);
        labels(6, 80);
        details(0, 120);
        if (clean(figure.units).length > 18) fail(index, 'stat units must be at most 18 characters.');
        break;
      default:
        break;
    }
    if (SOURCED.has(kind)) {
      for (const item of items) {
        if (!quotedSource(item, sources)) {
          fail(index, 'each sourced value needs a source ID and an exact quote from that source.');
          continue;
        }
        const quote = clean(item.excerpt);
        const values = kind === 'paired' ? [item.value, item.value2] : [item.value];
        if (
          kind !== 'timeline' &&
          values.some((value) => !Number.isFinite(value) || value < 0 || !numbersIn(quote).includes(value))
        ) {
          fail(
            index,
            kind === 'paired'
              ? 'both values of a row must appear in its quoted passage.'
              : 'each value must appear in its quoted passage.',
          );
        }
      }
    }
  });
  throwAll(problems);
}

// Where paper-figures.mjs keeps prepared paper figures; nothing else is ever read as a figure.
export const PAPER_FIGURE_DIR = '.editorial/paper-figures';
const PAPER_FILE = /^\.editorial\/paper-figures\/[A-Za-z0-9._-]+\.webp$/;

/** A chart's optional reference line (e.g. "Expert solution: 60"); an empty label means none. */
const hasReference = (figure) => Boolean(clean(figure.reference?.label));

const formatValue = (value) => (Number.isInteger(value) ? value.toLocaleString('en-US') : String(value));
/** "45 minutes", but "10%" and "3×": symbol units attach without a space. */
export const withUnits = (value, units) => {
  const unit = clean(units);
  return `${formatValue(value)}${unit && /^[^a-z0-9]{1,2}$/i.test(unit) ? unit : unit ? ` ${unit}` : ''}`;
};

function frame(title, height, body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${height}" viewBox="0 0 ${WIDTH} ${height}">
  <rect width="${WIDTH}" height="${height}" rx="18" fill="${C.bg}"/>
  <g font-family="${FONT}">
    <rect x="64" y="52" width="40" height="4" rx="2" fill="${C.copper}"/>
    ${textBlock(title, { x: 64, y: 98, width: WIDTH - 128, size: 30, weight: 'bold', maxLines: 2 })}
    ${body}
  </g></svg>`;
}

function arrow(x1, y1, x2, y2) {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const head = (sign) =>
    `${(x2 - 12 * Math.cos(angle + sign * 0.45)).toFixed(1)},${(y2 - 12 * Math.sin(angle + sign * 0.45)).toFixed(1)}`;
  return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${C.copper}" stroke-width="3"/>
    <polygon points="${x2},${y2} ${head(1)} ${head(-1)}" fill="${C.copper}"/>`;
}

const RENDER = {
  flow({ title, items }) {
    const n = items.length;
    const gap = 44;
    const width = (WIDTH - 128 - gap * (n - 1)) / n;
    const top = 170;
    const height = 250;
    const cells = items.map((item, i) => {
      const x = 64 + i * (width + gap);
      return `${i ? arrow(x - gap + 6, top + height / 2, x - 6, top + height / 2) : ''}
        <rect x="${x}" y="${top}" width="${width}" height="${height}" rx="14" fill="${C.panel}" stroke="${C.line}"/>
        <text x="${x + 22}" y="${top + 40}" font-size="16" fill="${C.copper}" font-weight="bold">${String(i + 1).padStart(2, '0')}</text>
        ${textBlock(item.label, { x: x + 22, y: top + 80, width: width - 44, size: n > 3 ? 19 : 22, weight: 'bold', maxLines: 3 })}
        ${textBlock(item.detail, { x: x + 22, y: top + 170, width: width - 44, size: n > 3 ? 15 : 17, color: C.muted, maxLines: 4 })}`;
    });
    return frame(title, 480, cells.join(''));
  },

  decision({ title, items }) {
    const row = 104;
    const top = 160;
    const rows = items.map((item, i) => {
      const y = top + i * row;
      return `<rect x="64" y="${y}" width="560" height="${row - 22}" rx="12" fill="${C.panel}" stroke="${C.line}"/>
        <text x="88" y="${y + 33}" font-size="14" fill="${C.copper}" font-weight="bold">IF</text>
        ${textBlock(item.label, { x: 120, y: y + (row - 22) / 2, width: 480, size: 19, center: true, maxLines: 2 })}
        ${arrow(636, y + (row - 22) / 2, 690, y + (row - 22) / 2)}
        <rect x="700" y="${y}" width="436" height="${row - 22}" rx="12" fill="${C.panel2}" stroke="${C.copper}"/>
        ${textBlock(item.detail, { x: 724, y: y + (row - 22) / 2, width: 390, size: 19, weight: 'bold', center: true, maxLines: 2 })}`;
    });
    return frame(title, top + items.length * row + 40, rows.join(''));
  },

  comparison({ title, columns, items }) {
    const labelWidth = 250;
    const colWidth = (WIDTH - 128 - labelWidth) / columns.length;
    const top = 160;
    const head = 60;
    const row = 82;
    const header = columns.map((column, c) => {
      const x = 64 + labelWidth + c * colWidth;
      return `<rect x="${x + 4}" y="${top}" width="${colWidth - 8}" height="${head - 8}" rx="10" fill="${C.panel2}"/>
        ${textBlock(column, { x: x + colWidth / 2, y: top + (head - 8) / 2, width: colWidth - 24, size: 18, weight: 'bold', color: C.bright, anchor: 'middle', center: true, maxLines: 1 })}`;
    });
    const rows = items.map((item, r) => {
      const y = top + head + r * row;
      const cells = item.cells.map((cell, c) => {
        const x = 64 + labelWidth + c * colWidth;
        return textBlock(cell, {
          x: x + colWidth / 2,
          y: y + row / 2,
          width: colWidth - 28,
          size: 16,
          anchor: 'middle',
          center: true,
          maxLines: 2,
        });
      });
      return `<rect x="64" y="${y}" width="${WIDTH - 128}" height="${row}" fill="${r % 2 ? C.bg : C.panel2}" fill-opacity="${r % 2 ? 1 : 0.7}"/>
        ${textBlock(item.label, { x: 84, y: y + row / 2, width: labelWidth - 30, size: 17, weight: 'bold', center: true, maxLines: 2 })}
        ${cells.join('')}`;
    });
    // Rules between rows and between columns, so each cell reads as its own.
    const body = top + head;
    const bottom = body + items.length * row;
    const rules = [
      ...items
        .slice(1)
        .map(
          (_item, r) =>
            `<line x1="64" y1="${body + (r + 1) * row}" x2="${WIDTH - 64}" y2="${body + (r + 1) * row}" stroke="${C.rule}" stroke-width="2"/>`,
        ),
      ...columns.map(
        (_column, c) =>
          `<line x1="${64 + labelWidth + c * colWidth}" y1="${body}" x2="${64 + labelWidth + c * colWidth}" y2="${bottom}" stroke="${C.rule}" stroke-width="2"/>`,
      ),
      `<rect x="64" y="${body}" width="${WIDTH - 128}" height="${bottom - body}" fill="none" stroke="${C.rule}" stroke-width="2"/>`,
    ];
    return frame(title, bottom + 48, header.join('') + rows.join('') + rules.join(''));
  },

  timeline({ title, items }) {
    const n = items.length;
    const y = 240;
    // Inset the first and last marks by half a label so their text stays inside the frame.
    const width = Math.min((WIDTH - 128) / n - 16, 260);
    const first = 64 + width / 2;
    const step = (WIDTH - 128 - width) / Math.max(n - 1, 1);
    const marks = items.map((item, i) => {
      const x = first + i * step;
      return `<circle cx="${x}" cy="${y}" r="11" fill="${C.copper}" stroke="${C.bg}" stroke-width="4"/>
        ${textBlock(item.label, { x, y: y - 36, width, size: 18, weight: 'bold', color: C.bright, anchor: 'middle', maxLines: 1 })}
        ${textBlock(item.detail, { x, y: y + 50, width, size: 16, anchor: 'middle', maxLines: 4 })}`;
    });
    return frame(
      title,
      420,
      `<line x1="64" y1="${y}" x2="${WIDTH - 64}" y2="${y}" stroke="${C.line}" stroke-width="4"/>${marks.join('')}`,
    );
  },

  quadrant({ title, items, axes }) {
    const left = 140;
    const top = 160;
    const size = 470;
    const w = (WIDTH - left - 64) / 2;
    const cells = items.map((item, i) => {
      const x = left + (i % 2) * w;
      const y = top + (Math.floor(i / 2) * size) / 2;
      const highlight = i === 1;
      return `<rect x="${x + 6}" y="${y + 6}" width="${w - 12}" height="${size / 2 - 12}" rx="14" fill="${highlight ? C.panel2 : C.panel}" stroke="${highlight ? C.copper : C.line}"/>
        ${textBlock(item.label, { x: x + 34, y: y + 58, width: w - 68, size: 22, weight: 'bold', color: highlight ? C.bright : C.text, maxLines: 2 })}
        ${textBlock(item.detail, { x: x + 34, y: y + 120, width: w - 68, size: 17, color: C.muted, maxLines: 3 })}`;
    });
    const axisY = `<g transform="translate(96 ${top + size / 2}) rotate(-90)">${textBlock(`${axes.y} →`, { x: 0, y: 0, width: size, size: 16, color: C.muted, anchor: 'middle', maxLines: 1 })}</g>`;
    const axisX = textBlock(`${axes.x} →`, {
      x: left + w,
      y: top + size + 40,
      width: 2 * w,
      size: 16,
      color: C.muted,
      anchor: 'middle',
      maxLines: 1,
    });
    return frame(title, top + size + 70, cells.join('') + axisY + axisX);
  },

  chart(figure) {
    const { title, items, units } = figure;
    const reference = hasReference(figure) ? figure.reference : null;
    const max = Math.max(1, ...items.map(({ value }) => value), reference?.value ?? 0);
    const top = reference ? 200 : 170;
    // Up to eight bars: rows tighten past five so the figure stays within the article's height limit.
    const row = items.length > 5 ? 64 : 84;
    const bar = items.length > 5 ? 40 : 48;
    const barX = 470;
    const barW = 520;
    const bars = items.map((item, i) => {
      const y = top + i * row;
      return `${textBlock(item.label, { x: 64, y: y + bar / 2 + 2, width: 380, size: 18, center: true, maxLines: 2 })}
        <rect x="${barX}" y="${y}" width="${barW}" height="${bar}" rx="8" fill="${C.panel}"/>
        <rect x="${barX}" y="${y}" width="${Math.max(4, (barW * item.value) / max).toFixed(1)}" height="${bar}" rx="8" fill="${C.copper}"/>
        <text x="${barX + barW + 18}" y="${y + bar / 2 + 7}" font-size="19" fill="${C.text}" font-weight="bold">${xml(withUnits(item.value, units))}</text>`;
    });
    const bottom = top + items.length * row;
    const line = reference
      ? (() => {
          const x = (barX + (barW * reference.value) / max).toFixed(1);
          return `<line x1="${x}" y1="${top - 14}" x2="${x}" y2="${bottom - row + bar + 10}" stroke="${C.bright}" stroke-width="2" stroke-dasharray="7 6"/>
        <text x="${x}" y="${top - 24}" font-size="16" fill="${C.bright}" text-anchor="middle">${xml(`${clean(reference.label)}: ${withUnits(reference.value, units)}`)}</text>`;
        })()
      : '';
    return frame(title, bottom + 40, bars.join('') + line);
  },

  paired({ title, items, units, columns }) {
    const max = Math.max(1, ...items.flatMap(({ value, value2 }) => [value, value2]));
    const top = 210;
    const row = 104;
    const barX = 430;
    const barW = 560;
    const colors = [C.copper, '#7CC4B8'];
    const legend = columns
      .map(
        (name, c) => `<rect x="${64 + c * 300}" y="150" width="22" height="22" rx="4" fill="${colors[c]}"/>
      <text x="${96 + c * 300}" y="168" font-size="18" fill="${C.text}">${xml(name)}</text>`,
      )
      .join('');
    const rows = items.map((item, i) => {
      const y = top + i * row;
      const bars = [item.value, item.value2]
        .map((value, c) => {
          const by = y + c * 40;
          return `<rect x="${barX}" y="${by}" width="${Math.max(4, (barW * value) / max).toFixed(1)}" height="32" rx="6" fill="${colors[c]}"/>
          <text x="${barX + Math.max(4, (barW * value) / max) + 12}" y="${by + 23}" font-size="17" fill="${C.text}" font-weight="bold">${xml(withUnits(value, units))}</text>`;
        })
        .join('');
      return `${textBlock(item.label, { x: 64, y: y + 44, width: 340, size: 18, center: true, maxLines: 2 })}${bars}`;
    });
    return frame(title, top + items.length * row + 30, legend + rows.join(''));
  },

  stat({ title, items: [item], units }) {
    // The number leads; a word unit ("minutes") is set smaller beside it, a symbol ("%", "×") stays attached.
    const unit = clean(units);
    const word = unit && !/^[^a-z0-9]{1,2}$/i.test(unit);
    const number = word ? formatValue(item.value) : withUnits(item.value, units);
    const size = number.length > 8 ? 60 : 72;
    const base = 150 + size;
    const label = base + 52;
    return frame(
      title,
      label + 130,
      `
      <text x="64" y="${base}" font-size="${size}" font-weight="bold" fill="${C.copper}">${xml(number)}${
        word ? `<tspan dx="${Math.round(size * 0.18)}" font-size="${Math.round(size * 0.42)}">${xml(unit)}</tspan>` : ''
      }</text>
      ${textBlock(item.label, { x: 64, y: label, width: WIDTH - 128, size: 24, weight: 'bold', maxLines: 2 })}
      ${textBlock(item.detail, { x: 64, y: label + 62, width: WIDTH - 128, size: 18, color: C.muted, maxLines: 2 })}`,
    );
  },
};

export function figureSvg(figure) {
  return RENDER[figure.kind](figure);
}

/** The figure as WebP: drawn from its spec, or a paper's own figure read from the file prepared for it. */
export async function renderFigure(figure) {
  if (figure.kind === 'paper') {
    if (!PAPER_FILE.test(figure.file ?? '') || figure.file.includes('..'))
      throw new Error("A paper's figure must come from its prepared file.");
    return readFileSync(figure.file);
  }
  return sharp(Buffer.from(figureSvg(figure)))
    .webp({ quality: 88 })
    .toBuffer();
}

/**
 * Deterministic 1200×630 title card: the hero when no illustration is
 * available. Accent and pattern vary by cluster and slug so cards differ.
 */
const CLUSTER_ACCENT = { ai: '#E0935A', ml: '#7CC4B8', data: '#8FA8F2', 'software-for-ai': '#E3C26B', geo: '#C79BE8' };

export async function renderTitleCard({ title, label, cluster, seed }) {
  const accent = CLUSTER_ACCENT[cluster] ?? C.copper;
  let state = [...seed].reduce((hash, ch) => (hash * 31 + ch.charCodeAt(0)) >>> 0, 7);
  const random = () => (state = (state * 1664525 + 1013904223) >>> 0) / 2 ** 32;
  const rings = Array.from(
    { length: 5 },
    (_, i) =>
      `<circle cx="${900 + random() * 220}" cy="${100 + random() * 430}" r="${60 + i * 46 + random() * 30}" fill="none" stroke="${accent}" stroke-opacity="${(0.08 + random() * 0.18).toFixed(2)}" stroke-width="${2 + Math.floor(random() * 3)}"/>`,
  ).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
    <rect width="1200" height="630" fill="#0B0F1A"/>${rings}
    <g font-family="${FONT}">
      <rect x="80" y="96" width="48" height="5" rx="2" fill="${accent}"/>
      <text x="80" y="150" font-size="22" fill="${accent}" letter-spacing="3">${xml(label.toUpperCase())}</text>
      ${textBlock(title, { x: 80, y: 250, width: 760, size: 52, weight: 'bold', maxLines: 4 })}
      <text x="80" y="560" font-size="20" fill="${C.muted}">Intelleo Editorial</text>
    </g></svg>`;
  return sharp(Buffer.from(svg)).webp({ quality: 86 }).toBuffer();
}
