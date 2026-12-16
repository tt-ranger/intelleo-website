import { readFileSync } from 'node:fs';
import { stringify as toYaml } from 'yaml';
import { loadRegistry } from '../../../shared/subjects.mjs';
import { cmsConfig, experienceOutline } from '../../lib/cms-config.mjs';

/** Sveltia CMS config; built by src/lib/cms-config.mjs from the shared definitions. */
export const prerender = true;

export async function GET() {
  const config = cmsConfig({
    registry: loadRegistry(),
    experienceBody: experienceOutline(readFileSync('./src/content/experience/_template.md', 'utf8')),
    // OAuth proxy. GitHub Pages cannot hold the client secret, so token exchange happens in a free Cloudflare Worker.
    authUrl: import.meta.env.PUBLIC_CMS_AUTH_URL,
  });
  return new Response(toYaml(config, { lineWidth: 0 }), {
    headers: { 'content-type': 'text/yaml; charset=utf-8' },
  });
}
