import React, { useState, useEffect, useRef } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { useTheme } from '../contexts/ThemeContext';
import { AdPreferences } from '../utils/adPersonalization';
import {
  ADSENSE_CONFIG,
  AdPlacementType,
  getAdSlotIdForPlacement,
  isAdPlacementConfigured,
  isValidPublisherId,
  isValidAdSlotId,
  ensureAdSenseScriptLoaded,
  hasAdSenseScriptFailed,
  onAdSenseScriptStatus,
} from '../config/adsense';

export interface AdUnitCardProps {
  /** Placement location key mapped to ADSENSE_CONFIG.adSlots */
  placement: AdPlacementType;
  /** Optional explicit AdSense slot ID override (defaults to ADSENSE_CONFIG.adSlots[placement]) */
  slotIdOverride?: string;
  /** Optional sequential index for in-feed slots */
  slotIndex?: number;
  /** Optional user ad preferences (controls personalized vs non-personalized AdSense requests) */
  adPreferences?: AdPreferences;
  /** Optional contextual tags */
  contextualTags?: string[];
  /** Optional callback to open Ad Preferences modal */
  onOpenAdSettings?: () => void;
  /** Optional additional wrapper className */
  className?: string;
}

/**
 * Reusable, Google AdSense policy-compliant responsive ad component for evaad.
 *
 * Uses the exact Google AdSense snippets provided:
 * 1. Display Ad (1290014362):
 *    <ins class="adsbygoogle" style="display:block" data-ad-client="ca-pub-8666838424059257" data-ad-slot="1290014362" data-ad-format="auto" data-full-width-responsive="true"></ins>
 * 2. In-Feed Ad (6115799786):
 *    <ins class="adsbygoogle" style="display:block" data-ad-format="fluid" data-ad-layout-key="-fb+5w+4e-db+86" data-ad-client="ca-pub-8666838424059257" data-ad-slot="6115799786"></ins>
 * 3. In-Article Ad (5020329638):
 *    <ins class="adsbygoogle" style="display:block; text-align:center;" data-ad-layout="in-article" data-ad-format="fluid" data-ad-client="ca-pub-8666838424059257" data-ad-slot="5020329638"></ins>
 */
