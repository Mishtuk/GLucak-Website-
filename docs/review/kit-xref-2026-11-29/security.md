# Backend security review (advisor, Opus, 2026-11-29), line numbers re-pinned by verify.md

Verdict: go with changes. No injection, path traversal, secret or personal-data leak found. No P0.

| Sev | Where | Issue | Smallest fix |
|---|---|---|---|
| P1 | server.js:163-166 | Client IP = rightmost X-Forwarded-For (written for Azure; host is Render, unverified). Wrong entry = one shared bucket: 5 bad passwords lock Gabe out for everyone; sign-up limit shared by all fans. | Log XFF on the onrender URL from two devices, pick the right entry; use CF-Connecting-IP if orange-clouded. |
| P1 | src/lib/signup.js:10-46, server.js:141-157 | Honeypot + 5/10 min per IP, no Turnstile. Kit v4 API called directly, so double opt-in depends on the Kit form setting only. | Confirm double opt-in on the Kit form; add Turnstile siteverify before the Kit call. |
| P2 | signup.js hits map, server.js ~354/~399 | Rate-limit keys use the full IPv6 address; a /64 rotates freely and can burn the global login budget. | Key on the /64 for IPv6. |
| P2 | tools/preview.mjs:20,26,71 | GITHUB_TOKEN (contents: write) inherited by `npm run build` and the spawned server; also in the clone URL args. | Pass a trimmed env to build/server; read the token after. |
| P3 | server.js:141-146 | Public sign-up keeps reading past the 2 KB cap with no destroy or idle timer (readBody has both). | Reuse readBody(req, 2048). |
| P3 | src/lib/upload.js:17-33 | No queue / sharp.concurrency: parallel 40 MP decodes can OOM a 512 MB instance (signed-in only). | Serialize conversions; sharp.concurrency(1). |
| P3 | server.js:87-117 | Every HTML request: sync reads + marker fill + brotli, uncached. | Cloudflare rate rule; cache only if measured. |
| P3 | server.js:192 | DEV_EDITOR trusts Host + loopback; behind a same-machine proxy with DEV_EDITOR=1 sign-in is bypassed (misconfig only). | Also require TRUST_PROXY !== '1'. |

Solid: scrypt N=2^15 + dummy hash, HMAC HttpOnly SameSite=Strict cookie, revocation on sign-out / password change, Origin + Sec-Fetch-Site + JSON-only writes, layered sign-in limits, path normalisation, strict upload pipeline (magic bytes, re-encode, metadata stripped, random wx names), fixed-host no-redirect thumbnail fetch, CLI-only all-or-nothing restore, escaped output everywhere, body caps + slowloris timeouts, strict CSP / COOP / CORP / HSTS on https, SHA-pinned actions, ignore-scripts, `npm audit --omit=dev` 0.

Missing for launch: HTTPS redirect + HSTS check on the live host; host env vars (NODE_ENV, SESSION_SECRET 32+, EDITOR_USERS, KIT_API_KEY, DATA_DIR on disk); in-memory limits reset per deploy (write it down); scheduled off-site backups + one rehearsed restore; logging / alerts; optional Cloudflare Access on /edit/.
