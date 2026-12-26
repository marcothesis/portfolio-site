import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CANONICAL = 'https://www.marcothesis.com/';

function read(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function readPngDimensions(relPath) {
  const buf = fs.readFileSync(path.join(ROOT, relPath));
  assert.equal(buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', `${relPath} must be a valid PNG`);
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

function parseCssVars(blockText) {
  const vars = {};
  for (const match of blockText.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/gi)) {
    vars[match[1]] = match[2].trim();
  }
  const resolveVar = (val, depth = 0) => {
    if (depth > 5) return val;
    const m = val.match(/^var\((--[a-z0-9-]+)\)$/i);
    if (m && vars[m[1]]) return resolveVar(vars[m[1]], depth + 1);
    return val;
  };
  for (const key of Object.keys(vars)) {
    vars[key] = resolveVar(vars[key]);
  }
  return vars;
}

function parseHex(hex) {
  const m = hex.match(/^#([0-9a-f]{6})$/i);
  assert.ok(m, `Expected 6-digit hex color, got: ${hex}`);
  return [
    parseInt(m[1].slice(0, 2), 16),
    parseInt(m[1].slice(2, 4), 16),
    parseInt(m[1].slice(4, 6), 16),
  ];
}

function blendColor(cssColor, bgHex) {
  if (cssColor.startsWith('#')) return parseHex(cssColor);
  const m = cssColor.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([0-9.]+))?\s*\)$/i);
  assert.ok(m, `Unsupported CSS color format: ${cssColor}`);
  const fg = [Number(m[1]), Number(m[2]), Number(m[3])];
  const alpha = m[4] === undefined ? 1 : Number(m[4]);
  const bg = parseHex(bgHex);
  return fg.map((c, i) => Math.round(alpha * c + (1 - alpha) * bg[i]));
}

