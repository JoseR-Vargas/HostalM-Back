/** Netlify deploy previews and branch deploys of the frontend: https://<deploy-or-branch>--hostalmayelewoo.netlify.app */
const NETLIFY_PREVIEW =
  /^https:\/\/[a-z0-9][a-z0-9-]*--hostalmayelewoo\.netlify\.app$/;

/**
 * Whether a browser origin may call the API. Requests without an Origin header (server to server,
 * curl) are allowed, as before; browsers always send one.
 */
export function isAllowedOrigin(
  origin: string | undefined,
  allowedOrigins: readonly string[],
): boolean {
  if (!origin) return true;
  return allowedOrigins.includes(origin) || NETLIFY_PREVIEW.test(origin);
}
