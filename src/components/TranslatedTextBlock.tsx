import React, { useEffect } from 'react';
import { Globe, RotateCcw } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { useTheme } from '../contexts/ThemeContext';
import { ExpandableText } from './ExpandableText';

interface TranslatedTextBlockProps {
  itemId: string;
  originalText: string;
  maxLines?: number;
  className?: string;
  toggleClassName?: string;
  headingHref?: string;
  headingClassName?: string;
  onHeadingClick?: (e: React.MouseEvent<HTMLAnchorElement>) => void;
}

export const TranslatedTextBlock: React.FC<TranslatedTextBlockProps> = ({
  itemId,
  originalText,
  maxLines = 6,
  className = '',
  toggleClassName = '',
  headingHref,
  headingClassName = '',
  onHeadingClick,
}) => {
  const { isDark } = useTheme();
  const {
    language,
    currentLanguageObj,
    t,
    registerTextsForTranslation,
    getTranslatedEntry,
    isShowingOriginal,
    toggleShowOriginal,
  } = useLanguage();

  useEffect(() => {
    if (originalText && originalText.trim()) {
      registerTextsForTranslation([originalText]);
    }
  }, [originalText, language, registerTextsForTranslation]);

  const entry = getTranslatedEntry(originalText);
  const showingOriginal = isShowingOriginal(itemId);

  const hasTranslatedVersion =
    Boolean(entry?.translatedText) &&
    entry!.translatedText.trim().toLowerCase() !== originalText.trim().toLowerCase();

  // Display translated text when a distinct translation exists and user hasn't toggled to original
  const displayText =
    showingOriginal || !hasTranslatedVersion ? originalText : entry!.translatedText;

  return (
    <div className={className}>
      {headingHref ? (
        <h2 className={headingClassName}>
          <a
            href={headingHref}
            onClick={onHeadingClick}
            className="hover:underline decoration-sky-500/40 underline-offset-4"
          >
            {displayText}
          </a>
        </h2>
      ) : (
        <ExpandableText text={displayText} maxLines={maxLines} />
      )}

      {/* Compact "See original" / "See translation" toggle — shown ONLY when text was translated */}
      {hasTranslatedVersion && (
        <div className={`mt-0.5 flex items-center gap-1.5 ${toggleClassName}`}>
          <button
            type="button"
            onClick={(e) => toggleShowOriginal(itemId, e)}
            className={`inline-flex items-center gap-1 text-[11px] font-mono transition-colors cursor-pointer select-none py-0.5 rounded ${
              showingOriginal
                ? isDark
                  ? 'text-sky-400 hover:text-sky-300'
                  : 'text-sky-600 hover:text-sky-700'
                : isDark
                ? 'text-slate-500 hover:text-slate-300'
                : 'text-slate-400 hover:text-slate-600'
            }`}
            title={
              showingOriginal
                ? `${t('seeTranslation')} (${currentLanguageObj.nativeName})`
                : t('seeOriginal')
            }
          >
            {showingOriginal ? (
              <>
                <RotateCcw className="w-2.5 h-2.5 shrink-0" />
                <span>
                  {`${t('seeTranslation')} (${currentLanguageObj.shortLabel})`}
                </span>
              </>
            ) : (
              <>
                <Globe className="w-2.5 h-2.5 shrink-0 opacity-75" />
                <span>{t('seeOriginal')}</span>
              </>
            )}
          </button>

          {showingOriginal && (
            <span
              className={`text-[10px] font-mono ${
                isDark ? 'text-slate-500' : 'text-slate-400'
              }`}
            >
              ({t('showingOriginal')})
            </span>
          )}
        </div>
      )}
    </div>
  );
};
