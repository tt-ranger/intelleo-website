import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {
  MIN_SPACING_MS,
  POSES,
  characterPrompt,
  chooseMascot,
  loadBands,
  loadBible,
  mascotClient,
  mascotDay,
} from '../publishing/mascot.mjs';

// Real artists who must never appear as a "band" (including those once proposed for the shirts).
const REAL_ARTISTS = [
  'jimi hendrix',
  'simon & garfunkel',
  'simon and garfunkel',
  'allman brothers',
  'aziza mustafa zadeh',
  't-bone walker',
  'ac/dc',
  'u2',
  'miles davis',
  'john coltrane',
  'stevie ray vaughan',
  'b.b. king',
  'bb king',
  'muddy waters',
  'led zeppelin',
  'pink floyd',
  'steely dan',
  'bill evans',
  'thelonious monk',
  'nina simone',
  'ella fitzgerald',
  'fleetwood mac',
  'dire straits',
  'herbie hancock',
  'dave brubeck',
  'santana',
  'cream',
  'the beatles',
  'beatles',
  'rolling stones',
  'the who',
  'queen',
  'nirvana',
  'radiohead',
  'metallica',
  'black sabbath',
  'deep purple',
  'the doors',
  'grateful dead',
  'eagles',
  'aerosmith',
  'van halen',
  'guns n',
  'pearl jam',
  'soundgarden',
  'red hot chili peppers',
  'foo fighters',
  'the clash',
  'ramones',
  'sex pistols',
  'talking heads',
  'the cure',
  'joy division',
  'new order',
  'depeche mode',
  'the smiths',
  'oasis',
  'blur',
  'coldplay',
  'muse',
  'arctic monkeys',
  'the strokes',
  'white stripes',
  'black keys',
  'tame impala',
  'daft punk',
  'kraftwerk',
  'bob dylan',
  'bob marley',
  'david bowie',
  'prince',
  'michael jackson',
  'stevie wonder',
  'marvin gaye',
  'aretha franklin',
  'ray charles',
  'james brown',
  'louis armstrong',
  'duke ellington',
  'charlie parker',
  'count basie',
  'billie holiday',
  'chet baker',
  'sonny rollins',
  'robert johnson',
  'john lee hooker',
  'howlin wolf',
  'eric clapton',
  'jeff beck',
  'jimmy page',
  'carlos santana',
  'bruce springsteen',
  'elton john',
  'billy joel',
  'tom petty',
  'neil young',
  'joni mitchell',
  'leonard cohen',
  'janis joplin',
  'creedence',
  'the band',
  'zz top',
  'lynyrd skynyrd',
  'the police',
  'sting',
  'genesis',
  'yes',
  'rush',
  'king crimson',
  'jethro tull',
  'the kinks',
  'the byrds',
  'the velvet underground',
  'velvet underground',
  'iggy pop',
  'patti smith',
  'blondie',
  'abba',
  'bee gees',
];

test('every shirt band is invented, unique and wordless on the shirt', () => {
  const bands = loadBands();
  assert.ok(bands.length >= 60, `${bands.length} bands; at least 60 are needed for rotation`);
  assert.equal(new Set(bands.map(({ id }) => id)).size, bands.length);
  for (const band of bands) {
    assert.ok(band.id && band.name && band.genre && band.shirtVisual, `${band.id} is missing a field`);
    const name = band.name.toLowerCase();
    // Whole-name matches only, so "The Cache Misses" is not flagged for containing "the".
    const clash = REAL_ARTISTS.find(
      (artist) => name === artist || name === `the ${artist}` || (name.includes(artist) && artist.length > 6),
    );
    assert.equal(clash, undefined, `${band.name} resembles the real artist "${clash}"`);
    assert.doesNotMatch(
      band.shirtVisual,
      /\b(text|word|letter|logo|name|title|lyric)s?\b/i,
      `${band.id}'s graphic must be wordless`,
    );
  }
});

test('the mascot appears on every other day by default, and never when disabled', () => {
  const days = Array.from({ length: 30 }, (_, n) => mascotDay(n * 86_400_000));
  assert.equal(days.filter(Boolean).length, 15);
  assert.equal(Array.from({ length: 30 }, (_, n) => mascotDay(n * 86_400_000, 3)).filter(Boolean).length, 10);
  assert.equal(mascotDay(0, 0), false);
});

test('poses skip the last four mascot headers and bands the last thirty', () => {
  const bands = loadBands();
  const at = (pose, shirtBand, day) => ({
    data: { mascot: { pose, shirtBand }, publishDate: `2026-11-${String(day).padStart(2, '0')}` },
  });
  const corpus = POSES.slice(0, 5).map(({ id }, index) => at(id, bands[index].id, index + 1));
  for (let offset = 0; offset < 40; offset++) {
    const { pose, band } = chooseMascot(corpus, Date.parse('2026-12-01T09:00:00Z') + offset * 86_400_000, bands);
    // The four newest headers used poses 2–5 (indexes 1–4); pose 1 is older and may return.
    assert.ok(!POSES.slice(1, 5).some(({ id }) => id === pose.id), `${pose.id} was used recently`);
    assert.ok(!bands.slice(0, 5).some(({ id }) => id === band.id), `${band.id} was used recently`);
  }
});

