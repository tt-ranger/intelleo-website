/** Artifacts: preview snapshots of the built site, content hashes, and the files a desk change touches. */
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { setFrontmatter } from '../review.mjs';
import { editorialHome } from '../store.mjs';

/** Keeps the built site of a draft for the desk's preview, until it is published or nixed. */
export function snapshotSite(id, home = editorialHome()) {
  const target = join(home, 'pending', String(id), 'site');
  rmSync(target, { recursive: true, force: true });
  mkdirSync(dirname(target), { recursive: true });
  cpSync('dist', target, { recursive: true });
  return target;
}

export const removeSnapshot = (id, home = editorialHome()) =>
  rmSync(join(home, 'pending', String(id)), { recursive: true, force: true });

export const contentHash = (text) => createHash('sha256').update(text).digest('hex');

/** Image files a change may write (base64) or delete (null): only this article's hero and figures. */
export function changeFiles(slug, files = []) {
  const allowed = new RegExp(`^public/images/editorial/${slug}(-figure-[1-9])?\\.webp$`);
  for (const [path] of files) if (!allowed.test(path)) throw new Error(`A change may not write ${path}.`);
  return files;
}

export const CHANGE_LABELS = { edit: 'Edit', unpublish: 'Unpublish', republish: 'Republish' };

/**
 * The new text of a published article for a desk change. An edit must start from the text the editor opened
 * (`base`), so it never overwrites a newer change on main; unpublishing sets `draft: true`, which takes the page
 * off the site but keeps the file so it can be republished.
 */
export function changedArticle(current, { action, markdown, base }) {
  if (action === 'edit') {
    if (base !== contentHash(current))
      throw new Error('The article changed on main after you opened it; reopen it in the desk and edit again.');
    return markdown;
  }
  if (action === 'unpublish') return setFrontmatter(current, 'draft', 'true');
  if (action === 'republish') return setFrontmatter(current, 'draft', null);
  throw new Error(`Unknown change ${action}.`);
}
