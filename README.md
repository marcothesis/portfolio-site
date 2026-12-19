# marcothesis.com

Personal portfolio and advisory site for Marcus Tan, deployed as a zero-build static site on Vercel at [https://www.marcothesis.com/](https://www.marcothesis.com/).

## Structure

- `index.html` — Single-page markup, metadata, Open Graph/Twitter cards, and `Person` / `WebSite` JSON-LD.
- `styles.css` — Warm light/dark design tokens (WCAG AA contrast verified), progressive-enhancement reveal, and CSS Grid accordions.
- `main.js` — Theme toggle (respects OS changes until user overrides, guards `localStorage`), accessible accordion controls, and `IntersectionObserver` scroll reveal.
- `assets/` — Square `favicon.svg`, `apple-touch-icon.png` (`180×180`), and social `og-image.png` (`1200×630`).
- `robots.txt`, `sitemap.xml`, `llms.txt` — Search and AI discovery metadata.
- `vercel.json` — Security headers (strict CSP with inline-script SHA-256 hash), caching, and permanent redirect from the `.vercel.app` alias to `www.marcothesis.com`.

## Local Preview & Validation

```sh
# Validate HTML, metadata, CSP hash, WCAG AA contrast, assets, and JS behavior
node --test tests/validate.mjs

# Preview locally
python3 -m http.server 8000
```

## Deployment

Pushing or merging to `main` deploys automatically to `https://www.marcothesis.com/` via Vercel.
