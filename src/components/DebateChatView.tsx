import React, { useState, useMemo, useEffect } from 'react';
import { Debate, Argument, SortFilter, Author, AuthenticityResult, DebateSummary } from '../types';
import { sortAndInterleaveArguments } from '../utils/sorting';
import { formatCompactNumber, formatRelativeTime } from '../utils/format';
import { copyToClipboard, getShareUrl } from '../utils/clipboard';
import {
  ArrowLeft,
  Send,
  Check,
  Share2,
  Heart,
  Mic,
  MicOff,
  ShieldCheck,
  ShieldAlert,
  AlertTriangle,
  Loader2,
  Bot,
  Settings as SettingsIcon,
  Edit3,
  Trash2,
  CheckCheck,
  CornerDownRight,
  X,
  Flag,
  Eye,
  MessageCircle,
  ThumbsUp,
  ThumbsDown,
} from 'lucide-react';
import { ExpandableText } from './ExpandableText';
import { TranslatedTextBlock } from './TranslatedTextBlock';
import { LanguageSelectorButton } from './LanguageSelectorButton';
import { useVoiceRecorder } from '../hooks/useVoiceRecorder';
import { AuthenticityModal } from './AuthenticityModal';
import { DebateAiDrawer } from './DebateAiDrawer';
import { PWAInstallButton } from './PWAInstallButton';
import { OfflineIndicator } from './OfflineIndicator';
import { EditDebateModal } from './EditDebateModal';
import { ConfirmDeleteModal } from './ConfirmDeleteModal';
import { EvaadLogo } from './EvaadLogo';
import { ReferencePostCard } from './ReferencePostCard';
import { AdUnitCard } from './AdUnitCard';
import { AdPreferences } from '../utils/adPersonalization';
import { useTheme } from '../contexts/ThemeContext';
import { useLanguage } from '../contexts/LanguageContext';

interface DebateChatViewProps {
  debate: Debate;
  argumentsList: Argument[];
  currentAuthor: Author;
  userVote?: 'for' | 'against';
  isDebateLiked?: boolean;
  userArgLikes: Record<string, boolean>;
  reportedItems?: Record<string, boolean>;
  onBack: () => void;
  onVote: (side: 'for' | 'against') => void;
  onToggleDebateLike?: (debateId: string) => void;
  onToggleArgLike: (argumentId: string) => void;
  onReportDebate?: (debate: Debate) => void;
  onReportArgument?: (arg: Argument) => void;
  onAddArgument: (side: 'for' | 'against', content: string) => void;
  onUpdateArgumentAuthenticity?: (argumentId: string, result: AuthenticityResult) => void;
  onUpdateDebateSummary?: (summary: DebateSummary) => void;
  onEditDebate?: (debateId: string, data: { title: string; tags: string[]; imageCaption?: string }) => Promise<void>;
  onDeleteDebate?: (debateId: string) => Promise<void>;
  onEditArgument?: (argumentId: string, newContent: string) => Promise<void>;
  onDeleteArgument?: (argumentId: string) => Promise<void>;
  onOpenSettings?: () => void;
  onOpenOriginalPost?: (postId: string) => void;
  headerNotificationSlot?: React.ReactNode;
  adPreferences?: AdPreferences;
  isAdmin?: boolean;
}

