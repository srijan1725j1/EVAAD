import React, { useState, useEffect, useRef } from 'react';
import { Debate, Argument } from '../types';
import { MessageCircle, Share2, Check, Heart, Flame, Flag, ThumbsUp, ThumbsDown, Eye, Trash2 } from 'lucide-react';
import { formatCompactNumber, formatRelativeTime } from '../utils/format';
import { TranslatedTextBlock } from './TranslatedTextBlock';
import { useTheme } from '../contexts/ThemeContext';
import { useLanguage } from '../contexts/LanguageContext';
import { copyToClipboard, getShareUrl } from '../utils/clipboard';

interface TopicCardProps {
  debate: Debate;
  argumentsList: Argument[];
  eager?: boolean;
  isLiked?: boolean;
  isReported?: boolean;
  isTrending?: boolean;
  trendRank?: number;
  isAdmin?: boolean;
  userVote?: 'for' | 'against';
  onVote?: (side: 'for' | 'against') => void;
  onToggleLike?: (debateId: string) => void;
  onReportDebate?: (debate: Debate) => void;
  onDeleteDebate?: (debateId: string) => void;
  onSelect: (debate: Debate, targetArgId?: string) => void;
  onSelectTag?: (tag: string) => void;
  onOpenOriginalPost?: (postId: string) => void;
}

