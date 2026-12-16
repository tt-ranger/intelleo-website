/**
 * Intelleo the lion: the brand mascot on about every other header.
 *
 * Every mascot image is an edit of an approved reference image
 * (assets/character/intelleo/), so the character stays recognisable. A vision
 * model compares each candidate with the reference before it is used. The
 * band on his t-shirt is invented (src/data/shirt-bands.yaml) and its graphic
 * is wordless. Poses and bands rotate from published frontmatter.
 */
import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { parse } from 'yaml';
import { reserveModel, settleModel } from './store.mjs';
import { MODELS, object, boolean, integer } from './models.mjs';
import { gatewayUrl, toHero } from './illustration.mjs';

const DAY = 86_400_000;
const CHARACTER_DIR = new URL('../../assets/character/intelleo/', import.meta.url);
export const MASCOT_MODEL = 'MAI-Image-2.7-Flash';
// Edits cost about a cent; the reservation covers a dearer model if ILLUSTRATION_MODEL changes.
const MAX_EDIT_MICROS = 60000;
const ATTEMPTS = 3;
// The gateway allows 12 image requests a minute.
export const MIN_SPACING_MS = 5500;

/**
 * Seven compositions. `reference` picks the anchor that best matches the framing. A 20-image trial (2026-12-01)
 * passed 13 of 14 with these; workbench, chess, hammock and upside-down poses kept failing the likeness check, and a
 * small figure in a wide side view (dropped on 2026-12-04) failed it 6 times in 6 on 2026-12-03.
 */
export const POSES = Object.freeze([
  {
    id: 'umpire-chair-right',
    reference: 'fullbody',
    scene: 'perched high on a tall umpire chair on the right third, leaning forward to watch the scene below',
  },
  {
    id: 'cross-legged-floor',
    reference: 'fullbody',
    scene: 'sitting cross-legged on the floor on the right third, sorting the scene with his hands',
  },
  {
    id: 'corner-peek-slate',
    reference: 'portrait',
    scene: 'peeking around the right edge of a tall slate wall, one hand on its corner, eyebrows raised',
  },
  {
    id: 'mid-leap-cables',
    reference: 'fullbody',
    scene: 'mid-leap across a gap between swaying cables, arms out for balance, on the right half',
  },
  {
    id: 'tangled-ribbons',
    reference: 'fullbody',
    scene: 'patiently untangling long glowing ribbons that loop around him, standing on the right third',
  },
  {
    id: 'towering-papers',
    reference: 'fullbody',
    scene: 'standing beside a towering stack of blank paper sheets on the right, one sheet lifted to the light',
  },
  {
    id: 'rooftop-telescope',
    reference: 'fullbody',
    scene: 'on a rooftop at night on the right third, looking through a brass telescope toward the scene',
  },
]);

export function loadBands(path = new URL('../../src/data/shirt-bands.yaml', import.meta.url)) {
  const { bands } = parse(readFileSync(path, 'utf8'));
  return bands;
}

export function loadBible() {
  return JSON.parse(readFileSync(new URL('character-bible.json', CHARACTER_DIR), 'utf8'));
}

/** True on the days the mascot appears: one day in `every`, counted from the epoch, so the mix is steady. */
export const mascotDay = (now = Date.now(), every = 2) => every > 0 && Math.floor(now / DAY) % every === 0;

function recent(corpus, field, count) {
  return [...corpus]
    .filter(({ data }) => data.mascot?.[field])
    .sort((a, b) => new Date(b.data.publishDate) - new Date(a.data.publishDate))
    .slice(0, count)
    .map(({ data }) => data.mascot[field]);
}

/** The day's pose and band: no pose from the last 4 mascot headers, no band from the last 30. */
export function chooseMascot(corpus, now = Date.now(), bands = loadBands()) {
  const day = Math.floor(now / DAY);
  const usedPoses = recent(corpus, 'pose', 4);
  const usedBands = recent(corpus, 'shirtBand', 30);
  const poses = POSES.filter(({ id }) => !usedPoses.includes(id));
  const fresh = bands.filter(({ id }) => !usedBands.includes(id));
  const pool = fresh.length ? fresh : bands;
  return { pose: poses[day % poses.length], band: pool[day % pool.length] };
}

export function characterPrompt(bible, { pose, band }, concept, corrections = []) {
  return [
    `Keep this exact character: ${bible.anchors.filter((anchor) => !anchor.includes('t-shirt')).join(', ')}.`,
    `Replace the t-shirt graphic with ${band.shirtVisual}, printed only on his t-shirt and nowhere else, with no words or letters.`,
    `New wide 16:9 scene: he is ${pose.scene}. He plays the main person in this scene, and no other people appear: ${concept.replace(/\s+/g, ' ').trim()}`,
    'Any paper, card or screen in the scene is blank.',
    bible.style,
    bible.forbidden,
    ...(corrections.length ? [`Fix these problems from the previous attempt: ${corrections.join('; ')}.`] : []),
  ].join(' ');
}

const checkSchema = object({
  hasLion: boolean,
  hasSpectacles: boolean,
  onePencil: boolean,
  shirtHasNoText: boolean,
  noStrayText: boolean,
  matchesTopic: boolean,
  consistencyScore: integer,
});

