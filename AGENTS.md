# marcothesis.com (`portfolio-site`) — Agent Instructions

Personal portfolio and advisory site for Marcus Tan, deployed as a zero-build static site on Vercel at `https://www.marcothesis.com/`.

## Canonical Sources

| Task | Source |
|---|---|
| Site structure, assets, preview & deployment | [README.md](README.md) |
| Validation suite & visual checks before pushing | [Verify skill](.agents/skills/verify/SKILL.md) |

## Non-Negotiable Guardrails

- **Zero-build static site:** Keep `index.html`, `styles.css`, and `main.js` plain, dependency-free static files (do not introduce bundlers or npm runtime dependencies without explicit approval).
- **Security & discovery integrity:** Keep `vercel.json` strict CSP inline-script SHA-256 hashes, security headers, `.vercel.app` → `www.marcothesis.com` redirect, canonical metadata, `Person`/`WebSite` JSON-LD, `robots.txt`, `sitemap.xml`, and `llms.txt` in sync (`node --test tests/validate.mjs` enforces these).
- **Public-surface hygiene:** Never publish internal pricing, pilot terms, or confidential partner names in `index.html` or `llms.txt` (enforced by `tests/validate.mjs`), and keep `.vercelignore` excluding repo-internal agent/test/CI files (`AGENTS.md`, `CLAUDE.md`, `.agents/`, `.claude/`, `.github/`, `README.md`, `tests/`) from Vercel static deployments.
- **Accessibility & visual craft:** Preserve WCAG AA light/dark contrast, progressive-enhancement reveal, and accessible accordion controls.
- **Keep `AGENTS.md`, `CLAUDE.md`, and `verify` synced:** `CLAUDE.md` must stay strictly `@AGENTS.md\n`; `.agents/skills/verify/SKILL.md` and `.claude/skills/verify/SKILL.md` must stay identical.
- **PR-only on `main`:** Merging to `main` deploys directly to `https://www.marcothesis.com/` via Vercel. Always work on a feature branch and pass [.agents/skills/verify/SKILL.md](.agents/skills/verify/SKILL.md) before opening or merging a PR.
