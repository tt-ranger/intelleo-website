/** Pull-request delivery: an artifact is committed on its own branch and opened as a PR with auto-merge. */
import { parseArticleText } from '../../lib/articles.mjs';
import { CHANGE_LABELS } from './artifacts.mjs';
import { branchName } from './checkout.mjs';

/** DailyPublisher methods that deliver an artifact as a pull request (`this` is the publisher). */
export const prMethods = {
  // Publishing -----------------------------------------------------------

  async ship(id, kind, artifact) {
    const { title } = parseArticleText(artifact.markdown, `${artifact.slug}.md`).data;
    if (this.mode.dryRun) {
      this.store.updateRun(id, { status: 'dry-run' });
      this.log(JSON.stringify({ day: this.day, [kind]: 'dry-run', slug: artifact.slug, files: this.files }));
      return { status: 'dry-run', slug: artifact.slug };
    }
    const branch = branchName(this.day, artifact.slug, kind);
    let pushed = false;
    try {
      this.git('checkout', '--quiet', '-b', branch);
      this.git('add', '--', ...this.files);
      const verb =
        kind === 'change'
          ? `content: ${artifact.action}`
          : kind === 'correction'
            ? 'content: correct'
            : 'content: publish';
      this.git('commit', '--quiet', '-m', `${verb} ${artifact.slug}`);
      this.store.updateRun(id, { branch });
      if (this.mode.noPush) {
        this.git('checkout', '--quiet', this.origin);
        this.store.updateRun(id, { status: 'committed' });
        this.log(JSON.stringify({ day: this.day, [kind]: 'committed locally', branch }));
        return { status: 'committed', slug: artifact.slug, branch };
      }
      this.git('push', '--quiet', '-u', 'origin', branch);
      pushed = true;
      const url = this.sh('gh', [
        'pr',
        'create',
        '--base',
        'main',
        '--head',
        branch,
        '--title',
        `${kind === 'change' ? CHANGE_LABELS[artifact.action] : kind === 'correction' ? 'Correction' : 'Article'}: ${title}`,
        '--body',
        kind === 'change' ? this.changeBody(artifact) : this.prBody(artifact),
      ]);
      const pr = Number(url.match(/\/pull\/(\d+)/)?.[1]);
      if (!pr) throw new Error(`Could not read the PR number from: ${url}`);
      this.store.updateRun(id, { status: 'opened', pr });
      pushed = false;
      this.sh('gh', ['pr', 'merge', String(pr), '--auto', '--squash', '--delete-branch']);
      this.log(JSON.stringify({ day: this.day, [kind]: 'opened', slug: artifact.slug, pr, url }));
    } catch (error) {
      if (pushed) {
        try {
          this.git('push', '--quiet', 'origin', '--delete', branch);
        } catch {
          /* Best effort. */
        }
      }
      this.discardChanges();
      try {
        this.git('branch', '-D', branch);
      } catch {
        /* It may not exist yet. */
      }
      if (this.store.getRun(id).status !== 'opened')
        this.store.updateRun(id, { status: 'failed', reason: error.message });
      throw error;
    }
    this.git('checkout', '--quiet', this.origin);
    this.git('branch', '-D', branch);
    return this.awaitLive(this.store.getRun(id));
  },

  prBody(artifact) {
    const brief = artifact.evidence?.brief ?? {};
    return [
      'Prepared by the Intelleo daily editorial run.',
      '',
      `- Format: ${artifact.format}${brief.template ? `, template: ${brief.template}` : ''}${brief.titleStyle ? `, title style: ${brief.titleStyle}` : ''}`,
      `- Sources: ${brief.sources?.length ?? 0}, claims checked: ${artifact.evidence?.claims?.length ?? 0}`,
      artifact.override?.automatic
        ? `- Published with errors: ${artifact.facts?.blockers?.length ?? 0} open fact-check or editorial issues, recorded in the desk to fix and republish`
        : artifact.override
          ? `- Fact-check: published over its blockers by ${artifact.override.by}: ${artifact.override.reason}`
          : `- Fact-check and editorial review: passed${artifact.editorial?.reviewedBy ? `; reviewed and edited by ${artifact.editorial.reviewedBy}` : ''}`,
      ...(artifact.correction ? [`- ${artifact.correction}`] : []),
      '',
      'Auto-merge is on: GitHub merges this once `content-quality` passes.',
    ].join('\n');
  },

  changeBody(change) {
    return [
      `${CHANGE_LABELS[change.action]} requested by ${change.by ?? 'the editor'} in the editor's desk.`,
      '',
      ...(change.action === 'edit'
        ? [
            change.facts
              ? `- Fact-check of the edited text: ${change.facts.pass ? 'passed' : `objected; published anyway: ${change.note}`}`
              : '- No evidence on file for this article, so only the quality gate checked the edit.',
          ]
        : []),
      ...(change.files?.length
        ? [
            `- Images: ${change.files.map(([path, data]) => `${data === null ? 'removed' : 'updated'} \`${path}\``).join(', ')}`,
          ]
        : []),
      ...(change.action === 'unpublish'
        ? ['- Sets `draft: true`: the page leaves the site, the file stays so it can be republished.']
        : []),
      ...(change.note && change.action !== 'edit' ? [`- Note: ${change.note}`] : []),
      '',
      'Auto-merge is on: GitHub merges this once `content-quality` passes.',
    ].join('\n');
  },

  prState(pr) {
    return JSON.parse(this.sh('gh', ['pr', 'view', String(pr), '--json', 'state,mergedAt,statusCheckRollup']));
  },
};