const preview = async (image) =>
  `data:image/jpeg;base64,${(await sharp(image).resize(512).jpeg({ quality: 70 }).toBuffer()).toString('base64')}`;

/** Compares a candidate with the reference. Passes only if every check holds and consistency is at least 4 of 5. */
export async function inspectCharacterHero(run, reference, candidate, concept) {
  const verdict = await run({
    model: MODELS.luna,
    name: 'character_check',
    schema: checkSchema,
    maxOutput: 800,
    instructions: `The first image is the reference for Intelleo, a lion character. The second is a new illustration.
Report: hasLion (the second image shows the same lion character); hasSpectacles (round copper-wire glasses);
onePencil (exactly one pencil behind an ear, no extra pencils anywhere on him); shirtHasNoText (no letters, words, numbers or
logos on his shirt); noStrayText (no legible or pseudo text, logos or brand marks anywhere); matchesTopic (the setting
and activity broadly fit the described concept, with the lion standing in for its people: other people being absent is
expected, and his pose may differ); consistencyScore from 0 to 5 for how recognisably it is the same character (face, mane, fur,
glasses, pendant, navy workshirt, chinos).`,
    data: { concept },
    images: [await preview(reference), await preview(candidate)],
  });
  const { consistencyScore, ...checks } = verdict;
  const failed = Object.entries(checks)
    .filter(([, ok]) => !ok)
    .map(([name]) => name);
  return { ...verdict, failed, pass: !failed.length && consistencyScore >= 4 };
}

const CORRECTIONS = {
  hasLion: 'keep the same lion character as the reference',
  hasSpectacles: 'keep his round copper-wire glasses',
  onePencil: 'exactly one pencil, behind his ear',
  shirtHasNoText: 'the shirt graphic must have no words, letters or logos',
  noStrayText: 'remove all text, letters and logos from the scene',
  matchesTopic: 'make the scene clearly show the described metaphor',
};

/**
 * Returns `draw({ concept, pose, band }) -> { image, model } | null`, or null
 * when the gateway or its image key is not configured.
 */
export function mascotClient(
  db,
  run,
  {
    env = process.env,
    fetchImpl = fetch,
    reserve = reserveModel,
    settle = settleModel,
    log = console.log,
    sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    clock = Date.now,
    bible = loadBible(),
    references = Object.fromEntries(
      Object.entries(bible.references).map(([name, file]) => [name, readFileSync(new URL(file, CHARACTER_DIR))]),
    ),
  } = {},
) {
  if (!env.LITELLM_URL || !env.GPT_IMAGE_API_KEY) return null;
  const model = env.ILLUSTRATION_MODEL || MASCOT_MODEL;
  const url = gatewayUrl(env, 'images/edits');
  let lastRequest = -Infinity;

  async function edit(reference, prompt) {
    const wait = lastRequest + MIN_SPACING_MS - clock();
    if (wait > 0) await sleep(wait);
    lastRequest = clock();
    const reservation = await reserve(db, model, MAX_EDIT_MICROS);
    if (!reservation) return null;
    let cost = MAX_EDIT_MICROS;
    try {
      const form = new FormData();
      form.append('model', model);
      form.append('prompt', prompt);
      form.append('width', '1344');
      form.append('height', '768');
      // A 768px JPEG keeps the request well under the gateway's body limit.
      form.append(
        'image',
        new Blob([await sharp(reference).resize(768).jpeg({ quality: 80 }).toBuffer()], { type: 'image/jpeg' }),
        'reference.jpg',
      );
      const response = await fetchImpl(url, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(120000),
        headers: { authorization: `Bearer ${env.GPT_IMAGE_API_KEY}` },
        body: form,
      });
      const body = await response.json().catch(() => ({}));
      const reported = Number(response.headers.get('x-litellm-response-cost'));
      if (Number.isFinite(reported) && reported > 0) cost = Math.min(Math.ceil(reported * 1_000_000), MAX_EDIT_MICROS);
      const encoded = body.data?.[0]?.b64_json;
      if (!response.ok || !encoded) throw new Error(`HTTP ${response.status}`);
      return Buffer.from(encoded, 'base64');
    } finally {
      await settle(db, reservation, cost, null);
    }
  }

  // The last call's failed checks, so the desk can say why no image came back.
  async function draw({ concept, pose, band }) {
    draw.rejections = [];
    const reference = references[pose.reference] ?? references.portrait;
    let corrections = [];
    for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
      try {
        const raw = await edit(reference, characterPrompt(bible, { pose, band }, concept, corrections));
        if (!raw) return null;
        const image = await toHero(raw);
        const check = await inspectCharacterHero(run, reference, image, concept);
        if (check.pass) return { image, model };
        draw.rejections.push(...check.failed, ...(check.consistencyScore < 4 ? ['likeness'] : []));
        corrections = check.failed.map((name) => CORRECTIONS[name]);
        if (check.consistencyScore < 4) corrections.push('match the reference character more closely');
        log(JSON.stringify({ mascot: 'rejected', attempt, pose: pose.id, check }));
      } catch (error) {
        log(JSON.stringify({ mascot: 'failed', attempt, reason: error.message }));
      }
    }
    return null;
  }
  return draw;
}
