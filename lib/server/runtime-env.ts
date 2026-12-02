/**
 * Read a runtime environment value.
 *
 * KVideo is deployed as a Node/Docker application on self-hosted servers, so
 * runtime configuration comes from `process.env`. Managed platform adapters
 * (Vercel / Cloudflare Pages) are not supported.
 */
export function getRuntimeEnvValue(name: string, fallback = ''): string {
  return typeof process !== 'undefined' ? process.env[name] || fallback : fallback;
}
