// Cloudflare Access, checked again at the origin (owner yes, 2026-12-20). The host's own address (*.onrender.com) does not pass
// through Cloudflare, so server.js verifies the Cf-Access-Jwt-Assertion header itself before any other work. Ported from the
// Base kit's verifyAccess (patterns/event-admin.md): RS256 only, the key picked by kid from the team's certs, then iss, aud, exp, nbf.
// Node built-ins only. The token and its email claim are never logged.
import { createPublicKey, verify } from 'node:crypto';

const MAX_TOKEN = 8192; // Access tokens are about 1 KB; a longer header is refused before it is parsed
const SKEW = 60; // seconds of clock skew allowed on nbf; exp gets none
const FETCH_MS = 3000; // a certs fetch that takes longer gives up, so a hung fetch cannot hang requests
const RETRY_MS = 5 * 60e3; // an unknown kid refetches at most once per 5 minutes, so fake kids cannot force a fetch per request
const KEEP_MS = 60 * 60e3; // the key set is refetched when an hour old (Access rotates its key; the old one stays valid for a while)

let keys = [], at = 0, tried = -Infinity, pending = null;
export const _reset = () => { keys = []; at = 0; tried = -Infinity; pending = null; }; // tests only

const part = (s) => JSON.parse(Buffer.from(s, 'base64url').toString('utf8'));
const within = (p, ms) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(no, ms, new Error('timeout')); })]).finally(() => clearTimeout(t)); };

/** One certs fetch; requests that arrive meanwhile wait for the same one. A failure of any kind keeps the old keys. */
function load(team, fetchImpl, now) {
  tried = now;
  pending = within((async () => {
    const r = await fetchImpl(`https://${team}.cloudflareaccess.com/cdn-cgi/access/certs`, { signal: AbortSignal.timeout(FETCH_MS) });
    const j = r?.ok ? await r.json() : null;
    if (Array.isArray(j?.keys)) { keys = j.keys; at = now; }
  })(), FETCH_MS).catch(() => {}).finally(() => { pending = null; });
  return pending;
}

/** True only for a token Cloudflare Access signed for this team and application, and still in date. Never throws: any doubt is false (403). */
export async function verifyAccess(token, { team, aud, fetchImpl }, now = Date.now()) {
  if (typeof token !== 'string' || token.length > MAX_TOKEN) return false;
  if (!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) return false; // three base64url parts only: Buffer would skip '=', '+', '/' or junk and accept the token anyway
  const [h, p, s] = token.split('.');
  try {
    const head = part(h), claims = part(p), t = now / 1000;
    if (head.alg !== 'RS256') return false; // never 'none', HS256 or anything else
    if (!keys.some((k) => k.kid === head.kid) || now - at > KEEP_MS) {
      if (pending) await pending;
      else if (now - tried >= RETRY_MS) await load(team, fetchImpl, now);
    }
    const jwk = keys.find((k) => k.kid === head.kid);
    if (!jwk) return false;
    const key = createPublicKey({ key: jwk, format: 'jwk' });
    if (key.asymmetricKeyType !== 'rsa' || !verify('sha256', Buffer.from(`${h}.${p}`), key, Buffer.from(s, 'base64url'))) return false;
    return claims.iss === `https://${team}.cloudflareaccess.com` && [].concat(claims.aud ?? []).includes(aud)
      && Number.isFinite(claims.exp) && claims.exp > t && (claims.nbf === undefined || (Number.isFinite(claims.nbf) && claims.nbf <= t + SKEW));
  } catch { return false; }
}
