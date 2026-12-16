/**
 * AI hero images: photorealistic, human-centred scenes of fictional people at
 * work, text-free so they decorate and never carry information that would
 * need fact-checking. Each one is inspected by a vision model before use, and
 * any failure falls back to a code-drawn title card instead of failing the
 * article.
 */
import sharp from 'sharp';
import { reserveModel, settleModel } from './store.mjs';
import { MODELS, object, boolean } from './models.mjs';

/** A LiteLLM gateway endpoint, whether LITELLM_URL ends in /v1 or not. */
export function gatewayUrl(env, path) {
  const endpoint = new URL(env.LITELLM_URL);
  endpoint.pathname = `${endpoint.pathname.replace(/\/$/, '').replace(/\/v1$/, '')}/v1/${path}`;
  return endpoint.href;
}

const PROVIDERS = {
  // Default: the LiteLLM gateway. Image models require their own key, GPT_IMAGE_API_KEY.
  litellm: {
    url: (env) => gatewayUrl(env, 'images/generations'),
    key: (env) => (env.LITELLM_URL ? env.GPT_IMAGE_API_KEY : undefined),
    model: 'MAI-Image-2.7-Flash',
    params: { size: '1344x768' },
  },
  openrouter: {
    url: () => 'https://openrouter.ai/api/v1/images',
    key: (env) => env.OPEN_ROUTER_API_KEY,
    model: 'recraft/recraft-v4.1-flash',
    params: { aspect_ratio: '16:9', usage: { include: true } },
  },
};
// Reserved before each call and settled to the reported cost. MAI-Image-2.7-Flash costs about $0.01;
// this covers the dearest models tried ($0.13).
const MAX_IMAGE_MICROS = 150000;
// Each attempt costs about a cent, so a third try is cheaper than falling back to a title card.
const ATTEMPTS = 3;
const MAX_BYTES = 300000;

const STYLE = `Photorealistic editorial photograph for a technology publication, full-bleed, filling the frame edge to
edge with no border, frame or margin. Human-centred and inviting: one to three fictional people of varied ages and
backgrounds, natural expressions and relaxed, anatomically correct hands, caught in a candid moment of work or
conversation. Shot on a full-frame camera with a 35mm lens, shallow depth of field, soft natural window light with warm
golden-hour tones, true-to-life skin texture and colour, a real modern workplace setting, documentary style, not posed
stock photography, not an illustration or 3D render. The scene:`;
// The image model tends to draw data visuals and documents for technical topics, so they are named explicitly.
const FORBIDDEN = `Absolutely no text, letters, numbers, logos, brand marks or real, recognisable people. Any screen, page,
whiteboard or sticky note is blank or shows only soft colour. No charts, graphs, bar charts, plots, dashboards, diagrams
or user interfaces.`;

export function illustrationPrompt(concept) {
  return `${STYLE} ${concept.replace(/\s+/g, ' ').trim()} ${FORBIDDEN}`;
}

const checkSchema = object({
  text: boolean,
  logos: boolean,
  people: boolean,
  malformed: boolean,
  charts: boolean,
  border: boolean,
});
// What fails a photo: no people, malformed anatomy, or a border. Text, logos and charts are reported and logged but
// allowed: background screens and signs made every photo fail, and a title card is the worse outcome.
const FAILS = { people: (value) => !value, malformed: Boolean, border: Boolean };

export async function inspectIllustration(run, image) {
  const preview = await sharp(image).resize(512).jpeg({ quality: 70 }).toBuffer();
  const verdict = await run({
    model: MODELS.luna,
    name: 'illustration_check',
    schema: checkSchema,
    maxOutput: 600,
    instructions: `Inspect the image. Report whether it contains any legible or pseudo text, letters or numbers; logos or brand
marks; at least one person (people); malformed anatomy such as extra or fused fingers, distorted faces or missing limbs
(malformed); charts, diagrams or user-interface screenshots; and a visible border or frame.`,
    data: { task: 'Check this illustration.' },
    images: [`data:image/jpeg;base64,${preview.toString('base64')}`],
  });
  const failed = Object.entries(FAILS)
    .filter(([name, fails]) => fails(verdict[name]))
    .map(([name]) => name);
  return { ...verdict, failed, pass: !failed.length };
}

/** 1200×630 WebP under the gate's size limit. */
export async function toHero(raw) {
  for (const quality of [82, 70, 58]) {
    const image = await sharp(raw)
      .resize(1200, 630, { fit: 'cover', position: 'attention' })
      .webp({ quality })
      .toBuffer();
    if (image.length <= MAX_BYTES) return image;
  }
  throw new Error('Illustration could not be encoded under the size limit.');
}

/**
 * Returns `illustrate(concept) -> { image, model } | null`, or null when
 * illustrations are disabled or unconfigured.
 */
export function illustrationClient(
  db,
  run,
  { env = process.env, fetchImpl = fetch, reserve = reserveModel, settle = settleModel, log = console.log } = {},
) {
  const name = env.ILLUSTRATION_PROVIDER || 'litellm';
  if (name === 'none') return null;
  const provider = PROVIDERS[name];
  if (!provider) throw new Error(`Unknown ILLUSTRATION_PROVIDER "${name}".`);
  const key = provider.key(env);
  if (!key) {
    log(
      JSON.stringify({
        illustration: 'disabled',
        reason: `${name === 'litellm' ? 'LITELLM_URL or GPT_IMAGE_API_KEY' : `${name} key`} is not set`,
      }),
    );
    return null;
  }
  const model = env.ILLUSTRATION_MODEL || provider.model;

  async function generate(concept) {
    const reservation = await reserve(db, model, MAX_IMAGE_MICROS);
    if (!reservation) return null;
    let cost = MAX_IMAGE_MICROS;
    try {
      const response = await fetchImpl(provider.url(env), {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(90000),
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify({ model, prompt: illustrationPrompt(concept), n: 1, ...provider.params }),
      });
      const body = await response.json().catch(() => ({}));
      const reported = Number(body.usage?.cost ?? response.headers.get('x-litellm-response-cost'));
      if (Number.isFinite(reported) && reported > 0) cost = Math.min(Math.ceil(reported * 1_000_000), MAX_IMAGE_MICROS);
      const encoded = body.data?.[0]?.b64_json;
      if (!response.ok || !encoded) throw new Error(`HTTP ${response.status}`);
      return Buffer.from(encoded, 'base64');
    } finally {
      // Unknown cost keeps the full reservation, so spend is never under-counted.
      await settle(db, reservation, cost, null);
    }
  }

  // The last call's rejections (check names), so the desk can say why no image came back.
  async function illustrate(concept) {
    illustrate.rejections = [];
    for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
      try {
        const raw = await generate(concept);
        if (!raw) return null;
        const image = await toHero(raw);
        const check = await inspectIllustration(run, image);
        if (check.pass) return { image, model };
        illustrate.rejections.push(...check.failed);
        log(JSON.stringify({ illustration: 'rejected', attempt, check }));
      } catch (error) {
        log(JSON.stringify({ illustration: 'failed', attempt, reason: error.message }));
      }
    }
    return null;
  }
  return illustrate;
}
