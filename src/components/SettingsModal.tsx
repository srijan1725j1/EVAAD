import React, { useState, useEffect } from 'react';
import { Author, AnonymousModerationReport, NotificationPreferences } from '../types';
import { useTheme } from '../contexts/ThemeContext';
import { useLanguage, SUPPORTED_LANGUAGES } from '../contexts/LanguageContext';
import {
  cleanUsername,
  isValidUsername,
  checkUsernameAvailability,
  claimUsername,
  findOwnedPublicProfileByUid,
} from '../utils/username';
import {
  saveCurrentAuthor,
  savePublicPostAuthor,
  deriveInitialsFromHandle,
  deriveInitialsFromName,
  getPublicUsernameCooldownStatus,
  PUBLIC_USERNAME_COOLDOWN_DAYS,
} from '../utils/anonymous';
import { formatRelativeTime } from '../utils/format';
import {
  requestBrowserPushPermission,
  isRunningInIframe,
  PushDeliveryResult,
} from '../utils/pushNotifications';
import { DEFAULT_NOTIFICATION_PREFERENCES } from '../utils/storage';
import { auth, signOut, signInWithPopup, googleProvider } from '../firebase';
import {
  X,
  Moon,
  Sun,
  CheckCircle2,
  XCircle,
  Loader2,
  User,
  Globe,
  Check,
  LogOut,
  Lock,
  MessageSquareText,
  EyeOff,
  SlidersHorizontal,
  RotateCcw,
  Scale,
  Shield,
  FileText,
  Mail,
  Flag,
  Sparkles,
  RefreshCw,
  Activity,
  Trash2,
  AlertTriangle,
  Bell,
  Volume2,
  Heart,
  MessageCircle,
  Quote,
  Send,
} from 'lucide-react';
import { AdPreferences, getTopInterestTags } from '../utils/adPersonalization';
import { InfoPageRoute, AiModerationStatus } from './InfoPagesView';