export const DebateChatView: React.FC<DebateChatViewProps> = ({
  debate,
  argumentsList,
  currentAuthor,
  userVote,
  isDebateLiked = false,
  userArgLikes,
  reportedItems = {},
  onBack,
  onVote,
  onToggleDebateLike,
  onToggleArgLike,
  onReportDebate,
  onReportArgument,
  onAddArgument,
  onUpdateArgumentAuthenticity,
  onUpdateDebateSummary,
  onEditDebate,
  onDeleteDebate,
  onEditArgument,
  onDeleteArgument,
  onOpenSettings,
  onOpenOriginalPost,
  headerNotificationSlot,
  adPreferences,
  isAdmin = false,
}) => {
  const { isDark } = useTheme();
  const { language, t, registerTextsForTranslation, getTranslatedEntry, isShowingOriginal } = useLanguage();
  const [filter, setFilter] = useState<SortFilter>('alternating');
  const [selectedSide, setSelectedSide] = useState<'for' | 'against'>('for');
  const [content, setContent] = useState('');
  const [copied, setCopied] = useState(false);
  const [copiedDebate, setCopiedDebate] = useState(false);
  const [copiedArgId, setCopiedArgId] = useState<string | null>(null);
  const [highlightedArgId, setHighlightedArgId] = useState<string | null>(null);

  // Authenticity checking state
  const [selectedArgForCheck, setSelectedArgForCheck] = useState<Argument | null>(null);
  const [activeCheckResult, setActiveCheckResult] = useState<AuthenticityResult | null>(null);
  const [isCheckingAuthenticity, setIsCheckingAuthenticity] = useState(false);
  const [authenticityError, setAuthenticityError] = useState<string | null>(null);

  // AI Summary Drawer (triggered by the AI Insights button on post)
  const [isAiDrawerOpen, setIsAiDrawerOpen] = useState(false);

  // Modals for Edit & Delete
  const [isEditDebateOpen, setIsEditDebateOpen] = useState(false);
  const [deleteModalState, setDeleteModalState] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    itemType: 'post' | 'comment';
    onConfirm: () => Promise<void>;
  } | null>(null);

  // Inline editing for comments
  const [editingArgId, setEditingArgId] = useState<string | null>(null);
  const [editingArgContent, setEditingArgContent] = useState('');
  const [isSavingArgEdit, setIsSavingArgEdit] = useState(false);

  // Direct Reply / Challenge state
  const [replyingToArg, setReplyingToArg] = useState<Argument | null>(null);
  const composerInputRef = React.useRef<HTMLTextAreaElement | null>(null);

  // Auto-scroll and highlight target argument if deep-linked via URL (?arg=...)
  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const targetArgId = urlParams.get('arg');
    if (targetArgId) {
      setHighlightedArgId(targetArgId);

      // If current filter hides this argument, switch to alternating so it is displayed
      const targetArg = argumentsList.find((a) => a.id === targetArgId);
      if (targetArg && filter !== 'alternating' && filter !== 'live') {
        if (filter !== targetArg.side) {
          setFilter('alternating');
        }
      }

      const scrollTimer = setTimeout(() => {
        const el = document.getElementById(`arg-${targetArgId}`);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }, 400);

      const clearHighlightTimer = setTimeout(() => {
        setHighlightedArgId(null);
      }, 4500);

      return () => {
        clearTimeout(scrollTimer);
        clearTimeout(clearHighlightTimer);
      };
    }
  }, [argumentsList, filter]);

  // Voice recording integration
  const {
    isRecording,
    isTranscribing,
    error: micError,
    startRecording,
    stopRecording,
    cancelRecording,
  } = useVoiceRecorder({
    onTranscriptionComplete: (transcribed) => {
      setContent((prev) => (prev ? `${prev} ${transcribed}` : transcribed));
    },
  });

  const displayedArguments = useMemo(() => {
    return sortAndInterleaveArguments(argumentsList, filter);
  }, [argumentsList, filter]);

  const forArgsCount = argumentsList.filter((a) => a.side === 'for').length;
  const againstArgsCount = argumentsList.filter((a) => a.side === 'against').length;

  const totalVotes = debate.forVotes + debate.againstVotes;
  const forPercent =
    totalVotes > 0 ? Math.round((debate.forVotes / totalVotes) * 100) : 50;
  const againstPercent = 100 - forPercent;

  // Check if current user is debate author or platform admin
  const isDebateAuthor = Boolean(
    isAdmin ||
      (debate.author.uid && currentAuthor.uid && debate.author.uid === currentAuthor.uid) ||
      (debate.author.handle && currentAuthor.handle && debate.author.handle === currentAuthor.handle) ||
      (!debate.author.uid && debate.author.name === currentAuthor.name)
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim()) return;
    let finalContent = content.trim();
    if (replyingToArg) {
      const snippet = replyingToArg.content.replace(/\s+/g, ' ').slice(0, 80);
      finalContent = `↪ ${replyingToArg.author.handle} ("${snippet}${replyingToArg.content.length > 80 ? '…' : ''}"):\n${finalContent}`;
    }
    onAddArgument(selectedSide, finalContent);
    setContent('');
    setReplyingToArg(null);
  };

  const handleShareDebate = async () => {
    const url = getShareUrl(debate.id);
    const success = await copyToClipboard(url);
    if (success) {
      setCopied(true);
      setCopiedDebate(true);
      setTimeout(() => {
        setCopied(false);
        setCopiedDebate(false);
      }, 2000);
    }
  };

  const handleShareArgument = async (argId: string) => {
    const url = getShareUrl(debate.id, argId);
    const success = await copyToClipboard(url);
    if (success) {
      setCopiedArgId(argId);
      setTimeout(() => {
        setCopiedArgId((curr) => (curr === argId ? null : curr));
      }, 2000);
    }
  };

  const handleShare = () => {
    handleShareDebate();
  };

  const handleCheckAuthenticity = async (arg: Argument, forceRefresh = false) => {
    setSelectedArgForCheck(arg);
    setAuthenticityError(null);

    if (arg.authenticityCheck && !forceRefresh) {
      setActiveCheckResult(arg.authenticityCheck);
      return;
    }

    setIsCheckingAuthenticity(true);
    setActiveCheckResult(null);

    try {
      const res = await fetch('/api/check-authenticity', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          argumentText: arg.content,
          debateTitle: debate.title,
          targetLang: language,
        }),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || 'Verification failed. Please check your internet connection.');
      }

      const result: AuthenticityResult = await res.json();
      setActiveCheckResult(result);
      if (onUpdateArgumentAuthenticity) {
        onUpdateArgumentAuthenticity(arg.id, result);
      }
    } catch (err: any) {
      console.error('Authenticity check error:', err);
      setAuthenticityError(err.message || 'Could not verify argument authenticity.');
    } finally {
      setIsCheckingAuthenticity(false);
    }
  };

  // Argument edit handlers
  const handleStartEditArg = (arg: Argument) => {
    setEditingArgId(arg.id);
    setEditingArgContent(arg.content);
  };

  const handleCancelEditArg = () => {
    setEditingArgId(null);
    setEditingArgContent('');
  };

  const handleSaveEditArg = async (argId: string) => {
    if (!editingArgContent.trim() || !onEditArgument) return;
    setIsSavingArgEdit(true);
    try {
      await onEditArgument(argId, editingArgContent.trim());
      setEditingArgId(null);
    } catch (err) {
      console.error('Failed to edit argument:', err);
    } finally {
      setIsSavingArgEdit(false);
    }
  };

  // Argument delete handler
  const handleDeleteArgClick = (argId: string) => {
    setDeleteModalState({
      isOpen: true,
      title: 'Delete Comment',
      message: 'Are you sure you want to permanently delete this argument comment?',
      itemType: 'comment',
      onConfirm: async () => {
        if (onDeleteArgument) {
          await onDeleteArgument(argId);
        }
      },
    });
  };

  // Debate delete handler
  const handleDeleteDebateClick = () => {
    setDeleteModalState({
      isOpen: true,
      title: 'Delete Debate',
      message: 'Are you sure you want to permanently delete this debate proposition? All arguments in this debate will be removed.',
      itemType: 'post',
      onConfirm: async () => {
        if (onDeleteDebate) {
          await onDeleteDebate(debate.id);
          onBack();
        }
      },
    });
  };

  const renderAuthenticityBadge = (result?: AuthenticityResult) => {
    if (!result) return null;
    let badgeClass = 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20';
    let Icon = ShieldCheck;
    if (result.verdict === 'Questionable / Unverified') {
      badgeClass = 'bg-amber-500/10 text-amber-400 border-amber-500/20';
      Icon = AlertTriangle;
    } else if (result.verdict === 'False or Misleading') {
      badgeClass = 'bg-rose-500/10 text-rose-400 border-rose-500/20';
      Icon = ShieldAlert;
    }

    return (
      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono border ${badgeClass}`}>
        <Icon className="w-3 h-3" />
        <span>{result.verdict} ({result.score}%)</span>
      </span>
    );
  };

  return (
    <div className={`min-h-screen flex flex-col font-sans relative overflow-x-clip ${isDark ? 'bg-black text-white' : 'bg-slate-50 text-slate-900'}`}>
      {/* Offline connectivity indicator */}
      <OfflineIndicator />

      {/* Top Header */}
      <header className={`sticky top-0 z-30 backdrop-blur-md border-b px-3 sm:px-5 py-2 sm:py-3 transition-colors ${
        isDark ? 'bg-black/90 border-[#141928]' : 'bg-white/90 border-slate-200 shadow-xs'
      }`}>
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-2 sm:gap-3">
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onBack();
            }}
            aria-label="Back to Feed"
            title="Back to Feed"
            className={`flex items-center gap-2 py-1 px-2 rounded-xl text-sm transition-colors cursor-pointer shrink-0 border ${
              isDark
                ? 'bg-white/[0.04] border-white/[0.08] text-slate-200 hover:text-white hover:bg-white/[0.08] active:bg-white/10'
                : 'bg-slate-100 border-slate-200 text-slate-700 hover:text-slate-900 hover:bg-slate-200 active:bg-slate-300'
            }`}
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span className="text-xs font-bold">Back</span>
            <span className={isDark ? 'text-slate-600' : 'text-slate-300'}>|</span>
            <EvaadLogo size={20} textSize="font-bold text-sm sm:text-base tracking-tight" />
          </button>

          {/* Right Header: Views + Args + Language + Settings + Share */}
          <div className={`flex items-center gap-1 sm:gap-2 text-xs font-mono ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
            {/* Download / Install App Button (hidden on mobile inside post view) */}
            <div className="hidden md:inline-flex">
              <PWAInstallButton />
            </div>

            <span
              className="hidden lg:inline-flex items-center gap-1 whitespace-nowrap tabular-nums"
              title={`${formatCompactNumber(debate.views)} ${t('views')}`}
            >
              <Eye className="w-3.5 h-3.5 opacity-75 shrink-0" />
              <strong className={isDark ? 'text-slate-200' : 'text-slate-800'}>{formatCompactNumber(debate.views)}</strong>
            </span>
            <span className="hidden lg:inline">·</span>
            <span
              className="hidden lg:inline-flex items-center gap-1 whitespace-nowrap tabular-nums"
              title={`${formatCompactNumber(argumentsList.length)} ${t('arguments')}`}
            >
              <MessageCircle className="w-3.5 h-3.5 opacity-75 shrink-0" />
              <strong className={isDark ? 'text-slate-200' : 'text-slate-800'}>{formatCompactNumber(argumentsList.length)}</strong>
            </span>

            {/* Language Selector Dropdown */}
            <LanguageSelectorButton />

            {/* Notification Bell Slot */}
            {headerNotificationSlot}

            {/* Clean Icon-Only Settings Button in Top Bar */}
            {onOpenSettings && (
              <button
                type="button"
                onClick={onOpenSettings}
                title={t('settings')}
                aria-label={t('settings')}
                className={`flex items-center justify-center w-8 h-8 sm:w-8.5 sm:h-8.5 rounded-full border transition-colors cursor-pointer shrink-0 ${
                  isDark
                    ? 'bg-white/[0.04] border-white/[0.08] hover:bg-white/[0.09] text-slate-300 hover:text-white'
                    : 'bg-slate-100 border-slate-200 hover:bg-slate-200 text-slate-700 hover:text-slate-900'
                }`}
              >
                <SettingsIcon className="w-4 h-4" />
              </button>
            )}

            {/* Quick Share button in top bar */}
            <button
              onClick={handleShareDebate}
              className={`flex items-center gap-1 px-2.5 py-1.5 sm:py-1 rounded-full transition-colors cursor-pointer border whitespace-nowrap shrink-0 ${
                copiedDebate
                  ? 'bg-emerald-950/40 text-emerald-400 border-emerald-700/50'
                  : isDark
                  ? 'bg-white/[0.04] border-white/[0.08] text-slate-400 hover:text-white'
                  : 'bg-slate-100 border-slate-200 text-slate-600 hover:text-slate-900'
              }`}
              title={t('share')}
            >
              {copiedDebate ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="text-[11px] text-emerald-400 font-semibold hidden sm:inline">{t('copied')}</span>
                </>
              ) : (
                <>
                  <Share2 className="w-3.5 h-3.5" />
                  <span className="text-[11px] hidden sm:inline">{t('share')}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Container — Flat Partitioned Layout for Maximum Readability */}
      <main className="max-w-5xl w-full mx-auto px-3 sm:px-5 pt-2.5 sm:pt-4 pb-24 flex-1 flex flex-col relative z-10">
        {/* 1. Debate Post Section (Flat with Bottom Partition — No Extra Box) */}
        <section
          className={`pb-3 mb-2 border-b ${
            isDark ? 'border-[#141928]' : 'border-slate-200'
          }`}
        >
          {/* Top Metadata Row: Author · Time · Views + Edit/Delete */}
          <div className="flex items-center justify-between gap-2 mb-1.5 text-xs">
            <div className="flex items-center gap-1.5 min-w-0">
              <div
                className="w-4 h-4 rounded-full flex items-center justify-center font-bold text-[8px] text-white shrink-0"
                style={{ backgroundColor: debate.author.avatarColor }}
              >
                {debate.author.initials}
              </div>

              <span
                className={`font-medium truncate ${
                  isDark ? 'text-slate-300' : 'text-slate-700'
                }`}
              >
                {debate.author.name}
              </span>

              {debate.author.handle &&
                debate.author.handle !== debate.author.name &&
                debate.author.handle !== `@${debate.author.name.replace(/^u\//, '')}` && (
                  <span
                    className={`font-mono truncate hidden sm:inline ${
                      isDark ? 'text-slate-500' : 'text-slate-400'
                    }`}
                  >
                    {debate.author.handle}
                  </span>
                )}

              <span className={isDark ? 'text-slate-600' : 'text-slate-300'}>·</span>
              <span
                className={`font-mono shrink-0 tabular-nums ${
                  isDark ? 'text-slate-500' : 'text-slate-400'
                }`}
              >
                {formatRelativeTime(debate.createdAt)}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <span
                className={`inline-flex items-center gap-1 font-mono tabular-nums ${
                  isDark ? 'text-slate-400' : 'text-slate-500'
                }`}
                title={`${formatCompactNumber(debate.views)} ${t('views')}`}
              >
                <Eye className="w-3.5 h-3.5 opacity-75 shrink-0" />
                <span className={`font-semibold ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                  {formatCompactNumber(debate.views)}
                </span>
              </span>

              {isDebateAuthor && (
                <div className="flex items-center gap-1 pl-1 border-l border-slate-200 dark:border-white/10">
                  <button
                    onClick={() => setIsEditDebateOpen(true)}
                    className={`p-1 rounded text-xs transition-colors cursor-pointer ${
                      isDark
                        ? 'text-slate-400 hover:text-white'
                        : 'text-slate-500 hover:text-slate-900'
                    }`}
                    title="Edit debate"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={handleDeleteDebateClick}
                    className="p-1 rounded text-xs text-rose-400 hover:text-rose-500 transition-colors cursor-pointer"
                    title="Delete debate"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Debate Proposition Title */}
          <h1
            className={`text-[17px] sm:text-xl font-bold leading-snug tracking-[-0.01em] mb-2.5 ${
              isDark ? 'text-white' : 'text-slate-900'
            }`}
          >
            <TranslatedTextBlock
              itemId={`view_debate_${debate.id}`}
              originalText={debate.title}
              maxLines={6}
            />
          </h1>

          {/* Quoted Reference Post / Statement */}
          {debate.referencePost && (
            <div className="mb-2.5">
              <ReferencePostCard
                reference={debate.referencePost}
                onOpenOriginalPost={onOpenOriginalPost}
              />
            </div>
          )}

          {/* Optional Image or Video Attachment */}
          {(debate.videoUrl || debate.imageUrl) && (
            <div
              className={`mb-2.5 rounded-xl overflow-hidden border ${
                isDark ? 'border-[#161f36] bg-[#04070e]' : 'border-slate-200 bg-slate-50'
              }`}
            >
              {debate.videoUrl ? (
                <div className="relative w-full aspect-video max-h-80 bg-black overflow-hidden">
                  <video
                    src={debate.videoUrl}
                    poster={debate.imageUrl}
                    controls
                    playsInline
                    preload="metadata"
                    className="w-full h-full object-contain block"
                  />
                </div>
              ) : (
                <div className="relative w-full max-h-80 bg-black overflow-hidden">
                  <img
                    src={debate.imageUrl}
                    alt={debate.title}
                    className="w-full max-h-80 object-cover block"
                  />
                </div>
              )}
              {debate.imageCaption && (
                <p
                  className={`px-3 py-1.5 text-xs border-t ${
                    isDark
                      ? 'text-slate-400 bg-[#060a14] border-[#141b2e]'
                      : 'text-slate-600 bg-slate-100 border-slate-200'
                  }`}
                >
                  {isShowingOriginal(`view_debate_${debate.id}`)
                    ? debate.imageCaption
                    : getTranslatedEntry(debate.imageCaption)?.translatedText || debate.imageCaption}
                </p>
              )}
            </div>
          )}

          {/* Compact 1-Line Interactive Poll Bar (Tap Either End to Vote) */}
          <div className="flex items-center gap-2 text-xs font-mono mb-2.5 tabular-nums">
            <button
              type="button"
              onClick={() => onVote('for')}
              aria-pressed={userVote === 'for'}
              title={userVote === 'for' ? t('resetVoteTip') : t('voteFor')}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-bold shrink-0 cursor-pointer transition-colors ${
                userVote === 'for'
                  ? 'bg-sky-500/20 text-sky-400 ring-1 ring-sky-500/40'
                  : 'text-[#0284c7] dark:text-[#38bdf8] hover:bg-sky-500/10'
              }`}
            >
              {userVote === 'for' && <Check className="w-3 h-3 stroke-[3]" />}
              <ThumbsUp className="w-3.5 h-3.5" />
              <span>{forPercent}%</span>
              <span className="font-normal opacity-75">
                ({formatCompactNumber(debate.forVotes)})
              </span>
            </button>

            <div
              className={`h-1.5 sm:h-2 flex-1 rounded-full overflow-hidden flex ${
                isDark ? 'bg-[#111827]' : 'bg-slate-200'
              }`}
              role="progressbar"
              aria-valuenow={forPercent}
              aria-valuemin={0}
              aria-valuemax={100}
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
              onClick={() => onVote('against')}
              aria-pressed={userVote === 'against'}
              title={userVote === 'against' ? t('resetVoteTip') : t('voteAgainst')}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-bold shrink-0 cursor-pointer transition-colors ${
                userVote === 'against'
                  ? 'bg-rose-500/20 text-rose-400 ring-1 ring-rose-500/40'
                  : 'text-[#be123c] dark:text-[#fb7185] hover:bg-rose-500/10'
              }`}
            >
              <span className="font-normal opacity-75">
                ({formatCompactNumber(debate.againstVotes)})
              </span>
              <span>{againstPercent}%</span>
              <ThumbsDown className="w-3.5 h-3.5" />
              {userVote === 'against' && <Check className="w-3 h-3 stroke-[3]" />}
            </button>
          </div>

          {/* Equally Spaced Post Action Row */}
          <div className="w-full flex items-center justify-between text-xs font-mono pt-1">
            {/* Comments Count */}
            <span
              className={`inline-flex items-center gap-1 tabular-nums ${
                isDark ? 'text-slate-400' : 'text-slate-600'
              }`}
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>{formatCompactNumber(argumentsList.length)}</span>
            </span>

            {/* AI Insights */}
            <button
              onClick={() => setIsAiDrawerOpen(true)}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded transition-colors cursor-pointer ${
                isDark
                  ? 'text-sky-400 hover:bg-sky-500/10'
                  : 'text-sky-700 hover:bg-sky-50'
              }`}
            >
              <Bot className="w-3.5 h-3.5 shrink-0" />
              <span>{t('aiInsights')}</span>
            </button>

            {/* Like Debate */}
            <button
              onClick={() => onToggleDebateLike?.(debate.id)}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded transition-colors cursor-pointer tabular-nums ${
                isDebateLiked
                  ? 'text-rose-400 font-bold'
                  : isDark
                  ? 'text-slate-400 hover:text-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Heart
                className={`w-3.5 h-3.5 shrink-0 ${
                  isDebateLiked ? 'fill-rose-500 text-rose-500' : ''
                }`}
              />
              <span>{formatCompactNumber(debate.likes)}</span>
            </button>

            {/* Share Debate */}
            <button
              onClick={handleShareDebate}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded transition-colors cursor-pointer ${
                copiedDebate
                  ? 'text-emerald-400 font-semibold'
                  : isDark
                  ? 'text-slate-400 hover:text-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
              title={t('share')}
            >
              {copiedDebate ? (
                <Check className="w-3.5 h-3.5 text-emerald-400 stroke-[2.5]" />
              ) : (
                <Share2 className="w-3.5 h-3.5" />
              )}
              <span className="hidden sm:inline">
                {copiedDebate ? t('copied') : t('share')}
              </span>
            </button>

            {/* Report Debate */}
            {onReportDebate && (
              <button
                type="button"
                onClick={() => onReportDebate(debate)}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded transition-colors cursor-pointer ${
                  reportedItems[debate.id]
                    ? 'text-amber-400'
                    : isDark
                    ? 'text-slate-500 hover:text-rose-400'
                    : 'text-slate-400 hover:text-rose-600'
                }`}
                title="Report debate"
              >
                <Flag className="w-3.5 h-3.5 shrink-0" />
              </button>
            )}
          </div>
        </section>

        {/* Dedicated Debate Detail Ad Space */}
        <AdUnitCard
          placement="debate-detail"
          adPreferences={adPreferences}
          contextualTags={debate.tags}
          onOpenAdSettings={onOpenSettings}
        />

        {/* 2. Flat Filter Partition Row (No Extra Box) */}
        <div
          role="tablist"
          aria-label="Filter arguments by perspective"
          className={`flex items-center justify-between gap-1.5 pb-2 mb-1 border-b text-xs font-mono overflow-x-auto no-scrollbar ${
            isDark ? 'border-[#141928]' : 'border-slate-200'
          }`}
        >
          <div className="flex items-center gap-1">
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'alternating'}
              onClick={() => setFilter('alternating')}
              className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                filter === 'alternating'
                  ? isDark
                    ? 'bg-sky-500/20 text-sky-300 font-bold'
                    : 'bg-slate-900 text-white font-bold'
                  : isDark
                  ? 'text-slate-400 hover:text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t('balanced')}
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={filter === 'for'}
              onClick={() => setFilter('for')}
              className={`px-2.5 py-1 rounded-md transition-colors inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 tabular-nums ${
                filter === 'for'
                  ? 'bg-sky-600 text-white font-bold'
                  : isDark
                  ? 'text-sky-400 hover:bg-sky-500/10'
                  : 'text-sky-700 hover:bg-sky-50'
              }`}
            >
              <span>{t('for')}</span>
              <span>({formatCompactNumber(forArgsCount)})</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={filter === 'against'}
              onClick={() => setFilter('against')}
              className={`px-2.5 py-1 rounded-md transition-colors inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 tabular-nums ${
                filter === 'against'
                  ? 'bg-rose-600 text-white font-bold'
                  : isDark
                  ? 'text-rose-400 hover:bg-rose-500/10'
                  : 'text-rose-700 hover:bg-rose-50'
              }`}
            >
              <span>{t('against')}</span>
              <span>({formatCompactNumber(againstArgsCount)})</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={filter === 'live'}
              onClick={() => setFilter('live')}
              className={`px-2.5 py-1 rounded-md transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                filter === 'live'
                  ? 'bg-emerald-600 text-white font-bold'
                  : isDark
                  ? 'text-slate-400 hover:text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  filter === 'live' ? 'bg-white' : 'bg-emerald-400 animate-pulse'
                }`}
              />
              <span>{t('live')}</span>
            </button>
          </div>
        </div>

        {/* 3. Debate Comments as WhatsApp Chat Bubbles (No Outer Wrapper Box) */}
        {displayedArguments.length === 0 ? (
          <div className="text-center py-10 text-slate-400 text-sm">
            {t('noArgumentsYet')}
          </div>
        ) : (
          <div className="flex flex-col space-y-2 pt-2">
            {displayedArguments.map((arg, idx) => {
              const isFor = arg.side === 'for';
              const isLiked = !!userArgLikes[arg.id];
              const isArgAuthor = Boolean(
                isAdmin ||
                  (arg.author.uid && currentAuthor.uid && arg.author.uid === currentAuthor.uid) ||
                  (arg.author.handle && currentAuthor.handle && arg.author.handle === currentAuthor.handle) ||
                  (!arg.author.uid && arg.author.name === currentAuthor.name)
              );
              const isEditing = editingArgId === arg.id;
              const isHighlighted = highlightedArgId === arg.id;
              const prevSide = idx > 0 ? displayedArguments[idx - 1].side : null;
              const isFirstInGroup = prevSide !== arg.side;

              // Parse WhatsApp-style quoted reply if argument starts with "↪ "
              let quotedHeader: string | null = null;
              let mainMessageText = arg.content;
              if (arg.content.startsWith('↪ ')) {
                const newlineIdx = arg.content.indexOf('\n');
                if (newlineIdx !== -1) {
                  quotedHeader = arg.content.slice(2, newlineIdx).trim();
                  mainMessageText = arg.content.slice(newlineIdx + 1).trim();
                }
              }

              return (
                <article
                  key={arg.id}
                  id={`arg-${arg.id}`}
                  className={`flex w-full ${isFor ? 'justify-start pl-2' : 'justify-end pr-2'} ${
                    isFirstInGroup && idx > 0 ? 'mt-1' : ''
                  }`}
                >
                  <div
                    className={`relative w-fit min-w-[185px] max-w-[86%] sm:max-w-[74%] md:max-w-[66%] px-3 py-2 shadow-2xs transition-colors ${
                      isFor
                        ? isFirstInGroup
                          ? 'rounded-xl rounded-tl-none'
                          : 'rounded-xl'
                        : isFirstInGroup
                        ? 'rounded-xl rounded-tr-none'
                        : 'rounded-xl'
                    } ${isHighlighted ? 'ring-2 ring-sky-400' : ''} ${
                      isDark
                        ? isFor
                          ? isHighlighted
                            ? 'bg-[#172a3a] border border-sky-400/50'
                            : 'bg-[#1f2c34] border border-sky-500/20'
                          : isHighlighted
                          ? 'bg-[#3b1525] border border-rose-400/50'
                          : 'bg-[#2b131d] border border-rose-500/25'
                        : isFor
                        ? isHighlighted
                          ? 'bg-sky-50 border border-sky-300'
                          : 'bg-white border border-slate-200'
                        : isHighlighted
                        ? 'bg-rose-100 border border-rose-300'
                        : 'bg-[#ffe4e9] border border-rose-200/80'
                    }`}
                  >
                    {/* WhatsApp Chat Bubble Tail Notch */}
                    {isFirstInGroup && (
                      <span
                        aria-hidden="true"
                        className={`absolute top-0 w-2.5 h-3 ${
                          isFor
                            ? `-left-2 [clip-path:polygon(100%_0,0_0,100%_100%)] ${
                                isDark ? 'bg-[#1f2c34]' : 'bg-white'
                              }`
                            : `-right-2 [clip-path:polygon(0_0,100%_0,0_100%)] ${
                                isDark ? 'bg-[#2b131d]' : 'bg-[#ffe4e9]'
                              }`
                        }`}
                      />
                    )}

                    {/* 1. Compact WhatsApp Bubble Header: Sender Name + FOR/AGAINST Word */}
                    <div className="flex items-center justify-between gap-3 mb-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className={`font-bold text-[12.5px] leading-tight truncate ${
                            isFor
                              ? isDark
                                ? 'text-sky-400'
                                : 'text-sky-700'
                              : isDark
                              ? 'text-rose-400'
                              : 'text-rose-700'
                          }`}
                        >
                          {arg.author.name}
                        </span>

                        {isHighlighted && (
                          <span className="px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-400 text-[9px] font-mono">
                            {t('sharedPoint')}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {isArgAuthor && !isEditing && (
                          <div className="flex items-center gap-0.5">
                            <button
                              type="button"
                              onClick={() => handleStartEditArg(arg)}
                              className={`p-0.5 rounded text-xs transition-colors cursor-pointer ${
                                isDark
                                  ? 'text-slate-400 hover:text-white'
                                  : 'text-slate-500 hover:text-slate-900'
                              }`}
                              title="Edit argument"
                            >
                              <Edit3 className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteArgClick(arg.id)}
                              className="p-0.5 rounded text-xs text-rose-400 hover:text-rose-500 transition-colors cursor-pointer"
                              title="Delete argument"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        )}

                        {/* Word-only FOR / AGAINST Stance Label */}
                        <span
                          className={`inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-mono font-extrabold uppercase tracking-wider ${
                            isFor
                              ? isDark
                                ? 'bg-sky-500/20 text-sky-300'
                                : 'bg-sky-100 text-sky-800'
                              : isDark
                              ? 'bg-rose-500/20 text-rose-300'
                              : 'bg-rose-200/80 text-rose-900'
                          }`}
                        >
                          {isFor ? t('for') : t('against')}
                        </span>
                      </div>
                    </div>

                    {/* WhatsApp Quoted Reply Block */}
                    {quotedHeader && !isEditing && (
                      <div
                        className={`mb-1.5 px-2.5 py-1 rounded-md border-l-[3.5px] text-[11.5px] leading-snug ${
                          isFor
                            ? isDark
                              ? 'bg-black/25 border-rose-400 text-slate-300'
                              : 'bg-slate-100 border-rose-500 text-slate-600'
                            : isDark
                            ? 'bg-black/25 border-sky-400 text-slate-300'
                            : 'bg-white/75 border-sky-500 text-slate-600'
                        }`}
                      >
                        {quotedHeader}
                      </div>
                    )}

                    {/* 2. Message Text or Inline Edit */}
                    {isEditing ? (
                      <div className="space-y-2 my-1.5 min-w-[240px]">
                        <textarea
                          value={editingArgContent}
                          onChange={(e) => setEditingArgContent(e.target.value)}
                          rows={3}
                          maxLength={4000}
                          className={`w-full rounded-lg p-2.5 text-sm leading-relaxed focus:outline-none ${
                            isDark
                              ? 'bg-[#111b21] border border-sky-500/50 text-white'
                              : 'bg-white border border-sky-400 text-slate-900'
                          }`}
                        />
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={handleCancelEditArg}
                            disabled={isSavingArgEdit}
                            className={`px-2.5 py-1 rounded text-xs font-semibold cursor-pointer ${
                              isDark ? 'text-slate-400 hover:text-white' : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            {t('cancel')}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSaveEditArg(arg.id)}
                            disabled={isSavingArgEdit || !editingArgContent.trim()}
                            className="px-3 py-1 rounded text-xs font-bold bg-sky-500 hover:bg-sky-400 text-white transition-colors cursor-pointer flex items-center gap-1 disabled:opacity-50"
                          >
                            {isSavingArgEdit ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <CheckCheck className="w-3 h-3" />
                            )}
                            <span>{t('save')}</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div
                        className={`text-[14px] sm:text-[14.5px] leading-[1.45] break-words ${
                          isDark ? 'text-[#e9edef]' : 'text-[#111b21]'
                        }`}
                      >
                        <TranslatedTextBlock
                          itemId={`arg_${arg.id}`}
                          originalText={mainMessageText}
                          maxLines={6}
                        />
                      </div>
                    )}

                    {/* 3. Subtle WhatsApp Bubble Footer: Compact Icons + Bottom-Right Time */}
                    <div className="flex items-center justify-between gap-3 mt-1.5 pt-1 border-t border-white/[0.05]">
                      <div className="flex items-center gap-2">
                        {/* Reply / Challenge */}
                        <button
                          type="button"
                          onClick={() => {
                            setReplyingToArg(arg);
                            setSelectedSide(arg.side === 'for' ? 'against' : 'for');
                            setTimeout(() => {
                              composerInputRef.current?.focus();
                            }, 50);
                          }}
                          className={`inline-flex items-center gap-1 text-[11px] transition-colors cursor-pointer ${
                            replyingToArg?.id === arg.id
                              ? 'text-sky-400 font-semibold'
                              : isDark
                              ? 'text-slate-400 hover:text-white'
                              : 'text-slate-500 hover:text-slate-900'
                          }`}
                          title="Reply / Challenge"
                        >
                          <CornerDownRight className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Reply</span>
                        </button>

                        {/* AI Fact Verify */}
                        <button
                          type="button"
                          onClick={() => handleCheckAuthenticity(arg)}
                          className={`inline-flex items-center gap-1 text-[11px] transition-colors cursor-pointer ${
                            isDark
                              ? 'text-slate-400 hover:text-sky-300'
                              : 'text-slate-500 hover:text-sky-700'
                          }`}
                          title="Verify facts"
                        >
                          {arg.authenticityCheck ? (
                            renderAuthenticityBadge(arg.authenticityCheck)
                          ) : (
                            <>
                              <ShieldCheck className="w-3.5 h-3.5 text-sky-400/90" />
                              <span className="hidden sm:inline">Verify</span>
                            </>
                          )}
                        </button>

                        {/* Share */}
                        <button
                          type="button"
                          onClick={() => handleShareArgument(arg.id)}
                          className={`inline-flex items-center gap-1 text-[11px] transition-colors cursor-pointer ${
                            copiedArgId === arg.id
                              ? 'text-emerald-400'
                              : isDark
                              ? 'text-slate-400 hover:text-white'
                              : 'text-slate-500 hover:text-slate-900'
                          }`}
                          title={t('share')}
                        >
                          {copiedArgId === arg.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Share2 className="w-3.5 h-3.5" />
                          )}
                        </button>

                        {/* Report */}
                        {onReportArgument && (
                          <button
                            type="button"
                            onClick={() => onReportArgument(arg)}
                            className={`inline-flex items-center text-[11px] transition-colors cursor-pointer ${
                              reportedItems[arg.id]
                                ? 'text-amber-400'
                                : isDark
                                ? 'text-slate-400 hover:text-rose-400'
                                : 'text-slate-400 hover:text-rose-600'
                            }`}
                            title="Report"
                          >
                            <Flag className="w-3 h-3" />
                          </button>
                        )}

                        {/* Like */}
                        <button
                          type="button"
                          onClick={() => onToggleArgLike(arg.id)}
                          aria-pressed={isLiked}
                          title={isLiked ? 'Remove like' : 'Like'}
                          className={`inline-flex items-center gap-1 text-[11px] font-mono transition-colors cursor-pointer tabular-nums ${
                            isLiked
                              ? 'text-rose-400 font-bold'
                              : isDark
                              ? 'text-slate-400 hover:text-white'
                              : 'text-slate-500 hover:text-slate-900'
                          }`}
                        >
                          <Heart
                            className={`w-3.5 h-3.5 ${
                              isLiked ? 'fill-rose-400 text-rose-400' : ''
                            }`}
                          />
                          {arg.likes > 0 && <span>{formatCompactNumber(arg.likes)}</span>}
                        </button>
                      </div>

                      {/* Authentic WhatsApp Bottom-Right Timestamp */}
                      <span
                        className={`text-[10.5px] font-mono shrink-0 tabular-nums leading-none ${
                          isDark ? 'text-slate-400/80' : 'text-slate-500'
                        }`}
                      >
                        {formatRelativeTime(arg.createdAt)}
                      </span>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      {/* Fixed Bottom Authentic WhatsApp-Style Chat Composer Bar */}
      <div
        className={`fixed bottom-0 left-0 right-0 z-40 px-2 py-2 sm:px-4 sm:py-2.5 pb-safe transition-colors border-t ${
          isDark ? 'bg-[#0b141a]/95 border-[#1f2c34]' : 'bg-[#f0f2f5]/95 border-slate-300'
        } backdrop-blur-md`}
      >
        <div className="max-w-5xl mx-auto">
          {micError && (
            <div className="mb-1.5 px-3 py-1 rounded-lg bg-amber-950/70 border border-amber-500/30 text-amber-300 text-[11px] truncate">
              {micError}
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex items-end gap-2 w-full">
            {/* Left WhatsApp Pill Container (Stacked Reply Banner + Input Row) */}
            <div
              className={`flex-1 min-w-0 flex flex-col rounded-[24px] px-2.5 py-1.5 border transition-colors ${
                isDark
                  ? 'bg-[#1f2c34] border-white/[0.07] focus-within:border-white/[0.15]'
                  : 'bg-white border-slate-300/80 focus-within:border-slate-400 shadow-2xs'
              }`}
            >
              {/* WhatsApp-Style Quoted Reply Preview Bar (Stacked cleanly inside top of input pill) */}
              {replyingToArg && (
                <div
                  className={`flex items-center justify-between gap-2 mb-1.5 px-2.5 py-1.5 rounded-xl border-l-4 text-xs ${
                    replyingToArg.side === 'for'
                      ? isDark
                        ? 'bg-[#111b21] border-sky-400 text-slate-200'
                        : 'bg-slate-100 border-sky-500 text-slate-700'
                      : isDark
                      ? 'bg-[#111b21] border-rose-400 text-slate-200'
                      : 'bg-slate-100 border-rose-500 text-slate-700'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div
                      className={`font-bold text-[11px] ${
                        replyingToArg.side === 'for' ? 'text-sky-400' : 'text-rose-400'
                      }`}
                    >
                      {replyingToArg.author.name} ({replyingToArg.side === 'for' ? t('for') : t('against')})
                    </div>
                    <div className="truncate text-[11px] opacity-80">{replyingToArg.content}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setReplyingToArg(null)}
                    className="p-1 rounded-full hover:bg-white/10 cursor-pointer shrink-0"
                    aria-label="Cancel reply"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Single-Line WhatsApp Input Row */}
              <div className="flex items-center gap-1.5">
                {/* Compact FOR / AGAINST Pill Switcher */}
                <div
                  role="radiogroup"
                  aria-label="Stance"
                  className={`inline-flex items-center rounded-full p-0.5 text-[10px] font-mono font-extrabold uppercase shrink-0 ${
                    isDark ? 'bg-[#111b21]' : 'bg-slate-100'
                  }`}
                >
                  <button
                    type="button"
                    role="radio"
                    aria-checked={selectedSide === 'for'}
                    onClick={() => setSelectedSide('for')}
                    className={`px-2.5 py-1 rounded-full transition-all cursor-pointer ${
                      selectedSide === 'for'
                        ? 'bg-sky-600 text-white shadow-2xs'
                        : isDark
                        ? 'text-slate-400 hover:text-sky-300'
                        : 'text-slate-500 hover:text-sky-700'
                    }`}
                  >
                    {t('for')}
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={selectedSide === 'against'}
                    onClick={() => setSelectedSide('against')}
                    className={`px-2.5 py-1 rounded-full transition-all cursor-pointer ${
                      selectedSide === 'against'
                        ? 'bg-rose-600 text-white shadow-2xs'
                        : isDark
                        ? 'text-slate-400 hover:text-rose-300'
                        : 'text-slate-500 hover:text-rose-700'
                    }`}
                  >
                    {t('against')}
                  </button>
                </div>

                {/* WhatsApp Message Input */}
                <textarea
                  ref={composerInputRef}
                  rows={1}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      if (content.trim() && !isRecording) {
                        handleSubmit(e as unknown as React.FormEvent);
                      }
                    }
                  }}
                  placeholder={
                    isRecording
                      ? 'Listening…'
                      : isTranscribing
                      ? 'Transcribing…'
                      : 'Message'
                  }
                  className={`flex-1 min-w-0 bg-transparent px-2 py-1 text-[14.5px] leading-snug resize-none focus:outline-none max-h-24 overflow-y-auto ${
                    isDark ? 'text-white placeholder-slate-400' : 'text-slate-900 placeholder-slate-500'
                  }`}
                />

                {/* Voice Mic Inside Right End of Pill */}
                {isRecording ? (
                  <div className="inline-flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={stopRecording}
                      title={t('done')}
                      className="h-7 px-2 rounded-full bg-rose-600 text-white text-[10px] font-mono font-bold flex items-center animate-pulse cursor-pointer"
                    >
                      <MicOff className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={cancelRecording}
                      title={t('cancel')}
                      className="h-7 w-7 rounded-full flex items-center justify-center text-slate-400 hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={startRecording}
                    disabled={isTranscribing}
                    title={t('dictateWithVoice')}
                    className={`h-8 w-8 rounded-full flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                      isDark
                        ? 'text-slate-400 hover:text-white hover:bg-white/[0.06]'
                        : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                    }`}
                  >
                    {isTranscribing ? (
                      <Loader2 className="w-4 h-4 animate-spin text-sky-400" />
                    ) : (
                      <Mic className="w-4 h-4" />
                    )}
                  </button>
                )}
              </div>
            </div>

            {/* Right Circular WhatsApp Send Button */}
            <button
              type="submit"
              disabled={!content.trim() || isRecording}
              title={`${t('send')} ${selectedSide === 'for' ? t('for') : t('against')}`}
              aria-label={`${t('send')} ${selectedSide === 'for' ? t('for') : t('against')}`}
              className={`w-10 h-10 rounded-full flex items-center justify-center transition-all cursor-pointer shrink-0 shadow-sm ${
                content.trim() && !isRecording
                  ? selectedSide === 'for'
                    ? 'bg-sky-500 hover:bg-sky-400 text-white active:scale-95'
                    : 'bg-rose-500 hover:bg-rose-400 text-white active:scale-95'
                  : isDark
                  ? 'bg-[#1f2c34] text-slate-500 cursor-not-allowed'
                  : 'bg-white text-slate-400 border border-slate-300 cursor-not-allowed'
              }`}
            >
              <Send className="w-4 h-4 translate-x-[0.5px]" />
            </button>
          </form>
        </div>
      </div>

      {/* AI Authenticity Modal */}
      <AuthenticityModal
        argument={selectedArgForCheck}
        result={activeCheckResult}
        isLoading={isCheckingAuthenticity}
        error={authenticityError}
        onRetry={() => {
          if (selectedArgForCheck) {
            handleCheckAuthenticity(selectedArgForCheck, true);
          }
        }}
        onClose={() => {
          setSelectedArgForCheck(null);
          setActiveCheckResult(null);
          setAuthenticityError(null);
        }}
      />

      {/* AI Summary Drawer (Triggered by AI Insights button) */}
      <DebateAiDrawer
        isOpen={isAiDrawerOpen}
        onClose={() => setIsAiDrawerOpen(false)}
        debate={debate}
        argumentsList={argumentsList}
        onUpdateDebateSummary={onUpdateDebateSummary}
      />

      {/* Edit Debate Modal */}
      {isDebateAuthor && onEditDebate && (
        <EditDebateModal
          isOpen={isEditDebateOpen}
          debate={debate}
          onClose={() => setIsEditDebateOpen(false)}
          onSave={onEditDebate}
        />
      )}

      {/* Confirm Delete Modal */}
      {deleteModalState && (
        <ConfirmDeleteModal
          isOpen={deleteModalState.isOpen}
          title={deleteModalState.title}
          message={deleteModalState.message}
          itemType={deleteModalState.itemType}
          onClose={() => setDeleteModalState(null)}
          onConfirm={deleteModalState.onConfirm}
        />
      )}
    </div>
  );
};
