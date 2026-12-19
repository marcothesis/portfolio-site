(function () {
  'use strict';

  var html = document.documentElement;

  function readStoredTheme() {
    try {
      var val = window.localStorage.getItem('theme');
      return val === 'dark' || val === 'light' ? val : null;
    } catch (_) {
      return null;
    }
  }

  function writeStoredTheme(theme) {
    try {
      window.localStorage.setItem('theme', theme);
    } catch (_) {
      // Storage unavailable (private browsing / restricted context)
    }
  }

  // ---------- Theme Toggle ----------
  var toggle = document.getElementById('themeToggle');

  function syncThemeButton(theme) {
    if (!toggle) return;
    var isDark = theme === 'dark';
    toggle.setAttribute('aria-pressed', isDark ? 'true' : 'false');
    toggle.setAttribute('aria-label', isDark ? 'Switch to light mode' : 'Switch to dark mode');
  }

  function applyTheme(theme, persist) {
    html.setAttribute('data-theme', theme);
    syncThemeButton(theme);
    if (persist) {
      writeStoredTheme(theme);
    }
  }

  syncThemeButton(html.getAttribute('data-theme') === 'dark' ? 'dark' : 'light');

  if (toggle) {
    toggle.addEventListener('click', function () {
      var current = html.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
      applyTheme(current === 'dark' ? 'light' : 'dark', true);
    });
  }

  if (typeof window.matchMedia === 'function') {
    var colorSchemeQuery = window.matchMedia('(prefers-color-scheme: dark)');
    var onSchemeChange = function (e) {
      if (!readStoredTheme()) {
        applyTheme(e.matches ? 'dark' : 'light', false);
      }
    };
    if (typeof colorSchemeQuery.addEventListener === 'function') {
      colorSchemeQuery.addEventListener('change', onSchemeChange);
    } else if (typeof colorSchemeQuery.addListener === 'function') {
      colorSchemeQuery.addListener(onSchemeChange);
    }
  }

  // ---------- Case Study Accordions ----------
  var cards = document.querySelectorAll('.case-card');

  cards.forEach(function (card) {
    var trigger = card.querySelector('.case-card__trigger');
    if (!trigger) return;

    var detailsId = trigger.getAttribute('aria-controls');
    var details = detailsId ? document.getElementById(detailsId) : card.querySelector('.case-card__details');

    function setExpanded(expanded) {
      card.classList.toggle('expanded', expanded);
      trigger.setAttribute('aria-expanded', expanded ? 'true' : 'false');
      if (details) {
        details.setAttribute('aria-hidden', expanded ? 'false' : 'true');
      }
    }

    setExpanded(card.classList.contains('expanded'));

    trigger.addEventListener('click', function () {
      setExpanded(!card.classList.contains('expanded'));
    });

    card.addEventListener('click', function (e) {
      if (e.target && typeof e.target.closest === 'function' && e.target.closest('a, button')) {
        return;
      }
      var sel = typeof window.getSelection === 'function' ? window.getSelection() : null;
      if (sel && sel.toString().length > 0) {
        return;
      }
      setExpanded(!card.classList.contains('expanded'));
    });
  });

  // ---------- Scroll Fade-In ----------
  var revealElements = document.querySelectorAll('.focus-card, .case-card, .bridge__text, .contact__inner');

  var prefersReducedMotion =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (prefersReducedMotion || typeof window.IntersectionObserver !== 'function') {
    revealElements.forEach(function (el) {
      el.classList.add('visible');
    });
  } else {
    var observer = new window.IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add('visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.05, rootMargin: '0px 0px -24px 0px' }
    );

    var viewportHeight = window.innerHeight || 0;
    revealElements.forEach(function (el) {
      if (viewportHeight > 0 && typeof el.getBoundingClientRect === 'function') {
        var rect = el.getBoundingClientRect();
        if (rect.top < viewportHeight && rect.bottom > 0) {
          el.classList.add('visible');
          return;
        }
      }
      observer.observe(el);
    });
  }
})();
