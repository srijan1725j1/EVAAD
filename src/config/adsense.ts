/**
 * Centralized Google AdSense Configuration for evaad
 *
 * Uses the exact Google AdSense Publisher ID and Ad Unit Slot IDs provided in code:
 * - Publisher ID: ca-pub-8666838424059257
 * - Display Ad Slot: 1290014362 (auto format, full-width responsive)
 * - In-Feed Ad Slot: 6115799786 (fluid format, layout-key -fb+5w+4e-db+86)
 * - In-Article Ad Slot: 5020329638 (fluid format, in-article layout)
 */

export type AdPlacementType =
  | 'homepage-hero-banner'
  | 'infeed-debate'
  | 'debate-detail'
  | 'infeed-post'
  | 'sidebar'
  | 'content-page';

export interface AdSenseConfig {
  /** Google AdSense Publisher ID */
  publisherId: string;
  /** Individual Ad Unit Slot IDs */
  adSlots: {
    /** Homepage: Display banner ad */
    homepageHeroBanner: string;
    /** Homepage: In-feed ad displayed randomly after every 6–10 debate posts */
    homepageInFeed: string;
    /** Debate Detail Page: In-article ad displayed after the main debate content, before arguments */
    debateDetail: string;
    /** Posts Feed: In-feed ad displayed randomly after every 6–10 social posts */
    postsInFeed: string;
    /** Desktop Right Sidebar: Responsive display ad unit */
    sidebar: string;
    /** Other Content Pages (Trending page, About, Community Guidelines): In-article ad unit */
    contentPage: string;
  };
  /** Google AdSense In-feed layout key for fluid In-feed ad units */
  inFeedLayoutKey: string;
  /** Feed pacing configuration for in-feed advertisements (randomized 6–10 items so users are never frustrated) */
  inFeedSpacing: {
    minPostsBetweenAds: number;
    maxPostsBetweenAds: number;
    maxAdsPerFeed: number;
  };
}

export const ADSENSE_CONFIG: AdSenseConfig = {
  publisherId: 'ca-pub-8666838424059257',
  adSlots: {
    homepageHeroBanner: '1290014362',
    homepageInFeed: '6115799786',
    debateDetail: '5020329638',
    postsInFeed: '6115799786',
    sidebar: '1290014362',
    contentPage: '5020329638',
  },
  inFeedLayoutKey: '-fb+5w+4e-db+86',
  inFeedSpacing: {
    minPostsBetweenAds: 6,
    maxPostsBetweenAds: 10,
    maxAdsPerFeed: 3,
  },
};

/**
 * Resolves the configured AdSense slot ID for a given placement type.
 */
export function getAdSlotIdForPlacement(placement: AdPlacementType): string {
  switch (placement) {
    case 'homepage-hero-banner':
      return ADSENSE_CONFIG.adSlots.homepageHeroBanner;
    case 'infeed-debate':
      return ADSENSE_CONFIG.adSlots.homepageInFeed;
    case 'debate-detail':
      return ADSENSE_CONFIG.adSlots.debateDetail;
    case 'infeed-post':
      return ADSENSE_CONFIG.adSlots.postsInFeed;
    case 'sidebar':
      return ADSENSE_CONFIG.adSlots.sidebar;
    case 'content-page':
      return ADSENSE_CONFIG.adSlots.contentPage;
  }
}

/**
 * Checks whether the Publisher ID is a valid AdSense publisher ID.
 */
export function isValidPublisherId(
  publisherId: string = ADSENSE_CONFIG.publisherId
): boolean {
  return /^ca-pub-\d{10,20}$/.test(publisherId.trim());
}

/**
 * Checks whether an individual Ad Unit Slot ID is a valid numeric AdSense slot ID.
 */
export function isValidAdSlotId(slotId: string): boolean {
  return /^\d{6,20}$/.test(slotId.trim());
}

/**
 * Returns true when both the Publisher ID and the target placement's Slot ID are valid.
 */
export function isAdPlacementConfigured(placement: AdPlacementType): boolean {
  const slotId = getAdSlotIdForPlacement(placement);
  return isValidPublisherId(ADSENSE_CONFIG.publisherId) && isValidAdSlotId(slotId);
}

let scriptLoadFailed = false;
let scriptLoadListeners: Array<(failed: boolean) => void> = [];

export function hasAdSenseScriptFailed(): boolean {
  return scriptLoadFailed;
}

export function onAdSenseScriptStatus(cb: (failed: boolean) => void): () => void {
  scriptLoadListeners.push(cb);
  return () => {
    scriptLoadListeners = scriptLoadListeners.filter((fn) => fn !== cb);
  };
}

function notifyScriptListeners(failed: boolean) {
  scriptLoadFailed = failed;
  scriptLoadListeners.forEach((cb) => cb(failed));
}

/**
 * Ensures the Google AdSense script in `<head>` is loaded at most once across SPA route navigations
 * and attaches error listeners to detect ad blockers cleanly.
 */
export function ensureAdSenseScriptLoaded(personalizedAdsEnabled = true): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  try {
    const queue = (window.adsbygoogle = window.adsbygoogle || []);
    queue.requestNonPersonalizedAds = personalizedAdsEnabled ? 0 : 1;

    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src*="pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"], script[data-evaad-adsense="true"]'
    );

    if (existingScript) {
      if (!existingScript.dataset.evaadListenerAttached) {
        existingScript.dataset.evaadListenerAttached = 'true';
        existingScript.addEventListener('error', () => {
          notifyScriptListeners(true);
        });
      }
      return;
    }

    if (isValidPublisherId(ADSENSE_CONFIG.publisherId)) {
      const script = document.createElement('script');
      script.async = true;
      script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(
        ADSENSE_CONFIG.publisherId
      )}`;
      script.crossOrigin = 'anonymous';
      script.setAttribute('data-evaad-adsense', 'true');
      script.dataset.evaadListenerAttached = 'true';
      script.addEventListener('error', () => {
        notifyScriptListeners(true);
      });
      document.head.appendChild(script);
    }
  } catch {
    notifyScriptListeners(true);
  }
}
