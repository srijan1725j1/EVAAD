import React, { useState, useRef, useLayoutEffect, useEffect } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { useTheme } from '../contexts/ThemeContext';

interface ExpandableTextProps {
  text: string;
  maxLines?: number;
  className?: string;
  buttonClassName?: string;
}

export const ExpandableText: React.FC<ExpandableTextProps> = ({
  text,
  maxLines = 6,
  className = '',
  buttonClassName = '',
}) => {
  const { t } = useLanguage();
  const { isDark } = useTheme();
  const [isExpanded, setIsExpanded] = useState(false);

  // Estimate canExpand initially if text has many lines or length is high
  const initialEstimate =
    (text.match(/\n/g) || []).length >= maxLines - 1 || text.length > maxLines * 55;
  const [canExpand, setCanExpand] = useState(initialEstimate);
  const contentRef = useRef<HTMLDivElement>(null);

  const checkOverflow = () => {
    const el = contentRef.current;
    if (!el) return;
    if (!isExpanded) {
      const hasOverflow = el.scrollHeight > el.clientHeight + 2;
      setCanExpand(hasOverflow);
    }
  };

  useLayoutEffect(() => {
    checkOverflow();
  }, [text, maxLines, isExpanded]);

  useEffect(() => {
    const handleResize = () => {
      checkOverflow();
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [isExpanded]);

  const handleToggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsExpanded((prev) => !prev);
  };

  // Detect optional Challenge reply prefix ("↪ handle ("snippet"):\n...")
  let challengeHeader: string | null = null;
  let mainBodyText = text;
  if (text.startsWith('↪ ')) {
    const firstNewlineIdx = text.indexOf('\n');
    if (firstNewlineIdx !== -1) {
      challengeHeader = text.slice(0, firstNewlineIdx).trim();
      mainBodyText = text.slice(firstNewlineIdx + 1);
    }
  }

  // Split into paragraphs while preserving exact content
  const paragraphs = mainBodyText
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean);

  // When collapsed, normalize newlines so -webkit-line-clamp works reliably with clear paragraph spacing
  const clampedDisplayText =
    paragraphs.length > 1 ? paragraphs.join('\n\n') : mainBodyText;

  return (
    <div className={`relative ${className}`}>
      {challengeHeader && (
        <div
          className={`mb-2 pb-1.5 border-b text-xs font-mono leading-snug break-words ${
            isDark
              ? 'text-slate-400 border-white/[0.06]'
              : 'text-slate-500 border-slate-200/80'
          }`}
        >
          {challengeHeader}
        </div>
      )}

      {!isExpanded ? (
        <div
          ref={contentRef}
          className="whitespace-pre-wrap break-words leading-[1.7]"
          style={{
            display: '-webkit-box',
            WebkitLineClamp: maxLines,
            WebkitBoxOrient: 'vertical',
            overflow: 'hidden',
          }}
        >
          {clampedDisplayText}
        </div>
      ) : (
        <div ref={contentRef} className="space-y-3 break-words leading-[1.72]">
          {paragraphs.length > 0 ? (
            paragraphs.map((para, idx) => (
              <p key={idx} className="whitespace-pre-wrap leading-[1.72]">
                {para}
              </p>
            ))
          ) : (
            <p className="whitespace-pre-wrap leading-[1.72]">{mainBodyText}</p>
          )}
        </div>
      )}

      {(canExpand || isExpanded) && (
        <button
          type="button"
          onClick={handleToggle}
          aria-expanded={isExpanded}
          className={`inline-flex items-center gap-1 mt-2 px-2.5 py-1 rounded-lg font-semibold text-xs border transition-colors cursor-pointer select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/60 ${
            isDark
              ? 'bg-sky-500/10 hover:bg-sky-500/20 text-sky-300 border-sky-500/25'
              : 'bg-sky-50 hover:bg-sky-100 text-sky-700 border-sky-200'
          } ${buttonClassName}`}
        >
          <span>{isExpanded ? t('showLess') : t('readMore')}</span>
          {isExpanded ? (
            <ChevronUp className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5 shrink-0" />
          )}
        </button>
      )}
    </div>
  );
};


