# Kit cross-reference (advisor, Sonnet, 2026-11-29)

Late-stage / G3 vs GLucak: SEO DONE; security DONE (beyond the kit; own scrypt login instead of Access is fine on a Node host); launch checklist + runbook DONE but Render-specific and written 11-06; Gabe's guide DONE but predates A1-A3; admin runbook DONE.
PARTLY: legal (Privacy draft line J2 open), perf (tools/perf.mjs, no recorded numbers), real devices (headless only), backup restore (runbook, no rehearsal recorded), analytics (Privacy says none), rollback (Render-specific).
MISSING: content freeze step, Gabe's written sign-off, maintenance plan (kit templates/maintenance-plan.md; prices private), off-site backups (R2 fits), uptime (UptimeRobot planned Jan 4), glucak.com + DNS, booking email (Cloudflare Email Routing), `downloads/` + key/log/.work rules in .gitignore (copy kit templates/gitignore), GLucak row in kit context/projects.md.
Repo is PUBLIC and tracks unreleased IDENTITY art (assets/from-gabe/identity-cd/, 5 files) + 188 MB of review shots: owner decides visibility.

Patterns: GLucak's code is ahead of the kit (uploads, sign-up, calendar). Useful to take: kit gitignore, security checklist. cloudflare-deploy only if the host moves; Access JWT (event-admin) as optional second wall on /edit/.

Hosting (OWNER DECISION): server.js + DATA_DIR files + sharp + in-memory limits do not fit Workers without rewriting the edit stack (R2/KV/D1, no sharp, Durable Objects for limits) and retesting 418 tests: too big before Jan 11. Recommendation: Node host for launch (Render, or Cloud Run with a volume and max 1 instance), Cloudflare for Registrar, DNS, Email Routing, Web Analytics; Workers migration post-launch if wanted.
