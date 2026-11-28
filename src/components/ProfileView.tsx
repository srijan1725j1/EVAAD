import React, { useState, useEffect, useMemo } from 'react';
import { Author } from '../types';
import { useTheme } from '../contexts/ThemeContext';
import { useLanguage, SUPPORTED_LANGUAGES } from '../contexts/LanguageContext';
import { usePWAInstall } from '../hooks/usePWAInstall';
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
  generateFunnyDesiHandle,
  getPublicUsernameCooldownStatus,
  PUBLIC_USERNAME_COOLDOWN_DAYS,
} from '../utils/anonymous';
import { auth, signOut, signInWithPopup, googleProvider } from '../firebase';
import {
  ArrowLeft,
  Moon,
  Sun,
  CheckCircle2,
  XCircle,
  Loader2,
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
  Shuffle,
  Download,
  Smartphone,
  Laptop,
  ChevronRight,
  Search,
  Palette,
  UserCheck,
  VenetianMask,
} from 'lucide-react';
import { AdPreferences, getTopInterestTags } from '../utils/adPersonalization';
import { InfoPageRoute } from './InfoPagesView';

export type ProfileTab = 'post' | 'debate' | 'preferences' | 'ads' | 'legal';

interface ProfileViewProps {
  currentAuthor: Author;
  publicPostAuthor?: Author;
  initialTab?: ProfileTab;
  adPreferences?: AdPreferences;
  onBackToFeed: () => void;
  onUpdateAuthor: (debateAuthor: Author) => void;
  onUpdatePublicPostAuthor?: (publicAuthor: Author) => void;
  onTogglePersonalizedAds?: () => void;
  onResetAdInterests?: () => void;
  onNavigateInfoPage?: (page: InfoPageRoute) => void;
}

const AVATAR_SWATCHES = [
  { hex: '#0284c7', name: 'Sky' },
  { hex: '#06b6d4', name: 'Cyan' },
  { hex: '#14b8a6', name: 'Teal' },
  { hex: '#10b981', name: 'Emerald' },
  { hex: '#3b82f6', name: 'Blue' },
  { hex: '#6366f1', name: 'Indigo' },
  { hex: '#8b5cf6', name: 'Violet' },
  { hex: '#ec4899', name: 'Pink' },
  { hex: '#f43f5e', name: 'Rose' },
  { hex: '#f59e0b', name: 'Amber' },
];

