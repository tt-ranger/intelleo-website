// @ts-check
/**
 * Single source of truth for entity data, shared by the Astro site (via src/data/site.ts) and the Node scripts.
 * Plain JavaScript with JSDoc types so both can import it; no Astro, database or network dependencies.
 *
 * Entity consistency matters for GEO: these exact strings must match the
 * LinkedIn page and Google Business Profile. Divergence splits the entity
 * and weakens citation confidence in generative engines.
 */
/** Canonical origin of the public site, without a trailing slash. */
export const SITE_URL = 'https://www.intelleo.in';

export const SITE = /** @type {const} */ ({
  name: 'Intelleo',
  legalName: 'Intelleo',
  // The LinkedIn company page is "Intelleo AI"; listing it tells engines both names are one entity.
  alternateName: 'Intelleo AI',
  foundingDate: '2020',
  url: SITE_URL,
  email: 'sandeep@intelleo.in',
  tagline: 'Deep Tech Consulting · AI, ML, Data & Software for AI',
  description:
    'Intelleo is a deep tech consulting firm. We turn AI into business value — from ML models in production to data pipelines, databases and RAG systems.',
  country: 'IN',
  defaultOgImage: '/og-default.png',
  logo: '/logo.png',
  // Add profiles as they go live — `sameAs` is a primary entity-resolution
  // signal for both Google's Knowledge Graph and generative engines.
  sameAs: /** @type {string[]} */ (['https://www.linkedin.com/company/intelleo-ai/']),
});

export const AUTHOR = /** @type {const} */ ({
  name: 'Sandeep Sudheendra',
  email: 'sandeep@intelleo.in',
  jobTitle: 'Founder and CEO, Intelleo',
  url: 'https://www.intelleo.in/about#sandeep',
  // Founder profiles (LinkedIn, GitHub, talks). Same role as SITE.sameAs, for the Person entity.
  // The name above must match these profiles exactly.
  sameAs: /** @type {string[]} */ (['https://www.linkedin.com/in/sandeep-sudheendra/']),
  // From the founder's LinkedIn profile.
  alumniOf: ['Texas A&M University', 'National Institute of Technology Karnataka'],
  knowsAbout: ['Artificial Intelligence', 'Machine Learning', 'Natural Language Processing', 'AI product development'],
});

/** Trust pages. Referenced from the footer, article disclosures and Organization schema. */
export const POLICY = /** @type {const} */ ({
  editorial: '/editorial',
  editorialPolicy: '/editorial-policy',
  corrections: '/corrections',
  experience: '/experience',
});

/** Domain axis. Keys must stay in sync with the `cluster` enum and subjects.yaml. */
export const CLUSTERS = /** @type {const} */ ({
  ai: {
    label: 'Artificial Intelligence',
    blurb:
      'Creating business value with AI — identifying the use cases that matter and bringing them to life, from feasibility to a working solution your teams actually use.',
  },
  ml: {
    label: 'Machine Learning',
    blurb:
      'Building and deploying models that earn their keep — trained on your data, validated against your metrics, and shipped into production with monitoring from day one.',
  },
  data: {
    label: 'Data',
    blurb:
      'Architecting the backend pipelines that every model and dashboard depends on — reliable, observable, and built to scale with your business.',
  },
  'software-for-ai': {
    label: 'Software for AI',
    blurb:
      'The engineering that makes AI dependable: data pipelines, databases, retrieval-augmented generation and the surrounding systems that turn models into products.',
  },
  geo: {
    label: 'Generative Engine Optimization',
    blurb:
      'How large language models retrieve, rank and cite sources — treated as a retrieval and ranking problem rather than a marketing one.',
  },
});

/** @typedef {keyof typeof CLUSTERS} ClusterId */
/** Cluster ids in display order, as a non-empty tuple so Astro's `z.enum` can take it. */
export const CLUSTER_IDS = /** @type {[ClusterId, ...ClusterId[]]} */ (Object.keys(CLUSTERS));
/** Cluster id -> label, for the pipeline's title cards and the desk. */
export const CLUSTER_LABELS = Object.freeze(
  /** @type {Record<ClusterId, string>} */ (Object.fromEntries(CLUSTER_IDS.map((id) => [id, CLUSTERS[id].label]))),
);
