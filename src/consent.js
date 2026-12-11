// -----------------------------------------
// COOKIE CONSENT BANNER — MV-1012
// -----------------------------------------
// US visitors (via Cloudflare same-origin /cdn-cgi/trace, unless Global Privacy Control is set)
// auto-consent; all non-US or unrecognized visitors start cookieless and see the banner.
// Mounted directly on document.body (outside [data-barba="container"]) so Barba transitions
// never wipe or duplicate it. Re-openable anytime via window.mvOpenCookiePreferences() or
// any [data-cookie-preferences] element.

import { isProdHost } from './analytics.js';

const CONSENT_KEY = 'mv_cookie_consent';
const BANNER_ID = 'mv-cookie-banner';
const STYLE_ID = 'mv-cookie-banner-css';
const GEO_TIMEOUT_MS = 2000;

let consentInitialized = false;
let initialPageviewCaptured = false;

export function parseTraceCountry(text) {
  const match = /^loc=([A-Z]{2})\r?$/m.exec(text || '');
  return match ? match[1] : null;
}

async function detectCountry() {
  if (typeof fetch !== 'function') return null;
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), GEO_TIMEOUT_MS) : null;
  try {
    const res = await fetch('/cdn-cgi/trace', {
      cache: 'no-store',
      signal: controller ? controller.signal : undefined,
    });
    if (!res.ok) return null;
    return parseTraceCountry(await res.text());
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function readStorage(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* private mode / blocked storage */
  }
}

export function getConsent() {
  const val = readStorage(CONSENT_KEY);
  return val === 'granted' || val === 'denied' ? val : null;
}

function applyConsent(state) {
  const granted = state === 'granted';

  if (isProdHost()) {
    if (window.posthog) {
      if (granted) {
        if (typeof window.posthog.opt_in_capturing === 'function') {
          window.posthog.opt_in_capturing();
        }
        // posthog.init() booted with opt_out_capturing_by_default: true for first-time visitors,
        // so PostHog skipped the initial automatic $pageview; emit it once on first opt-in.
        if (
          !initialPageviewCaptured &&
          window.__mvInitialConsent !== 'granted' &&
          typeof window.posthog.capture === 'function'
        ) {
          initialPageviewCaptured = true;
          window.posthog.capture('$pageview');
        }
        if (typeof window.posthog.startSessionRecording === 'function') {
          window.posthog.startSessionRecording();
        }
      } else {
        if (typeof window.posthog.opt_out_capturing === 'function') {
          window.posthog.opt_out_capturing();
        }
        if (typeof window.posthog.stopSessionRecording === 'function') {
          window.posthog.stopSessionRecording();
        }
      }
    }
  } else {
    // eslint-disable-next-line no-console
    console.info('[mv-analytics:staging]', `consent:${state}`, {
      analytics_storage: state,
    });
  }

  if (typeof window.gtag === 'function') {
    window.gtag('consent', 'update', {
      analytics_storage: granted ? 'granted' : 'denied',
    });
  }
}

