// Homepage copy only; the full practice descriptions stay in CLUSTERS (src/data/site.ts)
// for topic pages and the service schema.
export interface Service {
  href: string;
  name: string;
  line: string;
}

export const SERVICES: Service[] = [
  { href: '/topics/ai', name: 'Artificial Intelligence', line: 'Identify and validate AI use cases.' },
  { href: '/topics/ml', name: 'Machine Learning', line: 'Develop, evaluate and deploy models.' },
  { href: '/topics/data', name: 'Data Engineering', line: 'Build reliable data pipelines.' },
  { href: '/topics/software-for-ai', name: 'Software for AI', line: 'Integrate AI into existing products.' },
];
