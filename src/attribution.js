// -----------------------------------------
// FIRST-TOUCH ATTRIBUTION + APP LINK TAGGING — MV-1008
// -----------------------------------------
// Captures initial UTMs, external referrer, and landing pathname once per session (surviving Barba
// transitions via sessionStorage), tags all app.modernvivo.com links, and preserves ?mv_internal=1.

import { isProdHost } from './analytics.js';

const FIRST_TOUCH_KEY = 'mv_first_touch_v1';
const INTERNAL_KEY = 'mv_internal';
const APP_HOST = 'app.modernvivo.com';
const TAGGED_PATHS = new Set(['/', '/sign-up', '/marketplace', '/login']);
const ATTRIBUTION_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'mv_ref', 'mv_lp'];

let cachedFirstTouch = null;

function safeSessionGet(key) {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSessionSet(key, value) {
  try {
    sessionStorage.setItem(key, value);
  } catch {
    /* private mode / blocked storage */
  }
}

function safeLocalGet(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeLocalSet(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* private mode / blocked storage */
  }
}

function extractExternalRef(rawRef) {
  if (!rawRef) return '';
  try {
    const host = rawRef.includes('://') ? new URL(rawRef).hostname : rawRef;
    const lower = host.trim().toLowerCase();
    if (
      !lower ||
      lower === 'modernvivo.com' ||
      lower.endsWith('.modernvivo.com') ||
      lower.endsWith('.webflow.io')
    ) {
      return '';
    }
    return lower;
  } catch {
    return '';
  }
}

function sanitizeTag(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
}

function normalizePath(pathname) {
  const cleaned = (pathname || '/').replace(/\/+$/, '');
  return cleaned || '/';
}

function derivePageSlug() {
  const path = normalizePath(window.location.pathname);
  if (path === '/') return 'home';
  return sanitizeTag(path.slice(1)) || 'home';
}

function deriveSpot(link) {
  if (link.closest('nav, header, .w-nav')) return 'nav';
  if (link.closest('footer')) return 'footer';
  if (link.closest('[data-hero], .hero, [class*="hero"]')) return 'hero';
  const section = link.closest('section');
  if (section) {
    const label = section.getAttribute('data-section') || section.id;
    if (label) return sanitizeTag(label) || 'section';
  }
  return 'cta';
}

function handleInternalFlag() {
  const params = new URLSearchParams(window.location.search);
  if (params.get('mv_internal') === '1') {
    safeLocalSet(INTERNAL_KEY, '1');
  }
  if (safeLocalGet(INTERNAL_KEY) === '1') {
    if (isProdHost()) {
      if (window.posthog && typeof window.posthog.setInternalOrTestUser === 'function') {
        window.posthog.setInternalOrTestUser();
      }
    } else {
      // eslint-disable-next-line no-console
      console.info('[mv-analytics:staging]', 'internal_user_flagged');
    }
  }
}

export function getFirstTouch() {
  if (cachedFirstTouch) return cachedFirstTouch;

  const stored = safeSessionGet(FIRST_TOUCH_KEY);
  if (stored) {
    try {
      const parsed = JSON.parse(stored);
      if (parsed && typeof parsed === 'object') {
        cachedFirstTouch = parsed;
        return cachedFirstTouch;
      }
    } catch {
      /* fall through to fresh capture */
    }
  }

  const landing =
    window.__mvLanding && typeof window.__mvLanding === 'object' ? window.__mvLanding : {};
  const params = new URLSearchParams(window.location.search);

  const firstTouch = {
    utm_source: landing.utm_source || params.get('utm_source') || '',
    utm_medium: landing.utm_medium || params.get('utm_medium') || '',
    utm_campaign: landing.utm_campaign || params.get('utm_campaign') || '',
    mv_ref: extractExternalRef(landing.mv_ref || document.referrer),
    mv_lp: landing.mv_lp || window.location.pathname || '/',
  };

  cachedFirstTouch = firstTouch;
  safeSessionSet(FIRST_TOUCH_KEY, JSON.stringify(firstTouch));
  return cachedFirstTouch;
}

export function appendAttributionParams(url) {
  const firstTouch = getFirstTouch();
  ATTRIBUTION_KEYS.forEach((key) => {
    const value = firstTouch[key];
    if (value && !url.searchParams.has(key)) {
      url.searchParams.set(key, value);
    }
  });
  return url;
}

export function tagAppLinks(scope = document) {
  const links = scope.querySelectorAll('a[href]');
  if (!links.length) return;

  const page = derivePageSlug();

  links.forEach((link) => {
    const rawHref = link.getAttribute('href');
    if (
      !rawHref ||
      rawHref.startsWith('#') ||
      rawHref.startsWith('mailto:') ||
      rawHref.startsWith('tel:')
    ) {
      return;
    }

    let url;
    try {
      url = new URL(rawHref, window.location.href);
    } catch {
      return;
    }

    if (url.hostname !== APP_HOST) return;
    if (!TAGGED_PATHS.has(normalizePath(url.pathname))) return;

    // Respect explicit data-signup-src or hardcoded src; re-compute auto-tagged src on Barba navs
    const explicitSrc = link.getAttribute('data-signup-src');
    if (explicitSrc) {
      const clean = sanitizeTag(explicitSrc);
      if (clean) url.searchParams.set('src', clean);
    } else if (!url.searchParams.has('src') || link.dataset.mvSrcAuto === '1') {
      const pricingPlan = url.searchParams.get('pricing_plan');
      const spot = pricingPlan ? sanitizeTag(pricingPlan) : deriveSpot(link);
      const src = sanitizeTag(`${page}_${spot}`);
      if (src) {
        url.searchParams.set('src', src);
        link.dataset.mvSrcAuto = '1';
      }
    }

    appendAttributionParams(url);
    link.setAttribute('href', url.toString());
  });
}

export function initAttribution() {
  getFirstTouch();
  handleInternalFlag();
  tagAppLinks(document);
}
