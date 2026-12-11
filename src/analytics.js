// -----------------------------------------
// ANALYTICS — hostname guard + micro-conversions (MV-1014, MV-1020)
// -----------------------------------------
// Production PostHog calls only run on www.modernvivo.com. On staging (webflow.io) or localhost,
// events log to console.info so QA can verify every event and consent transition without polluting
// production PostHog.

export const PROD_HOST = 'www.modernvivo.com';

let analyticsBound = false;
let calendlyOpenedOnPage = false;

export function isProdHost() {
  return window.location.hostname === PROD_HOST;
}

export function trackEvent(name, props = {}) {
  if (isProdHost()) {
    if (window.posthog && typeof window.posthog.capture === 'function') {
      window.posthog.capture(name, props);
    }
    return;
  }

  // eslint-disable-next-line no-console
  console.info('[mv-analytics:staging]', name, props);
}

export function trackPageleave() {
  trackEvent('$pageleave', { $current_url: window.location.href });
  calendlyOpenedOnPage = false;
}

export function trackCalendlyOpened() {
  if (calendlyOpenedOnPage) return;
  calendlyOpenedOnPage = true;
  trackEvent('calendly_opened', { pathname: window.location.pathname });
}

export function initAnalytics() {
  if (analyticsBound) return;
  analyticsBound = true;

  // Demo video play: capture phase because media `play` events do not bubble.
  // Deduped once per video element per pathname so pausing/resuming never double-counts.
  document.addEventListener(
    'play',
    (e) => {
      const video = e.target;
      if (!video || video.tagName !== 'VIDEO') return;

      const { pathname } = window.location;
      if (video.__mvPlayTrackedPath === pathname) return;
      video.__mvPlayTrackedPath = pathname;

      const bunnyHost = video.closest('[data-bunny-player-init]');
      const videoSrc =
        video.currentSrc ||
        video.getAttribute('src') ||
        (bunnyHost && bunnyHost.getAttribute('data-player-src')) ||
        '';

      trackEvent('demo_video_played', { pathname, video_src: videoSrc });
    },
    true
  );

  // Calendly iframe postMessage events (covers both [data-calendly] and lazy embeds)
  window.addEventListener('message', (e) => {
    if (e.origin !== 'https://calendly.com') return;
    const ev = e.data && typeof e.data === 'object' ? e.data.event : null;
    if (ev === 'calendly.event_type_viewed') {
      trackCalendlyOpened();
    } else if (ev === 'calendly.event_scheduled') {
      trackEvent('calendly_event_scheduled', { pathname: window.location.pathname });
    }
  });
}