interface SettingsModalProps {
  isOpen: boolean;
  currentAuthor: Author;
  publicPostAuthor?: Author;
  initialTab?: 'debate' | 'post' | 'notifications' | 'admin';
  adPreferences?: AdPreferences;
  notificationPreferences?: NotificationPreferences;
  onUpdateNotificationPreferences?: (prefs: NotificationPreferences) => void;
  onClearAllNotifications?: () => void;
  onTriggerTestPush?: () => Promise<PushDeliveryResult> | void;
  onSendCustomPush?: (input: {
    title: string;
    body: string;
    broadcastAll?: boolean;
  }) => Promise<PushDeliveryResult>;
  isAdminUser?: boolean;
  adminEmail?: string | null;
  reports?: AnonymousModerationReport[];
  aiModerationStatus?: AiModerationStatus;
  systemCounts?: {
    debates: number;
    arguments: number;
    posts: number;
    comments: number;
  };
  onRunAiModerationScan?: () => void;
  onDismissReport?: (reportId: string) => void;
  onDeleteReportedTarget?: (report: AnonymousModerationReport) => void;
  onClose: () => void;
  onUpdateAuthor: (debateAuthor: Author) => void;
  onUpdatePublicPostAuthor?: (publicAuthor: Author) => void;
  onTogglePersonalizedAds?: () => void;
  onResetAdInterests?: () => void;
  onNavigateInfoPage?: (page: InfoPageRoute) => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  currentAuthor,
  publicPostAuthor,
  initialTab = 'debate',
  adPreferences,
  notificationPreferences = DEFAULT_NOTIFICATION_PREFERENCES,
  onUpdateNotificationPreferences,
  onClearAllNotifications,
  onTriggerTestPush,
  onSendCustomPush,
  isAdminUser = false,
  adminEmail,
  reports = [],
  aiModerationStatus,
  systemCounts,
  onRunAiModerationScan,
  onDismissReport,
  onDeleteReportedTarget,
  onClose,
  onUpdateAuthor,
  onUpdatePublicPostAuthor,
  onTogglePersonalizedAds,
  onResetAdInterests,
  onNavigateInfoPage,
}) => {
  const { theme, toggleTheme, isDark } = useTheme();
  const { language, setLanguage, t, isBatchTranslating } = useLanguage();

  const [activeIdentityTab, setActiveIdentityTab] = useState<'debate' | 'post' | 'notifications' | 'admin'>(
    initialTab === 'admin' && !isAdminUser ? 'debate' : initialTab
  );

  // Anonymous Debate Handle State
  const [debateHandleInput, setDebateHandleInput] = useState(() =>
    cleanUsername(currentAuthor.handle)
  );

  // Public Post Profile State (Name + @username with 30-day limit)
  const effectivePublicAuthor: Author = publicPostAuthor || {
    name: 'Aarav Sharma',
    handle: '@aarav_sharma',
    avatarColor: '#0284c7',
    initials: 'AS',
  };
  const [realNameInput, setRealNameInput] = useState(effectivePublicAuthor.name);
  const [publicHandleInput, setPublicHandleInput] = useState(() =>
    cleanUsername(effectivePublicAuthor.handle)
  );
  const [isCheckingPublic, setIsCheckingPublic] = useState(false);
  const [isSavingPublic, setIsSavingPublic] = useState(false);
  const [isLinkingGoogle, setIsLinkingGoogle] = useState(false);
  const [publicAvailability, setPublicAvailability] = useState<{
    checked: boolean;
    available: boolean;
    message: string;
  }>({
    checked: true,
    available: true,
    message: 'Current username',
  });

  const [statusFeedback, setStatusFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [customPushTitle, setCustomPushTitle] = useState('');
  const [customPushBody, setCustomPushBody] = useState('');
  const [customPushBroadcastAll, setCustomPushBroadcastAll] = useState(false);
  const [isPushingCustom, setIsPushingCustom] = useState(false);

  const cooldownStatus = getPublicUsernameCooldownStatus(effectivePublicAuthor);

  useEffect(() => {
    if (isOpen) {
      setActiveIdentityTab(initialTab === 'admin' && !isAdminUser ? 'debate' : initialTab);
      setDebateHandleInput(cleanUsername(currentAuthor.handle));
      setRealNameInput(effectivePublicAuthor.name);
      setPublicHandleInput(cleanUsername(effectivePublicAuthor.handle));
      setStatusFeedback(null);
    }
  }, [isOpen, initialTab, isAdminUser, currentAuthor.handle, effectivePublicAuthor.name, effectivePublicAuthor.handle]);

  // Debounced live availability check for Public Post @username
  useEffect(() => {
    const clean = cleanUsername(publicHandleInput);
    const currentClean = cleanUsername(effectivePublicAuthor.handle);
    const debateClean = cleanUsername(currentAuthor.handle);

    if (!clean) {
      setPublicAvailability({
        checked: false,
        available: false,
        message: 'Please enter a desired username',
      });
      return;
    }

    if (clean === debateClean) {
      setPublicAvailability({
        checked: true,
        available: false,
        message: 'Must be different from your anonymous Debate username.',
      });
      return;
    }

    const validation = isValidUsername(clean);
    if (!validation.valid) {
      setPublicAvailability({
        checked: true,
        available: false,
        message: validation.message || 'Invalid username format',
      });
      return;
    }

    if (clean === currentClean) {
      setPublicAvailability({
        checked: true,
        available: true,
        message: 'Current username',
      });
      return;
    }

    if (!cooldownStatus.canChange) {
      setPublicAvailability({
        checked: true,
        available: false,
        message: `Username can be changed in ${cooldownStatus.daysRemaining} day${
          cooldownStatus.daysRemaining === 1 ? '' : 's'
        }`,
      });
      return;
    }

    setIsCheckingPublic(true);
    const timer = setTimeout(async () => {
      const userUid = effectivePublicAuthor.uid || auth.currentUser?.uid || 'guest';
      const result = await checkUsernameAvailability(clean, userUid);
      setPublicAvailability({
        checked: true,
        available: result.available,
        message: result.message,
      });
      setIsCheckingPublic(false);
    }, 350);

    return () => clearTimeout(timer);
  }, [publicHandleInput, effectivePublicAuthor.handle, effectivePublicAuthor.uid, currentAuthor.handle, cooldownStatus.canChange, cooldownStatus.daysRemaining]);

  if (!isOpen) return null;

  const handleSaveDebatePersona = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = cleanUsername(debateHandleInput);
    const validation = isValidUsername(clean);
    if (!validation.valid) {
      setStatusFeedback({
        type: 'error',
        text: validation.message || 'Invalid anonymous username',
      });
      return;
    }

    if (clean === cleanUsername(effectivePublicAuthor.handle)) {
      setStatusFeedback({
        type: 'error',
        text: 'Anonymous debate username cannot be the same as your Posts username.',
      });
      return;
    }

    const updatedDebateAuthor: Author = {
      name: `u/${clean}`,
      handle: `@${clean}`,
      avatarColor: currentAuthor.avatarColor || '#0284c7',
      initials: deriveInitialsFromHandle(clean),
      isAnonymousPersona: true,
    };

    saveCurrentAuthor(updatedDebateAuthor);
    onUpdateAuthor(updatedDebateAuthor);
    setStatusFeedback({
      type: 'success',
      text: `Anonymous debate username updated to u/${clean}`,
    });
  };

  const handleSavePublicProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = realNameInput.trim();
    const cleanHandle = cleanUsername(publicHandleInput);
    const currentCleanHandle = cleanUsername(effectivePublicAuthor.handle);
    const isHandleChanging = cleanHandle !== currentCleanHandle;

    if (!cleanName || cleanName.length < 2) {
      setStatusFeedback({
        type: 'error',
        text: 'Please enter your name (at least 2 characters).',
      });
      return;
    }

    if (cleanHandle === cleanUsername(currentAuthor.handle)) {
      setStatusFeedback({
        type: 'error',
        text: 'Your Posts username must be different from your anonymous Debate username.',
      });
      return;
    }

    if (isHandleChanging && !cooldownStatus.canChange) {
      setStatusFeedback({
        type: 'error',
        text: `Username can only be changed once every ${PUBLIC_USERNAME_COOLDOWN_DAYS} days (${cooldownStatus.daysRemaining} days left).`,
      });
      return;
    }

    if (isHandleChanging && !publicAvailability.available) {
      setStatusFeedback({
        type: 'error',
        text: publicAvailability.message,
      });
      return;
    }

    setIsSavingPublic(true);
    setStatusFeedback(null);

    const userUid =
      effectivePublicAuthor.uid ||
      auth.currentUser?.uid ||
      `pub_${Date.now().toString(36)}`;

    try {
      if (isHandleChanging) {
        const claimRes = await claimUsername(
          cleanHandle,
          userUid,
          effectivePublicAuthor.handle,
          cleanName,
          effectivePublicAuthor.usernameChangedAt
        );
        if (!claimRes.success) {
          setStatusFeedback({ type: 'error', text: claimRes.message });
          setIsSavingPublic(false);
          return;
        }
        const updatedPublic: Author = {
          ...effectivePublicAuthor,
          name: cleanName,
          handle: `@${cleanHandle}`,
          initials: deriveInitialsFromName(cleanName, cleanHandle),
          uid: userUid,
          usernameChangedAt: claimRes.usernameChangedAt || new Date().toISOString(),
          isAnonymousPersona: false,
        };
        savePublicPostAuthor(updatedPublic);
        onUpdatePublicPostAuthor?.(updatedPublic);
        setStatusFeedback({
          type: 'success',
          text: `Profile updated (${cleanName} · @${cleanHandle})`,
        });
      } else {
        const updatedPublic: Author = {
          ...effectivePublicAuthor,
          name: cleanName,
          handle: `@${currentCleanHandle}`,
          initials: deriveInitialsFromName(cleanName, currentCleanHandle),
          uid: userUid,
          isAnonymousPersona: false,
        };
        savePublicPostAuthor(updatedPublic);
        onUpdatePublicPostAuthor?.(updatedPublic);
        setStatusFeedback({
          type: 'success',
          text: `Name updated to "${cleanName}"`,
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to update profile';
      setStatusFeedback({ type: 'error', text: msg });
    } finally {
      setIsSavingPublic(false);
    }
  };

  const handleGoogleBackupLink = async () => {
    setIsLinkingGoogle(true);
    setStatusFeedback(null);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const gUser = cred.user;
      if (gUser) {
        const existingProfile = await findOwnedPublicProfileByUid(gUser.uid);
        const resolvedName =
          existingProfile?.displayName ||
          gUser.displayName ||
          realNameInput.trim() ||
          effectivePublicAuthor.name;
        let resolvedHandle =
          existingProfile?.handle || cleanUsername(publicHandleInput || effectivePublicAuthor.handle);

        if (resolvedHandle === cleanUsername(currentAuthor.handle)) {
          resolvedHandle = `${resolvedHandle}_${Math.floor(10 + Math.random() * 89)}`;
        }

        const claimRes = await claimUsername(
          resolvedHandle,
          gUser.uid,
          undefined,
          resolvedName,
          existingProfile?.usernameChangedAt || effectivePublicAuthor.usernameChangedAt
        );

        const finalHandle = claimRes.success ? claimRes.handle : resolvedHandle;

        const backedUpPublic: Author = {
          ...effectivePublicAuthor,
          name: resolvedName,
          handle: `@${finalHandle}`,
          initials: deriveInitialsFromName(resolvedName, finalHandle),
          uid: gUser.uid,
          isGoogleUser: true,
          usernameChangedAt:
            existingProfile?.usernameChangedAt || effectivePublicAuthor.usernameChangedAt,
          isAnonymousPersona: false,
        };

        setRealNameInput(resolvedName);
        setPublicHandleInput(finalHandle);
        savePublicPostAuthor(backedUpPublic);
        onUpdatePublicPostAuthor?.(backedUpPublic);
        setStatusFeedback({
          type: 'success',
          text: `Connected Google account (${resolvedName} · @${finalHandle})`,
        });
      }
    } catch (error) {
      console.error('Google sign-in error:', error);
      setStatusFeedback({
        type: 'error',
        text: 'Google login was cancelled or could not complete.',
      });
    } finally {
      setIsLinkingGoogle(false);
    }
  };

  const handleGoogleSignOut = async () => {
    try {
      await signOut(auth);
      const unlinkedPublic: Author = {
        ...effectivePublicAuthor,
        isGoogleUser: false,
      };
      savePublicPostAuthor(unlinkedPublic);
      onUpdatePublicPostAuthor?.(unlinkedPublic);
      setStatusFeedback({
        type: 'success',
        text: 'Signed out of Google account.',
      });
    } catch (error) {
      console.error('Sign out error:', error);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl border-t sm:border shadow-2xl overflow-hidden transition-colors pb-safe ${
          isDark
            ? 'bg-[#0a0d16] border-[#1e2538] text-white'
            : 'bg-white border-slate-200 text-slate-900'
        }`}
      >
        {/* Mobile Sheet Handle */}
        <div className="sm:hidden pt-2.5 pb-1 flex justify-center">
          <div className="w-10 h-1.5 rounded-full bg-slate-500/40" />
        </div>

        {/* Modal Header */}
        <div
          className={`flex items-center justify-between px-5 py-3.5 border-b ${
            isDark ? 'border-[#1a2133] bg-[#070910]' : 'border-slate-100 bg-slate-50'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 rounded-lg bg-sky-500/10 text-sky-400">
              <User className="w-4 h-4" />
            </div>
            <h2 className="text-base font-bold tracking-tight">
              Profile &amp; {t('settings')}
            </h2>
          </div>
          <button
            onClick={onClose}
            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
              isDark
                ? 'text-slate-400 hover:text-white hover:bg-white/5'
                : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-4 sm:p-5 space-y-5 max-h-[82vh] overflow-y-auto custom-comments-scrollbar">
          {/* Status Feedback Banner */}
          {statusFeedback && (
            <div
              className={`p-3 rounded-xl text-xs font-medium flex items-center gap-2 transition-all ${
                statusFeedback.type === 'success'
                  ? 'bg-emerald-500/15 border border-emerald-500/30 text-emerald-400'
                  : 'bg-rose-500/15 border border-rose-500/30 text-rose-400'
              }`}
            >
              {statusFeedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <XCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{statusFeedback.text}</span>
            </div>
          )}

          {/* Simple Switcher Tabs (Admin tab strictly shown only to authenticated admin user) */}
          <div
            className={`grid ${
              isAdminUser ? 'grid-cols-4' : 'grid-cols-3'
            } gap-1.5 p-1 rounded-xl border border-slate-200 dark:border-[#182238] bg-slate-100/70 dark:bg-[#050811]`}
          >
            <button
              type="button"
              onClick={() => {
                setActiveIdentityTab('post');
                setStatusFeedback(null);
              }}
              className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeIdentityTab === 'post'
                  ? 'bg-sky-500 text-white shadow-xs'
                  : isDark
                  ? 'text-slate-400 hover:text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <MessageSquareText className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Posts</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveIdentityTab('debate');
                setStatusFeedback(null);
              }}
              className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeIdentityTab === 'debate'
                  ? 'bg-emerald-500 text-white shadow-xs'
                  : isDark
                  ? 'text-slate-400 hover:text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <EyeOff className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Debates</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveIdentityTab('notifications');
                setStatusFeedback(null);
              }}
              className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeIdentityTab === 'notifications'
                  ? 'bg-sky-500 text-white shadow-xs'
                  : isDark
                  ? 'text-slate-400 hover:text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Bell className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Alerts</span>
            </button>

            {isAdminUser && (
              <button
                type="button"
                onClick={() => {
                  setActiveIdentityTab('admin');
                  setStatusFeedback(null);
                }}
                className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  activeIdentityTab === 'admin'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : isDark
                    ? 'text-emerald-400/90 hover:text-emerald-300'
                    : 'text-emerald-700 hover:text-emerald-900'
                }`}
              >
                <Shield className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Admin</span>
              </button>
            )}
          </div>

          {/* =================================================================
              TAB: NOTIFICATIONS (What types of notifications user wants & alerts)
             ================================================================= */}
          {activeIdentityTab === 'notifications' ? (
            <div
              className={`p-4 rounded-2xl border space-y-4 ${
                isDark ? 'bg-[#060913] border-[#192236]' : 'bg-slate-50/80 border-slate-200'
              }`}
            >
              {/* 1. Master Notification Switch */}
              <div
                className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 ${
                  isDark ? 'bg-[#090d1a] border-[#161f33]' : 'bg-white border-slate-200'
                }`}
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <div className="p-2 rounded-xl bg-sky-500/15 text-sky-400 shrink-0 mt-0.5">
                    <Bell className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-xs sm:text-sm font-bold">
                      Enable Notifications
                    </div>
                    <p
                      className={`text-[11px] leading-relaxed mt-0.5 ${
                        isDark ? 'text-slate-400' : 'text-slate-500'
                      }`}
                    >
                      Receive alerts for activity on your debates and posts.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    const next = {
                      ...notificationPreferences,
                      masterEnabled: !notificationPreferences.masterEnabled,
                    };
                    onUpdateNotificationPreferences?.(next);
                    setStatusFeedback({
                      type: 'success',
                      text: next.masterEnabled
                        ? 'Notifications enabled.'
                        : 'All notifications paused.',
                    });
                  }}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-mono font-bold transition-all cursor-pointer shrink-0 border ${
                    notificationPreferences.masterEnabled
                      ? 'bg-emerald-500 text-white border-emerald-500 shadow-xs'
                      : isDark
                      ? 'bg-white/5 text-slate-400 border-white/10'
                      : 'bg-slate-200 text-slate-600 border-slate-300'
                  }`}
                >
                  {notificationPreferences.masterEnabled ? 'ON' : 'OFF'}
                </button>
              </div>

              {/* 2. Choose What Types of Notifications You Want */}
              <div
                className={`space-y-2 ${
                  !notificationPreferences.masterEnabled ? 'opacity-50 pointer-events-none' : ''
                }`}
              >
                <div className="flex items-center justify-between">
                  <label
                    className={`text-xs font-mono uppercase tracking-wider font-bold ${
                      isDark ? 'text-slate-300' : 'text-slate-700'
                    }`}
                  >
                    Notification Types
                  </label>
                  <div className="flex items-center gap-2 text-[11px] font-mono">
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateNotificationPreferences?.({
                          ...notificationPreferences,
                          debateComments: true,
                          debateLikes: true,
                          postComments: true,
                          postLikes: true,
                          postMentionsAndRefs: true,
                        });
                      }}
                      className="text-sky-400 hover:underline cursor-pointer"
                    >
                      All
                    </button>
                    <span className="text-slate-500">·</span>
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateNotificationPreferences?.({
                          ...notificationPreferences,
                          debateComments: true,
                          debateLikes: false,
                          postComments: true,
                          postLikes: false,
                          postMentionsAndRefs: true,
                        });
                        setStatusFeedback({
                          type: 'success',
                          text: 'Set to replies and mentions only (likes muted).',
                        });
                      }}
                      className="text-sky-400 hover:underline cursor-pointer"
                    >
                      Replies only
                    </button>
                  </div>
                </div>

                <div
                  className={`rounded-xl border divide-y ${
                    isDark
                      ? 'bg-[#090d1a] border-[#161f33] divide-[#141c30]'
                      : 'bg-white border-slate-200 divide-slate-100'
                  }`}
                >
                  {(
                    [
                      {
                        key: 'debateComments' as const,
                        label: 'Debate Arguments & Replies',
                        desc: 'When someone argues FOR or AGAINST on your debate topics',
                        icon: Scale,
                        iconColor: 'text-sky-400',
                      },
                      {
                        key: 'debateLikes' as const,
                        label: 'Debate & Argument Likes',
                        desc: 'When someone likes your debate topic or your argument',
                        icon: Heart,
                        iconColor: 'text-rose-400',
                      },
                      {
                        key: 'postComments' as const,
                        label: 'Post Comments & Replies',
                        desc: 'When someone comments on your public posts',
                        icon: MessageCircle,
                        iconColor: 'text-sky-400',
                      },
                      {
                        key: 'postLikes' as const,
                        label: 'Post & Comment Likes',
                        desc: 'When someone likes your public posts or comments',
                        icon: Heart,
                        iconColor: 'text-rose-400',
                      },
                      {
                        key: 'postMentionsAndRefs' as const,
                        label: 'Post Referenced in Debates',
                        desc: 'When someone starts a debate quoting your post',
                        icon: Quote,
                        iconColor: 'text-amber-400',
                      },
                    ] as const
                  ).map((item) => {
                    const Icon = item.icon;
                    const enabled = Boolean(notificationPreferences[item.key]);
                    return (
                      <div
                        key={item.key}
                        className="p-3 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${item.iconColor}`} />
                          <div className="min-w-0">
                            <div className="text-xs font-bold">{item.label}</div>
                            <p
                              className={`text-[11px] leading-snug mt-0.5 ${
                                isDark ? 'text-slate-400' : 'text-slate-500'
                              }`}
                            >
                              {item.desc}
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            onUpdateNotificationPreferences?.({
                              ...notificationPreferences,
                              [item.key]: !enabled,
                            });
                          }}
                          className={`px-2.5 py-1 rounded-full text-[11px] font-mono font-bold transition-all cursor-pointer shrink-0 border ${
                            enabled
                              ? 'bg-sky-500/20 text-sky-300 border-sky-500/40'
                              : isDark
                              ? 'bg-white/[0.04] text-slate-500 border-white/10'
                              : 'bg-slate-100 text-slate-500 border-slate-200'
                          }`}
                        >
                          {enabled ? 'Enabled' : 'Muted'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* 3. Delivery & Alert Channels */}
              <div
                className={`space-y-2 ${
                  !notificationPreferences.masterEnabled ? 'opacity-50 pointer-events-none' : ''
                }`}
              >
                <label
                  className={`block text-xs font-mono uppercase tracking-wider font-bold ${
                    isDark ? 'text-slate-300' : 'text-slate-700'
                  }`}
                >
                  Delivery &amp; Sound Settings
                </label>

                <div
                  className={`rounded-xl border divide-y ${
                    isDark
                      ? 'bg-[#090d1a] border-[#161f33] divide-[#141c30]'
                      : 'bg-white border-slate-200 divide-slate-100'
                  }`}
                >
                  {/* In-App Popup Banner */}
                  <div className="p-3 flex items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <Bell className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                      <div>
                        <div className="text-xs font-bold">In-App Popup Banner</div>
                        <p
                          className={`text-[11px] leading-snug mt-0.5 ${
                            isDark ? 'text-slate-400' : 'text-slate-500'
                          }`}
                        >
                          Show a brief toast alert at the top right when new activity arrives
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateNotificationPreferences?.({
                          ...notificationPreferences,
                          pushToastEnabled: !notificationPreferences.pushToastEnabled,
                        });
                      }}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-mono font-bold transition-all cursor-pointer shrink-0 border ${
                        notificationPreferences.pushToastEnabled
                          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                          : isDark
                          ? 'bg-white/[0.04] text-slate-500 border-white/10'
                          : 'bg-slate-100 text-slate-500 border-slate-200'
                      }`}
                    >
                      {notificationPreferences.pushToastEnabled ? 'ON' : 'OFF'}
                    </button>
                  </div>

                  {/* Notification Chime Sound */}
                  <div className="p-3 flex items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <Volume2 className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5" />
                      <div>
                        <div className="text-xs font-bold">Notification Sound</div>
                        <p
                          className={`text-[11px] leading-snug mt-0.5 ${
                            isDark ? 'text-slate-400' : 'text-slate-500'
                          }`}
                        >
                          Play a subtle audio chime when a new notification arrives
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateNotificationPreferences?.({
                          ...notificationPreferences,
                          soundEnabled: !notificationPreferences.soundEnabled,
                        });
                      }}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-mono font-bold transition-all cursor-pointer shrink-0 border ${
                        notificationPreferences.soundEnabled
                          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                          : isDark
                          ? 'bg-white/[0.04] text-slate-500 border-white/10'
                          : 'bg-slate-100 text-slate-500 border-slate-200'
                      }`}
                    >
                      {notificationPreferences.soundEnabled ? 'ON' : 'OFF'}
                    </button>
                  </div>

                  {/* Browser / Android System Push Alerts */}
                  <div className="p-3 flex items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <Sparkles className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                      <div>
                        <div className="text-xs font-bold">Browser &amp; Android Push Alerts</div>
                        <p
                          className={`text-[11px] leading-snug mt-0.5 ${
                            isDark ? 'text-slate-400' : 'text-slate-500'
                          }`}
                        >
                          System notifications when evaad is running in the background
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        const nextVal = !notificationPreferences.browserPushEnabled;
                        if (nextVal) {
                          await requestBrowserPushPermission();
                        }
                        onUpdateNotificationPreferences?.({
                          ...notificationPreferences,
                          browserPushEnabled: nextVal,
                        });
                      }}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-mono font-bold transition-all cursor-pointer shrink-0 border ${
                        notificationPreferences.browserPushEnabled
                          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                          : isDark
                          ? 'bg-white/[0.04] text-slate-500 border-white/10'
                          : 'bg-slate-100 text-slate-500 border-slate-200'
                      }`}
                    >
                      {notificationPreferences.browserPushEnabled ? 'ON' : 'OFF'}
                    </button>
                  </div>
                </div>
              </div>

              {/* 4. Push a Custom Notification Now */}
              {onSendCustomPush && (
                <div
                  className={`p-3.5 rounded-xl border space-y-2.5 ${
                    isDark ? 'bg-[#090d1a] border-[#161f33]' : 'bg-white border-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-mono uppercase tracking-wider font-bold text-emerald-400">
                      Push a Notification Now
                    </div>
                    {isAdminUser && (
                      <span className="text-[10px] font-mono text-sky-400">
                        Admin Broadcast Enabled
                      </span>
                    )}
                  </div>

                  <input
                    type="text"
                    value={customPushTitle}
                    onChange={(e) => setCustomPushTitle(e.target.value)}
                    placeholder="Notification title (e.g. Breaking Debate on evaad)"
                    maxLength={120}
                    className={`w-full px-3 py-2 rounded-lg text-xs border outline-none ${
                      isDark
                        ? 'bg-[#050811] border-[#1a243d] text-white placeholder:text-slate-500 focus:border-sky-500'
                        : 'bg-slate-50 border-slate-300 text-slate-900 placeholder:text-slate-400 focus:border-sky-500'
                    }`}
                  />

                  <textarea
                    value={customPushBody}
                    onChange={(e) => setCustomPushBody(e.target.value)}
                    placeholder="Write the message you want to push..."
                    rows={2}
                    maxLength={300}
                    className={`w-full px-3 py-2 rounded-lg text-xs border outline-none resize-none ${
                      isDark
                        ? 'bg-[#050811] border-[#1a243d] text-white placeholder:text-slate-500 focus:border-sky-500'
                        : 'bg-slate-50 border-slate-300 text-slate-900 placeholder:text-slate-400 focus:border-sky-500'
                    }`}
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {isAdminUser ? (
                      <label className="inline-flex items-center gap-2 text-xs cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={customPushBroadcastAll}
                          onChange={(e) => setCustomPushBroadcastAll(e.target.checked)}
                          className="rounded border-slate-600 accent-emerald-500"
                        />
                        <span className={isDark ? 'text-slate-300' : 'text-slate-700'}>
                          Broadcast live to all users (Firestore)
                        </span>
                      </label>
                    ) : (
                      <span className="text-[11px] text-slate-400">
                        Triggers live banner, chime &amp; OS notification panel
                      </span>
                    )}

                    <button
                      type="button"
                      disabled={isPushingCustom || (!customPushTitle.trim() && !customPushBody.trim())}
                      onClick={async () => {
                        setIsPushingCustom(true);
                        try {
                          const delivery = await onSendCustomPush({
                            title: customPushTitle.trim() || 'evaad — Live Update',
                            body: customPushBody.trim() || customPushTitle.trim(),
                            broadcastAll: isAdminUser && customPushBroadcastAll,
                          });
                          setCustomPushTitle('');
                          setCustomPushBody('');
                          setStatusFeedback({
                            type: 'success',
                            text: delivery.delivered
                              ? isAdminUser && customPushBroadcastAll
                                ? 'Broadcast pushed to OS notification panel and all active users.'
                                : 'Notification delivered to your device OS notification panel.'
                              : isRunningInIframe()
                              ? 'Notification shown in-app. Open the app in a standalone browser tab or installed PWA for OS panel alerts.'
                              : 'Notification shown in-app. Allow browser notification permission for OS panel alerts.',
                          });
                        } finally {
                          setIsPushingCustom(false);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-mono font-bold text-white bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{isPushingCustom ? 'Pushing...' : 'Push Notification'}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Quick Test Push & Clear History Actions */}
              <div className="pt-1 flex flex-wrap items-center justify-between gap-2">
                {onTriggerTestPush && (
                  <button
                    type="button"
                    onClick={async () => {
                      await requestBrowserPushPermission();
                      const delivery = await onTriggerTestPush();
                      setStatusFeedback({
                        type: 'success',
                        text:
                          delivery && delivery.delivered
                            ? 'Live notification delivered to your device OS notification panel.'
                            : isRunningInIframe()
                            ? 'Live notification shown in-app. Open in a full browser tab or PWA for OS panel alerts.'
                            : 'Live notification shown in-app. Allow browser notifications to see it in your OS panel.',
                      });
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-mono font-bold text-emerald-300 bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 transition-colors cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Quick Test Push</span>
                  </button>
                )}

                {onClearAllNotifications && (
                  <button
                    type="button"
                    onClick={() => {
                      onClearAllNotifications();
                      setStatusFeedback({
                        type: 'success',
                        text: 'All notification history cleared.',
                      });
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-mono font-semibold text-rose-400 hover:bg-rose-500/10 border border-rose-500/25 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clear Notification History</span>
                  </button>
                )}
              </div>
            </div>
          ) : isAdminUser && activeIdentityTab === 'admin' ? (
            <div
              className={`p-4 rounded-2xl border space-y-4 ${
                isDark ? 'bg-[#060913] border-[#192236]' : 'bg-slate-50/80 border-slate-200'
              }`}
            >
              {/* 1. System Health Section */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-mono uppercase tracking-wider font-bold text-emerald-400">
                    <Activity className="w-3.5 h-3.5" />
                    <span>System Health &amp; Telemetry</span>
                  </div>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-mono font-bold text-emerald-400">
                    <CheckCircle2 className="w-3 h-3" />
                    <span>ALL SYSTEMS NOMINAL</span>
                  </span>
                </div>

                <div
                  className={`p-3 rounded-xl border space-y-2 text-xs font-mono ${
                    isDark ? 'bg-[#090d18] border-[#161f33]' : 'bg-white border-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Firestore Realtime Sync</span>
                    <span className="text-emerald-400 font-bold">Connected · Active</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Admin Identity</span>
                    <span className="text-sky-400 font-bold truncate max-w-[200px]">
                      {adminEmail || 'chandra.oms@gmail.com'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Android Native Package</span>
                    <span className="text-emerald-400 font-bold">v1.0.0 · Ready (/evaad.apk)</span>
                  </div>

                  {systemCounts && (
                    <div className="grid grid-cols-4 gap-1.5 pt-2 border-t border-slate-200/70 dark:border-[#161f33] text-center">
                      {[
                        { label: 'Debates', value: systemCounts.debates, color: 'text-sky-400' },
                        { label: 'Args', value: systemCounts.arguments, color: 'text-indigo-400' },
                        { label: 'Posts', value: systemCounts.posts, color: 'text-emerald-400' },
                        { label: 'Replies', value: systemCounts.comments, color: 'text-amber-400' },
                      ].map((item) => (
                        <div
                          key={item.label}
                          className={`p-1.5 rounded-lg border ${
                            isDark ? 'bg-[#050811] border-[#141c2e]' : 'bg-slate-50 border-slate-200'
                          }`}
                        >
                          <div className={`text-sm font-extrabold tabular-nums ${item.color}`}>
                            {item.value}
                          </div>
                          <div className="text-[10px] text-slate-400">{item.label}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* 2. AI Moderation Status Section */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-mono uppercase tracking-wider font-bold text-sky-400">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Gemini AI Moderation Status</span>
                  </div>
                  {onRunAiModerationScan && (
                    <button
                      type="button"
                      disabled={aiModerationStatus?.isScanning}
                      onClick={onRunAiModerationScan}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold border transition-colors cursor-pointer disabled:opacity-50 ${
                        isDark
                          ? 'bg-sky-500/15 border-sky-500/30 text-sky-300 hover:bg-sky-500/25'
                          : 'bg-sky-50 border-sky-200 text-sky-700 hover:bg-sky-100'
                      }`}
                    >
                      <RefreshCw
                        className={`w-3 h-3 ${aiModerationStatus?.isScanning ? 'animate-spin' : ''}`}
                      />
                      <span>{aiModerationStatus?.isScanning ? 'Scanning...' : 'Run Scan Now'}</span>
                    </button>
                  )}
                </div>

                <div
                  className={`p-3 rounded-xl border space-y-2 text-xs font-mono ${
                    isDark ? 'bg-[#090d18] border-[#161f33]' : 'bg-white border-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Engine State</span>
                    <span className="text-emerald-400 font-bold">
                      {aiModerationStatus?.isScanning ? 'Scanning Queue...' : 'Periodic Review Active'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between tabular-nums">
                    <span className="text-slate-400">Items Screened</span>
                    <span className={isDark ? 'text-white font-bold' : 'text-slate-900 font-bold'}>
                      {aiModerationStatus?.scannedCount ?? 0} / {aiModerationStatus?.totalCount ?? 0}
                    </span>
                  </div>
                  <div className="flex items-center justify-between tabular-nums">
                    <span className="text-slate-400">AI Auto-Flagged</span>
                    <span className="text-amber-400 font-bold">
                      {aiModerationStatus?.aiFlaggedCount ?? 0}
                    </span>
                  </div>
                  {aiModerationStatus?.lastScannedAt && (
                    <div className="flex items-center justify-between tabular-nums">
                      <span className="text-slate-400">Last Scan Pass</span>
                      <span className="text-slate-300">
                        {formatRelativeTime(aiModerationStatus.lastScannedAt)}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* 3. Recent Moderation Logs Section */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-mono uppercase tracking-wider font-bold text-amber-400">
                    <Flag className="w-3.5 h-3.5" />
                    <span>Recent Moderation Logs ({reports.length})</span>
                  </div>
                  {onNavigateInfoPage && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onNavigateInfoPage('moderation');
                      }}
                      className="text-[11px] font-mono font-bold text-sky-400 hover:text-sky-300 cursor-pointer"
                    >
                      Open Full Triage →
                    </button>
                  )}
                </div>

                {reports.length === 0 ? (
                  <div
                    className={`p-4 rounded-xl border text-center text-xs ${
                      isDark ? 'bg-[#090d18] border-[#161f33] text-slate-400' : 'bg-white border-slate-200 text-slate-500'
                    }`}
                  >
                    No moderation reports logged yet. Queue is clean.
                  </div>
                ) : (
                  <div className="space-y-2 max-h-56 overflow-y-auto pr-1 custom-comments-scrollbar">
                    {reports.slice(0, 6).map((rep) => {
                      const status = rep.status || 'pending';
                      const isAiFlag =
                        rep.id.startsWith('mod_ai_') || Boolean(rep.details?.startsWith('[AI Moderation'));

                      return (
                        <div
                          key={rep.id}
                          className={`p-2.5 rounded-xl border space-y-1.5 text-xs ${
                            isDark ? 'bg-[#090d18] border-[#161f33]' : 'bg-white border-slate-200'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span
                                className={`px-1.5 py-0.5 rounded font-bold uppercase ${
                                  isAiFlag
                                    ? 'bg-sky-500/15 text-sky-300 border border-sky-500/30'
                                    : 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                                }`}
                              >
                                {isAiFlag ? 'AI' : 'USER'}
                              </span>
                              <span className="font-bold text-rose-400 uppercase truncate">
                                {rep.reason.replace('_', ' ')}
                              </span>
                              <span className="text-slate-500 tabular-nums shrink-0">
                                · {formatRelativeTime(rep.createdAt)}
                              </span>
                            </div>

                            {status === 'resolved' ? (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 font-bold uppercase shrink-0">
                                <CheckCircle2 className="w-2.5 h-2.5" />
                                <span>Resolved</span>
                              </span>
                            ) : status === 'dismissed' ? (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-500/15 border border-slate-500/30 text-slate-300 font-bold uppercase shrink-0">
                                <XCircle className="w-2.5 h-2.5" />
                                <span>Dismissed</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-300 font-bold uppercase shrink-0">
                                <AlertTriangle className="w-2.5 h-2.5" />
                                <span>Pending</span>
                              </span>
                            )}
                          </div>

                          <div
                            className={`text-[11px] line-clamp-2 italic ${
                              isDark ? 'text-slate-300' : 'text-slate-700'
                            }`}
                          >
                            &ldquo;{rep.targetPreview}&rdquo;
                          </div>

                          {status === 'pending' && (onDismissReport || onDeleteReportedTarget) && (
                            <div className="flex items-center justify-end gap-1.5 pt-1">
                              {onDismissReport && (
                                <button
                                  type="button"
                                  onClick={() => onDismissReport(rep.id)}
                                  className={`px-2 py-1 rounded-lg text-[10px] font-mono font-semibold border cursor-pointer ${
                                    isDark
                                      ? 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/[0.08]'
                                      : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
                                  }`}
                                >
                                  Dismiss
                                </button>
                              )}
                              {onDeleteReportedTarget && (
                                <button
                                  type="button"
                                  onClick={() => onDeleteReportedTarget(rep)}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-mono font-bold cursor-pointer"
                                >
                                  <Trash2 className="w-2.5 h-2.5" />
                                  <span>Remove</span>
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ) : activeIdentityTab === 'debate' ? (
            <div
              className={`p-4 rounded-2xl border space-y-4 ${
                isDark ? 'bg-[#060913] border-[#192236]' : 'bg-slate-50/80 border-slate-200'
              }`}
            >
              <div className="flex items-center gap-3">
                <div
                  className="w-10 h-10 rounded-full flex items-center justify-center font-bold text-xs text-white shrink-0"
                  style={{ backgroundColor: currentAuthor.avatarColor }}
                >
                  {currentAuthor.initials}
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold font-mono truncate">
                    {currentAuthor.name}
                  </div>
                  <p className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    Used anonymously in Debates · Change anytime
                  </p>
                </div>
              </div>

              <form onSubmit={handleSaveDebatePersona} className="space-y-3">
                <div>
                  <label
                    className={`block text-xs font-mono uppercase tracking-wider font-semibold mb-1.5 ${
                      isDark ? 'text-slate-300' : 'text-slate-700'
                    }`}
                  >
                    Anonymous Username
                  </label>
                  <div className="relative">
                    <span
                      className={`absolute left-3.5 top-1/2 -translate-y-1/2 font-mono text-xs ${
                        isDark ? 'text-slate-500' : 'text-slate-400'
                      }`}
                    >
                      u/
                    </span>
                    <input
                      type="text"
                      value={debateHandleInput}
                      onChange={(e) => setDebateHandleInput(e.target.value)}
                      placeholder="anonymous_handle"
                      maxLength={25}
                      className={`w-full rounded-xl pl-8 pr-4 py-2.5 text-xs font-mono font-semibold transition-all focus:outline-none ${
                        isDark
                          ? 'bg-[#0a0f1d] border border-[#1e293b] text-white focus:border-emerald-500'
                          : 'bg-white border border-slate-300 text-slate-900 focus:border-emerald-500'
                      }`}
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  className="w-full py-2.5 rounded-xl font-bold text-xs tracking-tight transition-all flex items-center justify-center gap-1.5 cursor-pointer bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm active:scale-[0.99]"
                >
                  <span>Save Debate Username</span>
                </button>
              </form>
            </div>
          ) : (
            /* =================================================================
               TAB: POSTS PROFILE (Real Name + Desired @username with 1-Month Limit)
               ================================================================= */
            <div
              className={`p-4 rounded-2xl border space-y-4 ${
                isDark ? 'bg-[#060913] border-[#192236]' : 'bg-slate-50/80 border-slate-200'
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-white/[0.07]">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className="w-10 h-10 rounded-full flex items-center justify-center font-bold text-xs text-white shrink-0"
                    style={{ backgroundColor: effectivePublicAuthor.avatarColor }}
                  >
                    {effectivePublicAuthor.initials}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold truncate">
                      {effectivePublicAuthor.name}
                    </div>
                    <div className="text-xs font-mono text-sky-400 truncate">
                      {effectivePublicAuthor.handle}
                    </div>
                  </div>
                </div>

                {/* Google Link / Sign Out Action */}
                <div className="shrink-0">
                  {effectivePublicAuthor.isGoogleUser ? (
                    <button
                      type="button"
                      onClick={handleGoogleSignOut}
                      className={`w-full sm:w-auto px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                        isDark
                          ? 'bg-white/[0.05] hover:bg-rose-950/40 text-slate-300 hover:text-rose-300 border border-white/10 hover:border-rose-800'
                          : 'bg-white hover:bg-rose-50 text-slate-700 hover:text-rose-600 border border-slate-200'
                      }`}
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>{t('signOut')}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleGoogleBackupLink}
                      disabled={isLinkingGoogle}
                      className="w-full sm:w-auto px-3.5 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-2 cursor-pointer bg-white text-slate-900 hover:bg-slate-100 border border-slate-200 shadow-sm transition-all active:scale-95 disabled:opacity-50"
                    >
                      <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24">
                        <path
                          fill="#4285F4"
                          d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
                        />
                        <path
                          fill="#34A853"
                          d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.15C3.26 21.36 7.33 24 12 24z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.25C.45 8.18 0 9.99 0 12s.45 3.82 1.25 5.42l4.03-3.15z"
                        />
                        <path
                          fill="#EA4335"
                          d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.33 0 3.26 2.64 1.25 6.58l4.03 3.15c.95-2.83 3.6-4.98 6.72-4.98z"
                        />
                      </svg>
                      <span>{isLinkingGoogle ? 'Linking...' : 'Connect Google'}</span>
                    </button>
                  )}
                </div>
              </div>

              <form onSubmit={handleSavePublicProfile} className="space-y-3.5">
                {/* Field 1: Name */}
                <div>
                  <label
                    className={`block text-xs font-mono uppercase tracking-wider font-semibold mb-1 ${
                      isDark ? 'text-slate-300' : 'text-slate-700'
                    }`}
                  >
                    Name
                  </label>
                  <input
                    type="text"
                    value={realNameInput}
                    onChange={(e) => setRealNameInput(e.target.value)}
                    placeholder="e.g. Aarav Sharma"
                    maxLength={50}
                    className={`w-full rounded-xl px-3.5 py-2.5 text-xs font-semibold transition-all focus:outline-none ${
                      isDark
                        ? 'bg-[#0a0f1d] border border-[#1e293b] text-white focus:border-sky-500'
                        : 'bg-white border border-slate-300 text-slate-900 focus:border-sky-500'
                    }`}
                  />
                </div>

                {/* Field 2: @username (30-Day Change Limit) */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label
                      className={`text-xs font-mono uppercase tracking-wider font-semibold ${
                        isDark ? 'text-slate-300' : 'text-slate-700'
                      }`}
                    >
                      Username
                    </label>
                    <span
                      className={`inline-flex items-center gap-1 text-[10px] font-mono ${
                        cooldownStatus.canChange ? 'text-slate-400' : 'text-rose-400'
                      }`}
                    >
                      {!cooldownStatus.canChange && <Lock className="w-2.5 h-2.5" />}
                      <span>
                        {cooldownStatus.canChange
                          ? `1 change per ${PUBLIC_USERNAME_COOLDOWN_DAYS} days`
                          : `Available in ${cooldownStatus.daysRemaining}d`}
                      </span>
                    </span>
                  </div>

                  <div className="relative">
                    <span
                      className={`absolute left-3.5 top-1/2 -translate-y-1/2 font-mono text-xs ${
                        isDark ? 'text-slate-500' : 'text-slate-400'
                      }`}
                    >
                      @
                    </span>
                    <input
                      type="text"
                      value={publicHandleInput}
                      disabled={!cooldownStatus.canChange}
                      onChange={(e) => setPublicHandleInput(e.target.value)}
                      placeholder="aarav_sharma"
                      maxLength={25}
                      className={`w-full rounded-xl pl-8 pr-10 py-2.5 text-xs font-mono font-semibold transition-all focus:outline-none ${
                        !cooldownStatus.canChange
                          ? isDark
                            ? 'bg-white/[0.03] border border-white/10 text-slate-500 cursor-not-allowed'
                            : 'bg-slate-100 border border-slate-200 text-slate-400 cursor-not-allowed'
                          : isDark
                          ? 'bg-[#0a0f1d] border border-[#1e293b] text-white focus:border-sky-500'
                          : 'bg-white border border-slate-300 text-slate-900 focus:border-sky-500'
                      }`}
                    />
                    <div className="absolute right-3 top-1/2 -translate-y-1/2">
                      {!cooldownStatus.canChange ? (
                        <Lock className="w-4 h-4 text-rose-400" />
                      ) : isCheckingPublic ? (
                        <Loader2 className="w-4 h-4 animate-spin text-slate-400" />
                      ) : publicAvailability.checked && publicAvailability.available ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                      ) : publicAvailability.checked && !publicAvailability.available ? (
                        <XCircle className="w-4 h-4 text-rose-400" />
                      ) : null}
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-[11px] font-mono px-1 mt-1">
                    <span
                      className={
                        publicAvailability.available
                          ? 'text-emerald-400 font-medium'
                          : 'text-rose-400 font-medium'
                      }
                    >
                      {publicAvailability.message}
                    </span>
                    <span className={isDark ? 'text-slate-500' : 'text-slate-400'}>
                      {cleanUsername(publicHandleInput).length}/25
                    </span>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isSavingPublic || isCheckingPublic}
                  className="w-full py-2.5 rounded-xl font-bold text-xs tracking-tight transition-all flex items-center justify-center gap-1.5 cursor-pointer bg-sky-500 hover:bg-sky-400 text-white shadow-sm active:scale-[0.99] disabled:opacity-50"
                >
                  {isSavingPublic ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>{t('saving')}</span>
                    </>
                  ) : (
                    <span>Save Profile</span>
                  )}
                </button>
              </form>
            </div>
          )}

          {/* Language Selection */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                className={`text-xs font-mono uppercase tracking-wider font-semibold flex items-center gap-1.5 ${
                  isDark ? 'text-slate-300' : 'text-slate-700'
                }`}
              >
                <Globe className="w-3.5 h-3.5 text-sky-400" />
                <span>{t('language')}</span>
              </label>
              {isBatchTranslating && (
                <span className="inline-flex items-center gap-1 text-[11px] font-mono text-sky-400">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  <span>{t('translating')}</span>
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-40 overflow-y-auto p-1 rounded-xl border border-slate-200 dark:border-[#182030] bg-slate-50/50 dark:bg-white/[0.01]">
              {SUPPORTED_LANGUAGES.map((lang) => {
                const isSelected = lang.code === language;
                return (
                  <button
                    key={lang.code}
                    type="button"
                    onClick={() => setLanguage(lang.code)}
                    className={`flex items-center justify-between px-2.5 py-2 rounded-lg text-xs transition-all cursor-pointer border ${
                      isSelected
                        ? isDark
                          ? 'bg-sky-500/20 border-sky-500/50 text-sky-300 font-bold shadow-xs'
                          : 'bg-sky-50 border-sky-300 text-sky-700 font-bold shadow-xs'
                        : isDark
                        ? 'bg-[#060810] border-white/[0.05] text-slate-300 hover:bg-white/[0.06] hover:text-white'
                        : 'bg-white border-slate-200/80 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <div className="truncate text-left">
                      <div className="truncate leading-tight">{lang.nativeName}</div>
                      <div
                        className={`text-[10px] truncate ${
                          isDark ? 'text-slate-500' : 'text-slate-400'
                        }`}
                      >
                        {lang.name}
                      </div>
                    </div>
                    {isSelected && <Check className="w-3.5 h-3.5 text-sky-400 shrink-0 ml-1" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Theme & Appearance */}
          <div>
            <label
              className={`block text-xs font-mono uppercase tracking-wider mb-2 font-semibold ${
                isDark ? 'text-slate-400' : 'text-slate-500'
              }`}
            >
              {t('themeAppearance')}
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  if (theme !== 'dark') toggleTheme();
                }}
                className={`flex items-center justify-center gap-2 p-3 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
                  isDark
                    ? 'bg-sky-950/40 border-sky-500/40 text-sky-300 shadow-sm'
                    : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Moon className="w-4 h-4 text-sky-400" />
                <span>{t('darkMode')}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (theme !== 'light') toggleTheme();
                }}
                className={`flex items-center justify-center gap-2 p-3 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
                  !isDark
                    ? 'bg-amber-500/15 border-amber-500/40 text-amber-700 shadow-sm'
                    : 'bg-white/[0.03] border-white/[0.08] text-slate-400 hover:text-white'
                }`}
              >
                <Sun className="w-4 h-4 text-amber-500" />
                <span>{t('lightMode')}</span>
              </button>
            </div>
          </div>

          {/* Ad Preferences (Personalized Topic-Tag Ads & AdSense Control) */}
          {adPreferences && (
            <div>
              <label
                className={`block text-xs font-mono uppercase tracking-wider mb-2 font-semibold ${
                  isDark ? 'text-slate-400' : 'text-slate-500'
                }`}
              >
                Ad Preferences &amp; Privacy
              </label>

              <div
                className={`p-3.5 rounded-xl border space-y-3 ${
                  isDark ? 'bg-white/[0.02] border-[#182030]' : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <SlidersHorizontal className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                    <div>
                      <div className="text-xs font-bold">
                        Personalized Ads (Topic Affinity)
                      </div>
                      <p
                        className={`text-[11px] leading-relaxed mt-0.5 ${
                          isDark ? 'text-slate-400' : 'text-slate-500'
                        }`}
                      >
                        {adPreferences.personalizedAdsEnabled
                          ? 'Ads are tailored locally to the topic tags (#TECH, #SPORTS, #INDIA) you engage with. Your anonymous debate handle is never linked.'
                          : 'Turned off — showing contextual-only ads (Google AdSense non-personalized mode active).'}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      onTogglePersonalizedAds?.();
                      setStatusFeedback({
                        type: 'success',
                        text: !adPreferences.personalizedAdsEnabled
                          ? 'Personalized topic-tag ads enabled.'
                          : 'Switched to contextual-only (non-personalized) ads.',
                      });
                    }}
                    className={`px-3 py-1 rounded-full text-xs font-mono font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                      adPreferences.personalizedAdsEnabled
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                        : isDark
                        ? 'bg-white/5 text-slate-400 border border-white/10'
                        : 'bg-slate-200 text-slate-600 border border-slate-300'
                    }`}
                  >
                    {adPreferences.personalizedAdsEnabled ? t('enabled') : t('disabled')}
                  </button>
                </div>

                {/* Active Topic Interests & Reset Button */}
                <div
                  className={`pt-2.5 border-t flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono ${
                    isDark ? 'border-[#182030] text-slate-400' : 'border-slate-200 text-slate-600'
                  }`}
                >
                  <div className="truncate">
                    <span>Top Topic Signals: </span>
                    <strong className={isDark ? 'text-sky-400' : 'text-sky-600'}>
                      {getTopInterestTags(adPreferences, 4)
                        .map((tag) => `#${tag}`)
                        .join(' · ') || 'None'}
                    </strong>
                  </div>

                  {onResetAdInterests && (
                    <button
                      type="button"
                      onClick={() => {
                        onResetAdInterests();
                        setStatusFeedback({
                          type: 'success',
                          text: 'Ad topic interests and hidden ads have been reset.',
                        });
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-mono font-semibold text-sky-400 hover:underline cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Reset Ad Interests</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Platform Info, Community Guidelines & Legal Quick Links (Easy mobile & desktop access) */}
          {onNavigateInfoPage && (
            <div>
              <label
                className={`block text-xs font-mono uppercase tracking-wider mb-2 font-semibold ${
                  isDark ? 'text-slate-400' : 'text-slate-500'
                }`}
              >
                About, Guidelines &amp; Legal Policies
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {[
                  { id: 'about' as InfoPageRoute, label: 'About evaad', icon: Scale },
                  { id: 'guidelines' as InfoPageRoute, label: 'Community Guidelines', icon: Shield },
                  { id: 'privacy' as InfoPageRoute, label: 'Privacy Policy', icon: FileText },
                  { id: 'contact' as InfoPageRoute, label: 'Contact Us', icon: Mail },
                  { id: 'moderation' as InfoPageRoute, label: 'Moderation & Safety', icon: Flag },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <a
                      key={item.id}
                      href={`/${item.id}`}
                      onClick={(e) => {
                        e.preventDefault();
                        onClose();
                        onNavigateInfoPage(item.id);
                      }}
                      className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
                        isDark
                          ? 'bg-white/[0.02] border-[#182030] text-slate-200 hover:bg-white/[0.06] hover:border-sky-500/40'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100 hover:border-sky-400'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </a>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div
          className={`px-5 py-3 border-t flex justify-end ${
            isDark ? 'border-[#1a2133] bg-[#070910]' : 'border-slate-100 bg-slate-50'
          }`}
        >
          <button
            type="button"
            onClick={onClose}
            className={`px-4 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
              isDark
                ? 'bg-white/[0.06] hover:bg-white/[0.12] text-slate-200'
                : 'bg-slate-200 hover:bg-slate-300 text-slate-800'
            }`}
          >
            {t('done')}
          </button>
        </div>
      </div>
    </div>
  );
};