function relativeLuminance([r, g, b]) {
  const lin = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrastRatio(rgbA, rgbB) {
  const l1 = relativeLuminance(rgbA);
  const l2 = relativeLuminance(rgbB);
  const [hi, lo] = l1 >= l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
}

test('required files exist and internal preview artifacts are removed', () => {
  const required = [
    'index.html',
    'styles.css',
    'main.js',
    'robots.txt',
    'sitemap.xml',
    'llms.txt',
    'vercel.json',
    'assets/favicon.svg',
    'assets/og-image.png',
    'assets/apple-touch-icon.png',
  ];
  for (const rel of required) {
    assert.ok(fs.existsSync(path.join(ROOT, rel)), `Missing required file: ${rel}`);
  }
  assert.equal(fs.existsSync(path.join(ROOT, 'assets/preview.html')), false, 'assets/preview.html must not be deployed');
  assert.ok(fs.existsSync(path.join(ROOT, '.vercelignore')), 'Missing required file: .vercelignore');

  // Fail-closed Vercel deploy surface: every non-public root entry must be excluded in .vercelignore
  const allowedRoot = new Set([
    'index.html',
    'styles.css',
    'main.js',
    'robots.txt',
    'sitemap.xml',
    'llms.txt',
    'assets',
    'vercel.json',
    '.gitignore',
    '.vercelignore',
    '.git',
    '.DS_Store',
    '.vercel',
    'node_modules',
  ]);
  const vercelIgnoreEntries = new Set(
    read('.vercelignore')
      .split(/\r?\n/)
      .map((line) => line.trim().replace(/^\//, '').replace(/\/$/, ''))
      .filter((line) => line && !line.startsWith('#'))
  );
  for (const entry of fs.readdirSync(ROOT)) {
    if (allowedRoot.has(entry) || entry.endsWith('.log')) continue;
    assert.ok(
      vercelIgnoreEntries.has(entry),
      `Non-public root entry "${entry}" must be excluded in .vercelignore`
    );
  }
});

test('local asset links in index.html resolve to existing files and images have valid dimensions', () => {
  const html = read('index.html');
  for (const match of html.matchAll(/\b(?:href|src)="([^"]+)"/g)) {
    const ref = match[1];
    if (/^(https?:|mailto:|#)/i.test(ref)) continue;
    const clean = ref.split('?')[0].split('#')[0];
    assert.ok(fs.existsSync(path.join(ROOT, clean)), `Broken local reference in index.html: ${ref}`);
  }

  const og = readPngDimensions('assets/og-image.png');
  assert.deepEqual(og, { width: 1200, height: 630 });

  const apple = readPngDimensions('assets/apple-touch-icon.png');
  assert.deepEqual(apple, { width: 180, height: 180 });

  const favicon = read('assets/favicon.svg');
  const vb = favicon.match(/viewBox="0 0 (\d+) (\d+)"/);
  assert.ok(vb, 'favicon.svg must have numeric viewBox');
  assert.equal(vb[1], vb[2], `favicon.svg viewBox must be square, got ${vb[1]}x${vb[2]}`);
});

test('SEO, Open Graph, Twitter Card, JSON-LD, and crawl files are complete and consistent', () => {
  const html = read('index.html');
  assert.match(html, new RegExp(`<link rel="canonical" href="${CANONICAL.replace(/\./g, '\\.')}">`));
  assert.match(html, /<meta name="description" content="[^"]{50,}">/);
  assert.match(html, /<meta property="og:title" content="[^"]+">/);
  assert.match(html, /<meta property="og:description" content="[^"]+">/);
  assert.match(html, /<meta property="og:image" content="https:\/\/www\.marcothesis\.com\/assets\/og-image\.png">/);
  assert.match(html, /<meta name="twitter:card" content="summary_large_image">/);

  const ldMatch = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  assert.ok(ldMatch, 'JSON-LD script must exist');
  const ld = JSON.parse(ldMatch[1]);
  assert.ok(Array.isArray(ld['@graph']), 'JSON-LD must use @graph');
  const types = new Set(ld['@graph'].map((node) => node['@type']));
  assert.ok(types.has('WebSite'), 'JSON-LD must include WebSite');
  assert.ok(types.has('Person'), 'JSON-LD must include Person');
  const person = ld['@graph'].find((n) => n['@type'] === 'Person');
  assert.equal(person.url, CANONICAL);
  assert.equal(person.email, 'mailto:marcus@marcothesis.com');
  assert.ok(Array.isArray(person.sameAs) && person.sameAs.some((u) => u.includes('linkedin.com/in/marcustkh')));
  assert.match(html, /href="mailto:marcus@marcothesis\.com"/);

  assert.match(read('robots.txt'), /Sitemap:\s*https:\/\/www\.marcothesis\.com\/sitemap\.xml/);
  assert.match(read('sitemap.xml'), /<loc>https:\/\/www\.marcothesis\.com\/<\/loc>/);
  const llms = read('llms.txt');
  const firstH2Idx = llms.search(/^##\s+/m);
  assert.ok(firstH2Idx > 0, 'llms.txt must contain an H2 link section after the intro info block');
  const introBlock = llms.slice(0, firstH2Idx);
  assert.match(introBlock, /^-\s+\*\*Location:\*\*\s+Singapore \(APAC\)\s*$/m, 'llms.txt intro block must retain explicit Location bullet before the first H2');
  assert.match(introBlock, /^-\s+\*\*Contact:\*\*\s+marcus@marcothesis\.com\s*$/m, 'llms.txt intro block must retain explicit Contact bullet before the first H2');

  const h2Body = llms.slice(firstH2Idx);
  const h2Links = [];
  for (const line of h2Body.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || /^##\s+/.test(trimmed)) continue;
    const linkMatch = trimmed.match(/^-\s+\[[^\]]+\]\((https:\/\/[^)\s]+)\)(?::\s+\S.*)?$/);
    assert.ok(linkMatch, `Every non-heading line inside H2 sections must be a standard Markdown link bullet: ${line}`);
    h2Links.push(linkMatch[1]);
  }
  assert.ok(h2Links.length >= 2, 'H2 link section must not be empty');
  assert.ok(h2Links.includes('https://www.marcothesis.com/'), 'H2 links must include canonical homepage');
  assert.ok(h2Links.includes('https://www.linkedin.com/in/marcustkh/'), 'H2 links must include LinkedIn profile');

  const htmlIds = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
  for (const dest of h2Links) {
    const parsed = new URL(dest);
    if (parsed.origin === 'https://www.marcothesis.com' && parsed.hash) {
      const anchor = parsed.hash.slice(1);
      assert.ok(htmlIds.has(anchor), `llms.txt H2 link anchor #${anchor} must exist in index.html`);
    }
  }
  assert.match(llms, /https:\/\/www\.marcothesis\.com\//);
  assert.match(llms, /marcus@marcothesis\.com/);
  assert.match(llms, /2-Week Commercial Growth Audit/);
  assert.match(llms, /S\$2,500/);
  assert.match(llms, /14 calendar days/);
  assert.match(llms, /S\$3,500\/mo/);
  assert.match(llms, /3-month minimum/);
  assert.match(llms, /billed monthly in advance/);
  assert.match(llms, /doorfront\.studio/);
  assert.match(llms, /S\$4,500/);
  assert.match(llms, /S\$7,500/);
  assert.match(llms, /Growth & AI Visibility Care at S\$350\/mo, cancel anytime/);
  assert.match(llms, /On-Demand Seasonal Refresh at S\$850\/sprint/);
  assert.match(llms, /prohibited patient testimonials/);
  assert.doesNotMatch(llms, /(?:https?:)?\/\/(?:www\.)?doorfront\.studio/i, 'llms.txt must keep doorfront.studio plain text until live');

  // Mirror key public offer & ICP facts in rendered index.html
  assert.match(html, /2-Week Commercial Growth Audit/);
  assert.match(html, /S\$2,500/);
  assert.match(html, /within 14 calendar days of the Day-14 walkthrough/);
  assert.match(html, /S\$3,500\/mo/);
  assert.match(html, /billed monthly in advance/);
  assert.match(html, /doorfront\.studio/);
  assert.match(html, /S\$4,500/);
  assert.match(html, /S\$7,500/);
  assert.match(html, /Growth &amp; AI Visibility Care at S\$350\/mo \(cancel anytime\)/);
  assert.match(html, /On-Demand Seasonal Refresh at S\$850\/sprint/);
  assert.doesNotMatch(html, /href\s*=\s*["']?(?:(?:https?:)?\/\/)?(?:www\.)?doorfront\.studio/i, 'index.html must not link doorfront.studio until live');

  // Negative leak & retired-pricing guardrails: internal-only pricing, pilots, partner terms, and retired rates must never be published
  const leakPatterns = [
    /1,800/,
    /\b1800\b/,
    /(?<![\d,])250\/mo/i,
    /Founding Pilot/i,
    /Founding Client Floor/i,
    /Non-Compete/i,
    /\bAlnico\b/i,
    /\bsidecar\b/i,
  ];
  for (const re of leakPatterns) {
    assert.doesNotMatch(llms, re, `llms.txt must not leak internal term matching ${re}`);
    assert.doesNotMatch(html, re, `index.html must not leak internal term matching ${re}`);
  }
});

test('accessibility markup and progressive enhancement guarantees hold', () => {
  const html = read('index.html');
  const css = read('styles.css');
  const js = read('main.js');

  assert.match(html, /<a class="skip-link" href="#main-content">/);
  assert.match(html, /<main id="main-content">/);
  assert.doesNotMatch(html, /<article[^>]*role="button"/);
  assert.doesNotMatch(js, /setAttribute\(['"]role['"],\s*['"]button['"]\)/);
  assert.doesNotMatch(html, /\sstyle="/, 'index.html should avoid inline styles to stay strict-CSP clean');

  const buttons = [...html.matchAll(/<button\b([^>]*)>/g)];
  assert.ok(buttons.length >= 4, 'Expected theme toggle + 3 case study triggers');
  for (const [, attrs] of buttons) {
    assert.match(attrs, /\btype="button"/, `Every <button> must declare type="button": <button${attrs}>`);
  }

  const svgs = [...html.matchAll(/<svg\b([^>]*)>/g)];
  assert.ok(svgs.length > 0);
  for (const [, attrs] of svgs) {
    assert.match(attrs, /\baria-hidden="true"/, `Decorative <svg> missing aria-hidden="true": <svg${attrs}>`);
  }

  const triggers = [...html.matchAll(/<button[^>]*class="case-card__trigger"[^>]*>/g)];
  assert.equal(triggers.length, 3, 'Expected 3 case study accordion triggers');
  for (const [tag] of triggers) {
    assert.match(tag, /aria-expanded="false"/);
    const controls = tag.match(/aria-controls="([^"]+)"/);
    assert.ok(controls, 'Accordion trigger must specify aria-controls');
    assert.match(html, new RegExp(`id="${controls[1]}"`), `Missing accordion panel #${controls[1]}`);
  }

  // Ensure reveal hiding is gated behind .js so no-JS visitors see all content
  assert.match(css, /\.js \.focus-card,\s*\.js \.case-card,\s*\.js \.bridge__text,\s*\.js \.contact__inner\s*\{\s*opacity:\s*0;/);
  assert.match(css, /\.js \.case-card__details\s*\{[^}]*grid-template-rows:\s*0fr;/);
});

test('vercel.json security headers, redirect, and exact inline-script CSP SHA-256 hash match', () => {
  const vercel = JSON.parse(read('vercel.json'));
  const html = read('index.html');

  const hasAliasHost = (r) =>
    r.permanent === true &&
    Array.isArray(r.has) &&
    r.has.some((h) => h.type === 'host' && h.value === 'portfolio-site-pi-fawn.vercel.app');

  const rootRedirect = (vercel.redirects || []).find((r) => hasAliasHost(r) && r.source === '/');
  assert.ok(rootRedirect, 'vercel.json must permanently redirect root / on portfolio-site-pi-fawn.vercel.app');
  assert.equal(rootRedirect.destination, 'https://www.marcothesis.com/');

  const pathRedirect = (vercel.redirects || []).find((r) => hasAliasHost(r) && r.source === '/(.*)');
  assert.ok(pathRedirect, 'vercel.json must permanently redirect subpaths on portfolio-site-pi-fawn.vercel.app');
  assert.equal(pathRedirect.destination, 'https://www.marcothesis.com/$1');

  const globalHeadersRule = (vercel.headers || []).find((h) => h.source === '/(.*)');
  assert.ok(globalHeadersRule, 'vercel.json must define global security headers');
  const headersMap = Object.fromEntries(globalHeadersRule.headers.map((h) => [h.key, h.value]));

  assert.equal(headersMap['X-Content-Type-Options'], 'nosniff');
  assert.equal(headersMap['X-Frame-Options'], 'DENY');
  assert.equal(headersMap['Referrer-Policy'], 'strict-origin-when-cross-origin');
  assert.ok(headersMap['Permissions-Policy']);

  const csp = headersMap['Content-Security-Policy'];
  assert.ok(csp, 'CSP header must be configured');
  const scriptSrc = csp.match(/script-src\s+([^;]+)/)?.[1] || '';
  assert.doesNotMatch(scriptSrc, /'unsafe-inline'/, 'script-src must not allow unsafe-inline');

  const execInlineScripts = [
    ...html.matchAll(/<script(?![^>]*\b(?:src|type=["']application\/ld\+json["']))[^>]*>([\s\S]*?)<\/script>/g),
  ];
  assert.equal(execInlineScripts.length, 1, 'Expected exactly one inline theme-init script');
  const expectedHash = `sha256-${crypto.createHash('sha256').update(execInlineScripts[0][1], 'utf8').digest('base64')}`;
  assert.ok(
    scriptSrc.includes(`'${expectedHash}'`),
    `CSP script-src missing hash for inline script.\nExpected: '${expectedHash}'\nActual script-src: ${scriptSrc}`
  );
});

test('WCAG AA (>= 4.5:1) color contrast holds across light and dark themes in styles.css', () => {
  const css = read('styles.css');
  const rootBlock = css.match(/:root\s*\{([\s\S]*?)\n\}/)?.[1];
  const darkBlock = css.match(/\[data-theme="dark"\]\s*\{([\s\S]*?)\n\}/)?.[1];
  assert.ok(rootBlock && darkBlock, 'Failed to parse :root and [data-theme="dark"] blocks');

  const themes = [
    ['light', parseCssVars(rootBlock)],
    ['dark', parseCssVars(darkBlock)],
  ];

  for (const [name, vars] of themes) {
    const bg = parseHex(vars['--bg']);
    const card = parseHex(vars['--card-bg']);
    const pillBg = parseHex(vars['--pill-bg']);
    const accentBgPage = blendColor(vars['--accent-bg'], vars['--bg']);
    const accentBgCard = blendColor(vars['--accent-bg'], vars['--card-bg']);

    const checks = [
      ['text on bg', parseHex(vars['--text']), bg],
      ['text-secondary on bg', parseHex(vars['--text-secondary']), bg],
      ['text-secondary on card', parseHex(vars['--text-secondary']), card],
      ['text-tertiary on bg', parseHex(vars['--text-tertiary']), bg],
      ['text-tertiary on card', parseHex(vars['--text-tertiary']), card],
      ['text-tertiary on metric-bg', parseHex(vars['--text-tertiary']), accentBgCard],
      ['accent on bg', parseHex(vars['--accent']), bg],
      ['accent on card', parseHex(vars['--accent']), card],
      ['accent on accent-bg (badge)', parseHex(vars['--accent']), accentBgPage],
      ['accent on metric-bg', parseHex(vars['--accent']), accentBgCard],
      ['btn-primary text on bg', parseHex(vars['--btn-primary-text']), parseHex(vars['--btn-primary-bg'])],
      ['btn-primary text on hover', parseHex(vars['--btn-primary-text']), parseHex(vars['--btn-primary-hover'])],
      ['pill-text on pill-bg', parseHex(vars['--pill-text']), pillBg],
    ];

    for (const [label, fgRgb, bgRgb] of checks) {
      const ratio = contrastRatio(fgRgb, bgRgb);
      assert.ok(
        ratio >= 4.5,
        `[${name}] WCAG AA contrast failed for ${label}: ${ratio.toFixed(2)}:1 (required >= 4.5:1)`
      );
    }
  }
});

test('inline head script and main.js handle storage errors, OS theme changes without lock-in, and accordions', () => {
  const html = read('index.html');
  const mainJs = read('main.js');
  const headScript = html.match(
    /<script(?![^>]*\b(?:src|type=["']application\/ld\+json["']))[^>]*>([\s\S]*?)<\/script>/
  )[1];

  function createClassList(initial = []) {
    const set = new Set(initial);
    return {
      add: (c) => set.add(c),
      remove: (c) => set.delete(c),
      contains: (c) => set.has(c),
      toggle: (c, force) => {
        const next = force === undefined ? !set.has(c) : Boolean(force);
        if (next) set.add(c);
        else set.delete(c);
        return next;
      },
    };
  }

  function createEl(attrs = {}, classes = []) {
    const map = new Map(Object.entries(attrs));
    const listeners = new Map();
    return {
      classList: createClassList(classes),
      getAttribute: (k) => (map.has(k) ? map.get(k) : null),
      setAttribute: (k, v) => map.set(k, String(v)),
      addEventListener: (ev, fn) => {
        if (!listeners.has(ev)) listeners.set(ev, []);
        listeners.get(ev).push(fn);
      },
      dispatch: (ev, payload = {}) => {
        for (const fn of listeners.get(ev) || []) fn(payload);
      },
      querySelector: () => null,
    };
  }

  // 1. Throwing localStorage must not crash head script or main.js
  {
    const docEl = createEl();
    const toggleBtn = createEl({ id: 'themeToggle' });
    const ctx = {
      document: {
        documentElement: docEl,
        getElementById: (id) => (id === 'themeToggle' ? toggleBtn : null),
        querySelectorAll: () => [],
      },
      window: {
        localStorage: {
          getItem() {
            throw new Error('SecurityError');
          },
          setItem() {
            throw new Error('SecurityError');
          },
        },
        matchMedia: () => ({ matches: true, addEventListener() {} }),
      },
    };
    vm.runInNewContext(headScript, ctx);
    assert.equal(docEl.classList.contains('js'), true);
    assert.equal(docEl.getAttribute('data-theme'), 'dark');
    vm.runInNewContext(mainJs, ctx);
    assert.equal(toggleBtn.getAttribute('aria-pressed'), 'true');
    assert.equal(toggleBtn.getAttribute('aria-label'), 'Switch to light mode');
    toggleBtn.dispatch('click');
    assert.equal(docEl.getAttribute('data-theme'), 'light');
    assert.equal(toggleBtn.getAttribute('aria-pressed'), 'false');
  }

  // 2. OS color-scheme changes follow system without writing to localStorage; manual click locks preference
  {
    const store = new Map([['theme', 'bogus-value']]);
    const docEl = createEl();
    const toggleBtn = createEl({ id: 'themeToggle' });
    let schemeChangeHandler = null;
    const ctx = {
      document: {
        documentElement: docEl,
        getElementById: (id) => (id === 'themeToggle' ? toggleBtn : null),
        querySelectorAll: () => [],
      },
      window: {
        localStorage: {
          getItem: (k) => (store.has(k) ? store.get(k) : null),
          setItem: (k, v) => store.set(k, v),
        },
        matchMedia: (q) => ({
          matches: q.includes('dark') ? false : true,
          addEventListener: (_ev, fn) => {
            if (q.includes('dark')) schemeChangeHandler = fn;
          },
        }),
      },
    };

    vm.runInNewContext(headScript, ctx);
    assert.equal(docEl.getAttribute('data-theme'), 'light', 'Invalid stored theme must fall back to media query');
    store.delete('theme');

    vm.runInNewContext(mainJs, ctx);
    assert.ok(schemeChangeHandler, 'matchMedia change listener must be attached');

    // OS switches dark -> light -> dark without locking localStorage
    schemeChangeHandler({ matches: true });
    assert.equal(docEl.getAttribute('data-theme'), 'dark');
    assert.equal(store.has('theme'), false, 'OS theme change must not persist to localStorage');

    schemeChangeHandler({ matches: false });
    assert.equal(docEl.getAttribute('data-theme'), 'light');
    assert.equal(store.has('theme'), false);

    // User clicks toggle -> persists preference, subsequent OS changes ignored
    toggleBtn.dispatch('click');
    assert.equal(docEl.getAttribute('data-theme'), 'dark');
    assert.equal(store.get('theme'), 'dark');

    schemeChangeHandler({ matches: false });
    assert.equal(docEl.getAttribute('data-theme'), 'dark', 'Explicit user theme must override OS changes');
  }

  // 3. Case study accordion toggle + card click delegation without double-toggle
  {
    const docEl = createEl({ 'data-theme': 'light' });
    const trigger = createEl({ 'aria-expanded': 'false', 'aria-controls': 'details-1' });
    const details = createEl({ id: 'details-1' });
    const card = createEl({}, ['case-card']);
    card.querySelector = (sel) => (sel === '.case-card__trigger' ? trigger : null);

    let selectionText = '';
    const ctx = {
      document: {
        documentElement: docEl,
        getElementById: (id) => (id === 'details-1' ? details : null),
        querySelectorAll: (sel) => (sel === '.case-card' ? [card] : []),
      },
      window: {
        localStorage: { getItem: () => null, setItem: () => {} },
        matchMedia: () => ({ matches: true, addEventListener() {} }),
        getSelection: () => ({ toString: () => selectionText }),
      },
    };

    vm.runInNewContext(mainJs, ctx);
    assert.equal(details.getAttribute('aria-hidden'), 'true');

    // Clicking trigger button expands
    trigger.dispatch('click');
    assert.equal(card.classList.contains('expanded'), true);
    assert.equal(trigger.getAttribute('aria-expanded'), 'true');
    assert.equal(details.getAttribute('aria-hidden'), 'false');

    // Bubbled click originating on a button does NOT double-toggle
    card.dispatch('click', { target: { closest: (sel) => (sel.includes('button') ? trigger : null) } });
    assert.equal(card.classList.contains('expanded'), true);

    // Card click while selecting text does NOT toggle
    selectionText = 'selected text';
    card.dispatch('click', { target: { closest: () => null } });
    assert.equal(card.classList.contains('expanded'), true);

    // Normal card click collapses
    selectionText = '';
    card.dispatch('click', { target: { closest: () => null } });
    assert.equal(card.classList.contains('expanded'), false);
    assert.equal(trigger.getAttribute('aria-expanded'), 'false');
    assert.equal(details.getAttribute('aria-hidden'), 'true');
  }
});
