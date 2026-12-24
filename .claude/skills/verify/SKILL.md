---
name: verify
description: End-to-end verification playbook for portfolio-site (HTML/metadata/CSP/WCAG validation, config parity, and light/dark responsive visual checks).
---

# Verify `portfolio-site`

Run these checks before opening or updating any PR in this repository (merging to `main` deploys directly to `https://www.marcothesis.com/`).

## 1. Automated Validation Suite (Always Required — Matches `.github/workflows/ci.yml`)

```bash
node --test tests/validate.mjs
```

Validates required files (and absence of internal preview artifacts), fail-closed `.vercelignore` exclusion of all non-public root entries, canonical URLs, Open Graph/Twitter metadata, `Person`/`WebSite` JSON-LD, `llms.txt` parity and leak guardrails, `vercel.json` CSP inline-script SHA-256 hash and redirect/headers, PNG dimensions, WCAG AA light/dark contrast, and `main.js` theme/accordion behavior.

## 2. Agent Config, Verify Skill Parity & Deploy Hygiene

```bash
test -s AGENTS.md
printf '@AGENTS.md\n' | diff -u - CLAUDE.md
diff -u .agents/skills/verify/SKILL.md .claude/skills/verify/SKILL.md
test -s .vercelignore
```

Confirm `.vercelignore` excludes repo-internal files (`.agents/`, `.claude/`, `.github/`, `AGENTS.md`, `CLAUDE.md`, `README.md`, `tests/`) from Vercel static deployments.

## 3. Local Visual & Responsive Inspection (When Touching `index.html`, `styles.css`, `main.js`, or `assets/`)

- Serve locally via `python3 -m http.server 8000` and inspect desktop (`1440px`) and mobile (`390px`) across both light and dark modes.
- Verify theme toggle persistence, accordion expand/collapse controls, scroll-reveal visibility, and zero horizontal overflow.
- Never commit preview screenshots or temporary files.