function injectBannerCSS() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
#${BANNER_ID} {
  --mv-cb-bg: var(--navy, #17003f);
  --mv-cb-text: var(--white, #fffff2);
  --mv-cb-border: rgba(255, 255, 242, 0.18);
  --mv-cb-link: var(--yellow-light, #fffbae);
  --mv-cb-btn-bg: var(--white, #fffff2);
  --mv-cb-btn-text: var(--navy, #17003f);
  position: fixed;
  left: 1.25rem;
  bottom: 1.25rem;
  z-index: 9999;
  width: min(24rem, calc(100vw - 2.5rem));
  box-sizing: border-box;
  padding: 1rem 1.125rem;
  background-color: var(--mv-cb-bg);
  color: var(--mv-cb-text);
  border: 1px solid var(--mv-cb-border);
  box-shadow: 0 12px 32px rgba(23, 0, 63, 0.35);
  font-family: "DM Mono", Arial, sans-serif;
  font-size: 0.8125rem;
  line-height: 1.45;
  letter-spacing: -0.01em;
}
#${BANNER_ID} p {
  margin: 0 0 0.875rem 0;
  color: var(--mv-cb-text);
}
#${BANNER_ID} a {
  color: var(--mv-cb-link);
  text-decoration: underline;
  text-underline-offset: 2px;
}
#${BANNER_ID} [data-mv-cb-actions] {
  display: flex;
  gap: 0.5rem;
}
#${BANNER_ID} button {
  flex: 1 1 0;
  appearance: none;
  cursor: pointer;
  padding: 0.55rem 0.85rem;
  font-family: inherit;
  font-size: 0.8125rem;
  font-weight: 500;
  line-height: 1.2;
  border: 1px solid var(--mv-cb-text);
  transition: opacity 0.15s ease;
}
#${BANNER_ID} button:hover {
  opacity: 0.88;
}
#${BANNER_ID} button:focus-visible,
#${BANNER_ID} a:focus-visible {
  outline: 2px solid var(--mv-cb-link);
  outline-offset: 2px;
}
#${BANNER_ID} [data-mv-cb-reject] {
  background-color: transparent;
  color: var(--mv-cb-text);
}
#${BANNER_ID} [data-mv-cb-accept] {
  background-color: var(--mv-cb-btn-bg);
  color: var(--mv-cb-btn-text);
}
@media (max-width: 480px) {
  #${BANNER_ID} {
    left: 0.75rem;
    right: 0.75rem;
    bottom: 0.75rem;
    width: auto;
  }
}
`;
  document.head.insertBefore(style, document.head.firstChild);
}

function hideBanner() {
  const existing = document.getElementById(BANNER_ID);
  if (existing) existing.remove();
}

function setChoice(state) {
  writeStorage(CONSENT_KEY, state);
  applyConsent(state);
  hideBanner();
}

export function openCookiePreferences() {
  injectBannerCSS();
  if (document.getElementById(BANNER_ID)) return;

  const banner = document.createElement('div');
  banner.id = BANNER_ID;
  banner.setAttribute('role', 'dialog');
  banner.setAttribute('aria-label', 'Cookie preferences');
  banner.setAttribute('aria-modal', 'false');

  const text = document.createElement('p');
  text.appendChild(
    document.createTextNode(
      'We use essential cookies and privacy-friendly analytics to improve ModernVivo. '
    )
  );
  const link = document.createElement('a');
  link.href = '/privacy-policy';
  link.textContent = 'Privacy Policy';
  text.appendChild(link);
  text.appendChild(document.createTextNode('.'));

  const actions = document.createElement('div');
  actions.setAttribute('data-mv-cb-actions', '');

  const rejectBtn = document.createElement('button');
  rejectBtn.type = 'button';
  rejectBtn.setAttribute('data-mv-cb-reject', '');
  rejectBtn.textContent = 'Reject';
  rejectBtn.addEventListener('click', () => setChoice('denied'));

  const acceptBtn = document.createElement('button');
  acceptBtn.type = 'button';
  acceptBtn.setAttribute('data-mv-cb-accept', '');
  acceptBtn.textContent = 'Accept';
  acceptBtn.addEventListener('click', () => setChoice('granted'));

  actions.appendChild(rejectBtn);
  actions.appendChild(acceptBtn);
  banner.appendChild(text);
  banner.appendChild(actions);

  document.body.appendChild(banner);
}

export function initConsent() {
  if (consentInitialized) return;
  consentInitialized = true;

  window.mvOpenCookiePreferences = openCookiePreferences;

  // Delegated listener covers footer/nav/page links across Barba transitions
  document.addEventListener('click', (e) => {
    if (e.target && e.target.closest && e.target.closest('[data-cookie-preferences]')) {
      e.preventDefault();
      openCookiePreferences();
    }
  });

  const stored = getConsent();
  if (stored === 'granted') {
    applyConsent('granted');
  } else if (stored === 'denied') {
    applyConsent('denied');
  } else if (navigator.globalPrivacyControl === true) {
    applyConsent('denied');
  } else {
    detectCountry().then((country) => {
      // Ignore if the visitor already made an explicit choice while geo lookup was in flight
      if (getConsent() !== null) return;
      if (country === 'US') {
        applyConsent('granted');
      } else {
        openCookiePreferences();
      }
    });
  }
}