export const ProfileView: React.FC<ProfileViewProps> = ({
  currentAuthor,
  publicPostAuthor,
  initialTab = 'post',
  adPreferences,
  onBackToFeed,
  onUpdateAuthor,
  onUpdatePublicPostAuthor,
  onTogglePersonalizedAds,
  onResetAdInterests,
  onNavigateInfoPage,
}) => {
  const { theme, toggleTheme, isDark } = useTheme();
  const { language, setLanguage, t, isBatchTranslating } = useLanguage();
  const { isInstallable, isInstalled, isIOS, install, markAsInstalled } = usePWAInstall();

  const [activeTab, setActiveTab] = useState<ProfileTab>(initialTab);
  const [langSearchQuery, setLangSearchQuery] = useState('');

  // Anonymous Debate Handle State
  const [debateHandleInput, setDebateHandleInput] = useState(() =>
    cleanUsername(currentAuthor.handle)
  );
  const [debateAvatarColor, setDebateAvatarColor] = useState<string>(
    currentAuthor.avatarColor || '#0284c7'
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
  const [publicAvatarColor, setPublicAvatarColor] = useState<string>(
    effectivePublicAuthor.avatarColor || '#0284c7'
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

  const cooldownStatus = getPublicUsernameCooldownStatus(effectivePublicAuthor);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    setDebateHandleInput(cleanUsername(currentAuthor.handle));
    setDebateAvatarColor(currentAuthor.avatarColor || '#0284c7');
  }, [currentAuthor.handle, currentAuthor.avatarColor]);

  useEffect(() => {
    setRealNameInput(effectivePublicAuthor.name);
    setPublicHandleInput(cleanUsername(effectivePublicAuthor.handle));
    setPublicAvatarColor(effectivePublicAuthor.avatarColor || '#0284c7');
  }, [
    effectivePublicAuthor.name,
    effectivePublicAuthor.handle,
    effectivePublicAuthor.avatarColor,
  ]);

  // Debounced live availability check for Public Post @username
  useEffect(() => {
    const clean = cleanUsername(publicHandleInput);
    const currentClean = cleanUsername(effectivePublicAuthor.handle);
    const debateClean = cleanUsername(currentAuthor.handle);

    if (!clean) {
      setPublicAvailability({
        checked: false,
        available: false,
        message: 'Enter a desired username (3–25 characters)',
      });
      return;
    }

    if (clean === debateClean) {
      setPublicAvailability({
        checked: true,
        available: false,
        message: 'Must differ from your anonymous Debate username',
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
        message: 'Current active username',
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
    }, 320);

    return () => clearTimeout(timer);
  }, [
    publicHandleInput,
    effectivePublicAuthor.handle,
    effectivePublicAuthor.uid,
    currentAuthor.handle,
    cooldownStatus.canChange,
    cooldownStatus.daysRemaining,
  ]);

  const filteredLanguages = useMemo(() => {
    const q = langSearchQuery.trim().toLowerCase();
    if (!q) return SUPPORTED_LANGUAGES;
    return SUPPORTED_LANGUAGES.filter(
      (l) =>
        l.name.toLowerCase().includes(q) ||
        l.nativeName.toLowerCase().includes(q) ||
        l.code.toLowerCase().includes(q)
    );
  }, [langSearchQuery]);

  const handleRandomizeDebateHandle = () => {
    let candidate = generateFunnyDesiHandle();
    const pubClean = cleanUsername(effectivePublicAuthor.handle);
    if (candidate === pubClean) {
      candidate = generateFunnyDesiHandle();
    }
    setDebateHandleInput(candidate);
    setStatusFeedback(null);
  };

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
        text: 'Anonymous debate username cannot match your public Posts username.',
      });
      return;
    }

    const updatedDebateAuthor: Author = {
      name: `u/${clean}`,
      handle: `@${clean}`,
      avatarColor: debateAvatarColor || '#0284c7',
      initials: deriveInitialsFromHandle(clean),
      isAnonymousPersona: true,
    };

    saveCurrentAuthor(updatedDebateAuthor);
    onUpdateAuthor(updatedDebateAuthor);
    setStatusFeedback({
      type: 'success',
      text: `Anonymous debate persona saved as u/${clean}`,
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
        text: 'Please enter your display name (at least 2 characters).',
      });
      return;
    }

    if (cleanHandle === cleanUsername(currentAuthor.handle)) {
      setStatusFeedback({
        type: 'error',
        text: 'Your Posts username must be different from your anonymous Debate handle.',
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
          avatarColor: publicAvatarColor,
          initials: deriveInitialsFromName(cleanName, cleanHandle),
          uid: userUid,
          usernameChangedAt: claimRes.usernameChangedAt || new Date().toISOString(),
          isAnonymousPersona: false,
        };
        savePublicPostAuthor(updatedPublic);
        onUpdatePublicPostAuthor?.(updatedPublic);
        setStatusFeedback({
          type: 'success',
          text: `Public profile updated (${cleanName} · @${cleanHandle})`,
        });
      } else {
        const updatedPublic: Author = {
          ...effectivePublicAuthor,
          name: cleanName,
          handle: `@${currentCleanHandle}`,
          avatarColor: publicAvatarColor,
          initials: deriveInitialsFromName(cleanName, currentCleanHandle),
          uid: userUid,
          isAnonymousPersona: false,
        };
        savePublicPostAuthor(updatedPublic);
        onUpdatePublicPostAuthor?.(updatedPublic);
        setStatusFeedback({
          type: 'success',
          text: `Public profile saved (${cleanName})`,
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
          existingProfile?.handle ||
          cleanUsername(publicHandleInput || effectivePublicAuthor.handle);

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
          avatarColor: publicAvatarColor,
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
        text: 'Google sign-in was cancelled or could not complete.',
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

  const NAV_SECTIONS: Array<{
    id: ProfileTab;
    label: string;
    mobileLabel: string;
    subtitle: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      id: 'post',
      label: 'Public Posts Identity',
      mobileLabel: 'Posts Profile',
      subtitle: 'Display name, @username & Google sync',
      icon: MessageSquareText,
    },
    {
      id: 'debate',
      label: 'Anonymous Debate Persona',
      mobileLabel: 'Debate Handle',
      subtitle: 'Untraceable u/handle & avatar token',
      icon: VenetianMask,
    },
    {
      id: 'preferences',
      label: 'Appearance, Language & App',
      mobileLabel: 'Appearance & Lang',
      subtitle: 'Theme, 14+ translations & Android/Web app',
      icon: Globe,
    },
    {
      id: 'ads',
      label: 'Ad Privacy & Topic Signals',
      mobileLabel: 'Ad Privacy',
      subtitle: 'On-device topic affinity & reset controls',
      icon: SlidersHorizontal,
    },
    {
      id: 'legal',
      label: 'Trust, Safety & Policies',
      mobileLabel: 'Rules & Legal',
      subtitle: 'Guidelines, privacy policy & moderation',
      icon: Shield,
    },
  ];

  const livePublicInitials = deriveInitialsFromName(
    realNameInput || effectivePublicAuthor.name,
    publicHandleInput || effectivePublicAuthor.handle
  );
  const liveDebateInitials = deriveInitialsFromHandle(
    debateHandleInput || currentAuthor.handle
  );

  return (
    <div className="w-full max-w-6xl mx-auto pb-16">
      {/* =====================================================================
          ANDROID / MOBILE STICKY TOP APP BAR (< 640px sm:hidden)
          Height: 56px, 44x44px touch targets, clean 3-zone mobile header
         ===================================================================== */}
      <div
        className={`sm:hidden sticky top-0 z-30 h-14 px-3 flex items-center justify-between border-b backdrop-blur-xl transition-colors ${
          isDark
            ? 'bg-black/90 border-[#141928] text-white'
            : 'bg-white/95 border-slate-200 text-slate-900'
        }`}
      >
        <button
          type="button"
          onClick={onBackToFeed}
          aria-label="Back to Feed"
          className={`min-h-[44px] min-w-[44px] -ml-1 px-2.5 rounded-xl inline-flex items-center gap-1.5 text-xs font-bold transition-colors cursor-pointer active:scale-95 ${
            isDark
              ? 'text-slate-200 hover:bg-white/[0.06]'
              : 'text-slate-800 hover:bg-slate-100'
          }`}
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          <span>Back</span>
        </button>

        <h1 className="text-sm font-extrabold tracking-tight truncate">
          Profile &amp; Settings
        </h1>

        <button
          type="button"
          onClick={toggleTheme}
          aria-label={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          className={`min-h-[44px] min-w-[44px] -mr-1 rounded-xl flex items-center justify-center transition-colors cursor-pointer active:scale-95 ${
            isDark
              ? 'text-amber-400 hover:bg-white/[0.06]'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
      </div>

      {/* =====================================================================
          TABLET VIEWPORT TOP BAR (sm to lg: 640px - 1023px)
         ===================================================================== */}
      <div className="hidden sm:flex lg:hidden items-center justify-between gap-3 mb-4">
        <button
          type="button"
          onClick={onBackToFeed}
          className={`min-h-[40px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            isDark
              ? 'bg-[#060810] border-[#141928] text-slate-200 hover:bg-white/[0.06]'
              : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-100 shadow-2xs'
          }`}
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Feed</span>
        </button>

        <div className="text-xs font-mono text-slate-400">
          Account &amp; Platform Preferences
        </div>
      </div>

      {/* =====================================================================
          MOBILE & TABLET DUAL-IDENTITY SWITCHER + HORIZONTAL TABS (< 1024px)
         ===================================================================== */}
      <div className="lg:hidden px-3.5 sm:px-0 pt-3.5 sm:pt-0 space-y-3 mb-4">
        {/* Dual Persona Tactile Cards (Tap either card to switch active persona) */}
        <div className="grid grid-cols-2 gap-2.5">
          {/* Card 1: Public Posts Identity */}
          <button
            type="button"
            onClick={() => {
              setActiveTab('post');
              setStatusFeedback(null);
            }}
            className={`p-3 rounded-2xl border text-left transition-all cursor-pointer flex items-center gap-2.5 min-h-[64px] ${
              activeTab === 'post'
                ? isDark
                  ? 'bg-sky-950/30 border-sky-500/60 text-white'
                  : 'bg-sky-50/90 border-sky-500 text-slate-900'
                : isDark
                ? 'bg-[#060810] border-[#141928] text-slate-300 hover:border-slate-700'
                : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
            }`}
          >
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center font-extrabold text-xs text-white shrink-0"
              style={{ backgroundColor: publicAvatarColor }}
            >
              {livePublicInitials}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-mono text-sky-400 font-semibold truncate">
                Posts Identity
              </div>
              <div className="text-xs font-bold truncate">
                {effectivePublicAuthor.name}
              </div>
              <div className="text-[11px] font-mono text-slate-400 truncate">
                {effectivePublicAuthor.handle}
              </div>
            </div>
          </button>

          {/* Card 2: Anonymous Debate Persona */}
          <button
            type="button"
            onClick={() => {
              setActiveTab('debate');
              setStatusFeedback(null);
            }}
            className={`p-3 rounded-2xl border text-left transition-all cursor-pointer flex items-center gap-2.5 min-h-[64px] ${
              activeTab === 'debate'
                ? isDark
                  ? 'bg-emerald-950/30 border-emerald-500/60 text-white'
                  : 'bg-emerald-50/90 border-emerald-500 text-slate-900'
                : isDark
                ? 'bg-[#060810] border-[#141928] text-slate-300 hover:border-slate-700'
                : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
            }`}
          >
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center font-extrabold text-xs text-white shrink-0"
              style={{ backgroundColor: debateAvatarColor }}
            >
              {liveDebateInitials}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-mono text-emerald-400 font-semibold truncate">
                Debate (Anon)
              </div>
              <div className="text-xs font-bold font-mono truncate">
                {currentAuthor.name}
              </div>
              <div className="text-[11px] text-slate-400 truncate">
                Untraceable
              </div>
            </div>
          </button>
        </div>

        {/* Horizontal Category Tabs (44px min height for Android touch ergonomics) */}
        <nav
          aria-label="Profile Settings Categories"
          className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5"
        >
          {NAV_SECTIONS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  setStatusFeedback(null);
                }}
                className={`min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors whitespace-nowrap shrink-0 border cursor-pointer active:scale-95 ${
                  active
                    ? isDark
                      ? 'bg-white text-black border-white'
                      : 'bg-slate-900 text-white border-slate-900'
                    : isDark
                    ? 'bg-[#060810] border-[#141928] text-slate-400 hover:text-white'
                    : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tab.mobileLabel}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* =====================================================================
          MAIN 2-COLUMN WORKSPACE (Web Desktop lg: 12-Col Grid + Mobile Full Width)
         ===================================================================== */}
      <div className="px-3.5 sm:px-0 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN: Web Desktop Sticky Sidebar (lg:col-span-4) */}
        <aside className="hidden lg:flex lg:col-span-4 flex-col gap-4 sticky top-28">
          {/* Back + Dual-Identity Overview Panel */}
          <div
            className={`rounded-2xl border p-5 space-y-4 ${
              isDark
                ? 'bg-[#060810] border-[#141928] text-slate-200'
                : 'bg-white border-slate-200 text-slate-800'
            }`}
          >
            <div className="flex items-center justify-between gap-2 pb-3.5 border-b border-slate-200 dark:border-[#141928]">
              <button
                type="button"
                onClick={onBackToFeed}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  isDark
                    ? 'bg-white/[0.04] border-white/[0.1] text-slate-200 hover:bg-white/[0.09]'
                    : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200/80'
                }`}
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to Feed</span>
              </button>

              <span className="text-[11px] font-mono text-slate-400">
                Dual-Persona Architecture
              </span>
            </div>

            {/* Identity 1: Public Posts Profile */}
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className="w-11 h-11 rounded-xl flex items-center justify-center font-extrabold text-sm text-white shrink-0"
                  style={{ backgroundColor: publicAvatarColor }}
                >
                  {livePublicInitials}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-bold truncate text-slate-900 dark:text-white">
                      {effectivePublicAuthor.name}
                    </span>
                    {effectivePublicAuthor.isGoogleUser && (
                      <span title="Google Verified" className="inline-flex">
                        <CheckCircle2 className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                      </span>
                    )}
                  </div>
                  <div className="text-xs font-mono text-sky-400 truncate">
                    {effectivePublicAuthor.handle} · Public Posts
                  </div>
                </div>
              </div>
            </div>

            {/* Identity 2: Anonymous Debate Persona */}
            <div
              className={`pt-3.5 border-t flex items-center justify-between gap-3 ${
                isDark ? 'border-[#141928]' : 'border-slate-200'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className="w-11 h-11 rounded-xl flex items-center justify-center font-extrabold text-sm text-white shrink-0"
                  style={{ backgroundColor: debateAvatarColor }}
                >
                  {liveDebateInitials}
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold font-mono truncate text-slate-900 dark:text-white">
                    {currentAuthor.name}
                  </div>
                  <div className="text-xs font-mono text-emerald-400 truncate">
                    Untraceable Debate Persona
                  </div>
                </div>
              </div>
            </div>

            {/* Google Account Backup Action */}
            <div
              className={`pt-3.5 border-t ${
                isDark ? 'border-[#141928]' : 'border-slate-200'
              }`}
            >
              {effectivePublicAuthor.isGoogleUser ? (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-slate-400 truncate">
                    Google account synced
                  </span>
                  <button
                    type="button"
                    onClick={handleGoogleSignOut}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer transition-colors border whitespace-nowrap shrink-0 ${
                      isDark
                        ? 'bg-white/[0.04] hover:bg-rose-950/40 text-slate-300 hover:text-rose-300 border-white/10 hover:border-rose-800'
                        : 'bg-slate-50 hover:bg-rose-50 text-slate-700 hover:text-rose-600 border-slate-200'
                    }`}
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>{t('signOut')}</span>
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={handleGoogleBackupLink}
                  disabled={isLinkingGoogle}
                  className="w-full py-2.5 px-4 rounded-xl text-xs font-bold flex items-center justify-center gap-2 cursor-pointer bg-white text-slate-900 hover:bg-slate-100 border border-slate-200 transition-all active:scale-[0.99] disabled:opacity-50"
                >
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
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
                  <span>
                    {isLinkingGoogle ? 'Connecting Google...' : 'Connect Google Account'}
                  </span>
                </button>
              )}
            </div>
          </div>

          {/* Vertical Settings Navigation Menu */}
          <nav
            aria-label="Profile Settings Menu"
            className={`rounded-2xl border p-2 space-y-1 ${
              isDark
                ? 'bg-[#060810] border-[#141928]'
                : 'bg-white border-slate-200'
            }`}
          >
            {NAV_SECTIONS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setStatusFeedback(null);
                  }}
                  className={`w-full flex items-center justify-between gap-3 px-3.5 py-3 rounded-xl text-left transition-all cursor-pointer ${
                    isActive
                      ? isDark
                        ? 'bg-sky-500/15 text-white border border-sky-500/40'
                        : 'bg-slate-900 text-white border border-slate-900'
                      : isDark
                      ? 'text-slate-300 hover:bg-white/[0.04] hover:text-white border border-transparent'
                      : 'text-slate-700 hover:bg-slate-100 border border-transparent'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive
                          ? isDark
                            ? 'text-sky-400'
                            : 'text-sky-300'
                          : 'text-slate-400'
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-bold truncate">
                        {item.label}
                      </div>
                      <div
                        className={`text-[11px] truncate ${
                          isActive
                            ? isDark
                              ? 'text-slate-300'
                              : 'text-slate-300'
                            : 'text-slate-500'
                        }`}
                      >
                        {item.subtitle}
                      </div>
                    </div>
                  </div>
                  <ChevronRight
                    className={`w-4 h-4 shrink-0 ${
                      isActive ? 'opacity-100 text-sky-400' : 'opacity-40'
                    }`}
                  />
                </button>
              );
            })}
          </nav>
        </aside>

        {/* RIGHT COLUMN: Main Settings Content Surface (lg:col-span-8) */}
        <section
          className={`lg:col-span-8 rounded-2xl border p-5 sm:p-7 space-y-6 ${
            isDark
              ? 'bg-[#060810] border-[#141928] text-slate-200'
              : 'bg-white border-slate-200 text-slate-800'
          }`}
        >
          {/* Status Feedback Banner */}
          {statusFeedback && (
            <div
              role="status"
              className={`p-3.5 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 border ${
                statusFeedback.type === 'success'
                  ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
                  : 'bg-rose-500/15 border-rose-500/30 text-rose-400'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                {statusFeedback.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <XCircle className="w-4 h-4 shrink-0" />
                )}
                <span>{statusFeedback.text}</span>
              </div>
              <button
                type="button"
                onClick={() => setStatusFeedback(null)}
                className="text-[11px] font-mono underline opacity-80 hover:opacity-100 cursor-pointer shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* =================================================================
              SECTION 1: PUBLIC POSTS IDENTITY (post)
             ================================================================= */}
          {activeTab === 'post' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-[#141928]">
                <div>
                  <h2 className="text-lg sm:text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                    Public Posts Identity
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
                    Visible when you publish statements or comment in the Posts feed. Completely separate from your anonymous debate handle.
                  </p>
                </div>

                {/* Live Feed Preview Badge */}
                <div className="flex items-center gap-3 shrink-0">
                  <div
                    className="w-12 h-12 rounded-2xl flex items-center justify-center font-extrabold text-sm text-white shrink-0"
                    style={{ backgroundColor: publicAvatarColor }}
                  >
                    {livePublicInitials}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900 dark:text-white truncate max-w-[160px]">
                      {realNameInput.trim() || effectivePublicAuthor.name}
                    </div>
                    <div className="text-xs font-mono text-sky-400 truncate max-w-[160px]">
                      @{cleanUsername(publicHandleInput) || cleanUsername(effectivePublicAuthor.handle)}
                    </div>
                  </div>
                </div>
              </div>

              {/* Google Account Connection Row (especially prominent on Android/Mobile) */}
              <div className="pb-5 border-b border-slate-200 dark:border-[#141928] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                    <UserCheck className="w-4 h-4 text-sky-400 shrink-0" />
                    <span>Google Account Backup &amp; Ownership</span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {effectivePublicAuthor.isGoogleUser
                      ? 'Your @username is linked to your Google account so you can restore it across Android and Web devices.'
                      : 'Link Google to lock ownership of your @username across Android and Web browsers.'}
                  </p>
                </div>

                <div className="shrink-0">
                  {effectivePublicAuthor.isGoogleUser ? (
                    <button
                      type="button"
                      onClick={handleGoogleSignOut}
                      className={`min-h-[44px] w-full sm:w-auto px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors border ${
                        isDark
                          ? 'bg-white/[0.04] hover:bg-rose-950/40 text-slate-300 hover:text-rose-300 border-white/10 hover:border-rose-800'
                          : 'bg-slate-50 hover:bg-rose-50 text-slate-700 hover:text-rose-600 border-slate-200'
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
                      className="min-h-[44px] w-full sm:w-auto px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer bg-white text-slate-900 hover:bg-slate-100 border border-slate-200 transition-all active:scale-95 disabled:opacity-50"
                    >
                      <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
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
                      <span>{isLinkingGoogle ? 'Connecting...' : 'Connect Google'}</span>
                    </button>
                  )}
                </div>
              </div>

              <form onSubmit={handleSavePublicProfile} className="space-y-5">
                {/* Field 1: Full Name / Display Name */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="public-display-name"
                      className="text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Display Name
                    </label>
                    <span className="text-xs font-mono tabular-nums text-slate-400">
                      {realNameInput.trim().length}/50
                    </span>
                  </div>
                  <input
                    id="public-display-name"
                    type="text"
                    value={realNameInput}
                    onChange={(e) => setRealNameInput(e.target.value)}
                    placeholder="e.g. Aarav Sharma"
                    maxLength={50}
                    className={`w-full min-h-[46px] rounded-xl px-4 py-2.5 text-sm font-semibold transition-all focus:outline-none border ${
                      isDark
                        ? 'bg-[#0a0f1d] border-[#1e293b] text-white focus:border-sky-500'
                        : 'bg-slate-50/70 border-slate-300 text-slate-900 focus:bg-white focus:border-sky-500'
                    }`}
                  />
                </div>

                {/* Field 2: Public @username with live check */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="public-handle-input"
                      className="text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Unique Posts Username (@handle)
                    </label>
                    <span
                      className={`inline-flex items-center gap-1 text-xs font-mono tabular-nums ${
                        cooldownStatus.canChange ? 'text-slate-400' : 'text-rose-400'
                      }`}
                    >
                      {!cooldownStatus.canChange && <Lock className="w-3 h-3" />}
                      <span>
                        {cooldownStatus.canChange
                          ? `1 change / ${PUBLIC_USERNAME_COOLDOWN_DAYS}d`
                          : `Locked for ${cooldownStatus.daysRemaining}d`}
                      </span>
                    </span>
                  </div>

                  <div className="relative">
                    <span
                      className={`absolute left-4 top-1/2 -translate-y-1/2 font-mono text-sm select-none ${
                        isDark ? 'text-slate-500' : 'text-slate-400'
                      }`}
                    >
                      @
                    </span>
                    <input
                      id="public-handle-input"
                      type="text"
                      value={publicHandleInput}
                      disabled={!cooldownStatus.canChange}
                      onChange={(e) => setPublicHandleInput(e.target.value)}
                      placeholder="aarav_sharma"
                      maxLength={25}
                      className={`w-full min-h-[46px] rounded-xl pl-9 pr-10 py-2.5 text-sm font-mono font-semibold transition-all focus:outline-none border ${
                        !cooldownStatus.canChange
                          ? isDark
                            ? 'bg-white/[0.03] border-white/10 text-slate-500 cursor-not-allowed'
                            : 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                          : isDark
                          ? 'bg-[#0a0f1d] border-[#1e293b] text-white focus:border-sky-500'
                          : 'bg-slate-50/70 border-slate-300 text-slate-900 focus:bg-white focus:border-sky-500'
                      }`}
                    />
                    <div className="absolute right-3.5 top-1/2 -translate-y-1/2">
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

                  <div className="flex items-center justify-between text-xs font-mono px-1">
                    <span
                      className={
                        publicAvailability.available
                          ? 'text-emerald-400 font-medium'
                          : 'text-rose-400 font-medium'
                      }
                    >
                      {publicAvailability.message}
                    </span>
                    <span className="tabular-nums text-slate-400">
                      {cleanUsername(publicHandleInput).length}/25
                    </span>
                  </div>
                </div>

                {/* Field 3: Avatar Badge Color Picker */}
                <div className="space-y-2">
                  <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                    <Palette className="w-3.5 h-3.5 text-sky-400" />
                    <span>Avatar Badge Color</span>
                  </label>
                  <div className="flex flex-wrap items-center gap-2.5">
                    {AVATAR_SWATCHES.map((swatch) => {
                      const selected =
                        publicAvatarColor.toLowerCase() === swatch.hex.toLowerCase();
                      return (
                        <button
                          key={swatch.hex}
                          type="button"
                          onClick={() => setPublicAvatarColor(swatch.hex)}
                          aria-label={`Select ${swatch.name} avatar color`}
                          title={swatch.name}
                          className={`w-9 h-9 rounded-xl flex items-center justify-center transition-transform cursor-pointer active:scale-90 ${
                            selected
                              ? 'ring-2 ring-offset-2 ring-sky-400 dark:ring-offset-[#060810] scale-105'
                              : 'opacity-80 hover:opacity-100'
                          }`}
                          style={{ backgroundColor: swatch.hex }}
                        >
                          {selected && <Check className="w-4 h-4 text-white stroke-[2.5]" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={isSavingPublic || isCheckingPublic}
                    className="w-full sm:w-auto min-h-[46px] py-2.5 px-7 rounded-xl font-bold text-xs sm:text-sm tracking-tight transition-all inline-flex items-center justify-center gap-2 cursor-pointer bg-sky-500 hover:bg-sky-400 text-white active:scale-[0.99] disabled:opacity-50"
                  >
                    {isSavingPublic ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>{t('saving')}</span>
                      </>
                    ) : (
                      <span>Save Public Profile</span>
                    )}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* =================================================================
              SECTION 2: ANONYMOUS DEBATE PERSONA (debate)
             ================================================================= */}
          {activeTab === 'debate' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-[#141928]">
                <div>
                  <h2 className="text-lg sm:text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                    Anonymous Debate Persona
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
                    Used strictly for FOR / AGAINST debate arguments and voting so ideas are judged on merit, never status.
                  </p>
                </div>

                {/* Live Anonymous Persona Preview */}
                <div className="flex items-center gap-3 shrink-0">
                  <div
                    className="w-12 h-12 rounded-2xl flex items-center justify-center font-extrabold text-sm text-white shrink-0"
                    style={{ backgroundColor: debateAvatarColor }}
                  >
                    {liveDebateInitials}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold font-mono text-slate-900 dark:text-white truncate max-w-[170px]">
                      u/{cleanUsername(debateHandleInput) || cleanUsername(currentAuthor.handle)}
                    </div>
                    <div className="text-xs text-emerald-400 font-mono">
                      Zero-Traceability Active
                    </div>
                  </div>
                </div>
              </div>

              {/* Zero-Traceability Architecture Guarantees (Clean unboxed metadata list) */}
              <div className="pb-5 border-b border-slate-200 dark:border-[#141928] space-y-2">
                <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <EyeOff className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>How Zero-Traceability Protects Your Debate Voice</span>
                </div>
                <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  Your debate handle (<span className="font-mono text-emerald-400">u/username</span>) strips your Google UID, email address, and public Posts identity before any debate or argument is saved. You can customize or randomize this handle as often as you like with zero cooldown.
                </p>
              </div>

              <form onSubmit={handleSaveDebatePersona} className="space-y-5">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="debate-handle-input"
                      className="text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Anonymous Debate Handle
                    </label>
                    <button
                      type="button"
                      onClick={handleRandomizeDebateHandle}
                      className="inline-flex items-center gap-1.5 text-xs font-mono font-bold text-emerald-400 hover:text-emerald-300 cursor-pointer active:scale-95"
                    >
                      <Shuffle className="w-3.5 h-3.5" />
                      <span>Randomize Handle</span>
                    </button>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <div className="relative flex-1">
                      <span
                        className={`absolute left-4 top-1/2 -translate-y-1/2 font-mono text-sm select-none ${
                          isDark ? 'text-slate-500' : 'text-slate-400'
                        }`}
                      >
                        u/
                      </span>
                      <input
                        id="debate-handle-input"
                        type="text"
                        value={debateHandleInput}
                        onChange={(e) => setDebateHandleInput(e.target.value)}
                        placeholder="chai_pe_charcha_42"
                        maxLength={25}
                        className={`w-full min-h-[46px] rounded-xl pl-9 pr-14 py-2.5 text-sm font-mono font-semibold transition-all focus:outline-none border ${
                          isDark
                            ? 'bg-[#0a0f1d] border-[#1e293b] text-white focus:border-emerald-500'
                            : 'bg-slate-50/70 border-slate-300 text-slate-900 focus:bg-white focus:border-emerald-500'
                        }`}
                      />
                      <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-mono tabular-nums text-slate-400">
                        {cleanUsername(debateHandleInput).length}/25
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={handleRandomizeDebateHandle}
                      className={`min-h-[46px] px-4 py-2.5 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors shrink-0 active:scale-95 ${
                        isDark
                          ? 'bg-white/[0.04] border-white/[0.1] text-slate-200 hover:bg-white/[0.08]'
                          : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      <Shuffle className="w-4 h-4 text-emerald-400" />
                      <span>Generate New</span>
                    </button>
                  </div>
                </div>

                {/* Debate Avatar Swatch Picker */}
                <div className="space-y-2">
                  <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                    <Palette className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Anonymous Avatar Color</span>
                  </label>
                  <div className="flex flex-wrap items-center gap-2.5">
                    {AVATAR_SWATCHES.map((swatch) => {
                      const selected =
                        debateAvatarColor.toLowerCase() === swatch.hex.toLowerCase();
                      return (
                        <button
                          key={swatch.hex}
                          type="button"
                          onClick={() => setDebateAvatarColor(swatch.hex)}
                          aria-label={`Select ${swatch.name} debate avatar color`}
                          title={swatch.name}
                          className={`w-9 h-9 rounded-xl flex items-center justify-center transition-transform cursor-pointer active:scale-90 ${
                            selected
                              ? 'ring-2 ring-offset-2 ring-emerald-400 dark:ring-offset-[#060810] scale-105'
                              : 'opacity-80 hover:opacity-100'
                          }`}
                          style={{ backgroundColor: swatch.hex }}
                        >
                          {selected && <Check className="w-4 h-4 text-white stroke-[2.5]" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    className="w-full sm:w-auto min-h-[46px] py-2.5 px-7 rounded-xl font-bold text-xs sm:text-sm tracking-tight transition-all inline-flex items-center justify-center gap-2 cursor-pointer bg-emerald-600 hover:bg-emerald-500 text-white active:scale-[0.99]"
                  >
                    <span>Save Anonymous Persona</span>
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* =================================================================
              SECTION 3: APPEARANCE, LANGUAGE & ANDROID/WEB APP (preferences)
             ================================================================= */}
          {activeTab === 'preferences' && (
            <div className="space-y-7">
              <div className="pb-4 border-b border-slate-200 dark:border-[#141928]">
                <h2 className="text-lg sm:text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                  Appearance, Language &amp; App Install
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
                  Customize your display mode, instant multi-language feed translation, and native Android/Web home screen installation.
                </p>
              </div>

              {/* 1. Theme Appearance Selector */}
              <div className="space-y-2.5">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {t('themeAppearance')}
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      if (theme !== 'dark') toggleTheme();
                    }}
                    className={`min-h-[56px] flex items-center justify-between px-4 py-3 rounded-xl border text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                      isDark
                        ? 'bg-sky-950/40 border-sky-500/50 text-white'
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Moon className="w-4 h-4 text-sky-400 shrink-0" />
                      <span>{t('darkMode')}</span>
                    </span>
                    {isDark && <Check className="w-4 h-4 text-sky-400 shrink-0" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (theme !== 'light') toggleTheme();
                    }}
                    className={`min-h-[56px] flex items-center justify-between px-4 py-3 rounded-xl border text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                      !isDark
                        ? 'bg-amber-500/15 border-amber-500/50 text-slate-900'
                        : 'bg-white/[0.02] border-[#141928] text-slate-400 hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Sun className="w-4 h-4 text-amber-500 shrink-0" />
                      <span>{t('lightMode')}</span>
                    </span>
                    {!isDark && <Check className="w-4 h-4 text-amber-600 shrink-0" />}
                  </button>
                </div>
              </div>

              {/* 2. Searchable Instant Multi-Language Selector */}
              <div className="space-y-3 pt-5 border-t border-slate-200 dark:border-[#141928]">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                      <Globe className="w-3.5 h-3.5 text-sky-400" />
                      <span>{t('language')} — Instant Feed &amp; Argument Translation</span>
                    </label>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Automatically translates debates, arguments, and posts into your chosen language.
                    </p>
                  </div>

                  {isBatchTranslating && (
                    <span className="inline-flex items-center gap-1.5 text-xs font-mono text-sky-400 shrink-0">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>{t('translating')}</span>
                    </span>
                  )}
                </div>

                {/* Language Search Input */}
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={langSearchQuery}
                    onChange={(e) => setLangSearchQuery(e.target.value)}
                    placeholder="Filter languages (Hindi, Bengali, Tamil, Marathi, English...)"
                    className={`w-full min-h-[42px] rounded-xl pl-9 pr-4 py-2 text-xs transition-colors focus:outline-none border ${
                      isDark
                        ? 'bg-[#0a0f1d] border-[#1e293b] text-white placeholder-slate-500 focus:border-sky-500'
                        : 'bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400 focus:bg-white focus:border-sky-500'
                    }`}
                  />
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                  {filteredLanguages.map((lang) => {
                    const isSelected = lang.code === language;
                    return (
                      <button
                        key={lang.code}
                        type="button"
                        onClick={() => setLanguage(lang.code)}
                        className={`min-h-[48px] flex items-center justify-between px-3 py-2 rounded-xl text-xs transition-all cursor-pointer border ${
                          isSelected
                            ? isDark
                              ? 'bg-sky-500/20 border-sky-500/60 text-white font-bold'
                              : 'bg-sky-50 border-sky-500 text-sky-900 font-bold'
                            : isDark
                            ? 'bg-white/[0.02] border-[#141928] text-slate-300 hover:bg-white/[0.05] hover:text-white'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <div className="truncate text-left">
                          <div className="truncate font-semibold leading-tight">
                            {lang.nativeName}
                          </div>
                          <div
                            className={`text-[10px] truncate ${
                              isDark ? 'text-slate-500' : 'text-slate-400'
                            }`}
                          >
                            {lang.name}
                          </div>
                        </div>
                        {isSelected && (
                          <Check className="w-3.5 h-3.5 text-sky-400 shrink-0 ml-1.5" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 3. Android & Web App Installation Section */}
              <div className="space-y-3 pt-5 border-t border-slate-200 dark:border-[#141928]">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                      <Smartphone className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Android &amp; Web App Installation (PWA)</span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {isInstalled
                        ? 'evaad is installed on your device for full-screen Android/Web access.'
                        : 'Install evaad on your Android home screen or desktop dock for instant full-screen launch and offline caching.'}
                    </p>
                  </div>

                  {!isInstalled && (
                    <div className="flex items-center gap-2 shrink-0">
                      {isInstallable && (
                        <button
                          type="button"
                          onClick={() => install()}
                          className="min-h-[44px] px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-white font-bold text-xs inline-flex items-center gap-2 cursor-pointer active:scale-95"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>{t('installApp')}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={markAsInstalled}
                        className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                          isDark
                            ? 'bg-white/[0.03] border-[#141928] text-slate-400 hover:text-white'
                            : 'bg-slate-100 border-slate-200 text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Mark Installed
                      </button>
                    </div>
                  )}
                </div>

                {!isInstalled && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div
                      className={`p-3.5 rounded-xl border ${
                        isDark
                          ? 'bg-white/[0.02] border-[#141928] text-slate-300'
                          : 'bg-slate-50 border-slate-200 text-slate-700'
                      }`}
                    >
                      <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5 mb-1">
                        <Smartphone className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Android (Chrome / Edge / Brave)</span>
                      </div>
                      <p className="text-slate-500 dark:text-slate-400 leading-relaxed">
                        Tap the browser menu (⋮) and select <strong>Install app</strong> or <strong>Add to Home screen</strong> for native Android full-screen mode.
                      </p>
                    </div>

                    <div
                      className={`p-3.5 rounded-xl border ${
                        isDark
                          ? 'bg-white/[0.02] border-[#141928] text-slate-300'
                          : 'bg-slate-50 border-slate-200 text-slate-700'
                      }`}
                    >
                      <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5 mb-1">
                        <Laptop className="w-3.5 h-3.5 text-sky-400" />
                        <span>{isIOS ? 'iPhone & iPad (Safari)' : 'Desktop Web (Chrome / Edge)'}</span>
                      </div>
                      <p className="text-slate-500 dark:text-slate-400 leading-relaxed">
                        {isIOS
                          ? 'Tap Share in Safari’s bottom bar and select Add to Home Screen.'
                          : 'Click the Install icon (⊕) on the right side of the browser address bar.'}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* =================================================================
              SECTION 4: AD PRIVACY & TOPIC SIGNALS (ads)
             ================================================================= */}
          {activeTab === 'ads' && adPreferences && (
            <div className="space-y-6">
              <div className="pb-4 border-b border-slate-200 dark:border-[#141928]">
                <h2 className="text-lg sm:text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                  Ad Privacy &amp; On-Device Signals
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
                  Manage how contextual topic tags customize in-feed sponsors. Your anonymous debate handle is never shared with ad networks.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-[#141928]">
                <div className="space-y-1 max-w-xl">
                  <div className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <SlidersHorizontal className="w-4 h-4 text-sky-400 shrink-0" />
                    <span>Personalized Topic Affinity Ads</span>
                  </div>
                  <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    {adPreferences.personalizedAdsEnabled
                      ? 'Enabled: Ads match the debate categories (#INDIA, #POLITICS, #TECH, #SPORTS) stored locally on your device.'
                      : 'Disabled: Showing contextual-only ads (Google AdSense non-personalized mode active).'}
                  </p>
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
                  className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-mono font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 border ${
                    adPreferences.personalizedAdsEnabled
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                      : isDark
                      ? 'bg-white/[0.04] text-slate-300 border-white/10'
                      : 'bg-slate-100 text-slate-700 border-slate-300'
                  }`}
                >
                  {adPreferences.personalizedAdsEnabled ? t('enabled') : t('disabled')}
                </button>
              </div>

              {/* Active On-Device Topic Signals */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Active On-Device Topic Signals
                  </span>

                  {onResetAdInterests && (
                    <button
                      type="button"
                      onClick={() => {
                        onResetAdInterests();
                        setStatusFeedback({
                          type: 'success',
                          text: 'On-device ad topic signals and dismissed slots have been reset.',
                        });
                      }}
                      className="min-h-[36px] inline-flex items-center gap-1.5 text-xs font-mono font-semibold text-sky-400 hover:underline cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Reset All Signals</span>
                    </button>
                  )}
                </div>

                <div className="text-xs font-mono text-slate-400">
                  {getTopInterestTags(adPreferences, 6).length > 0 ? (
                    <div className="flex flex-wrap items-center gap-2">
                      {getTopInterestTags(adPreferences, 6).map((tag, idx) => (
                        <React.Fragment key={tag}>
                          {idx > 0 && <span aria-hidden="true">·</span>}
                          <span className="text-sky-400 font-semibold">
                            #{tag}
                          </span>
                          <span className="tabular-nums text-slate-500">
                            ({adPreferences.tagAffinities?.[tag] || 1})
                          </span>
                        </React.Fragment>
                      ))}
                    </div>
                  ) : (
                    <span>No topic affinity signals recorded on this device yet.</span>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* =================================================================
              SECTION 5: TRUST, SAFETY & LEGAL POLICIES (legal)
              Interactive Tap List Rows (56px-64px height for Android & Web)
             ================================================================= */}
          {activeTab === 'legal' && onNavigateInfoPage && (
            <div className="space-y-5">
              <div className="pb-4 border-b border-slate-200 dark:border-[#141928]">
                <h2 className="text-lg sm:text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                  Trust, Safety &amp; Platform Policies
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
                  Review evaad’s 180° mission, community debate standards, privacy commitments, and AI moderation center.
                </p>
              </div>

              <div className="divide-y divide-slate-200 dark:divide-[#141928] border-t border-b border-slate-200 dark:border-[#141928]">
                {[
                  {
                    id: 'about' as InfoPageRoute,
                    label: 'About evaad',
                    desc: 'Our mission, dual-persona design, and two-sided 180° perspective',
                    icon: Scale,
                  },
                  {
                    id: 'guidelines' as InfoPageRoute,
                    label: 'Community Guidelines',
                    desc: 'Standards for evidence-backed reasoning and respectful disagreement',
                    icon: Shield,
                  },
                  {
                    id: 'privacy' as InfoPageRoute,
                    label: 'Privacy Policy',
                    desc: 'Zero-traceability guarantees, cookies, and Google AdSense disclosure',
                    icon: FileText,
                  },
                  {
                    id: 'moderation' as InfoPageRoute,
                    label: 'Moderation & Safety Center',
                    desc: 'Automated Gemini AI safety review and community reporting queue',
                    icon: Flag,
                  },
                  {
                    id: 'contact' as InfoPageRoute,
                    label: 'Contact & Support',
                    desc: 'Official inquiry, feedback, and press contact channels',
                    icon: Mail,
                  },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onNavigateInfoPage(item.id)}
                      className={`w-full min-h-[64px] py-3.5 px-2 sm:px-3 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                        isDark
                          ? 'hover:bg-white/[0.03] text-slate-200'
                          : 'hover:bg-slate-50 text-slate-800'
                      }`}
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-sky-500/10 text-sky-400 flex items-center justify-center shrink-0">
                          <Icon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                            {item.label}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                            {item.desc}
                          </div>
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