export const AdUnitCard: React.FC<AdUnitCardProps> = ({
  placement,
  slotIdOverride,
  adPreferences,
  onOpenAdSettings,
  className = '',
}) => {
  const { isDark } = useTheme();
  const insRef = useRef<HTMLModElement | null>(null);
  const pushedRef = useRef(false);

  const publisherId = ADSENSE_CONFIG.publisherId;
  const resolvedSlotId = (slotIdOverride || getAdSlotIdForPlacement(placement)).trim();

  const isConfigured = slotIdOverride
    ? isValidPublisherId(publisherId) && isValidAdSlotId(resolvedSlotId)
    : isAdPlacementConfigured(placement);

  const [adStatus, setAdStatus] = useState<'loading' | 'filled' | 'hidden'>(() =>
    !isConfigured || hasAdSenseScriptFailed() ? 'hidden' : 'loading'
  );

  const personalizedEnabled = adPreferences?.personalizedAdsEnabled ?? true;

  // Listen for global AdSense script load errors (e.g. ad blocker)
  useEffect(() => {
    if (!isConfigured) {
      setAdStatus('hidden');
      return;
    }
    if (hasAdSenseScriptFailed()) {
      setAdStatus('hidden');
      return;
    }
    return onAdSenseScriptStatus((failed) => {
      if (failed) {
        setAdStatus('hidden');
      }
    });
  }, [isConfigured]);

  // Push exact AdSense unit and observe fill status so unfilled/blocked slots collapse cleanly
  useEffect(() => {
    if (!isConfigured || adStatus === 'hidden') return;

    const insElement = insRef.current;
    if (!insElement) return;

    ensureAdSenseScriptLoaded(personalizedEnabled);

    const checkElementStatus = () => {
      const status = insElement.getAttribute('data-ad-status');

      if (status === 'unfilled') {
        setAdStatus('hidden');
        return;
      }

      if (status === 'filled') {
        setAdStatus('filled');
        return;
      }
    };

    const observer = new MutationObserver(() => {
      checkElementStatus();
    });

    observer.observe(insElement, {
      attributes: true,
      attributeFilter: ['data-ad-status', 'data-adsbygoogle-status', 'style'],
      childList: true,
    });

    if (!pushedRef.current) {
      try {
        (window.adsbygoogle = window.adsbygoogle || []).push({});
        pushedRef.current = true;
      } catch {
        setAdStatus('hidden');
        observer.disconnect();
        return;
      }
    }

    // Fallback check: if AdSense does not explicitly fill the slot, collapse cleanly
    const fallbackTimer = window.setTimeout(() => {
      const status = insElement.getAttribute('data-ad-status');
      if (status !== 'filled') {
        setAdStatus('hidden');
      }
    }, 5000);

    return () => {
      observer.disconnect();
      window.clearTimeout(fallbackTimer);
    };
  }, [isConfigured, adStatus, personalizedEnabled]);

  // Unmount completely when unconfigured, blocked, or unfilled
  if (!isConfigured || adStatus === 'hidden') {
    return null;
  }

  const isInFeed = placement === 'infeed-debate' || placement === 'infeed-post';
  const isInArticle = placement === 'debate-detail' || placement === 'content-page';
  const isSidebar = placement === 'sidebar';
  const isFilled = adStatus === 'filled';

  // While waiting for AdSense to measure and fill, preserve 100% width so adsbygoogle.js can measure slot width,
  // but collapse vertical height so an unfilled or pending slot never renders a blank box in the feed.
  const containerClasses = !isFilled
    ? 'w-full max-w-full clear-both max-h-0 overflow-hidden opacity-0 pointer-events-none m-0 p-0 border-0'
    : isInFeed
    ? `relative z-10 w-full max-w-full overflow-hidden clear-both px-3.5 sm:px-5 py-3.5 sm:py-4 border-b transition-colors ${
        isDark
          ? 'border-[#141928] bg-[#070b16]/80'
          : 'border-slate-200 bg-slate-50/60'
      }`
    : isSidebar
    ? `relative z-10 w-full max-w-full overflow-hidden clear-both mt-4 rounded-2xl border p-3.5 transition-colors ${
        isDark
          ? 'bg-[#070a14] border-[#1a2236]'
          : 'bg-white border-slate-200 shadow-2xs'
      }`
    : `relative z-10 w-full max-w-full overflow-hidden clear-both my-3.5 sm:my-4 rounded-2xl border px-3.5 sm:px-5 py-3 sm:py-3.5 transition-colors ${
        isDark
          ? 'bg-[#070b16]/90 border-[#141928]'
          : 'bg-white border-slate-200 shadow-2xs'
      }`;

  return (
    <aside
      aria-label="Advertisement"
      aria-hidden={!isFilled}
      className={`${containerClasses} ${isFilled ? className : ''}`.trim()}
    >
      {/* Distinct Policy-Compliant "Advertisement" Header (only shown once Google fills the ad) */}
      {isFilled && (
        <div
          className={`flex items-center justify-between gap-2 mb-2 pb-1.5 border-b text-[10px] font-mono uppercase tracking-wider select-none ${
            isDark
              ? 'border-[#141b2d] text-slate-400'
              : 'border-slate-100 text-slate-500'
          }`}
        >
          <span className="font-semibold">Advertisement</span>

          {onOpenAdSettings && (
            <button
              type="button"
              onClick={onOpenAdSettings}
              title="Manage Ad Preferences"
              className={`inline-flex items-center gap-1 text-[10px] font-mono normal-case tracking-normal transition-colors cursor-pointer ${
                isDark
                  ? 'text-slate-400 hover:text-sky-400'
                  : 'text-slate-500 hover:text-sky-600'
              }`}
            >
              <SlidersHorizontal className="w-3 h-3" />
              <span>Ad Settings</span>
            </button>
          )}
        </div>
      )}

      {/* Exact Google AdSense <ins> markup for In-feed (6115799786), In-article (5020329638), or Display (1290014362) */}
      <div className="w-full max-w-full overflow-hidden">
        {isInFeed ? (
          <ins
            ref={insRef}
            className="adsbygoogle"
            style={{ display: 'block' }}
            data-ad-format="fluid"
            data-ad-layout-key={ADSENSE_CONFIG.inFeedLayoutKey}
            data-ad-client={publisherId}
            data-ad-slot={resolvedSlotId}
          />
        ) : isInArticle ? (
          <ins
            ref={insRef}
            className="adsbygoogle"
            style={{ display: 'block', textAlign: 'center' }}
            data-ad-layout="in-article"
            data-ad-format="fluid"
            data-ad-client={publisherId}
            data-ad-slot={resolvedSlotId}
          />
        ) : (
          <ins
            ref={insRef}
            className="adsbygoogle"
            style={{ display: 'block' }}
            data-ad-client={publisherId}
            data-ad-slot={resolvedSlotId}
            data-ad-format="auto"
            data-full-width-responsive="true"
          />
        )}
      </div>
    </aside>
  );
};
