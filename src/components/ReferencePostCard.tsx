import React from 'react';
import { ReferencePostEmbed } from '../types';
import { Quote, ExternalLink, Play } from 'lucide-react';
import { useTheme } from '../contexts/ThemeContext';
import { formatRelativeTime } from '../utils/format';
import { TranslatedTextBlock } from './TranslatedTextBlock';

interface ReferencePostCardProps {
  reference: ReferencePostEmbed;
  compact?: boolean;
  onOpenOriginalPost?: (postId: string) => void;
}

export const ReferencePostCard: React.FC<ReferencePostCardProps> = ({
  reference,
  compact = false,
  onOpenOriginalPost,
}) => {
  const { isDark } = useTheme();

  return (
    <div
      onClick={(e) => {
        if (onOpenOriginalPost) {
          e.stopPropagation();
          onOpenOriginalPost(reference.postId);
        }
      }}
      className={`border-l-2 pl-3 py-1 transition-colors ${
        onOpenOriginalPost ? 'cursor-pointer' : ''
      } ${
        isDark
          ? 'border-[#1e293b] hover:border-sky-500/50 text-slate-300'
          : 'border-slate-300 hover:border-sky-500/50 text-slate-700'
      }`}
    >
      {/* Top Attribution: Original Post Author & Time */}
      <div className="flex items-center justify-between gap-2 mb-0.5">
        <div className="flex items-center gap-1.5 min-w-0 text-xs">
          <Quote className="w-3 h-3 text-sky-500 dark:text-sky-400 shrink-0" />
          <span
            className={`font-mono font-medium truncate ${
              isDark ? 'text-slate-300' : 'text-slate-700'
            }`}
          >
            {reference.authorName || reference.authorHandle}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span
            className={`text-[11px] font-mono tabular-nums ${
              isDark ? 'text-slate-500' : 'text-slate-400'
            }`}
          >
            {formatRelativeTime(reference.createdAt)}
          </span>
          {onOpenOriginalPost && (
            <span
              title="View original post in Posts section"
              className={`inline-flex items-center gap-0.5 text-[10px] font-mono font-semibold ${
                isDark ? 'text-sky-400 hover:text-sky-300' : 'text-sky-600 hover:text-sky-700'
              }`}
            >
              <ExternalLink className="w-3 h-3" />
            </span>
          )}
        </div>
      </div>

      {/* Quoted Statement / Post Content */}
      <div
        className={`text-[13px] sm:text-[13.5px] leading-relaxed ${
          isDark ? 'text-slate-300' : 'text-slate-700'
        }`}
      >
        <TranslatedTextBlock
          itemId={`ref_post_${reference.postId}`}
          originalText={reference.content}
          maxLines={compact ? 3 : 6}
        />
      </div>

      {/* Optional Media Preview */}
      {!compact && reference.imageUrl && (
        <div className="mt-2 rounded-lg overflow-hidden border border-slate-200 dark:border-[#182238] max-h-44">
          <img
            src={reference.imageUrl}
            alt="Referenced attachment"
            className="w-full h-auto max-h-44 object-cover"
            loading="lazy"
          />
        </div>
      )}

      {!compact && reference.videoUrl && (
        <div className="mt-2 rounded-lg overflow-hidden border border-slate-200 dark:border-[#182238] bg-black">
          <video
            src={reference.videoUrl}
            controls
            preload="metadata"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-h-48 object-contain"
          />
        </div>
      )}

      {compact && reference.videoUrl && (
        <div className="mt-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/[0.06] text-[10px] font-mono text-sky-400">
          <Play className="w-2.5 h-2.5 fill-sky-400" />
          Contains Video Statement
        </div>
      )}
    </div>
  );
};