test('the prompt replaces the shirt graphic, keeps the anchors and carries corrections', () => {
  const bible = loadBible();
  const prompt = characterPrompt(
    bible,
    { pose: POSES[0], band: { shirtVisual: 'a heron in neon tubes' } },
    'Streams converging.',
    ['exactly one pencil, behind his ear'],
  );
  assert.match(prompt, /round thin copper-wire eyeglasses/);
  assert.match(prompt, /Replace the t-shirt graphic with a heron in neon tubes/);
  assert.match(prompt, /umpire chair/);
  assert.match(prompt, /Fix these problems from the previous attempt: exactly one pencil/);
  assert.doesNotMatch(prompt, /a graphic t-shirt under the workshirt/);
});

const png = () =>
  sharp({ create: { width: 1344, height: 768, channels: 3, background: '#223344' } })
    .png()
    .toBuffer();
const good = {
  hasLion: true,
  hasSpectacles: true,
  onePencil: true,
  shirtHasNoText: true,
  noStrayText: true,
  matchesTopic: true,
  consistencyScore: 5,
};

test('no mascot client without the gateway URL and image key', () => {
  assert.equal(mascotClient(null, null, { env: {}, references: {} }), null);
  assert.equal(
    mascotClient(null, null, {
      env: { LITELLM_URL: 'https://gateway.example.com', LITELLM_KEY: 'text-key' },
      references: {},
    }),
    null,
  );
});

test('with real references: pass after a corrected retry, settle the reported cost, pace requests', async () => {
  const image = await png();
  const ok = () =>
    new Response(JSON.stringify({ data: [{ b64_json: image.toString('base64') }] }), {
      headers: { 'x-litellm-response-cost': '0.011' },
    });
  const requests = [];
  const settled = [];
  const sleeps = [];
  let now = 1_000_000;
  const checks = [{ ...good, onePencil: false, consistencyScore: 3 }, good];
  const responses = [ok, ok];
  const draw = mascotClient(null, async () => checks.shift(), {
    env: { LITELLM_URL: 'https://gateway.example.com/v1', GPT_IMAGE_API_KEY: 'image-key', LITELLM_KEY: 'text-key' },
    log: () => {},
    reserve: async () => 'r',
    settle: async (_db, _id, micros) => settled.push(micros),
    clock: () => now,
    sleep: async (ms) => {
      sleeps.push(ms);
      now += ms;
    },
    references: { portrait: image, fullbody: image },
    fetchImpl: async (url, options) => {
      requests.push({
        url,
        auth: options.headers.authorization,
        form: Object.fromEntries([...options.body.entries()].filter(([key]) => key !== 'image')),
      });
      return responses.shift()();
    },
  });
  const result = await draw({
    concept: 'Streams of light converging.',
    pose: POSES[1],
    band: { id: 'x', shirtVisual: 'a lantern' },
  });
  assert.equal(result.model, 'MAI-Image-2.7-Flash');
  const meta = await sharp(result.image).metadata();
  assert.deepEqual([meta.format, meta.width, meta.height], ['webp', 1200, 630]);
  assert.equal(requests.length, 2);
  assert.equal(requests[0].url, 'https://gateway.example.com/v1/images/edits');
  assert.equal(requests[0].auth, 'Bearer image-key');
  assert.deepEqual(
    [requests[0].form.width, requests[0].form.height, requests[0].form.model],
    ['1344', '768', 'MAI-Image-2.7-Flash'],
  );
  assert.match(
    requests[1].form.prompt,
    /exactly one pencil, behind his ear; match the reference character more closely/,
  );
  assert.deepEqual(settled, [11000, 11000]);
  assert.deepEqual(sleeps, [MIN_SPACING_MS]);
});

test('three rejected attempts, a provider error or no budget give no mascot image', async () => {
  const image = await png();
  const ok = () => new Response(JSON.stringify({ data: [{ b64_json: image.toString('base64') }] }));
  const base = {
    env: { LITELLM_URL: 'https://gateway.example.com', GPT_IMAGE_API_KEY: 'k' },
    log: () => {},
    settle: async () => {},
    sleep: async () => {},
    references: { portrait: image, fullbody: image },
  };
  const checks = [
    { ...good, noStrayText: false },
    { ...good, noStrayText: false },
    { ...good, noStrayText: false },
  ];
  const rejected = mascotClient(null, async () => checks.shift(), {
    ...base,
    reserve: async () => 'r',
    fetchImpl: async () => ok(),
  });
  assert.equal(
    await rejected({ concept: 'Streams of light converging.', pose: POSES[0], band: { shirtVisual: 'a lantern' } }),
    null,
  );
  assert.equal(checks.length, 0);

  const failing = mascotClient(null, async () => assert.fail('nothing to inspect'), {
    ...base,
    reserve: async () => 'r',
    fetchImpl: async () => Response.json({ error: 'down' }, { status: 500 }),
  });
  assert.equal(
    await failing({ concept: 'Streams of light converging.', pose: POSES[0], band: { shirtVisual: 'a lantern' } }),
    null,
  );

  const broke = mascotClient(null, async () => assert.fail('no budget, no check'), {
    ...base,
    reserve: async () => null,
    fetchImpl: async () => assert.fail('no budget, no request'),
  });
  assert.equal(
    await broke({ concept: 'Streams of light converging.', pose: POSES[0], band: { shirtVisual: 'a lantern' } }),
    null,
  );
});
