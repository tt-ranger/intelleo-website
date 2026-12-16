// @ts-check
/**
 * The subject registry (src/data/subjects.yaml): the subject-matter axis, per-subject caps and the balance rules.
 * Parsed here once for the content schema, the CMS, the review dashboard and the Node scripts, so a subject added
 * to the YAML reaches all of them.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse as parseYaml } from 'yaml';

/** Registry path relative to the repository root (the working directory of builds and scripts). */
export const REGISTRY_FILE = 'src/data/subjects.yaml';

/** Subject cap when neither the subject nor `defaults.cap` sets one. */
export const DEFAULT_SUBJECT_CAP = 10;

/** Balance rules when subjects.yaml leaves them out. */
export const DEFAULT_BALANCE = Object.freeze({
  maxClusterShare: 0.35,
  minNewsHookShare: 0.4,
  newsHookMaxAgeDays: 30,
  subjectWindowDays: 90,
  maxPerDay: 4,
});

/**
 * @typedef {{ id: string, cluster: string, cap: number }} Subject
 * @typedef {{
 *   balance: { maxClusterShare: number, minNewsHookShare: number, newsHookMaxAgeDays: number,
 *     subjectWindowDays: number, maxPerDay: number, [rule: string]: number },
 *   defaults: { cap: number },
 *   subjects: Subject[],
 *   clusters: string[],
 *   byId: Record<string, Subject>,
 *   subjectsByCluster: Record<string, string[]>,
 *   allSubjects: string[],
 * }} Registry
 */

/**
 * Parses the registry's YAML text.
 * @param {string} text
 * @returns {Registry}
 */
export function parseRegistry(text) {
  const reg = parseYaml(text);
  const cap = reg.defaults?.cap ?? DEFAULT_SUBJECT_CAP;
  /** @type {Subject[]} */
  const subjects = [];
  for (const [cluster, v] of Object.entries(reg.clusters)) {
    for (const s of /** @type {{ subjects: { id: string, cap?: number }[] }} */ (v).subjects) {
      subjects.push({ id: s.id, cluster, cap: s.cap ?? cap });
    }
  }
  const clusters = Object.keys(reg.clusters);
  const subjectsByCluster = Object.fromEntries(
    clusters.map((cluster) => [cluster, subjects.filter((s) => s.cluster === cluster).map((s) => s.id)]),
  );
  return {
    balance: { ...DEFAULT_BALANCE, ...(reg.balance ?? {}) },
    defaults: { cap },
    subjects,
    clusters,
    byId: Object.fromEntries(subjects.map((s) => [s.id, s])),
    subjectsByCluster,
    allSubjects: subjects.map((s) => s.id),
  };
}

/**
 * Reads and parses the registry. Relative paths resolve against the working directory.
 * @param {string} [path]
 * @returns {Registry}
 */
export function loadRegistry(path = REGISTRY_FILE) {
  return parseRegistry(readFileSync(resolve(path), 'utf8'));
}
