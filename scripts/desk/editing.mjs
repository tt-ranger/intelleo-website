/** Editing in the desk: queued changes to published articles, autosave, editor documents and the editor's actions. */
import { randomBytes } from 'node:crypto';
import { editorialDay, listPublished, parseArticleText } from '../lib/articles.mjs';
import { figureSrc, illustrationMeta } from '../publishing/article.mjs';
import { fromDoc, toDoc } from '../publishing/edit-doc.mjs';
import { figureSvg, validateFigures } from '../publishing/figures.mjs';
import { contentHash } from '../publishing/delivery/artifacts.mjs';
import { chooseMascot } from '../publishing/mascot.mjs';
import { EDITOR, overrideFactCheck } from '../publishing/review.mjs';
import { draftIssues, issueList, issueRecords, rejectionAdvice } from './catalog.mjs';

/** Editing published articles and pending drafts, bound to one desk's context. */
export function editingActions(ctx) {
  const { addSource, catalog, context, draftRun, heroClients, review, reviewPublished, run, startJob, state, store } =
    ctx;
  /** Queues a change to a published article and starts the launcher job that ships it. */
  function queueChange(slug, change) {
    if (store.activeChanges().some((run) => run.slug === slug)) {
      throw Object.assign(new Error('A change to this article is already on its way; wait for it to merge.'), {
        status: 409,
      });
    }
    const id = store.startRun(editorialDay(Date.now()), 'change');
    store.updateRun(id, {
      status: 'queued',
      slug,
      draft: { ...change, slug, by: EDITOR },
      ...(change.action === 'edit' && { edited_by: EDITOR }),
      ...(change.note && { edit_note: change.note }),
    });
    startJob(`change-${id}`, ['apply', String(id)]);
    return { id };
  }

  /**
   * The publishing protocol for an edit to a live article: a clean fact-check clears its recorded issues (and so its
   * "Published with errors" status); objections are recorded and the edit ships anyway, unless the editor says why
   * they do not apply. An article with no evidence on file is not re-checked, so its record stands.
   */
  // An edit that checks clean clears the article's issues; one shipped over objections (with or without the
  // editor's reason, which is kept in the edit note) records them, so they stay listed until fixed.
  function settleIssues(slug, facts) {
    if (!facts) return [];
    if (facts.pass) {
      store.clearIssues(slug);
      return [];
    }
    store.recordIssues(slug, {
      issues: facts.issues?.length ? facts.issues : facts.blockers,
      open: store.openIssues().get(slug)?.open ?? [],
    });
    return facts.blockers;
  }

  const editNote = (facts, reason) =>
    facts && !facts.pass
      ? reason.length >= 10
        ? `Published over fact-check: ${reason}`
        : `Published with errors: ${facts.blockers.length} open issues`
      : null;

  const articleActions = {
    async edit(slug, body) {
      if (typeof body.markdown !== 'string' || body.markdown.length < 200)
        throw Object.assign(new Error('Send the full article Markdown.'), { status: 400 });
      const current = catalog.markdown(slug);
      const evidence = store.articleEvidence(slug);
      const { markdown, facts } = await reviewPublished(
        run,
        { slug, current, markdown: body.markdown, evidence },
        context(),
      );
      const reason = String(body.override ?? '').trim();
      const issues = settleIssues(slug, facts);
      return {
        ...queueChange(slug, {
          action: 'edit',
          markdown,
          base: contentHash(current),
          facts,
          note: editNote(facts, reason),
        }),
        issues,
      };
    },
    unpublish(slug, body) {
      if (catalog.list().find((article) => article.slug === slug)?.data.draft)
        throw Object.assign(new Error('That article is already unpublished.'), { status: 409 });
      catalog.markdown(slug);
      return queueChange(slug, {
        action: 'unpublish',
        note:
          String(body.reason ?? '')
            .trim()
            .slice(0, 300) || null,
      });
    },
    republish(slug) {
      if (!catalog.list().find((article) => article.slug === slug)?.data.draft)
        throw Object.assign(new Error('That article is already live.'), { status: 409 });
      return queueChange(slug, { action: 'republish' });
    },
  };

  // ---- The article editor (scripts/desk-editor.mjs) ----

  const webp = (base64) => (base64 ? `data:image/webp;base64,${base64}` : null);

  /** What an editor document is made from: a draft's artifact, or a published article as it is on main. */
  function editBase(kind, ref) {
    if (kind === 'draft') {
      const found = draftRun(Number(ref));
      return { found, slug: found.slug, base: found.draft };
    }
    const markdown = catalog.markdown(ref);
    const evidence = store.articleEvidence(ref);
    const { data } = parseArticleText(markdown, `${ref}.md`);
    const figures = (evidence?.figures ?? []).map((_figure, n) => ({
      src: figureSrc(ref, n + 1),
      image: catalog.file(`public${figureSrc(ref, n + 1)}`),
    }));
    return {
      slug: ref,
      base: { markdown, evidence, image: data.hero ? catalog.file(`public${data.hero.src}`) : null, figures },
    };
  }

  const autosaveKey = (kind, ref) => `${kind}:${ref}`;

  /** The editor's autosaved work for this article, if any; a new header image in it is made usable again. */
  function autosaved(kind, ref, base) {
    const saved = store.getAutosave(autosaveKey(kind, ref));
    if (!saved) return null;
    if (saved.hero)
      state.heroCandidates.set(saved.hero.id, {
        image: saved.hero.image,
        mascot: saved.hero.mascot,
        alt: saved.hero.alt,
        credit: saved.hero.credit,
        at: Date.now(),
      });
    return {
      state: saved.state,
      savedAt: saved.savedAt,
      stale: saved.baseHash !== contentHash(base.markdown),
      hero: saved.hero && {
        id: saved.hero.id,
        preview: webp(saved.hero.image),
        alt: saved.hero.alt,
        credit: saved.hero.credit,
      },
    };
  }

  function editDoc(kind, ref) {
    const { found, slug, base } = editBase(kind, ref);
    const doc = toDoc({
      slug,
      markdown: base.markdown,
      evidence: base.evidence,
      pool: (urls) => store.sourcesByUrl(urls),
    });
    return {
      autosave: autosaved(kind, ref, base),
      kind,
      ref,
      doc,
      status: found?.status ?? 'published',
      publishAt: found?.publish_at ?? null,
      blockers:
        kind === 'draft'
          ? found?.draft?.facts && !found.draft.facts.pass
            ? found.draft.facts.blockers
            : []
          : issueList(store.openIssues().get(slug)),
      issues: kind === 'draft' ? draftIssues(found?.draft?.facts) : issueRecords(store.openIssues().get(slug)),
      images: { hero: webp(base.image), figures: (base.figures ?? []).map(({ image }) => webp(image)) },
    };
  }

  const editor = {
    async source(body) {
      if (typeof body.url !== 'string' || !/^https?:\/\//.test(body.url.trim()))
        throw Object.assign(new Error('Paste a full http(s) URL.'), { status: 400 });
      const row = await addSource({ url: body.url.trim(), primary: Boolean(body.primary) });
      return {
        source: {
          url: row.url,
          title: row.title,
          publisher: row.publisher,
          date: row.published_at,
          kind: row.source_type,
          lead: false,
          excerpts: row.excerpts,
        },
      };
    },
    figure(body) {
      const figure = body.figure;
      let problem = null;
      try {
        validateFigures([figure], body.sources ?? []);
      } catch (error) {
        problem = error.message.replace(/^Figure 1: /, '');
      }
      let svg = null;
      try {
        svg = figureSvg(figure);
      } catch {
        /* Too broken to draw; the problem says why. */
      }
      return { svg, problem };
    },
    async hero(body) {
      const instructions = String(body.instructions ?? '')
        .replace(/\s+/g, ' ')
        .trim();
      if (instructions.length < 20 || instructions.length > 400)
        throw Object.assign(new Error('Describe the image in 20–400 characters.'), { status: 400 });
      const mascot = body.style === 'intelleo';
      const client = heroClients()[mascot ? 'intelleo' : 'people'];
      if (!client)
        throw Object.assign(new Error('Image generation is not configured (LITELLM_URL and GPT_IMAGE_API_KEY).'), {
          status: 503,
        });
      let drawn;
      let rotation;
      if (mascot) {
        const { pose, band } = chooseMascot(listPublished(), Date.now());
        rotation = { pose: pose.id, shirtBand: band.id };
        drawn = await client({ concept: instructions, pose, band });
      } else {
        drawn = await client(instructions);
      }
      if (!drawn) throw Object.assign(new Error(rejectionAdvice(client.rejections ?? [])), { status: 422 });
      const id = randomBytes(9).toString('base64url');
      const now = Date.now();
      for (const [key, entry] of state.heroCandidates) if (now - entry.at > 3_600_000) state.heroCandidates.delete(key);
      const meta = illustrationMeta(instructions, drawn.model, { mascot });
      state.heroCandidates.set(id, {
        image: drawn.image.toString('base64'),
        mascot: rotation ?? null,
        ...meta,
        at: now,
      });
      return { id, preview: webp(drawn.image.toString('base64')), ...meta };
    },
    /** Keeps the editor's work in progress (no checks, no cost); "Save and check" commits it. */
    autosave(kind, ref, body) {
      const { slug, base } = editBase(kind, ref);
      if (body.state?.doc?.slug !== slug)
        throw Object.assign(new Error('Reload the editor: the document does not match this article.'), { status: 400 });
      const candidate = body.heroCandidate ? state.heroCandidates.get(body.heroCandidate) : null;
      const hero = candidate && {
        id: body.heroCandidate,
        image: candidate.image,
        mascot: candidate.mascot,
        alt: candidate.alt,
        credit: candidate.credit,
      };
      return {
        savedAt: store.saveAutosave(autosaveKey(kind, ref), {
          baseHash: contentHash(base.markdown),
          state: body.state,
          hero,
        }),
      };
    },
    discard(kind, ref) {
      store.deleteAutosave(autosaveKey(kind, ref));
      return {};
    },
    async save(kind, ref, body) {
      const { found, slug, base } = editBase(kind, ref);
      const doc = body.doc;
      if (!doc || doc.slug !== slug || !Array.isArray(doc.blocks) || !Array.isArray(doc.sources))
        throw Object.assign(new Error('Reload the editor: the document does not match this article.'), { status: 400 });
      const candidate = body.heroCandidate ? state.heroCandidates.get(body.heroCandidate) : null;
      if (body.heroCandidate && !candidate)
        throw Object.assign(new Error('That new image has expired; generate it again.'), { status: 410 });
      let out;
      try {
        out = await fromDoc(doc, base, {
          image: candidate?.image ?? base.image,
          ...(candidate && { mascot: candidate.mascot }),
        });
      } catch (error) {
        throw Object.assign(error, { status: 400 });
      }
      const reason = String(body.override ?? '').trim();
      if (kind === 'draft') {
        const artifact = {
          ...base,
          image: out.image,
          figures: out.figures,
          evidence: out.evidence ?? base.evidence,
          hero: { ...base.hero, ...out.hero },
        };
        const result = await review(run, artifact, out.markdown, context());
        let draft = result.artifact;
        if (!result.facts.pass && reason.length >= 10) draft = overrideFactCheck(draft, { reason });
        store.updateRun(found.id, {
          draft,
          edited_by: draft.editorial.reviewedBy,
          reason: null,
          ...(draft.override && { edit_note: `Published over fact-check: ${reason}` }),
        });
        if (candidate) state.heroCandidates.delete(body.heroCandidate);
        store.deleteAutosave(autosaveKey(kind, ref));
        startJob(`preview-${found.id}`, ['preview', String(found.id)]);
        return { facts: result.facts, overridden: Boolean(draft.override) };
      }
      const current = base.markdown;
      const { markdown, facts } = await reviewPublished(
        run,
        { slug, current, markdown: out.markdown, evidence: out.evidence },
        context(),
      );
      const files = [
        ...(out.image && out.image !== base.image && out.hero ? [[`public${out.hero.src}`, out.image]] : []),
        ...out.figures
          .filter(({ src, image }, n) => base.figures?.[n]?.src !== src || base.figures[n].image !== image)
          .map(({ src, image }) => [`public${src}`, image]),
        ...out.removedFigures.map((src) => [`public${src}`, null]),
      ];
      if (candidate) state.heroCandidates.delete(body.heroCandidate);
      store.deleteAutosave(autosaveKey(kind, ref));
      const issues = settleIssues(slug, facts);
      const evidence = out.evidence && { ...out.evidence, grounding: facts?.grounding ?? out.evidence.grounding ?? [] };
      return {
        ...queueChange(slug, {
          action: 'edit',
          markdown,
          base: contentHash(current),
          facts,
          note: editNote(facts, reason),
          files,
          evidence,
        }),
        issues,
      };
    },
  };
  return {
    queueChange,
    settleIssues,
    editNote,
    articleActions,
    webp,
    editBase,
    autosaveKey,
    autosaved,
    editDoc,
    editor,
  };
}
