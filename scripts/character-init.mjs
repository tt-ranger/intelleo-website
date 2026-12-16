#!/usr/bin/env node
/**
 * One-time: generates Intelleo's reference images from the character bible.
 *
 *   node --env-file=.env scripts/character-init.mjs [--only=portrait|fullbody]
 *
 * Review the images in assets/character/intelleo/ and commit the ones you
 * approve. Every mascot header is an edit of these references, so the
 * character only stays consistent if they are right. Costs about $0.01 each.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';

const DIR = new URL('../assets/character/intelleo/', import.meta.url);
// The approved portrait (anchor-portrait.jpg) came from the first reference probe; rerun with --only=fullbody to
// regenerate the full-body reference alone.
const bible = JSON.parse(readFileSync(new URL('character-bible.json', DIR), 'utf8'));
const SHOTS = {
  portrait:
    'Character reference portrait, three-quarter view from the waist up, centred with space above the mane, standing relaxed with arms crossed and a confident half-smile. The t-shirt is plain heather grey.',
  fullbody:
    'Character reference, full body from head to sneakers, standing in a relaxed three-quarter view, one hand in a pocket, centred with space around him so nothing is cropped. The t-shirt is plain heather grey. The pencil sits behind his right ear, clear of the glasses. The sneakers are plain cream and teal canvas with no logos, stripes or marks.',
};

const only = process.argv.find((arg) => arg.startsWith('--only='))?.slice(7);
if (!process.env.LITELLM_URL || !process.env.GPT_IMAGE_API_KEY)
  throw new Error('LITELLM_URL and GPT_IMAGE_API_KEY are required.');
const endpoint = new URL(process.env.LITELLM_URL);
endpoint.pathname = `${endpoint.pathname.replace(/\/$/, '').replace(/\/v1$/, '')}/v1/images/generations`;

for (const [name, shot] of Object.entries(SHOTS).filter(([key]) => !only || key === only)) {
  const prompt = `${shot} ${bible.summary} ${bible.anchors.join(', ')}. ${bible.style} ${bible.forbidden}`;
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { authorization: `Bearer ${process.env.GPT_IMAGE_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      model: process.env.ILLUSTRATION_MODEL || 'MAI-Image-2.7-Flash',
      n: 1,
      size: '1344x768',
      prompt,
    }),
  });
  const body = await response.json();
  const encoded = body.data?.[0]?.b64_json;
  if (!response.ok || !encoded) throw new Error(`${name}: HTTP ${response.status}`);
  const image = await sharp(Buffer.from(encoded, 'base64')).jpeg({ quality: 90, mozjpeg: true }).toBuffer();
  writeFileSync(new URL(bible.references[name], DIR), image);
  console.log(`${name}: wrote ${bible.references[name]} ($${response.headers.get('x-litellm-response-cost') ?? '?'})`);
}
