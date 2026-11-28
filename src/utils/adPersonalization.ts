import {
  ADSENSE_CONFIG,
  ensureAdSenseScriptLoaded,
} from '../config/adsense';

export interface AdPreferences {
  personalizedAdsEnabled: boolean;
  tagAffinities: Record<string, number>;
  updatedAt: string;
}

const AD_PREFS_STORAGE_KEY = 'evaad_ad_preferences_v1';

const DEFAULT_TAG_AFFINITIES: Record<string, number> = {
  INDIA: 4,
  TECH: 3,
  WORK: 2,
  SPORTS: 2,
  EDUCATION: 2,
};

declare global {
  interface Window {
    adsbygoogle?: unknown[] & { requestNonPersonalizedAds?: number };
  }
}

export function loadAdPreferences(): AdPreferences {
  try {
    const raw = localStorage.getItem(AD_PREFS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AdPreferences>;
      return {
        personalizedAdsEnabled:
          typeof parsed.personalizedAdsEnabled === 'boolean'
            ? parsed.personalizedAdsEnabled
            : true,
        tagAffinities:
          parsed.tagAffinities && typeof parsed.tagAffinities === 'object'
            ? parsed.tagAffinities
            : { ...DEFAULT_TAG_AFFINITIES },
        updatedAt: parsed.updatedAt || new Date().toISOString(),
      };
    }
  } catch {
    // Ignore storage error
  }
  return {
    personalizedAdsEnabled: true,
    tagAffinities: { ...DEFAULT_TAG_AFFINITIES },
    updatedAt: new Date().toISOString(),
  };
}

export function saveAdPreferences(prefs: AdPreferences): void {
  try {
    localStorage.setItem(AD_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage error
  }
  syncAdSensePrivacyFlags(prefs.personalizedAdsEnabled);
}

export function recordTagAffinity(
  currentPrefs: AdPreferences,
  tags: string[],
  weight = 1
): AdPreferences {
  if (!currentPrefs.personalizedAdsEnabled || !tags || tags.length === 0) {
    return currentPrefs;
  }
  const updatedAffinities = { ...currentPrefs.tagAffinities };
  for (const rawTag of tags) {
    const clean = rawTag.replace(/^#/, '').trim().toUpperCase();
    if (!clean || clean === 'ALL') continue;
    updatedAffinities[clean] = Math.min(99, (updatedAffinities[clean] || 0) + weight);
  }
  const next: AdPreferences = {
    ...currentPrefs,
    tagAffinities: updatedAffinities,
    updatedAt: new Date().toISOString(),
  };
  saveAdPreferences(next);
  return next;
}

export function getTopInterestTags(prefs: AdPreferences, limit = 5): string[] {
  return Object.entries(prefs.tagAffinities)
    .filter(([, score]) => score > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([tag]) => tag);
}

export function syncAdSensePrivacyFlags(personalizedAdsEnabled: boolean): void {
  ensureAdSenseScriptLoaded(personalizedAdsEnabled);
}

const AD_PACING_SEED_KEY = 'evaad_ad_pacing_seed_v1';
let memorySessionSeed: number | null = null;

function getSessionAdPacingSeed(): number {
  if (memorySessionSeed !== null) return memorySessionSeed;
  if (typeof window !== 'undefined') {
    try {
      const existing = window.sessionStorage.getItem(AD_PACING_SEED_KEY);
      if (existing) {
        const parsed = parseInt(existing, 10);
        if (!Number.isNaN(parsed)) {
          memorySessionSeed = parsed;
          return parsed;
        }
      }
      const generated = Math.floor(Math.random() * 1_000_000) + 1;
      window.sessionStorage.setItem(AD_PACING_SEED_KEY, String(generated));
      memorySessionSeed = generated;
      return generated;
    } catch {
      // Fallback to in-memory seed if sessionStorage is restricted
    }
  }
  memorySessionSeed = 48271;
  return memorySessionSeed;
}

function hashStepToRange(
  seed: number,
  feedKey: string,
  stepIndex: number,
  min: number,
  max: number
): number {
  const str = `${seed}:${feedKey}:${stepIndex}`;
  let hash = 2166136261;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const span = Math.max(1, max - min + 1);
  return min + (Math.abs(hash) % span);
}

/**
 * Computes randomized, session-stable Google AdSense placements between feed items.
 * - Spaces ads randomly every `minGap` to `maxGap` items (default: 6 to 10 items).
 * - Never places an ad before the user has scrolled past at least `minGap` items.
 * - Never places an ad after the very last item (`cursor < totalItems - 1`) so ads only appear *between* feed items.
 * - Caps total in-feed ads per view at `maxAds` (default: 3) so users are never frustrated.
 */
export function getVariableAdPlacements(
  totalItems: number,
  feedKey = 'default',
  minGap = ADSENSE_CONFIG.inFeedSpacing.minPostsBetweenAds,
  maxGap = ADSENSE_CONFIG.inFeedSpacing.maxPostsBetweenAds,
  maxAds = ADSENSE_CONFIG.inFeedSpacing.maxAdsPerFeed
): Map<number, number> {
  const placements = new Map<number, number>();
  if (totalItems <= minGap) {
    return placements;
  }

  const seed = getSessionAdPacingSeed();
  let cursor = -1;
  let slotIndex = 0;

  while (cursor < totalItems - 1 && slotIndex < maxAds) {
    const gap = hashStepToRange(seed, feedKey, slotIndex, minGap, maxGap);
    cursor += gap;
    // Only place an ad *between* feed items (never dangling after the final card)
    if (cursor < totalItems - 1) {
      placements.set(cursor, slotIndex);
      slotIndex += 1;
    }
  }

  return placements;
}
