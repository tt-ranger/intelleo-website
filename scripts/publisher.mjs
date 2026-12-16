#!/usr/bin/env node
import { parseArticle } from './lib/articles.mjs';
import { openStore } from './publishing/store.mjs';
import { modelClient, preflightModels } from './publishing/models.mjs';
import { reviewEditorial } from './publishing/editorial.mjs';

const [command = 'preflight', ...args] = process.argv.slice(2);
const supported = new Set(['preflight', 'review']);
let store;
try {
  if (!supported.has(command))
    throw new Error('Usage: publisher preflight | review <article.md> [...]. The daily run is npm run publish:daily.');
  if (command === 'review' && !args.length) throw new Error('Pass one or more Markdown articles to review.');
  store = openStore();
  const run = modelClient(store);
  if (command === 'preflight') {
    await preflightModels(run);
  } else {
    for (const path of args) {
      const { slug, data, body } = parseArticle(path);
      const result = await reviewEditorial(run, { ...data, body });
      console.log(JSON.stringify({ slug, ...result }, null, 2));
      if (!result.pass) process.exitCode = 1;
    }
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  store?.close();
}