const TopicCardComponent: React.FC<TopicCardProps> = ({
  debate,
  argumentsList,
  eager = false,
  isLiked = false,
  isReported = false,
  isTrending = false,
  trendRank,
  isAdmin = false,
  userVote,
  onVote,
  onToggleLike,
  onReportDebate,
  onDeleteDebate,
  onSelect,
}) => {
  const { isDark } = useTheme();
  const { t, registerTextsForTranslation, getTranslatedEntry, isShowingOriginal } = useLanguage();
  const [copied, setCopied] = useState(false);
  const cardRef = useRef<HTMLElement | null>(null);
  const [isVisible, setIsVisible] = useState<boolean>(() => {
    if (eager) return true;
    if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') {
      return true;
    }
    return false;
  });

  // Observe card entry into viewport (with 250px pre-fetch margin) to lazy-hydrate content and translations
  useEffect(() => {
    if (isVisible) return;
    const node = cardRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setIsVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting || entry.intersectionRatio > 0) {
            setIsVisible(true);
            observer.disconnect();
            break;
          }
        }
      },
      {
        root: null,
        rootMargin: '250px 0px',
        threshold: 0.01,
      }
    );

    observer.observe(node);
    return () => {
      observer.disconnect();
    };
  }, [isVisible]);

  const itemKey = `feed_debate_${debate.id}`;
  const showingOriginal = isShowingOriginal(itemKey);

  // Select top argument from the existing database for this debate (computed once visible)
  const primaryArgument = React.useMemo(() => {
    if (!isVisible || !argumentsList || argumentsList.length === 0) {
      return null;
    }
    const validArgs = argumentsList.filter(
      (a) =>
        a &&
        a.debateId === debate.id &&
        (a.side === 'for' || a.side === 'against') &&
        typeof a.content === 'string' &&
        a.content.trim().length > 0 &&
        typeof a.author?.name === 'string' &&
        a.author.name.trim().length > 0
    );
    if (validArgs.length === 0) {
      return null;
    }
    const sorted = [...validArgs].sort((a, b) => (b.likes || 0) - (a.likes || 0));
    return sorted[0];
  }, [isVisible, argumentsList, debate.id]);

  // Defer batch translation registration until the card approaches the viewport
  useEffect(() => {
    if (!isVisible) return;
    const textsToRegister: string[] = [];
    if (debate.imageCaption) {
      textsToRegister.push(debate.imageCaption);
    }
    if (primaryArgument?.content) {
      textsToRegister.push(primaryArgument.content);
    }
    if (textsToRegister.length > 0) {
      registerTextsForTranslation(textsToRegister);
    }
  }, [isVisible, debate.imageCaption, primaryArgument?.content, registerTextsForTranslation]);

  const captionEntry = isVisible && debate.imageCaption ? getTranslatedEntry(debate.imageCaption) : null;
  const displayCaption =
    showingOriginal || !captionEntry?.translatedText
      ? debate.imageCaption
      : captionEntry.translatedText;

  const rawPrimaryContent = primaryArgument?.content?.trim() || '';
  const primaryArgEntry = isVisible && rawPrimaryContent ? getTranslatedEntry(rawPrimaryContent) : null;
  const displayPrimaryArgContent =
    primaryArgument && (showingOriginal || !primaryArgEntry?.translatedText)
      ? rawPrimaryContent
      : primaryArgEntry?.translatedText || rawPrimaryContent;

  const totalVotes = debate.forVotes + debate.againstVotes;
  const forPercent =
    totalVotes > 0 ? Math.round((debate.forVotes / totalVotes) * 100) : 50;
  const againstPercent = 100 - forPercent;

  const handleShare = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const url = getShareUrl(debate.id);
    const success = await copyToClipboard(url);
    if (success) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  if (!isVisible) {
    return (
      <article
        ref={cardRef}
        onClick={() => onSelect(debate)}
        aria-label={debate.title}
        className={`feed-item post-item flex flex-col w-full px-3.5 sm:px-5 py-3 sm:py-3.5 min-h-[124px] cursor-pointer border-b border-slate-200 dark:border-[#141928] ${
          isDark ? 'bg-transparent' : 'bg-transparent'
        }`}
      >
        <div className="w-full flex items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2">
            <div className={`w-4 h-4 rounded-full ${isDark ? 'bg-slate-800' : 'bg-slate-200'}`} />
            <div className={`h-3 w-28 rounded ${isDark ? 'bg-slate-800/80' : 'bg-slate-200'}`} />
          </div>
          <div className={`h-3 w-14 rounded ${isDark ? 'bg-slate-800/60' : 'bg-slate-200'}`} />
        </div>
        <div className={`h-4 w-5/6 rounded mb-1.5 ${isDark ? 'bg-slate-800/90' : 'bg-slate-200'}`} />
        <div className={`h-3.5 w-2/3 rounded mb-3 ${isDark ? 'bg-slate-800/60' : 'bg-slate-100'}`} />
        <div className={`w-full h-1.5 rounded-full mt-auto ${isDark ? 'bg-[#111827]' : 'bg-slate-200'}`} />
      </article>
    );
  }

  return (
    <article
      ref={cardRef}
      onClick={() => onSelect(debate)}
      className={`feed-item post-item flex flex-col w-full group px-3.5 sm:px-5 py-3 sm:py-3.5 transition-colors duration-100 cursor-pointer border-b border-slate-200 dark:border-[#141928] ${
        isDark
          ? 'bg-transparent hover:bg-white/[0.02]'
          : 'bg-transparent hover:bg-slate-50/80'
      }`}
    >
      {/* Top Metadata Row: Author · Time + Views */}
      <header className="w-full flex items-center justify-between gap-2 mb-1">
        <div className="flex items-center gap-1.5 min-w-0 text-xs">
          <div
            className="w-4 h-4 rounded-full flex items-center justify-center font-bold text-[8px] text-white shrink-0"
            style={{ backgroundColor: debate.author.avatarColor }}
          >
            {debate.author.initials}
          </div>

          <span className={`font-medium truncate ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
            {debate.author.name}
          </span>
          {debate.author.handle &&
            debate.author.handle !== debate.author.name &&
            debate.author.handle !== `@${debate.author.name.replace(/^u\//, '')}` && (
              <span className={`font-mono truncate ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>
                {debate.author.handle}
              </span>
            )}
          <span className={isDark ? 'text-slate-600' : 'text-slate-300'}>·</span>
          <time
            dateTime={debate.createdAt}
            className={`font-mono shrink-0 tabular-nums ${isDark ? 'text-slate-500' : 'text-slate-400'}`}
          >
            {formatRelativeTime(debate.createdAt)}
          </time>
        </div>

        {/* Compact Views Symbol & Optional Trending Indicator */}
        <div className={`text-xs font-mono shrink-0 flex items-center gap-2 tabular-nums ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
          {isTrending && (
            <span className="inline-flex items-center gap-1 text-amber-500 dark:text-amber-400 text-[11px] font-bold">
              <Flame className="w-3 h-3 fill-amber-500 text-amber-500" />
              <span>{trendRank ? `#${trendRank}` : t('trending')}</span>
            </span>
          )}
          <div
            className="inline-flex items-center gap-1"
            title={`${formatCompactNumber(debate.views)} ${t('views')}`}
          >
            <Eye className="w-3.5 h-3.5 opacity-75 shrink-0" />
            <span className={`font-semibold ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
              {formatCompactNumber(debate.views)}
            </span>
          </div>
          {isAdmin && onDeleteDebate && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDeleteDebate(debate.id);
              }}
              title="Admin: Delete debate"
              className="p-1 rounded-md text-rose-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </header>

      {/* Main Content Block: Prominent Debate Title + Argument Preview Directly Beneath Title */}
      <div className="w-full mb-2.5">
        <TranslatedTextBlock
          itemId={itemKey}
          originalText={debate.title}
          maxLines={6}
          headingHref={`/?debate=${encodeURIComponent(debate.id)}`}
          headingClassName={`text-[16px] sm:text-[17.5px] font-bold leading-[1.35] tracking-[-0.01em] transition-colors ${
            isDark ? 'text-slate-50 group-hover:text-white' : 'text-slate-900 group-hover:text-black'
          }`}
          onHeadingClick={(e) => {
            e.preventDefault();
            onSelect(debate);
          }}
        />

        {/* Argument Preview Directly Beneath the Title */}
        {primaryArgument && displayPrimaryArgContent && (
          <div
            role="button"
            tabIndex={0}
            onClick={(e) => {
              e.stopPropagation();
              onSelect(debate, primaryArgument.id);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.stopPropagation();
                e.preventDefault();
                onSelect(debate, primaryArgument.id);
              }
            }}
            title="Click to read full argument in debate"
            className={`mt-1.5 text-left text-[13.5px] sm:text-[14px] leading-relaxed line-clamp-2 rounded transition-colors ${
              isDark
                ? 'text-slate-300 hover:text-slate-100'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span
              className={`inline-flex items-center align-middle mr-1 ${
                primaryArgument.side === 'for'
                  ? 'text-[#0284c7] dark:text-[#38bdf8]'
                  : 'text-[#be123c] dark:text-[#fb7185]'
              }`}
              title={primaryArgument.side === 'for' ? t('for') : t('against')}
            >
              {primaryArgument.side === 'for' ? (
                <ThumbsUp className="w-3.5 h-3.5" />
              ) : (
                <ThumbsDown className="w-3.5 h-3.5" />
              )}
            </span>
            <span className={`font-mono text-xs mr-1.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              ({primaryArgument.author.name}):
            </span>
            <span>{displayPrimaryArgContent}</span>
          </div>
        )}

        {/* Real Image or Video Attachment */}
        {(debate.videoUrl || debate.imageUrl) && (
          <div
            onClick={(e) => {
              if (debate.videoUrl) {
                e.stopPropagation();
              }
            }}
            className={`relative w-full mt-2.5 rounded-xl overflow-hidden border ${
              isDark ? 'border-[#161f36] bg-[#04070e]' : 'border-slate-200 bg-slate-50'
            }`}
          >
            {debate.videoUrl ? (
              <div className="relative w-full aspect-video max-h-64 bg-black overflow-hidden">
                <video
                  src={debate.videoUrl}
                  poster={debate.imageUrl}
                  controls
                  playsInline
                  preload="metadata"
                  className="w-full h-full object-cover block"
                />
                <span className="pointer-events-none absolute top-2.5 left-2.5 px-2 py-0.5 rounded-md bg-black/75 backdrop-blur-xs border border-white/15 text-[10px] font-mono font-bold uppercase tracking-wider text-sky-400">
                  Video
                </span>
              </div>
            ) : (
              <div className="relative w-full aspect-video max-h-64 bg-black overflow-hidden">
                <img
                  src={debate.imageUrl}
                  alt={debate.title}
                  className="w-full h-full object-cover block"
                  loading="lazy"
                />
              </div>
            )}
            {displayCaption && (
              <p
                className={`px-3 py-1.5 text-[11px] border-t line-clamp-2 ${
                  isDark
                    ? 'text-slate-400 bg-[#060a14] border-[#141b2e]'
                    : 'text-slate-600 bg-slate-100 border-slate-200'
                }`}
              >
                {displayCaption}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Footer: Poll Bar with For/Against Percentages at Both Ends + Equally Spaced Action Buttons */}
      <footer className="w-full flex flex-col pt-0.5 gap-2">
        {/* Poll Row: For % at Left End, Two-Sided Poll Bar in Center, Against % at Right End */}
        <div className="w-full flex items-center gap-2 font-mono text-[11px] sm:text-xs tabular-nums">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (onVote) {
                onVote('for');
              } else {
                onSelect(debate);
              }
            }}
            aria-pressed={userVote === 'for'}
            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              userVote === 'for'
                ? 'bg-[#0284c7]/15 dark:bg-[#38bdf8]/15 text-[#0284c7] dark:text-[#38bdf8] ring-1 ring-[#0284c7]/40 dark:ring-[#38bdf8]/40 font-bold'
                : 'text-[#0284c7] dark:text-[#38bdf8] font-semibold hover:bg-[#0284c7]/10 dark:hover:bg-[#38bdf8]/10'
            }`}
            title={
              userVote === 'for'
                ? `You voted For (${forPercent}% of votes) · Click to undo`
                : `Vote For (${forPercent}% of current votes)`
            }
          >
            {userVote === 'for' && <Check className="w-3 h-3 stroke-[3]" />}
            <ThumbsUp className={`w-3.5 h-3.5 ${userVote === 'for' ? 'fill-current/20' : ''}`} />
            <span>{forPercent}%</span>
          </button>

          {/* Clean Two-Sided Poll Bar */}
          <div
            className={`flex-1 h-1.5 sm:h-2 rounded-full overflow-hidden flex ${
              isDark ? 'bg-[#111827]' : 'bg-slate-200'
            }`}
            role="progressbar"
            aria-valuenow={forPercent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`Current vote distribution: ${forPercent}% For, ${againstPercent}% Against`}
            title={`Current vote distribution: ${forPercent}% For · ${againstPercent}% Against`}
          >
            <div
              className="h-full bg-[#0284c7] dark:bg-[#0ea5e9] transition-all duration-300"
              style={{ width: `${forPercent}%` }}
            />
            <div
              className="h-full bg-[#be123c] dark:bg-[#f43f5e] transition-all duration-300"
              style={{ width: `${againstPercent}%` }}
            />
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (onVote) {
                onVote('against');
              } else {
                onSelect(debate);
              }
            }}
            aria-pressed={userVote === 'against'}
            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              userVote === 'against'
                ? 'bg-[#be123c]/15 dark:bg-[#fb7185]/15 text-[#be123c] dark:text-[#fb7185] ring-1 ring-[#be123c]/40 dark:ring-[#fb7185]/40 font-bold'
                : 'text-[#be123c] dark:text-[#fb7185] font-semibold hover:bg-[#be123c]/10 dark:hover:bg-[#fb7185]/10'
            }`}
            title={
              userVote === 'against'
                ? `You voted Against (${againstPercent}% of votes) · Click to undo`
                : `Vote Against (${againstPercent}% of current votes)`
            }
          >
            <span>{againstPercent}%</span>
            <ThumbsDown className={`w-3.5 h-3.5 ${userVote === 'against' ? 'fill-current/20' : ''}`} />
            {userVote === 'against' && <Check className="w-3 h-3 stroke-[3]" />}
          </button>
        </div>

        {/* Bottom Row: Equal Distance Between All Action Buttons */}
        <div className={`w-full flex items-center justify-between text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
          {/* Like Button */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleLike?.(debate.id);
            }}
            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              isLiked ? 'text-rose-500 font-semibold' : 'hover:text-rose-500 hover:bg-rose-500/10'
            }`}
            title={isLiked ? 'Unlike debate' : 'Like debate'}
          >
            <Heart
              className={`w-3.5 h-3.5 transition-transform active:scale-125 ${
                isLiked ? 'fill-rose-500 text-rose-500' : ''
              }`}
            />
            <span className="tabular-nums font-mono text-[11px] sm:text-xs">
              {formatCompactNumber(debate.likes)}
            </span>
          </button>

          {/* Arguments / Comments Count */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSelect(debate);
            }}
            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              isDark ? 'hover:text-slate-200 hover:bg-white/[0.05]' : 'hover:text-slate-800 hover:bg-slate-100'
            }`}
            title={t('arguments')}
          >
            <MessageCircle className="w-3.5 h-3.5" />
            <span className="tabular-nums font-mono text-[11px] sm:text-xs">
              {formatCompactNumber(argumentsList.length)}
            </span>
          </button>

          {/* Share Button */}
          <button
            type="button"
            onClick={handleShare}
            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              isDark ? 'hover:text-slate-200 hover:bg-white/[0.05]' : 'hover:text-slate-800 hover:bg-slate-100'
            }`}
            title={t('share')}
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <Share2 className="w-3.5 h-3.5" />
            )}
          </button>

          {/* Anonymous Report Button */}
          {onReportDebate && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onReportDebate(debate);
              }}
              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                isReported
                  ? 'text-amber-500 font-semibold bg-amber-500/10'
                  : isDark
                  ? 'hover:text-rose-400 hover:bg-rose-500/10'
                  : 'hover:text-rose-600 hover:bg-rose-50'
              }`}
              title={
                isReported
                  ? 'Flagged anonymously for moderation'
                  : 'Report debate anonymously (zero identity link)'
              }
            >
              <Flag className={`w-3.5 h-3.5 ${isReported ? 'fill-amber-500/30' : ''}`} />
              <span className="hidden sm:inline text-[11px] font-mono">
                {isReported ? 'Reported' : 'Report'}
              </span>
            </button>
          )}
        </div>
      </footer>
    </article>
  );
};

export const TopicCard = React.memo(TopicCardComponent);

