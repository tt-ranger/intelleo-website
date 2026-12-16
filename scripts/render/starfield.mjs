// Writes the page starfield for band D (public/images/home/3d/stars-*.svg): two seamless SVG tiles
// of different sizes, layered so the repeat never lines up. Seeded, so reruns give the same sky.
// Usage: node scripts/render/starfield.mjs
import { writeFileSync } from 'node:fs';

const OUT = new URL('../../public/images/home/3d/', import.meta.url);

function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Mostly white, some cool blue, a few warm: like the render's sky.
const TINTS = ['#ffffff', '#ffffff', '#ffffff', '#dfe8ff', '#cfdcff', '#ffe9d6'];

function tile({ size, count, seed, rMin, rMax, oMin, oMax, glow = 0 }) {
  const r = rng(seed);
  const stars = [];
  for (let i = 0; i < count; i++) {
    const x = r() * size, y = r() * size;
    const k = r() ** 3; // most stars small and faint
    const rad = rMin + (rMax - rMin) * k;
    const op = oMin + (oMax - oMin) * (0.35 * r() + 0.65 * k);
    const fill = TINTS[Math.floor(r() * TINTS.length)];
    const halo = glow && k > 0.55 ? `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(rad * 3.2).toFixed(2)}" fill="${fill}" opacity="${(op * 0.12).toFixed(2)}"/>` : '';
    stars.push(halo + `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${rad.toFixed(2)}" fill="${fill}" opacity="${op.toFixed(2)}"/>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${stars.join('')}</svg>\n`;
}

const layers = {
  'stars-dust': tile({ size: 613, count: 150, seed: 7, rMin: 0.45, rMax: 0.9, oMin: 0.18, oMax: 0.6 }),
  'stars-bright': tile({ size: 1013, count: 46, seed: 41, rMin: 0.7, rMax: 1.5, oMin: 0.45, oMax: 0.95, glow: 1 }),
};
for (const [name, svg] of Object.entries(layers)) {
  writeFileSync(new URL(`${name}.svg`, OUT), svg);
  console.log(name, svg.length, 'bytes');
}
