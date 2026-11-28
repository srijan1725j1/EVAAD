import React, { useState, useEffect } from 'react';
import {
  Debate,
  Argument,
  Author,
  AuthenticityResult,
  DebateSummary,
  SocialPost,
  PostComment,
  AppNotification,
  NotificationPreferences,
  AnonymousModerationReport,
} from './types';
import {
  getStoredDebates,
  saveStoredDebates,
  getStoredArguments,
  saveStoredArguments,
  getStoredSocialPosts,
  saveStoredSocialPosts,
  getStoredPostComments,
  saveStoredPostComments,
  getStoredUserVotes,
  saveStoredUserVotes,
  getStoredUserArgLikes,
  saveStoredUserArgLikes,
  getStoredUserDebateLikes,
  saveStoredUserDebateLikes,
  getStoredUserPostLikes,
  saveStoredUserPostLikes,
  getStoredUserPostCommentLikes,
  saveStoredUserPostCommentLikes,
  getStoredNotifications,
  saveStoredNotifications,
  getStoredPushEnabled,
  saveStoredPushEnabled,
  getStoredNotificationPreferences,
  saveStoredNotificationPreferences,
  isNotificationAllowed,
  getStoredReportedItems,
  saveStoredReportedItems,
  getStoredAnonymousReports,
  saveStoredAnonymousReports,
} from './utils/storage';
import {
  getCurrentAuthor,
  saveCurrentAuthor,
  getPublicPostAuthor,
  savePublicPostAuthor,
  stripTraceableFieldsForDebate,
  generateFunnyDesiHandle,
  deriveInitialsFromHandle,
  deriveInitialsFromName,
} from './utils/anonymous';
import { TopicCard } from './components/TopicCard';
import { DebateChatView } from './components/DebateChatView';
import { CreateDebateModal } from './components/CreateDebateModal';
import { PostsSection } from './components/PostsSection';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { SettingsModal } from './components/SettingsModal';
import { ProfileView, ProfileTab } from './components/ProfileView';
import { EvaadLogo } from './components/EvaadLogo';
import { LanguageSelectorButton } from './components/LanguageSelectorButton';
import { AiSearchCard, AiSearchSynthesis } from './components/AiSearchCard';
import { TrendingPulseSection } from './components/TrendingPulseSection';
import { NotificationBell, PushNotificationToast } from './components/NotificationBell';
import { ReportModal, ReportTargetInfo } from './components/ReportModal';
import { AdUnitCard } from './components/AdUnitCard';
import { InfoPagesView, InfoPageRoute } from './components/InfoPagesView';
import { Footer } from './components/Footer';
import { normalizeDebateMedia, normalizeSocialPostMedia } from './data/seedData';
import {
  AdPreferences,
  loadAdPreferences,
  saveAdPreferences,
  recordTagAffinity,
  syncAdSensePrivacyFlags,
  getVariableAdPlacements,
} from './utils/adPersonalization';
import {
  playNotificationChime,
  requestBrowserPushPermission,
  triggerBrowserPushNotification,
  PushDeliveryResult,
} from './utils/pushNotifications';
import { useTheme } from './contexts/ThemeContext';
import { useLanguage } from './contexts/LanguageContext';
import {
  Plus,
  Search,
  Flame,
  Settings as SettingsIcon,
  X,
  Scale,
  MessageSquareText,
  User,
  ArrowUp,
  Shield,
} from 'lucide-react';
import {
  auth,
  db,
  googleProvider,
  signInWithPopup,
  ensureAuthUser,
  testConnection,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
} from './firebase';
import { onAuthStateChanged } from 'firebase/auth';
import { collection, onSnapshot } from 'firebase/firestore';
import {
  cleanUsername,
  checkUsernameAvailability,
  claimUsername,
  findOwnedPublicProfileByUid,
} from './utils/username';

// Recursively strip undefined fields before writing to Firestore
function sanitizeForFirestore<T>(obj: T): T {
  if (obj === null || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) {
    return obj.map((item) => sanitizeForFirestore(item)) as unknown as T;
  }
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    if (v !== undefined) {
      clean[k] = sanitizeForFirestore(v);
    }
  }
  return clean as T;
}

const INFO_PAGE_PATHS: Record<string, InfoPageRoute> = {
  '/about': 'about',
  '/guidelines': 'guidelines',
  '/community-guidelines': 'guidelines',
  '/privacy': 'privacy',
  '/privacy-policy': 'privacy',
  '/contact': 'contact',
  '/moderation': 'moderation',
};

function parseRouteFromPathname(pathname: string): {
  infoPage: InfoPageRoute | null;
  section: 'debates' | 'posts' | 'trending' | 'profile';
} {
  const normalized = pathname.replace(/\/+$/, '').toLowerCase() || '/';
  if (INFO_PAGE_PATHS[normalized]) {
    return { infoPage: INFO_PAGE_PATHS[normalized], section: 'debates' };
  }
  if (normalized === '/posts') {
    return { infoPage: null, section: 'posts' };
  }
  if (normalized === '/trending') {
    return { infoPage: null, section: 'trending' };
  }
  if (normalized === '/profile' || normalized === '/settings') {
    return { infoPage: null, section: 'profile' };
  }
  return { infoPage: null, section: 'debates' };
}

export default function App() {
  const { isDark } = useTheme();
  const { t, getTranslatedEntry } = useLanguage();
  const [debates, setDebates] = useState<Debate[]>(() => getStoredDebates());
  const [argumentsList, setArgumentsList] = useState<Argument[]>(() => getStoredArguments());
  const [socialPosts, setSocialPosts] = useState<SocialPost[]>(() => getStoredSocialPosts());
  const [postComments, setPostComments] = useState<PostComment[]>(() => getStoredPostComments());
  const [userVotes, setUserVotes] = useState<Record<string, 'for' | 'against'>>(() =>
    getStoredUserVotes()
  );
  const [userArgLikes, setUserArgLikes] = useState<Record<string, boolean>>(() =>
    getStoredUserArgLikes()
  );
  const [userDebateLikes, setUserDebateLikes] = useState<Record<string, boolean>>(() =>
    getStoredUserDebateLikes()
  );
  const [userPostLikes, setUserPostLikes] = useState<Record<string, boolean>>(() =>
    getStoredUserPostLikes()
  );
  const [userPostCommentLikes, setUserPostCommentLikes] = useState<Record<string, boolean>>(() =>
    getStoredUserPostCommentLikes()
  );
  // IDENTITY 1: 100% Untraceable Anonymous Debate Persona (Used ONLY in Debates & Arguments — unlimited changes)
  const [currentAuthor, setCurrentAuthor] = useState<Author>(() =>
    stripTraceableFieldsForDebate(getCurrentAuthor())
  );
  // IDENTITY 2: Public Post Profile with Real Name + Desired @Username (Used ONLY in Posts — 30-day username cooldown)
  const [publicPostAuthor, setPublicPostAuthor] = useState<Author>(() => getPublicPostAuthor());
  const [settingsInitialTab, setSettingsInitialTab] = useState<
    'debate' | 'post' | 'notifications' | 'admin'
  >('debate');

  const [notifications, setNotifications] = useState<AppNotification[]>(() =>
    getStoredNotifications(getCurrentAuthor().handle)
  );
  const [pushEnabled, setPushEnabled] = useState<boolean>(() => getStoredPushEnabled());
  const [notificationPreferences, setNotificationPreferences] =
    useState<NotificationPreferences>(() => getStoredNotificationPreferences());
  const [activePushToast, setActivePushToast] = useState<AppNotification | null>(null);
  const seenFirestoreNotifIdsRef = React.useRef<Set<string>>(new Set());
  const notificationsHydratedRef = React.useRef<boolean>(false);
  const notifPrefsRef = React.useRef<NotificationPreferences>(notificationPreferences);
  const pushEnabledRef = React.useRef<boolean>(pushEnabled);
  notifPrefsRef.current = notificationPreferences;
  pushEnabledRef.current = pushEnabled;
  const [selectedDebate, setSelectedDebate] = useState<Debate | null>(null);
  const [selectedPostId, setSelectedPostId] = useState<string | null>(null);
  const [draftReferencePost, setDraftReferencePost] = useState<SocialPost | null>(null);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [reportedItems, setReportedItems] = useState<Record<string, boolean>>(() =>
    getStoredReportedItems()
  );
  const [moderationReports, setModerationReports] = useState<AnonymousModerationReport[]>(() =>
    getStoredAnonymousReports()
  );
  const [reportTarget, setReportTarget] = useState<ReportTargetInfo | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTag, setSelectedTag] = useState<string>('ALL');
  // Main Sections ('debates' | 'posts' | 'trending' | 'profile')
  const [activeSection, setActiveSection] = useState<'debates' | 'posts' | 'trending' | 'profile'>(
    () => parseRouteFromPathname(window.location.pathname).section
  );
  const [activeProfileTab, setActiveProfileTab] = useState<ProfileTab>('post');
  const previousFeedSectionRef = React.useRef<'debates' | 'posts' | 'trending'>('debates');
  const previousDebateRef = React.useRef<Debate | null>(null);
  const searchInputRef = React.useRef<HTMLInputElement | null>(null);
  const [activeInfoPage, setActiveInfoPage] = useState<InfoPageRoute | null>(
    () => parseRouteFromPathname(window.location.pathname).infoPage
  );
  const [currentUserEmail, setCurrentUserEmail] = useState<string | null>(null);
  const [adPreferences, setAdPreferences] = useState<AdPreferences>(() => loadAdPreferences());
  const [showBackToTop, setShowBackToTop] = useState(false);

  // Track scroll position to display floating 'Back to Top' button past initial screen
  useEffect(() => {
    const handleScroll = () => {
      setShowBackToTop(window.scrollY > 360);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    handleScroll();
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const handleScrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const configuredAdminEmail = (
    import.meta.env.VITE_ADMIN_EMAIL || 'chandra.oms@gmail.com'
  )
    .trim()
    .toLowerCase();
  const isAdminUser = Boolean(
    currentUserEmail && currentUserEmail.toLowerCase() === configuredAdminEmail
  );
  const [isSidebarHovered, setIsSidebarHovered] = useState(false);

  const handleAdminGoogleSignIn = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      console.warn('Admin Google sign-in note:', err);
    }
  };

  const handleNavigateInfoPage = (page: InfoPageRoute) => {
    setSelectedDebate(null);
    setActiveInfoPage(page);
    const targetPath = `/${page}`;
    if (window.location.pathname !== targetPath) {
      window.history.pushState({ infoPage: page }, '', targetPath);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenProfile = (tab: ProfileTab = 'post') => {
    if (activeSection !== 'profile') {
      previousFeedSectionRef.current = activeSection;
    }
    previousDebateRef.current = selectedDebate;
    setActiveProfileTab(tab);
    setSettingsInitialTab(tab === 'debate' ? 'debate' : 'post');
    setActiveInfoPage(null);
    setSelectedDebate(null);
    setSelectedPostId(null);
    setActiveSection('profile');
    setIsSettingsOpen(false);
    if (window.location.pathname !== '/profile') {
      window.history.pushState({ section: 'profile', infoPage: null }, '', '/profile');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleBackFromProfile = () => {
    if (previousDebateRef.current) {
      const restoredDebate = previousDebateRef.current;
      previousDebateRef.current = null;
      setActiveSection('debates');
      setSelectedDebate(restoredDebate);
      if (window.location.pathname !== '/') {
        window.history.pushState({ section: 'debates', infoPage: null }, '', '/');
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    handleNavigateSection(previousFeedSectionRef.current || 'debates');
  };

  const handleNavigateSection = (section: 'debates' | 'posts' | 'trending' | 'profile') => {
    if (section === 'profile') {
      handleOpenProfile(activeSection === 'posts' ? 'post' : 'debate');
      return;
    }
    setSelectedDebate(null);
    setActiveInfoPage(null);
    setActiveSection(section);
    previousFeedSectionRef.current = section;
    if (section !== 'posts') {
      setSelectedPostId(null);
    }
    const targetPath = section === 'debates' ? '/' : `/${section}`;
    if (window.location.pathname !== targetPath) {
      window.history.pushState({ section, infoPage: null }, '', targetPath);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Test connection, ensure auth, and sync AdSense privacy flags on mount
  useEffect(() => {
    testConnection();
    ensureAuthUser();
    syncAdSensePrivacyFlags(adPreferences.personalizedAdsEnabled);
  }, []);

  const handleTogglePersonalizedAds = () => {
    setAdPreferences((prev) => {
      const next: AdPreferences = {
        ...prev,
        personalizedAdsEnabled: !prev.personalizedAdsEnabled,
        updatedAt: new Date().toISOString(),
      };
      saveAdPreferences(next);
      return next;
    });
  };

  const handleResetAdInterests = () => {
    const resetPrefs: AdPreferences = {
      personalizedAdsEnabled: adPreferences.personalizedAdsEnabled,
      tagAffinities: { INDIA: 2, TECH: 2 },
      updatedAt: new Date().toISOString(),
    };
    saveAdPreferences(resetPrefs);
    setAdPreferences(resetPrefs);
  };

  // Listen to Firebase Auth state — bind Google account EXCLUSIVELY to Public Post Profile
  // NEVER attach Google UID or real name to the Anonymous Debate Persona (currentAuthor)
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (user && !user.isAnonymous) {
        setCurrentUserEmail(user.email || null);
        const localPostAuthor = getPublicPostAuthor();
        const debatePersona = getCurrentAuthor();
        const debateHandleClean = cleanUsername(debatePersona.handle);
        let cleanHandle = cleanUsername(localPostAuthor.handle);
        // Ensure Public Post handle is never identical to Anonymous Debate handle
        if (cleanHandle === debateHandleClean) {
          cleanHandle = `${cleanHandle}_in`;
        }
        let displayName =
          localPostAuthor.name && !localPostAuthor.name.startsWith('u/')
            ? localPostAuthor.name
            : user.displayName || 'Aarav Sharma';
        let usernameChangedAt = localPostAuthor.usernameChangedAt;

        try {
          const ownedProfile = await findOwnedPublicProfileByUid(user.uid);
          if (ownedProfile) {
            cleanHandle = ownedProfile.handle;
            if (ownedProfile.displayName) {
              displayName = ownedProfile.displayName;
            }
            if (ownedProfile.usernameChangedAt) {
              usernameChangedAt = ownedProfile.usernameChangedAt;
            }
          } else {
            const avail = await checkUsernameAvailability(cleanHandle, user.uid);
            if (avail.available) {
              await claimUsername(cleanHandle, user.uid, undefined, displayName, usernameChangedAt);
            } else {
              cleanHandle = cleanUsername(generateFunnyDesiHandle());
              await claimUsername(cleanHandle, user.uid, undefined, displayName, usernameChangedAt);
            }
          }
        } catch {
          // fallback to local public post profile
        }

        const updatedPublicProfile: Author = {
          name: displayName,
          handle: `@${cleanHandle}`,
          avatarColor: localPostAuthor.avatarColor || '#0284c7',
          initials: deriveInitialsFromName(displayName) || deriveInitialsFromHandle(cleanHandle),
          uid: user.uid,
          isGoogleUser: true,
          isAnonymousPersona: false,
          usernameChangedAt,
        };

        setPublicPostAuthor(updatedPublicProfile);
        savePublicPostAuthor(updatedPublicProfile);
      } else {
        setCurrentUserEmail(null);
      }
    });

    return () => unsubscribe();
  }, []);

  // Sync Firestore moderation_reports when admin user is signed in
  useEffect(() => {
    if (!isAdminUser) return;
    const unsubscribeReports = onSnapshot(
      collection(db, 'moderation_reports'),
      (snapshot) => {
        if (!snapshot.empty) {
          const loaded: AnonymousModerationReport[] = [];
          snapshot.forEach((docSnap) => {
            loaded.push(docSnap.data() as AnonymousModerationReport);
          });
          setModerationReports((prev) => {
            const map = new Map<string, AnonymousModerationReport>();
            loaded.forEach((r) => map.set(r.id, r));
            prev.forEach((r) => {
              if (!map.has(r.id)) map.set(r.id, r);
            });
            const merged = Array.from(map.values()).sort(
              (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
            );
            saveStoredAnonymousReports(merged);
            return merged;
          });
        }
      },
      () => {}
    );
    return () => unsubscribeReports();
  }, [isAdminUser]);

  // Sync real-time data from Firestore
  useEffect(() => {
    const unsubscribeDebates = onSnapshot(
      collection(db, 'debates'),
      (snapshot) => {
        if (!snapshot.empty) {
          const loaded: Debate[] = [];
          snapshot.forEach((docSnap) => {
            loaded.push(normalizeDebateMedia(docSnap.data() as Debate));
          });
          setDebates((prev) => {
            const map = new Map<string, Debate>();
            loaded.forEach((d) => map.set(d.id, normalizeDebateMedia(d)));
            prev.forEach((d) => {
              if (!map.has(d.id)) map.set(d.id, normalizeDebateMedia(d));
            });
            return Array.from(map.values());
          });
        }
      },
      (error) => {
        console.warn('Firestore snapshot debates note:', error.message);
      }
    );

    const unsubscribeArgs = onSnapshot(
      collection(db, 'arguments'),
      (snapshot) => {
        if (!snapshot.empty) {
          const loaded: Argument[] = [];
          snapshot.forEach((docSnap) => {
            loaded.push(docSnap.data() as Argument);
          });
          setArgumentsList((prev) => {
            const map = new Map<string, Argument>();
            loaded.forEach((a) => map.set(a.id, a));
            prev.forEach((a) => {
              if (!map.has(a.id)) map.set(a.id, a);
            });
            return Array.from(map.values());
          });
        }
      },
      (error) => {
        console.warn('Firestore snapshot args note:', error.message);
      }
    );

    const unsubscribePosts = onSnapshot(
      collection(db, 'social_posts'),
      (snapshot) => {
        if (!snapshot.empty) {
          const loaded: SocialPost[] = [];
          snapshot.forEach((docSnap) => {
            loaded.push(normalizeSocialPostMedia(docSnap.data() as SocialPost));
          });
          setSocialPosts((prev) => {
            const map = new Map<string, SocialPost>();
            loaded.forEach((p) => map.set(p.id, normalizeSocialPostMedia(p)));
            prev.forEach((p) => {
              if (!map.has(p.id)) map.set(p.id, normalizeSocialPostMedia(p));
            });
            return Array.from(map.values()).sort(
              (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
            );
          });
        }
      },
      () => {}
    );

    const unsubscribePostComments = onSnapshot(
      collection(db, 'post_comments'),
      (snapshot) => {
        if (!snapshot.empty) {
          const loaded: PostComment[] = [];
          snapshot.forEach((docSnap) => {
            loaded.push(docSnap.data() as PostComment);
          });
          setPostComments((prev) => {
            const map = new Map<string, PostComment>();
            loaded.forEach((c) => map.set(c.id, c));
            prev.forEach((c) => {
              if (!map.has(c.id)) map.set(c.id, c);
            });
            return Array.from(map.values());
          });
        }
      },
      () => {}
    );

    const unsubscribeNotifications = onSnapshot(
      collection(db, 'notifications'),
      (snapshot) => {
        if (!snapshot.empty) {
          const loaded: AppNotification[] = [];
          snapshot.forEach((docSnap) => {
            const data = docSnap.data() as AppNotification;
            if (
              data &&
              (data.recipientHandle === '@all' ||
                data.recipientHandle === currentAuthor.handle ||
                data.recipientHandle === publicPostAuthor.handle ||
                (publicPostAuthor.uid && data.recipientUid === publicPostAuthor.uid))
            ) {
              loaded.push(data);
            }
          });

          if (!notificationsHydratedRef.current) {
            loaded.forEach((n) => seenFirestoreNotifIdsRef.current.add(n.id));
            notificationsHydratedRef.current = true;
          } else {
            const newlyArrived = loaded
              .filter((n) => !seenFirestoreNotifIdsRef.current.has(n.id))
              .sort(
                (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
              );

            if (newlyArrived.length > 0) {
              newlyArrived.forEach((n) => seenFirestoreNotifIdsRef.current.add(n.id));
              const latest = newlyArrived[0];
              const prefs = notifPrefsRef.current;
              if (
                latest &&
                prefs.masterEnabled &&
                pushEnabledRef.current &&
                isNotificationAllowed(latest.type, prefs)
              ) {
                if (prefs.pushToastEnabled) {
                  setActivePushToast(latest);
                }
                if (prefs.soundEnabled) {
                  playNotificationChime();
                }
                if (prefs.browserPushEnabled) {
                  triggerBrowserPushNotification(latest, handleSelectNotification).catch(() => {});
                }
              }
            }
          }

          if (loaded.length > 0) {
            setNotifications((prev) => {
              const map = new Map<string, AppNotification>();
              prev.forEach((n) => map.set(n.id, n));
              loaded.forEach((n) => {
                if (!map.has(n.id)) {
                  map.set(n.id, n);
                }
              });
              return Array.from(map.values()).sort(
                (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
              );
            });
          }
        } else {
          notificationsHydratedRef.current = true;
        }
      },
      () => {}
    );

    return () => {
      unsubscribeDebates();
      unsubscribeArgs();
      unsubscribePosts();
      unsubscribePostComments();
      unsubscribeNotifications();
    };
  }, [currentAuthor.handle, publicPostAuthor.handle, publicPostAuthor.uid]);

  useEffect(() => {
    saveStoredDebates(debates);
  }, [debates]);

  useEffect(() => {
    saveStoredArguments(argumentsList);
  }, [argumentsList]);

  useEffect(() => {
    saveStoredSocialPosts(socialPosts);
  }, [socialPosts]);

  useEffect(() => {
    saveStoredPostComments(postComments);
  }, [postComments]);

  useEffect(() => {
    saveStoredUserVotes(userVotes);
  }, [userVotes]);

  useEffect(() => {
    saveStoredUserArgLikes(userArgLikes);
  }, [userArgLikes]);

  useEffect(() => {
    saveStoredUserDebateLikes(userDebateLikes);
  }, [userDebateLikes]);

  useEffect(() => {
    saveStoredUserPostLikes(userPostLikes);
  }, [userPostLikes]);

  useEffect(() => {
    saveStoredUserPostCommentLikes(userPostCommentLikes);
  }, [userPostCommentLikes]);

  useEffect(() => {
    saveStoredNotifications(notifications);
  }, [notifications]);

  useEffect(() => {
    saveStoredPushEnabled(pushEnabled);
  }, [pushEnabled]);

  useEffect(() => {
    saveStoredNotificationPreferences(notificationPreferences);
  }, [notificationPreferences]);

  const handleUpdateNotificationPreferences = (nextPrefs: NotificationPreferences) => {
    setNotificationPreferences(nextPrefs);
    setPushEnabled(nextPrefs.masterEnabled);
  };

  // Auto-hide active push toast after 5.5 seconds
  useEffect(() => {
    if (!activePushToast) return;
    const timer = setTimeout(() => setActivePushToast(null), 5500);
    return () => clearTimeout(timer);
  }, [activePushToast]);

  // Helper to dispatch a push notification (in-app bell + live toast + browser push + Firestore)
  const triggerPushNotification = (
    payload: Omit<AppNotification, 'id' | 'read' | 'createdAt'>,
    deliverToCurrentUser = true,
    forceDeliver = false
  ): Promise<PushDeliveryResult> => {
    const newNotif: AppNotification = {
      ...payload,
      id: `notif_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      read: false,
      createdAt: new Date().toISOString(),
    };

    seenFirestoreNotifIdsRef.current.add(newNotif.id);

    if (auth.currentUser) {
      setDoc(doc(db, 'notifications', newNotif.id), sanitizeForFirestore(newNotif)).catch(() => {});
    }

    const isForCurrentUser =
      deliverToCurrentUser ||
      payload.recipientHandle === '@all' ||
      payload.recipientHandle === currentAuthor.handle ||
      payload.recipientHandle === publicPostAuthor.handle ||
      (Boolean(publicPostAuthor.uid) && payload.recipientUid === publicPostAuthor.uid);

    if (
      isForCurrentUser &&
      (forceDeliver || isNotificationAllowed(payload.type, notificationPreferences))
    ) {
      setNotifications((prev) => [newNotif, ...prev]);
      if (forceDeliver || (notificationPreferences.masterEnabled && pushEnabled)) {
        if (forceDeliver || notificationPreferences.pushToastEnabled) {
          setActivePushToast(newNotif);
        }
        if (notificationPreferences.soundEnabled) {
          playNotificationChime();
        }
        if (forceDeliver || notificationPreferences.browserPushEnabled) {
          return triggerBrowserPushNotification(newNotif, handleSelectNotification);
        }
      }
    }

    return Promise.resolve({
      delivered: false,
      channel: 'in-app-only',
      permission:
        typeof window !== 'undefined' && 'Notification' in window
          ? Notification.permission
          : 'unsupported',
    });
  };

  const handleSelectNotification = (notif: AppNotification) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === notif.id ? { ...n, read: true } : n))
    );
    if (auth.currentUser) {
      updateDoc(doc(db, 'notifications', notif.id), { read: true }).catch(() => {});
    }

    if (notif.targetId === 'home') {
      setSelectedDebate(null);
      setSelectedPostId(null);
      return;
    }

    if (notif.targetType === 'debate') {
      const foundDebate = debates.find((d) => d.id === notif.targetId);
      if (foundDebate) {
        setActiveSection('debates');
        handleSelectDebate(foundDebate);
      }
    } else if (notif.targetType === 'post') {
      setSelectedDebate(null);
      setActiveSection('posts');
      setSelectedPostId(notif.targetId);
    }
  };

  // Listen for OS Notification Panel clicks forwarded by the Service Worker
  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
    const handleSwMessage = (event: MessageEvent) => {
      if (event.data?.type === 'NOTIFICATION_CLICKED' && event.data.notification) {
        handleSelectNotification(event.data.notification as AppNotification);
      }
    };
    navigator.serviceWorker.addEventListener('message', handleSwMessage);
    return () => navigator.serviceWorker.removeEventListener('message', handleSwMessage);
  });

  // Request OS Notification Panel permission on first user interaction when browserPushEnabled is active
  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      !('Notification' in window) ||
      Notification.permission !== 'default' ||
      !notificationPreferences.masterEnabled ||
      !notificationPreferences.browserPushEnabled
    ) {
      return;
    }
    const handleFirstGesture = () => {
      requestBrowserPushPermission().catch(() => {});
      window.removeEventListener('click', handleFirstGesture);
    };
    window.addEventListener('click', handleFirstGesture, { once: true });
    return () => window.removeEventListener('click', handleFirstGesture);
  }, [notificationPreferences.masterEnabled, notificationPreferences.browserPushEnabled]);

  const handleMarkNotificationRead = (notifId: string) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === notifId ? { ...n, read: true } : n))
    );
    if (auth.currentUser) {
      updateDoc(doc(db, 'notifications', notifId), { read: true }).catch(() => {});
    }
  };

  const handleMarkAllNotificationsRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  };

  const handleDeleteNotification = (notifId: string) => {
    setNotifications((prev) => prev.filter((n) => n.id !== notifId));
    if (auth.currentUser) {
      deleteDoc(doc(db, 'notifications', notifId)).catch(() => {});
    }
  };

  const handleClearAllNotifications = () => {
    setNotifications([]);
  };

  const handleTriggerTestPush = async (): Promise<PushDeliveryResult> => {
    if (
      typeof window !== 'undefined' &&
      'Notification' in window &&
      Notification.permission === 'default'
    ) {
      await requestBrowserPushPermission();
    }

    const sampleDebate = debates[0];
    const samplePost = socialPosts[0];
    const isCommentTest = Math.random() > 0.4;

    if (isCommentTest && samplePost) {
      return triggerPushNotification(
        {
          type: 'post_comment',
          recipientHandle: publicPostAuthor.handle,
          recipientUid: publicPostAuthor.uid,
          actor: {
            name: 'Rohan Kulkarni',
            handle: '@rohan_kulkarni',
            avatarColor: '#8b5cf6',
            initials: 'RK',
          },
          targetId: samplePost.id,
          targetType: 'post',
          targetTitle: samplePost.content.slice(0, 90),
          commentSnippet: 'Spot on point! This needs a national debate across every campus.',
        },
        true,
        true
      );
    }

    if (sampleDebate) {
      return triggerPushNotification(
        {
          type: 'debate_like',
          recipientHandle: currentAuthor.handle,
          actor: {
            name: 'u/chai_pe_charcha_42',
            handle: '@chai_pe_charcha_42',
            avatarColor: '#0ea5e9',
            initials: 'CP',
          },
          targetId: sampleDebate.id,
          targetType: 'debate',
          targetTitle: sampleDebate.title,
        },
        true,
        true
      );
    }

    return triggerPushNotification(
      {
        type: 'broadcast',
        recipientHandle: currentAuthor.handle,
        actor: {
          name: 'evaad',
          handle: '@evaad',
          avatarColor: '#0284c7',
          initials: 'EV',
        },
        targetId: 'home',
        targetType: 'debate',
        targetTitle: 'evaad — Live Notification',
        commentSnippet: 'Push notifications are active and connected on your device.',
      },
      true,
      true
    );
  };

  const handleSendCustomPush = async (input: {
    title: string;
    body: string;
    broadcastAll?: boolean;
  }): Promise<PushDeliveryResult> => {
    const cleanTitle = input.title.trim().slice(0, 180) || 'evaad — Live Update';
    const cleanBody = input.body.trim().slice(0, 500) || cleanTitle;
    const isBroadcast = Boolean(input.broadcastAll && isAdminUser);

    if (
      typeof window !== 'undefined' &&
      'Notification' in window &&
      Notification.permission === 'default'
    ) {
      await requestBrowserPushPermission();
    }

    if (isBroadcast) {
      await ensureAuthUser();
    }

    const defaultDebate = debates[0];
    return triggerPushNotification(
      {
        type: 'broadcast',
        recipientHandle: isBroadcast ? '@all' : currentAuthor.handle,
        recipientUid: isBroadcast ? undefined : publicPostAuthor.uid,
        actor: {
          name: 'evaad',
          handle: '@evaad',
          avatarColor: '#0284c7',
          initials: 'EV',
        },
        targetId: defaultDebate?.id || 'home',
        targetType: 'debate',
        targetTitle: cleanTitle,
        commentSnippet: cleanBody,
      },
      true,
      true
    );
  };

  const initialDeepLinkHandledRef = React.useRef(false);

  const handleSelectDebate = (debate: Debate, skipPushState = false, targetArgId?: string) => {
    const updatedViews = (debate.views || 0) + 1;
    setDebates((prev) =>
      prev.map((d) => (d.id === debate.id ? { ...d, views: updatedViews } : d))
    );
    setSelectedDebate({ ...debate, views: updatedViews });
    setAdPreferences((prev) => recordTagAffinity(prev, debate.tags, 1));

    if (!skipPushState) {
      try {
        const url = new URL(window.location.href);
        url.searchParams.set('debate', debate.id);
        url.searchParams.delete('post');
        if (targetArgId) {
          url.searchParams.set('arg', targetArgId);
        } else {
          url.searchParams.delete('arg');
        }
        window.history.pushState({ section: 'debates', debateId: debate.id }, '', url.toString());
      } catch {
        // ignore URL history errors in sandboxed iframes
      }
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });

    if (auth.currentUser) {
      updateDoc(doc(db, 'debates', debate.id), { views: updatedViews }).catch(() => {});
    }
  };

  const handleBackFromDebate = () => {
    setSelectedDebate(null);
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('debate');
      url.searchParams.delete('arg');
      const cleanUrl = url.pathname + (url.search ? url.search : '');
      window.history.replaceState({ section: activeSection, debateId: null, postId: null }, '', cleanUrl);
    } catch {
      // ignore
    }
  };

  const handleSelectPost = (postId: string | null) => {
    if (!postId) {
      setSelectedPostId(null);
      try {
        const url = new URL(window.location.href);
        url.searchParams.delete('post');
        const cleanUrl = url.pathname + (url.search ? url.search : '');
        window.history.replaceState({ section: 'posts', debateId: null, postId: null }, '', cleanUrl);
      } catch {
        // ignore
      }
      return;
    }

    setSelectedPostId(postId);
    setSocialPosts((prev) =>
      prev.map((p) => (p.id === postId ? { ...p, views: (p.views || 0) + 1 } : p))
    );
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('post', postId);
      url.searchParams.delete('debate');
      url.searchParams.delete('arg');
      window.history.pushState({ section: 'posts', postId }, '', url.toString());
    } catch {
      // ignore
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Support mobile Android back gesture & browser navigation without exiting site
  useEffect(() => {
    const handlePopState = (e: PopStateEvent) => {
      const parsedRoute = parseRouteFromPathname(window.location.pathname);
      setActiveInfoPage(parsedRoute.infoPage);
      if (!parsedRoute.infoPage) {
        setActiveSection(parsedRoute.section);
      }

      const urlParams = new URLSearchParams(window.location.search);
      const postId = e.state?.postId ?? urlParams.get('post');
      if (postId) {
        setSelectedDebate(null);
        setActiveSection('posts');
        setSelectedPostId(postId);
        return;
      }
      setSelectedPostId(null);

      const debateId = e.state?.debateId ?? urlParams.get('debate');
      if (debateId) {
        const found = debates.find((d) => d.id === debateId);
        if (found) {
          setSelectedDebate(found);
          return;
        }
      }
      setSelectedDebate(null);
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [debates]);

  // Deep-link initial load support (runs only once on initial load)
  useEffect(() => {
    if (initialDeepLinkHandledRef.current || debates.length === 0) return;
    const urlParams = new URLSearchParams(window.location.search);
    const debateId = urlParams.get('debate');
    const postId = urlParams.get('post');
    if (debateId) {
      const target = debates.find((d) => d.id === debateId);
      if (target) {
        initialDeepLinkHandledRef.current = true;
        handleSelectDebate(target, true);
      }
    } else if (postId) {
      initialDeepLinkHandledRef.current = true;
      setActiveSection('posts');
      setSelectedPostId(postId);
    } else {
      initialDeepLinkHandledRef.current = true;
    }
  }, [debates]);

  const handleVote = (side: 'for' | 'against', targetDebateParam?: Debate) => {
    const targetDebate = targetDebateParam || selectedDebate;
    if (!targetDebate) return;
    setAdPreferences((prev) => recordTagAffinity(prev, targetDebate.tags, 2));
    const previousVote = userVotes[targetDebate.id];

    // If the user clicks on the already selected option, deselect it and return to neutral
    if (previousVote === side) {
      const newFor = side === 'for' ? Math.max(0, targetDebate.forVotes - 1) : targetDebate.forVotes;
      const newAgainst = side === 'against' ? Math.max(0, targetDebate.againstVotes - 1) : targetDebate.againstVotes;

      setDebates((prev) =>
        prev.map((d) =>
          d.id === targetDebate.id
            ? { ...d, forVotes: newFor, againstVotes: newAgainst }
            : d
        )
      );

      setSelectedDebate((prev) =>
        prev && prev.id === targetDebate.id ? { ...prev, forVotes: newFor, againstVotes: newAgainst } : prev
      );

      setUserVotes((prev) => {
        const next = { ...prev };
        delete next[targetDebate.id];
        return next;
      });

      if (auth.currentUser) {
        updateDoc(doc(db, 'debates', targetDebate.id), {
          forVotes: newFor,
          againstVotes: newAgainst,
        }).catch(() => {});
      }
      return;
    }

    // Normal vote cast or switch from opposing side
    let newFor = targetDebate.forVotes;
    let newAgainst = targetDebate.againstVotes;
    if (previousVote === 'for') newFor = Math.max(0, newFor - 1);
    if (previousVote === 'against') newAgainst = Math.max(0, newAgainst - 1);
    if (side === 'for') newFor += 1;
    if (side === 'against') newAgainst += 1;

    setDebates((prev) =>
      prev.map((d) => (d.id === targetDebate.id ? { ...d, forVotes: newFor, againstVotes: newAgainst } : d))
    );

    setSelectedDebate((prev) =>
      prev && prev.id === targetDebate.id ? { ...prev, forVotes: newFor, againstVotes: newAgainst } : prev
    );
    setUserVotes((prev) => ({ ...prev, [targetDebate.id]: side }));

    if (auth.currentUser) {
      updateDoc(doc(db, 'debates', targetDebate.id), {
        forVotes: newFor,
        againstVotes: newAgainst,
      }).catch(() => {});
    }
  };

  // Like or unlike a debate post (Always uses untraceable anonymous persona)
  const handleToggleDebateLike = (debateId: string) => {
    const isLiked = !!userDebateLikes[debateId];
    let newLikesCount = 0;
    const targetDebate = debates.find((d) => d.id === debateId);
    const untraceableActor = stripTraceableFieldsForDebate(currentAuthor);

    setDebates((prev) =>
      prev.map((d) => {
        if (d.id !== debateId) return d;
        const currentLikes = d.likes ?? 0;
        newLikesCount = isLiked ? Math.max(0, currentLikes - 1) : currentLikes + 1;
        return { ...d, likes: newLikesCount };
      })
    );
    setSelectedDebate((prev) => {
      if (!prev || prev.id !== debateId) return prev;
      const currentLikes = prev.likes ?? 0;
      return { ...prev, likes: isLiked ? Math.max(0, currentLikes - 1) : currentLikes + 1 };
    });
    setUserDebateLikes((prev) => ({ ...prev, [debateId]: !isLiked }));

    if (!isLiked && targetDebate) {
      setAdPreferences((prev) => recordTagAffinity(prev, targetDebate.tags, 2));
      triggerPushNotification(
        {
          type: 'debate_like',
          recipientHandle: targetDebate.author.handle,
          actor: untraceableActor,
          targetId: targetDebate.id,
          targetType: 'debate',
          targetTitle: targetDebate.title,
        },
        targetDebate.author.handle === untraceableActor.handle
      );
    }

    if (auth.currentUser) {
      updateDoc(doc(db, 'debates', debateId), { likes: newLikesCount }).catch(() => {});
    }
  };

  // Like an argument inside a debate (Always uses untraceable anonymous persona)
  const handleToggleArgLike = (argumentId: string) => {
    const isLiked = !!userArgLikes[argumentId];
    let newLikes = 0;
    const targetArg = argumentsList.find((a) => a.id === argumentId);
    const untraceableActor = stripTraceableFieldsForDebate(currentAuthor);

    setArgumentsList((prev) =>
      prev.map((a) => {
        if (a.id !== argumentId) return a;
        newLikes = isLiked ? Math.max(0, a.likes - 1) : a.likes + 1;
        return { ...a, likes: newLikes };
      })
    );
    setUserArgLikes((prev) => ({ ...prev, [argumentId]: !isLiked }));

    if (!isLiked && targetArg) {
      const parentDebate = debates.find((d) => d.id === targetArg.debateId);
      triggerPushNotification(
        {
          type: 'argument_like',
          recipientHandle: targetArg.author.handle,
          actor: untraceableActor,
          targetId: targetArg.debateId,
          targetType: 'debate',
          targetTitle: parentDebate?.title || 'Debate Topic',
          commentSnippet: targetArg.content,
        },
        targetArg.author.handle === untraceableActor.handle
      );
    }

    if (auth.currentUser) {
      updateDoc(doc(db, 'arguments', argumentId), { likes: newLikes }).catch(() => {});
    }
  };

  const handleAddArgument = (side: 'for' | 'against', content: string) => {
    if (!selectedDebate) return;
    const untraceableAuthor = stripTraceableFieldsForDebate(currentAuthor);
    const newArg: Argument = {
      id: 'arg_' + Date.now().toString(36) + Math.random().toString(36).substring(2, 6),
      debateId: selectedDebate.id,
      side,
      author: untraceableAuthor,
      content,
      likes: 1,
      createdAt: new Date().toISOString(),
    };

    setArgumentsList((prev) => [...prev, newArg]);
    setUserArgLikes((prev) => ({ ...prev, [newArg.id]: true }));

    // Notify the debate author about the new argument (with untraceable actor)
    triggerPushNotification(
      {
        type: 'debate_comment',
        recipientHandle: selectedDebate.author.handle,
        actor: untraceableAuthor,
        targetId: selectedDebate.id,
        targetType: 'debate',
        targetTitle: selectedDebate.title,
        commentSnippet: content,
        side,
      },
      selectedDebate.author.handle === untraceableAuthor.handle
    );

    if (auth.currentUser) {
      setDoc(doc(db, 'arguments', newArg.id), sanitizeForFirestore(newArg)).catch((err) => {
        console.warn('Argument Firestore write sync:', err);
      });
    }
  };

  const handleCreateDebate = (rawDebate: Debate) => {
    const untraceableAuthor = stripTraceableFieldsForDebate(currentAuthor);
    const newDebate: Debate = {
      ...rawDebate,
      author: untraceableAuthor,
    };
    setDebates((prev) => [newDebate, ...prev]);
    setDraftReferencePost(null);
    setActiveSection('debates');
    setSelectedDebate(newDebate);

    if (newDebate.referencePost?.postId) {
      const refId = newDebate.referencePost.postId;
      setSocialPosts((prev) =>
        prev.map((p) =>
          p.id === refId
            ? { ...p, debatesCreatedCount: (p.debatesCreatedCount || 0) + 1 }
            : p
        )
      );

      triggerPushNotification(
        {
          type: 'post_referenced',
          recipientHandle: newDebate.referencePost.authorHandle,
          actor: untraceableAuthor,
          targetId: newDebate.id,
          targetType: 'debate',
          targetTitle: newDebate.title,
          commentSnippet: newDebate.referencePost.content,
        },
        newDebate.referencePost.authorHandle === publicPostAuthor.handle
      );
    }

    if (auth.currentUser) {
      setDoc(doc(db, 'debates', newDebate.id), sanitizeForFirestore(newDebate)).catch((err) => {
        console.warn('Debate Firestore write sync:', err);
      });
    }

    // Community engagement push notification when user starts a new debate
    setTimeout(() => {
      triggerPushNotification(
        {
          type: 'debate_like',
          recipientHandle: untraceableAuthor.handle,
          actor: {
            name: 'u/chai_pe_charcha_42',
            handle: '@chai_pe_charcha_42',
            avatarColor: '#0ea5e9',
            initials: 'CP',
          },
          targetId: newDebate.id,
          targetType: 'debate',
          targetTitle: newDebate.title,
        },
        true
      );
    }, 4500);
  };

  // --- Social Posts & Comments Handlers (Uses Public Post Profile: Real Name + @username) ---
  const handleCreatePost = (rawPost: SocialPost) => {
    const newPost: SocialPost = {
      ...rawPost,
      author: publicPostAuthor,
    };
    setSocialPosts((prev) => [newPost, ...prev]);
    setUserPostLikes((prev) => ({ ...prev, [newPost.id]: true }));
    if (auth.currentUser) {
      setDoc(doc(db, 'social_posts', newPost.id), sanitizeForFirestore(newPost)).catch(() => {});
    }

    // Community engagement push notification when user publishes a new post
    setTimeout(() => {
      triggerPushNotification(
        {
          type: 'post_like',
          recipientHandle: publicPostAuthor.handle,
          recipientUid: publicPostAuthor.uid,
          actor: {
            name: 'Ananya Verma',
            handle: '@ananya_verma',
            avatarColor: '#10b981',
            initials: 'AV',
          },
          targetId: newPost.id,
          targetType: 'post',
          targetTitle: newPost.content || 'Your new post',
        },
        true
      );
    }, 4000);
  };

  const handleTogglePostLike = (postId: string) => {
    const isLiked = !!userPostLikes[postId];
    let newLikes = 0;
    const targetPost = socialPosts.find((p) => p.id === postId);

    setSocialPosts((prev) =>
      prev.map((p) => {
        if (p.id !== postId) return p;
        newLikes = isLiked ? Math.max(0, p.likes - 1) : p.likes + 1;
        return { ...p, likes: newLikes };
      })
    );
    if (!isLiked && targetPost) {
      setAdPreferences((prev) => recordTagAffinity(prev, targetPost.tags, 2));
    }
    setUserPostLikes((prev) => ({ ...prev, [postId]: !isLiked }));

    if (!isLiked && targetPost) {
      triggerPushNotification(
        {
          type: 'post_like',
          recipientHandle: targetPost.author.handle,
          recipientUid: targetPost.author.uid,
          actor: publicPostAuthor,
          targetId: targetPost.id,
          targetType: 'post',
          targetTitle: targetPost.content || 'Social Post',
        },
        targetPost.author.handle === publicPostAuthor.handle
      );
    }

    if (auth.currentUser) {
      updateDoc(doc(db, 'social_posts', postId), { likes: newLikes }).catch(() => {});
    }
  };

  const handleAddPostComment = (postId: string, content: string) => {
    const targetPost = socialPosts.find((p) => p.id === postId);
    const newComm: PostComment = {
      id: `pcomm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      postId,
      author: publicPostAuthor,
      content,
      likes: 1,
      createdAt: new Date().toISOString(),
    };
    setPostComments((prev) => [...prev, newComm]);
    setUserPostCommentLikes((prev) => ({ ...prev, [newComm.id]: true }));
    setSocialPosts((prev) =>
      prev.map((p) =>
        p.id === postId ? { ...p, commentsCount: (p.commentsCount || 0) + 1 } : p
      )
    );

    if (targetPost) {
      triggerPushNotification(
        {
          type: 'post_comment',
          recipientHandle: targetPost.author.handle,
          recipientUid: targetPost.author.uid,
          actor: publicPostAuthor,
          targetId: targetPost.id,
          targetType: 'post',
          targetTitle: targetPost.content || 'Social Post',
          commentSnippet: content,
        },
        targetPost.author.handle === publicPostAuthor.handle
      );
    }

    if (auth.currentUser) {
      setDoc(doc(db, 'post_comments', newComm.id), sanitizeForFirestore(newComm)).catch(() => {});
    }
  };

  const handleTogglePostCommentLike = (commentId: string) => {
    const isLiked = !!userPostCommentLikes[commentId];
    let newLikes = 0;
    const targetComm = postComments.find((c) => c.id === commentId);

    setPostComments((prev) =>
      prev.map((c) => {
        if (c.id !== commentId) return c;
        newLikes = isLiked ? Math.max(0, c.likes - 1) : c.likes + 1;
        return { ...c, likes: newLikes };
      })
    );
    setUserPostCommentLikes((prev) => ({ ...prev, [commentId]: !isLiked }));

    if (!isLiked && targetComm) {
      const parentPost = socialPosts.find((p) => p.id === targetComm.postId);
      triggerPushNotification(
        {
          type: 'post_comment_like',
          recipientHandle: targetComm.author.handle,
          recipientUid: targetComm.author.uid,
          actor: publicPostAuthor,
          targetId: targetComm.postId,
          targetType: 'post',
          targetTitle: parentPost?.content || 'Social Post',
          commentSnippet: targetComm.content,
        },
        targetComm.author.handle === publicPostAuthor.handle
      );
    }

    if (auth.currentUser) {
      updateDoc(doc(db, 'post_comments', commentId), { likes: newLikes }).catch(() => {});
    }
  };

  const handleStartDebateFromPost = (post: SocialPost) => {
    setDraftReferencePost(post);
    setIsCreateModalOpen(true);
  };

  const handleOpenOriginalPost = (postId: string) => {
    setSelectedDebate(null);
    setActiveSection('posts');
    setSelectedPostId(postId);
  };

  const handleLaunchDebateFromAiSearch = (synthesis: AiSearchSynthesis) => {
    const debateId = 'debate_' + Date.now().toString(36);
    const untraceableAuthor = stripTraceableFieldsForDebate(currentAuthor);
    const newDebate: Debate = {
      id: debateId,
      title: synthesis.framedQuestion,
      tags: synthesis.suggestedTags.length > 0 ? synthesis.suggestedTags : ['SOCIETY', 'INDIA'],
      author: untraceableAuthor,
      forVotes: 1,
      againstVotes: 1,
      views: 1,
      likes: 1,
      createdAt: new Date().toISOString(),
    };

    const seedArgs: Argument[] = [];
    if (synthesis.forPoints[0]) {
      seedArgs.push({
        id: `arg_${Date.now().toString(36)}_f1`,
        debateId,
        side: 'for',
        author: {
          name: 'u/chai_pe_charcha_18',
          handle: '@chai_pe_charcha_18',
          avatarColor: '#0284c7',
          initials: 'CP',
        },
        content: synthesis.forPoints[0],
        likes: 2,
        createdAt: new Date().toISOString(),
      });
    }
    if (synthesis.againstPoints[0]) {
      seedArgs.push({
        id: `arg_${Date.now().toString(36)}_a1`,
        debateId,
        side: 'against',
        author: {
          name: 'u/samosa_scholar_42',
          handle: '@samosa_scholar_42',
          avatarColor: '#e11d48',
          initials: 'SS',
        },
        content: synthesis.againstPoints[0],
        likes: 2,
        createdAt: new Date().toISOString(),
      });
    }

    setDebates((prev) => [newDebate, ...prev]);
    if (seedArgs.length > 0) {
      setArgumentsList((prev) => [...prev, ...seedArgs]);
    }
    setSearchQuery('');
    setSelectedDebate(newDebate);

    if (auth.currentUser) {
      setDoc(doc(db, 'debates', newDebate.id), sanitizeForFirestore(newDebate)).catch(() => {});
      seedArgs.forEach((arg) => {
        setDoc(doc(db, 'arguments', arg.id), sanitizeForFirestore(arg)).catch(() => {});
      });
    }
  };

  // Edit debate post
  const handleEditDebate = async (
    debateId: string,
    data: { title: string; tags: string[]; imageCaption?: string }
  ) => {
    setDebates((prev) =>
      prev.map((d) => (d.id === debateId ? { ...d, ...data } : d))
    );
    setSelectedDebate((prev) => (prev && prev.id === debateId ? { ...prev, ...data } : prev));

    if (auth.currentUser) {
      await updateDoc(doc(db, 'debates', debateId), sanitizeForFirestore(data));
    }
  };

  // Delete debate post
  const handleDeleteDebate = async (debateId: string) => {
    setDebates((prev) => prev.filter((d) => d.id !== debateId));
    setArgumentsList((prev) => prev.filter((a) => a.debateId !== debateId));
    if (selectedDebate?.id === debateId) {
      setSelectedDebate(null);
    }

    if (auth.currentUser) {
      await deleteDoc(doc(db, 'debates', debateId));
    }
  };

  // Edit argument comment
  const handleEditArgument = async (argumentId: string, newContent: string) => {
    setArgumentsList((prev) =>
      prev.map((a) => (a.id === argumentId ? { ...a, content: newContent } : a))
    );

    if (auth.currentUser) {
      await updateDoc(doc(db, 'arguments', argumentId), { content: newContent });
    }
  };

  // Delete argument comment
  const handleDeleteArgument = async (argumentId: string) => {
    setArgumentsList((prev) => prev.filter((a) => a.id !== argumentId));

    if (auth.currentUser) {
      await deleteDoc(doc(db, 'arguments', argumentId)).catch(() => {});
    }
  };

  // Delete social post
  const handleDeleteSocialPost = async (postId: string) => {
    setSocialPosts((prev) => prev.filter((p) => p.id !== postId));
    setPostComments((prev) => prev.filter((c) => c.postId !== postId));
    if (selectedPostId === postId) {
      setSelectedPostId(null);
    }
    if (auth.currentUser) {
      await deleteDoc(doc(db, 'social_posts', postId)).catch(() => {});
    }
  };

  // Delete social post comment
  const handleDeletePostComment = async (commentId: string) => {
    const targetComm = postComments.find((c) => c.id === commentId);
    setPostComments((prev) => prev.filter((c) => c.id !== commentId));
    if (targetComm) {
      setSocialPosts((prev) =>
        prev.map((p) =>
          p.id === targetComm.postId
            ? { ...p, commentsCount: Math.max(0, (p.commentsCount || 1) - 1) }
            : p
        )
      );
    }
    if (auth.currentUser) {
      await deleteDoc(doc(db, 'post_comments', commentId)).catch(() => {});
    }
  };

  const handleUpdateArgumentAuthenticity = (argumentId: string, result: AuthenticityResult) => {
    setArgumentsList((prev) =>
      prev.map((arg) => (arg.id === argumentId ? { ...arg, authenticityCheck: result } : arg))
    );

    if (auth.currentUser) {
      updateDoc(doc(db, 'arguments', argumentId), { authenticityCheck: result }).catch(() => {});
    }
  };

  const handleUpdateDebateSummary = (summary: DebateSummary) => {
    if (!selectedDebate) return;
    setSelectedDebate((prev) => (prev ? { ...prev, aiSummary: summary } : null));
    setDebates((prev) =>
      prev.map((d) => (d.id === selectedDebate.id ? { ...d, aiSummary: summary } : d))
    );

    if (auth.currentUser) {
      updateDoc(doc(db, 'debates', selectedDebate.id), { aiSummary: summary }).catch(() => {});
    }
  };

  const handleUpdateAuthor = (updated: Author) => {
    const cleanDebatePersona = stripTraceableFieldsForDebate(updated);
    setCurrentAuthor(cleanDebatePersona);
    saveCurrentAuthor(cleanDebatePersona);
  };

  const handleUpdatePublicPostAuthor = (updated: Author) => {
    setPublicPostAuthor(updated);
    savePublicPostAuthor(updated);
  };

  // --- 100% Untraceable Anonymous Moderation Reporting ---
  const handleOpenReportDebate = (debate: Debate) => {
    setReportTarget({
      targetType: 'debate',
      targetId: debate.id,
      debateId: debate.id,
      targetPreview: debate.title,
      targetAuthorHandle: debate.author.name || debate.author.handle,
    });
  };

  const handleOpenReportArgument = (arg: Argument) => {
    setReportTarget({
      targetType: 'argument',
      targetId: arg.id,
      debateId: arg.debateId,
      targetPreview: arg.content,
      targetAuthorHandle: arg.author.name || arg.author.handle,
    });
  };

  const handleOpenReportPost = (post: SocialPost) => {
    setReportTarget({
      targetType: 'post',
      targetId: post.id,
      debateId: post.id,
      targetPreview: post.content,
      targetAuthorHandle: post.author.name || post.author.handle,
    });
  };

  const handleOpenReportPostComment = (comm: PostComment) => {
    setReportTarget({
      targetType: 'post_comment',
      targetId: comm.id,
      debateId: comm.postId,
      targetPreview: comm.content,
      targetAuthorHandle: comm.author.name || comm.author.handle,
    });
  };

  const handleSubmitAnonymousReport = (rawReport: AnonymousModerationReport) => {
    // Strictly whitelist ONLY non-identifying report fields so the report can NEVER link back to user identity
    const untraceableReport: AnonymousModerationReport = {
      id: rawReport.id,
      targetType: rawReport.targetType,
      targetId: rawReport.targetId,
      debateId: rawReport.debateId,
      targetPreview: rawReport.targetPreview,
      reason: rawReport.reason,
      ...(rawReport.details ? { details: rawReport.details } : {}),
      status: 'pending',
      createdAt: rawReport.createdAt,
    };

    setReportedItems((prev) => {
      const next = { ...prev, [untraceableReport.targetId]: true };
      saveStoredReportedItems(next);
      return next;
    });

    setModerationReports((prev) => {
      const updated = [untraceableReport, ...prev.filter((r) => r.id !== untraceableReport.id)];
      saveStoredAnonymousReports(updated);
      return updated;
    });

    if (auth.currentUser) {
      setDoc(
        doc(db, 'moderation_reports', untraceableReport.id),
        sanitizeForFirestore(untraceableReport)
      ).catch(() => {});
    }
  };

  const handleDismissModerationReport = (reportId: string) => {
    setModerationReports((prev) => {
      const updated = prev.map((r) =>
        r.id === reportId ? { ...r, status: 'dismissed' as const } : r
      );
      saveStoredAnonymousReports(updated);
      return updated;
    });
    if (auth.currentUser) {
      updateDoc(doc(db, 'moderation_reports', reportId), { status: 'dismissed' }).catch(() => {});
    }
  };

  const handleDeleteReportedTarget = async (report: AnonymousModerationReport) => {
    if (report.targetType === 'debate') {
      await handleDeleteDebate(report.targetId);
    } else if (report.targetType === 'argument') {
      await handleDeleteArgument(report.targetId);
    } else if (report.targetType === 'post') {
      setSocialPosts((prev) => prev.filter((p) => p.id !== report.targetId));
      setPostComments((prev) => prev.filter((c) => c.postId !== report.targetId));
      if (selectedPostId === report.targetId) {
        setSelectedPostId(null);
      }
      if (auth.currentUser) {
        deleteDoc(doc(db, 'social_posts', report.targetId)).catch(() => {});
      }
    } else if (report.targetType === 'post_comment') {
      const targetComm = postComments.find((c) => c.id === report.targetId);
      setPostComments((prev) => prev.filter((c) => c.id !== report.targetId));
      if (targetComm) {
        setSocialPosts((prev) =>
          prev.map((p) =>
            p.id === targetComm.postId
              ? { ...p, commentsCount: Math.max(0, (p.commentsCount || 1) - 1) }
              : p
          )
        );
      }
      if (auth.currentUser) {
        deleteDoc(doc(db, 'post_comments', report.targetId)).catch(() => {});
      }
    }

    setModerationReports((prev) => {
      const updated = prev.map((r) =>
        r.id === report.id || r.targetId === report.targetId
          ? { ...r, status: 'resolved' as const }
          : r
      );
      saveStoredAnonymousReports(updated);
      return updated;
    });

    if (auth.currentUser) {
      updateDoc(doc(db, 'moderation_reports', report.id), { status: 'resolved' }).catch(() => {});
    }
  };

  // =========================================================================
  // GEMINI AI PERIODIC CONTENT MODERATION SERVICE
  // Periodically reviews new debates and arguments and flags potential
  // guideline violations for manual admin review in /moderation.
  // =========================================================================
  const AI_MODERATED_IDS_STORAGE_KEY = 'evaad_ai_moderated_ids_v1';
  const [aiScannedIds, setAiScannedIds] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem(AI_MODERATED_IDS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch {
      // ignore storage errors
    }
    return {};
  });
  const [isAiModerationScanning, setIsAiModerationScanning] = useState(false);
  const [lastAiModerationScanAt, setLastAiModerationScanAt] = useState<string | null>(null);
  const aiModerationInFlightRef = React.useRef(false);

  const runAiContentModerationPass = React.useCallback(
    async (forceRescanRecent = false) => {
      if (aiModerationInFlightRef.current) return;

      // Gather debates and arguments that have not been reviewed yet
      const candidateItems: Array<{
        targetType: 'debate' | 'argument';
        targetId: string;
        debateId: string;
        content: string;
      }> = [];

      for (const d of debates) {
        if (forceRescanRecent || !aiScannedIds[d.id]) {
          candidateItems.push({
            targetType: 'debate',
            targetId: d.id,
            debateId: d.id,
            content: d.title,
          });
        }
        if (candidateItems.length >= 8) break;
      }

      if (candidateItems.length < 8) {
        for (const a of argumentsList) {
          if (forceRescanRecent || !aiScannedIds[a.id]) {
            candidateItems.push({
              targetType: 'argument',
              targetId: a.id,
              debateId: a.debateId,
              content: a.content,
            });
          }
          if (candidateItems.length >= 8) break;
        }
      }

      if (candidateItems.length === 0) {
        setLastAiModerationScanAt(new Date().toISOString());
        return;
      }

      aiModerationInFlightRef.current = true;
      setIsAiModerationScanning(true);

      try {
        const response = await fetch('/api/moderate-content', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ items: candidateItems }),
        });

        if (!response.ok) {
          return;
        }

        const data = await response.json();
        const results: Array<{
          targetId: string;
          targetType: 'debate' | 'argument';
          debateId: string;
          flagged: boolean;
          reason: AnonymousModerationReport['reason'];
          severity: 'low' | 'medium' | 'high';
          explanation: string;
        }> = Array.isArray(data?.results) ? data.results : [];

        // Mark candidate items as reviewed
        setAiScannedIds((prev) => {
          const next = { ...prev };
          for (const item of candidateItems) {
            next[item.targetId] = true;
          }
          try {
            localStorage.setItem(AI_MODERATED_IDS_STORAGE_KEY, JSON.stringify(next));
          } catch {
            // ignore storage errors
          }
          return next;
        });

        setLastAiModerationScanAt(data?.reviewedAt || new Date().toISOString());

        const flaggedResults = results.filter((r) => r.flagged);
        if (flaggedResults.length > 0) {
          const nowIso = new Date().toISOString();
          const newReports: AnonymousModerationReport[] = [];

          for (const flaggedItem of flaggedResults) {
            const sourceItem = candidateItems.find((c) => c.targetId === flaggedItem.targetId);
            if (!sourceItem) continue;

            const safeId = `mod_ai_${flaggedItem.targetId.replace(/[^a-zA-Z0-9_-]/g, '_')}`.slice(0, 120);
            const previewText = sourceItem.content.trim().slice(0, 600);
            if (!previewText) continue;

            const detailNotes = `[AI Moderation · ${String(flaggedItem.severity || 'medium').toUpperCase()}] ${
              flaggedItem.explanation || 'Flagged by periodic Gemini safety review for manual admin inspection.'
            }`.slice(0, 950);

            newReports.push({
              id: safeId,
              targetType: flaggedItem.targetType,
              targetId: flaggedItem.targetId,
              debateId: flaggedItem.debateId,
              targetPreview: previewText,
              reason: flaggedItem.reason || 'other',
              details: detailNotes,
              status: 'pending',
              createdAt: nowIso,
            });
          }

          if (newReports.length > 0) {
            setReportedItems((prev) => {
              const next = { ...prev };
              for (const rep of newReports) {
                next[rep.targetId] = true;
              }
              saveStoredReportedItems(next);
              return next;
            });

            setModerationReports((prev) => {
              const existingIds = new Set(prev.map((r) => r.id));
              const dedupedNew = newReports.filter((r) => !existingIds.has(r.id));
              if (dedupedNew.length === 0) return prev;
              const updated = [...dedupedNew, ...prev];
              saveStoredAnonymousReports(updated);
              return updated;
            });

            if (auth.currentUser) {
              for (const rep of newReports) {
                setDoc(
                  doc(db, 'moderation_reports', rep.id),
                  sanitizeForFirestore(rep)
                ).catch(() => {});
              }
            }
          }
        }
      } catch {
        // Fail silently in background periodic moderation
      } finally {
        aiModerationInFlightRef.current = false;
        setIsAiModerationScanning(false);
      }
    },
    [debates, argumentsList, aiScannedIds]
  );

  // Trigger periodic Gemini content moderation review every 45s and shortly after new debates/arguments arrive
  useEffect(() => {
    const initialTimer = window.setTimeout(() => {
      runAiContentModerationPass(false);
    }, 3500);

    const intervalId = window.setInterval(() => {
      runAiContentModerationPass(false);
    }, 45000);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(intervalId);
    };
  }, [runAiContentModerationPass]);

  const aiModerationStatus = React.useMemo(() => {
    const totalCount = debates.length + argumentsList.length;
    let scannedCount = 0;
    for (const d of debates) {
      if (aiScannedIds[d.id]) scannedCount++;
    }
    for (const a of argumentsList) {
      if (aiScannedIds[a.id]) scannedCount++;
    }
    const aiFlaggedCount = moderationReports.filter(
      (r) => r.id.startsWith('mod_ai_') || Boolean(r.details?.startsWith('[AI Moderation'))
    ).length;

    return {
      isScanning: isAiModerationScanning,
      lastScannedAt: lastAiModerationScanAt,
      scannedCount,
      totalCount,
      aiFlaggedCount,
    };
  }, [debates, argumentsList, aiScannedIds, moderationReports, isAiModerationScanning, lastAiModerationScanAt]);

  const availableTags = React.useMemo(() => {
    const tagSet = new Set<string>(['INDIA', 'POLITICS', 'TECH', 'SOCIETY', 'EDUCATION', 'WORK', 'SPORTS', 'CULTURE']);
    debates.forEach((d) => {
      d.tags?.forEach((tag) => tagSet.add(tag.toUpperCase()));
    });
    return ['ALL', ...Array.from(tagSet)];
  }, [debates]);

  const filteredDebates = React.useMemo(() => {
    return debates.filter((d) => {
      if (selectedTag !== 'ALL') {
        const hasTag = d.tags?.some((t) => t.toUpperCase() === selectedTag);
        if (!hasTag) return false;
      }
      const query = searchQuery.toLowerCase().trim();
      if (!query) return true;
      const translatedTitle = getTranslatedEntry(d.title)?.translatedText?.toLowerCase() || '';
      return (
        d.title.toLowerCase().includes(query) ||
        translatedTitle.includes(query) ||
        d.author.name.toLowerCase().includes(query) ||
        d.author.handle.toLowerCase().includes(query) ||
        d.tags.some((tag) => tag.toLowerCase().includes(query))
      );
    });
  }, [debates, selectedTag, searchQuery, getTranslatedEntry]);

  // Pre-index arguments by debateId to avoid O(N*M) filtering on each feed render
  const argumentsByDebateId = React.useMemo(() => {
    const map = new Map<string, Argument[]>();
    for (const arg of argumentsList) {
      const existing = map.get(arg.debateId);
      if (existing) {
        existing.push(arg);
      } else {
        map.set(arg.debateId, [arg]);
      }
    }
    return map;
  }, [argumentsList]);

  // IntersectionObserver-driven progressive batch loading for the debate feed
  const INITIAL_VISIBLE_DEBATES = 6;
  const DEBATES_BATCH_SIZE = 6;
  const [visibleDebateCount, setVisibleDebateCount] = useState<number>(INITIAL_VISIBLE_DEBATES);
  const loadMoreDebatesSentinelRef = React.useRef<HTMLDivElement | null>(null);

  // Reset visible batch count when feed filters or search query change
  useEffect(() => {
    setVisibleDebateCount(INITIAL_VISIBLE_DEBATES);
  }, [selectedTag, searchQuery]);

  // Observe bottom sentinel to progressively mount additional debate cards as the user scrolls down
  useEffect(() => {
    if (selectedDebate || activeInfoPage || activeSection !== 'debates') return;
    if (visibleDebateCount >= filteredDebates.length) return;

    const sentinel = loadMoreDebatesSentinelRef.current;
    if (!sentinel || typeof IntersectionObserver === 'undefined') {
      setVisibleDebateCount(filteredDebates.length);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setVisibleDebateCount((prev) =>
              Math.min(filteredDebates.length, prev + DEBATES_BATCH_SIZE)
            );
            break;
          }
        }
      },
      {
        root: null,
        rootMargin: '400px 0px',
        threshold: 0.01,
      }
    );

    observer.observe(sentinel);
    return () => {
      observer.disconnect();
    };
  }, [
    selectedDebate,
    activeInfoPage,
    activeSection,
    visibleDebateCount,
    filteredDebates.length,
  ]);

  const filteredSocialPosts = socialPosts.filter((p) => {
    const query = searchQuery.toLowerCase().trim();
    if (!query) return true;
    return (
      p.content.toLowerCase().includes(query) ||
      p.author.name.toLowerCase().includes(query) ||
      p.author.handle.toLowerCase().includes(query) ||
      (p.speakerTitle && p.speakerTitle.toLowerCase().includes(query)) ||
      p.tags.some((tag) => tag.toLowerCase().includes(query))
    );
  });

  const notificationBellElement = (
    <NotificationBell
      notifications={notifications}
      pushEnabled={pushEnabled}
      notificationPreferences={notificationPreferences}
      isAdminUser={isAdminUser}
      onTogglePushEnabled={setPushEnabled}
      onSelectNotification={handleSelectNotification}
      onMarkAsRead={handleMarkNotificationRead}
      onMarkAllAsRead={handleMarkAllNotificationsRead}
      onDeleteNotification={handleDeleteNotification}
      onClearAll={handleClearAllNotifications}
      onOpenNotificationSettings={() => {
        setSettingsInitialTab('notifications');
        setIsSettingsOpen(true);
      }}
      onTriggerTestPush={handleTriggerTestPush}
      onSendCustomPush={handleSendCustomPush}
    />
  );

  if (selectedDebate) {
    const currentArguments = argumentsList.filter(
      (a) => a.debateId === selectedDebate.id
    );

    return (
      <>
        <PushNotificationToast
          notification={activePushToast}
          onClose={() => setActivePushToast(null)}
          onSelect={handleSelectNotification}
        />
        <DebateChatView
          debate={selectedDebate}
          argumentsList={currentArguments}
          currentAuthor={currentAuthor}
          userVote={userVotes[selectedDebate.id]}
          isDebateLiked={!!userDebateLikes[selectedDebate.id]}
          userArgLikes={userArgLikes}
          reportedItems={reportedItems}
          onBack={handleBackFromDebate}
          onVote={handleVote}
          onToggleDebateLike={handleToggleDebateLike}
          onToggleArgLike={handleToggleArgLike}
          onReportDebate={handleOpenReportDebate}
          onReportArgument={handleOpenReportArgument}
          onAddArgument={handleAddArgument}
          onUpdateArgumentAuthenticity={handleUpdateArgumentAuthenticity}
          onUpdateDebateSummary={handleUpdateDebateSummary}
          onEditDebate={handleEditDebate}
          onDeleteDebate={handleDeleteDebate}
          onEditArgument={handleEditArgument}
          onDeleteArgument={handleDeleteArgument}
          onOpenSettings={() => {
            setSettingsInitialTab('debate');
            setIsSettingsOpen(true);
          }}
          onOpenOriginalPost={handleOpenOriginalPost}
          headerNotificationSlot={notificationBellElement}
          adPreferences={adPreferences}
          isAdmin={isAdminUser}
        />
        <ReportModal
          isOpen={Boolean(reportTarget)}
          target={reportTarget}
          onClose={() => setReportTarget(null)}
          onSubmitReport={handleSubmitAnonymousReport}
        />
        <SettingsModal
          isOpen={isSettingsOpen}
          currentAuthor={currentAuthor}
          publicPostAuthor={publicPostAuthor}
          initialTab={settingsInitialTab}
          adPreferences={adPreferences}
          notificationPreferences={notificationPreferences}
          onUpdateNotificationPreferences={handleUpdateNotificationPreferences}
          onClearAllNotifications={handleClearAllNotifications}
          onTriggerTestPush={handleTriggerTestPush}
          onSendCustomPush={handleSendCustomPush}
          isAdminUser={isAdminUser}
          adminEmail={currentUserEmail}
          reports={moderationReports}
          aiModerationStatus={aiModerationStatus}
          systemCounts={{
            debates: debates.length,
            arguments: argumentsList.length,
            posts: socialPosts.length,
            comments: postComments.length,
          }}
          onRunAiModerationScan={() => runAiContentModerationPass(true)}
          onDismissReport={handleDismissModerationReport}
          onDeleteReportedTarget={handleDeleteReportedTarget}
          onClose={() => setIsSettingsOpen(false)}
          onUpdateAuthor={handleUpdateAuthor}
          onUpdatePublicPostAuthor={handleUpdatePublicPostAuthor}
          onTogglePersonalizedAds={handleTogglePersonalizedAds}
          onResetAdInterests={handleResetAdInterests}
          onNavigateInfoPage={handleNavigateInfoPage}
        />
        {showBackToTop && (
          <button
            type="button"
            onClick={handleScrollToTop}
            aria-label="Back to Top"
            title="Back to Top"
            className={`fixed bottom-24 right-4 sm:bottom-6 sm:right-6 z-40 inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-full text-xs font-bold border shadow-xl backdrop-blur-xl transition-all duration-200 cursor-pointer active:scale-95 ${
              isDark
                ? 'bg-[#0b1120]/90 border-sky-500/40 text-sky-300 hover:bg-sky-500 hover:text-white hover:border-sky-400 shadow-black/60'
                : 'bg-white/95 border-slate-300 text-slate-800 hover:bg-sky-600 hover:text-white hover:border-sky-600 shadow-slate-300/60'
            }`}
          >
            <ArrowUp className="w-3.5 h-3.5 stroke-[2.5]" />
            <span>Back to Top</span>
          </button>
        )}
      </>
    );
  }

  return (
    <div className={`min-h-screen flex flex-col font-sans relative overflow-x-clip ${isDark ? 'bg-black text-white' : 'bg-slate-50 text-slate-900'}`}>
      {/* Offline connectivity indicator */}
      <OfflineIndicator />

      {/* Live Push Notification Toast Banner */}
      <PushNotificationToast
        notification={activePushToast}
        onClose={() => setActivePushToast(null)}
        onSelect={handleSelectNotification}
      />

      {/* Persistent & Sticky Top Navigation Header (Clean icon-only utility row) */}
      <header
        className={`sticky top-0 z-30 backdrop-blur-xl border-b transition-colors ${
          !activeInfoPage && activeSection === 'profile' ? 'hidden sm:block' : 'block'
        } ${
          isDark
            ? 'border-[#141928] bg-black/85 shadow-lg shadow-black/30'
            : 'border-slate-200/90 bg-white/85 shadow-xs'
        }`}
      >
        <div className="max-w-7xl mx-auto px-3 sm:px-5 py-2 sm:py-2.5 flex items-center justify-between gap-2 sm:gap-4">
          {/* Brand Logo */}
          <div
            onClick={() => {
              handleNavigateSection('debates');
            }}
            className="flex items-center gap-2 shrink-0 cursor-pointer"
          >
            <EvaadLogo size={24} textSize="text-base sm:text-lg" />
          </div>

          {/* Search Bar at Top (Mobile & Desktop) */}
          <div className="relative flex-1 max-w-xs sm:max-w-sm md:max-w-md lg:max-w-lg mx-1 sm:mx-2">
            <Search className={`w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none transition-colors ${isDark ? 'text-slate-500' : 'text-slate-400'}`} />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => {
                const val = e.target.value;
                setSearchQuery(val);
                if (val.trim().length >= 1) {
                  if (activeInfoPage) setActiveInfoPage(null);
                  if (activeSection === 'trending' || activeSection === 'profile') {
                    setActiveSection('debates');
                  }
                }
              }}
              placeholder={
                activeSection === 'posts'
                  ? 'Search posts, statements, tags...'
                  : 'Search or ask AI any topic...'
              }
              className={`w-full rounded-full pl-8 pr-7 py-1.5 sm:py-2 text-xs sm:text-sm transition-all focus:outline-none border ${
                isDark
                  ? 'bg-[#060810] border-[#1a2236] text-white placeholder-slate-500 focus:border-sky-500/70 focus:ring-1 focus:ring-sky-500/30'
                  : 'bg-slate-100/90 border-slate-200 text-slate-900 placeholder-slate-400 focus:border-sky-500 focus:bg-white focus:ring-1 focus:ring-sky-500/30'
              }`}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded-full text-slate-400 hover:text-white cursor-pointer"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Right Utility Controls — Clean Icon-Only Buttons */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* 1. Download App Icon Button */}
            <PWAInstallButton />

            {/* 2. Admin Control Panel Icon Button (Shown ONLY when logged in with admin account) */}
            {isAdminUser && (
              <button
                type="button"
                onClick={() => handleNavigateInfoPage('moderation')}
                title="Admin Control Panel & Moderation"
                aria-label="Admin Control Panel"
                className={`flex items-center justify-center w-8 h-8 sm:w-8.5 sm:h-8.5 rounded-full transition-all cursor-pointer shrink-0 border ${
                  activeInfoPage === 'moderation'
                    ? 'bg-emerald-500 text-white border-emerald-500 shadow-xs'
                    : isDark
                    ? 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border-emerald-500/35'
                    : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-200'
                }`}
              >
                <Shield className="w-4 h-4 shrink-0" />
              </button>
            )}

            {/* 3. Language Selector Dropdown */}
            <LanguageSelectorButton />

            {/* 4. Notification Bell Icon & Manager */}
            {notificationBellElement}

            {/* 5. Settings Icon Button */}
            <button
              type="button"
              onClick={() => {
                setSettingsInitialTab(activeSection === 'posts' ? 'post' : 'debate');
                setIsSettingsOpen(true);
              }}
              title={t('settings')}
              aria-label={t('settings')}
              className={`flex items-center justify-center w-8 h-8 sm:w-8.5 sm:h-8.5 rounded-full border transition-all cursor-pointer shrink-0 active:scale-95 ${
                isDark
                  ? 'bg-white/[0.04] border-white/[0.08] hover:bg-white/[0.09] text-slate-300 hover:text-white'
                  : 'bg-slate-100 border-slate-200 hover:bg-slate-200 text-slate-700 hover:text-slate-900'
              }`}
            >
              <SettingsIcon className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Container with PC-Only Collapsible Hover Left Vertical Navigation Lane */}
      <main
        className={`max-w-7xl w-full mx-auto px-0 sm:px-4 md:px-6 ${
          !activeInfoPage && activeSection === 'profile' ? 'pt-0 sm:pt-5' : 'pt-3 sm:pt-5'
        } pb-24 lg:pb-8 flex-1 flex flex-col relative z-10`}
      >
        <div className="flex flex-col lg:flex-row items-start gap-5 lg:gap-6">
          {/* ===================================================================
              LEFT STICKY VERTICAL NAVIGATION LANE (PC View Only: hidden lg:flex)
              Compact icon rail (w-14) by default; expands on mouse hover (w-56)
             =================================================================== */}
          <aside
            aria-label="Primary Vertical Navigation"
            onMouseEnter={() => setIsSidebarHovered(true)}
            onMouseLeave={() => setIsSidebarHovered(false)}
            className={`hidden lg:flex flex-col shrink-0 sticky top-16 self-start z-30 p-2 rounded-2xl border transition-all duration-200 ease-out overflow-hidden ${
              isSidebarHovered ? 'w-56 shadow-2xl' : 'w-14'
            } ${
              isDark
                ? isSidebarHovered
                  ? 'bg-[#070a12]/95 border-[#1a2236] shadow-black/80 backdrop-blur-xl'
                  : 'bg-[#070a12]/60 border-[#141928]/80'
                : isSidebarHovered
                ? 'bg-white/95 border-slate-200 shadow-slate-300/60 backdrop-blur-xl'
                : 'bg-white/70 border-slate-200/70'
            }`}
          >
            <nav className="flex flex-col gap-1.5">
              {/* 1. Debates */}
              <button
                type="button"
                onClick={() => handleNavigateSection('debates')}
                title={t('debates')}
                className={`w-full flex items-center ${
                  isSidebarHovered ? 'justify-start gap-3 px-3.5' : 'justify-center px-0'
                } py-2.5 rounded-xl text-sm font-bold tracking-tight transition-all duration-200 cursor-pointer text-left whitespace-nowrap ${
                  !activeInfoPage && activeSection === 'debates'
                    ? isDark
                      ? 'bg-white text-black shadow-xs'
                      : 'bg-slate-900 text-white shadow-xs'
                    : isDark
                    ? 'text-slate-300 hover:bg-white/[0.08] hover:text-white'
                    : 'text-slate-700 hover:bg-slate-200/70 hover:text-slate-900'
                }`}
              >
                <Scale className="w-5 h-5 shrink-0" />
                {isSidebarHovered && (
                  <span className="truncate transition-opacity duration-150">
                    {t('debates')}
                  </span>
                )}
              </button>

              {/* 2. Posts */}
              <button
                type="button"
                onClick={() => handleNavigateSection('posts')}
                title="Posts"
                className={`w-full flex items-center ${
                  isSidebarHovered ? 'justify-start gap-3 px-3.5' : 'justify-center px-0'
                } py-2.5 rounded-xl text-sm font-bold tracking-tight transition-all duration-200 cursor-pointer text-left whitespace-nowrap ${
                  !activeInfoPage && activeSection === 'posts'
                    ? isDark
                      ? 'bg-sky-500 text-white shadow-xs'
                      : 'bg-sky-600 text-white shadow-xs'
                    : isDark
                    ? 'text-slate-300 hover:bg-white/[0.08] hover:text-white'
                    : 'text-slate-700 hover:bg-slate-200/70 hover:text-slate-900'
                }`}
              >
                <MessageSquareText className="w-5 h-5 shrink-0" />
                {isSidebarHovered && (
                  <span className="truncate transition-opacity duration-150">
                    Posts
                  </span>
                )}
              </button>

              {/* 3. Search / Explore */}
              <button
                type="button"
                title="Search"
                onClick={() => {
                  if (activeInfoPage) setActiveInfoPage(null);
                  if (activeSection !== 'debates' && activeSection !== 'posts') {
                    setActiveSection('debates');
                  }
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                  setTimeout(() => {
                    searchInputRef.current?.focus();
                  }, 50);
                }}
                className={`w-full flex items-center ${
                  isSidebarHovered ? 'justify-start gap-3 px-3.5' : 'justify-center px-0'
                } py-2.5 rounded-xl text-sm font-bold tracking-tight transition-all duration-200 cursor-pointer text-left whitespace-nowrap ${
                  searchQuery.trim().length > 0
                    ? 'bg-sky-500/20 text-sky-400 border border-sky-500/40'
                    : isDark
                    ? 'text-slate-300 hover:bg-white/[0.08] hover:text-white'
                    : 'text-slate-700 hover:bg-slate-200/70 hover:text-slate-900'
                }`}
              >
                <Search className="w-5 h-5 shrink-0" />
                {isSidebarHovered && (
                  <span className="truncate transition-opacity duration-150">
                    Search
                  </span>
                )}
              </button>

              {/* 4. Trending Now */}
              <button
                type="button"
                title="Trending"
                onClick={() => handleNavigateSection('trending')}
                className={`w-full flex items-center ${
                  isSidebarHovered ? 'justify-start gap-3 px-3.5' : 'justify-center px-0'
                } py-2.5 rounded-xl text-sm font-bold tracking-tight transition-all duration-200 cursor-pointer text-left whitespace-nowrap ${
                  !activeInfoPage && activeSection === 'trending'
                    ? 'bg-gradient-to-r from-amber-500 to-rose-500 text-white shadow-sm'
                    : isDark
                    ? 'text-slate-300 hover:bg-white/[0.08] hover:text-white'
                    : 'text-slate-700 hover:bg-slate-200/70 hover:text-slate-900'
                }`}
              >
                <Flame
                  className={`w-5 h-5 shrink-0 ${
                    !activeInfoPage && activeSection === 'trending'
                      ? 'fill-white text-white'
                      : 'fill-amber-500 text-amber-500'
                  }`}
                />
                {isSidebarHovered && (
                  <span className="truncate transition-opacity duration-150">
                    Trending
                  </span>
                )}
              </button>

              {/* 5. Profile */}
              <button
                type="button"
                title="Profile"
                onClick={() => handleOpenProfile(activeSection === 'posts' ? 'post' : 'debate')}
                className={`w-full flex items-center ${
                  isSidebarHovered ? 'justify-start gap-3 px-3.5' : 'justify-center px-0'
                } py-2.5 rounded-xl text-sm font-bold tracking-tight transition-all duration-200 cursor-pointer text-left whitespace-nowrap ${
                  !activeInfoPage && activeSection === 'profile'
                    ? isDark
                      ? 'bg-white/15 text-white'
                      : 'bg-slate-900 text-white'
                    : isDark
                    ? 'text-slate-300 hover:bg-white/[0.08] hover:text-white'
                    : 'text-slate-700 hover:bg-slate-200/70 hover:text-slate-900'
                }`}
              >
                <User className="w-5 h-5 shrink-0" />
                {isSidebarHovered && (
                  <span className="truncate transition-opacity duration-150">
                    Profile
                  </span>
                )}
              </button>

              {/* 6. Admin (Strictly visible ONLY when logged in as admin) */}
              {isAdminUser && (
                <button
                  type="button"
                  title="Admin Panel"
                  onClick={() => handleNavigateInfoPage('moderation')}
                  className={`w-full flex items-center ${
                    isSidebarHovered ? 'justify-start gap-3 px-3.5' : 'justify-center px-0'
                  } py-2.5 rounded-xl text-sm font-bold tracking-tight transition-all duration-200 cursor-pointer text-left whitespace-nowrap ${
                    activeInfoPage === 'moderation'
                      ? 'bg-emerald-500 text-white shadow-xs'
                      : isDark
                      ? 'text-emerald-400 hover:bg-emerald-500/15'
                      : 'text-emerald-700 hover:bg-emerald-50'
                  }`}
                >
                  <Shield className="w-5 h-5 shrink-0" />
                  {isSidebarHovered && (
                    <span className="truncate transition-opacity duration-150">
                      Admin Panel
                    </span>
                  )}
                </button>
              )}
            </nav>

            {/* Primary CTA Button in Left Vertical Lane (Compact icon circle by default, full pill on hover) */}
            <div className="mt-2 flex">
              <button
                type="button"
                title={t('newDebate')}
                onClick={() => {
                  setDraftReferencePost(null);
                  setIsCreateModalOpen(true);
                }}
                className={`w-full py-2.5 ${
                  isSidebarHovered ? 'px-4 justify-center gap-2' : 'px-0 justify-center'
                } rounded-xl bg-sky-500 hover:bg-sky-400 text-white font-bold text-sm tracking-tight transition-all duration-200 cursor-pointer shadow-md flex items-center active:scale-95 whitespace-nowrap overflow-hidden`}
              >
                <Plus className="w-5 h-5 stroke-[2.5] shrink-0" />
                {isSidebarHovered && (
                  <span className="truncate transition-opacity duration-150">
                    {t('newDebate')}
                  </span>
                )}
              </button>
            </div>

            {/* Subtle Muted Policy & Info Links Tucked at Bottom (Shown only when hovering sidebar) */}
            {isSidebarHovered && (
              <div
                className={`pt-3 mt-3 border-t text-[11px] leading-relaxed overflow-hidden transition-all duration-200 ${
                  isDark ? 'border-[#141928] text-slate-500' : 'border-slate-200 text-slate-500'
                }`}
              >
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  {(
                    [
                      { id: 'about' as InfoPageRoute, label: 'About' },
                      { id: 'guidelines' as InfoPageRoute, label: 'Guidelines' },
                      { id: 'privacy' as InfoPageRoute, label: 'Privacy' },
                      { id: 'contact' as InfoPageRoute, label: 'Contact' },
                      { id: 'moderation' as InfoPageRoute, label: 'Safety' },
                    ] as const
                  ).map((item) => (
                    <a
                      key={item.id}
                      href={`/${item.id}`}
                      onClick={(e) => {
                        e.preventDefault();
                        handleNavigateInfoPage(item.id);
                      }}
                      className={`transition-colors hover:underline ${
                        activeInfoPage === item.id
                          ? 'text-sky-400 font-semibold'
                          : isDark
                          ? 'hover:text-slate-300'
                          : 'hover:text-slate-800'
                      }`}
                    >
                      {item.label}
                    </a>
                  ))}
                </div>
                <div className="mt-1 text-[10px] opacity-60 font-mono whitespace-nowrap">
                  © {new Date().getFullYear()} evaad
                </div>
              </div>
            )}
          </aside>

          {/* ===================================================================
              MAIN CONTENT AREA (Center Feed + Right Trending Sidebar)
             =================================================================== */}
          <div className="flex-1 min-w-0 w-full">
            {activeInfoPage ? (
              <InfoPagesView
                activePage={activeInfoPage}
                onNavigatePage={handleNavigateInfoPage}
                onBackToFeed={() => handleNavigateSection('debates')}
                onOpenAdSettings={() => handleOpenProfile('ads')}
                reports={moderationReports}
                isAdminUser={isAdminUser}
                adminEmail={currentUserEmail}
                debates={debates}
                argumentsList={argumentsList}
                socialPosts={socialPosts}
                postComments={postComments}
                aiModerationStatus={aiModerationStatus}
                onRunAiModerationScan={() => runAiContentModerationPass(true)}
                onAdminGoogleSignIn={handleAdminGoogleSignIn}
                onDismissReport={handleDismissModerationReport}
                onDeleteReportedTarget={handleDeleteReportedTarget}
                onDeleteDebate={handleDeleteDebate}
                onDeleteArgument={handleDeleteArgument}
                onDeleteSocialPost={handleDeleteSocialPost}
                onDeletePostComment={handleDeletePostComment}
                onSelectDebate={(d) => handleSelectDebate(d)}
              />
            ) : activeSection === 'profile' ? (
              <ProfileView
                currentAuthor={currentAuthor}
                publicPostAuthor={publicPostAuthor}
                initialTab={activeProfileTab}
                adPreferences={adPreferences}
                onBackToFeed={handleBackFromProfile}
                onUpdateAuthor={handleUpdateAuthor}
                onUpdatePublicPostAuthor={handleUpdatePublicPostAuthor}
                onTogglePersonalizedAds={handleTogglePersonalizedAds}
                onResetAdInterests={handleResetAdInterests}
                onNavigateInfoPage={handleNavigateInfoPage}
              />
            ) : activeSection === 'trending' ? (
              <TrendingPulseSection
                variant="page"
                debates={debates}
                adPreferences={adPreferences}
                onOpenTrendingPage={() => handleNavigateSection('trending')}
                onBackToDebates={() => handleNavigateSection('debates')}
                onSelectDebate={handleSelectDebate}
                onLaunchTrendDebate={handleLaunchDebateFromAiSearch}
                onOpenAdSettings={() => handleOpenProfile('ads')}
              />
            ) : (
              /* ===================================================================
                 MAIN FEED (DEBATES or POSTS) + RIGHT TRENDING NOW SIDEBAR (Desktop lg+)
                 =================================================================== */
              <div className="flex flex-col lg:flex-row items-start gap-6">
                {/* CENTER COLUMN: Active Main Section (Debates OR Posts) */}
                <div className="flex-1 min-w-0 w-full">
                  {activeSection === 'posts' ? (
                    <>
                      {/* Compact Horizontal Glimpse of What's Trending Now on mobile */}
                      {searchQuery.trim().length < 2 && !selectedPostId && (
                        <TrendingPulseSection
                          variant="glimpse"
                          debates={debates}
                          onOpenTrendingPage={() => handleNavigateSection('trending')}
                          onSelectDebate={handleSelectDebate}
                          onLaunchTrendDebate={handleLaunchDebateFromAiSearch}
                        />
                      )}

                      <PostsSection
                        posts={filteredSocialPosts}
                        comments={postComments}
                        debates={debates}
                        currentAuthor={publicPostAuthor}
                        userPostLikes={userPostLikes}
                        userCommentLikes={userPostCommentLikes}
                        reportedItems={reportedItems}
                        selectedPostId={selectedPostId}
                        adPreferences={adPreferences}
                        onSelectPostId={handleSelectPost}
                        onCreatePost={handleCreatePost}
                        onTogglePostLike={handleTogglePostLike}
                        onAddComment={handleAddPostComment}
                        onToggleCommentLike={handleTogglePostCommentLike}
                        onReportPost={handleOpenReportPost}
                        onReportPostComment={handleOpenReportPostComment}
                        onDeletePost={handleDeleteSocialPost}
                        onDeletePostComment={handleDeletePostComment}
                        onStartDebateFromPost={handleStartDebateFromPost}
                        onOpenDebate={handleSelectDebate}
                        onOpenProfileSettings={() => handleOpenProfile('post')}
                        onOpenAdSettings={() => handleOpenProfile('ads')}
                        isAdmin={isAdminUser}
                      />
                    </>
                  ) : (
                    <>
                      {/* Category Topic Filter Pills Bar */}
                      <div className="w-full mb-3 px-3 sm:px-0">
                        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
                          {availableTags.map((tag) => {
                            const isSelected = selectedTag === tag;
                            const label = tag === 'ALL' ? 'All' : `#${tag}`;
                            return (
                              <button
                                key={tag}
                                type="button"
                                onClick={() => {
                                  setSelectedTag(tag);
                                  if (tag !== 'ALL') {
                                    setAdPreferences((prev) => recordTagAffinity(prev, [tag], 2));
                                  }
                                }}
                                className={`px-3 py-1.5 rounded-xl text-xs font-bold tracking-tight transition-all cursor-pointer shrink-0 border select-none active:scale-95 whitespace-nowrap ${
                                  isSelected
                                    ? 'bg-sky-500 text-white border-sky-500 shadow-xs'
                                    : isDark
                                    ? 'bg-[#060810] border-[#141928] text-slate-400 hover:text-white hover:border-slate-700 hover:bg-[#0b0e17]'
                                    : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                                }`}
                              >
                                {label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* AI-Based Search Result & 180° Topic Synthesis Card */}
                      {searchQuery.trim().length >= 2 && (
                        <AiSearchCard
                          query={searchQuery}
                          matchingCount={filteredDebates.length}
                          onLaunchDebate={handleLaunchDebateFromAiSearch}
                        />
                      )}

                      {/* Compact Horizontal Glimpse of What's Trending Now (Mobile & Tablet) */}
                      {searchQuery.trim().length < 2 && (
                        <TrendingPulseSection
                          variant="glimpse"
                          debates={debates}
                          onOpenTrendingPage={() => setActiveSection('trending')}
                          onSelectDebate={handleSelectDebate}
                          onLaunchTrendDebate={handleLaunchDebateFromAiSearch}
                        />
                      )}

                      {/* Debates Feed: End-to-end timeline with separating lines + Interleaved Ad Units */}
                      {filteredDebates.length === 0 ? (
                        <div className="text-center py-12 text-slate-400 text-sm">
                          {t('noDebatesFound')}
                        </div>
                      ) : (
                        <section
                          role="feed"
                          aria-label="Debates Feed"
                          className="feed-list evaad-feed-list w-full border-t border-b sm:border sm:rounded-xl sm:overflow-hidden border-slate-200 dark:border-[#141928] bg-white dark:bg-[#05070e]"
                        >
                          {(() => {
                            const debateAdPlacements = getVariableAdPlacements(
                              filteredDebates.length,
                              `debates_${selectedTag}`
                            );
                            const visibleDebates = filteredDebates.slice(0, visibleDebateCount);
                            const emptyArgs: Argument[] = [];

                            return (
                              <>
                                {visibleDebates.map((debate, debateIdx) => {
                                  const currentArgs =
                                    argumentsByDebateId.get(debate.id) || emptyArgs;
                                  const adSlotIndex = debateAdPlacements.get(debateIdx);

                                  return (
                                    <React.Fragment key={debate.id}>
                                      <TopicCard
                                        debate={debate}
                                        argumentsList={currentArgs}
                                        eager={debateIdx < 4}
                                        isLiked={!!userDebateLikes[debate.id]}
                                        isReported={!!reportedItems[debate.id]}
                                        isTrending={false}
                                        isAdmin={isAdminUser}
                                        userVote={userVotes[debate.id]}
                                        onVote={(side) => handleVote(side, debate)}
                                        onToggleLike={handleToggleDebateLike}
                                        onReportDebate={handleOpenReportDebate}
                                        onDeleteDebate={handleDeleteDebate}
                                        onSelect={(d, targetArgId) => handleSelectDebate(d, false, targetArgId)}
                                        onSelectTag={(tag) => {
                                          const upper = tag.toUpperCase();
                                          setSelectedTag((prev) => (prev === upper ? 'ALL' : upper));
                                          setAdPreferences((prev) => recordTagAffinity(prev, [upper], 2));
                                        }}
                                        onOpenOriginalPost={handleOpenOriginalPost}
                                      />
                                      {adSlotIndex !== undefined && (
                                        <AdUnitCard
                                          slotIndex={adSlotIndex}
                                          placement="infeed-debate"
                                          adPreferences={adPreferences}
                                          contextualTags={
                                            selectedTag !== 'ALL' ? [selectedTag] : debate.tags
                                          }
                                          onOpenAdSettings={() => handleOpenProfile('ads')}
                                        />
                                      )}
                                    </React.Fragment>
                                  );
                                })}

                                {/* IntersectionObserver Sentinel for Progressive Lazy-Loading of Debate Cards */}
                                {visibleDebateCount < filteredDebates.length && (
                                  <div
                                    ref={loadMoreDebatesSentinelRef}
                                    aria-hidden="true"
                                    className="w-full py-3.5 px-4 flex items-center justify-center gap-2 text-xs font-mono text-slate-500"
                                  >
                                    <span className="w-2 h-2 rounded-full bg-sky-500/60 animate-pulse" />
                                    <span>Loading more debates...</span>
                                  </div>
                                )}
                              </>
                            );
                          })()}
                        </section>
                      )}
                    </>
                  )}
                </div>

                {/* RIGHT STICKY SUB-SECTION: X-Style "What's Trending Now" Sidebar + Desktop Display Ad (Desktop lg+) */}
                <TrendingPulseSection
                  variant="sidebar"
                  debates={debates}
                  adPreferences={adPreferences}
                  contextualTags={selectedTag !== 'ALL' ? [selectedTag] : ['INDIA', 'TECH']}
                  onOpenTrendingPage={() => handleNavigateSection('trending')}
                  onSelectDebate={handleSelectDebate}
                  onLaunchTrendDebate={handleLaunchDebateFromAiSearch}
                  onOpenAdSettings={() => handleOpenProfile('ads')}
                  onNavigateInfoPage={handleNavigateInfoPage}
                />
              </div>
            )}
          </div>
        </div>
      </main>

      {/* Site-Wide Footer Navigation (About, Community Guidelines, Privacy Policy, Contact, Moderation & Safety) */}
      <Footer
        activePage={activeInfoPage}
        onNavigateInfoPage={handleNavigateInfoPage}
        onNavigateMainFeed={handleNavigateSection}
        onOpenAdSettings={() => handleOpenProfile('ads')}
      />

      {/* MOBILE & TABLET THUMB-ZONE FIXED BOTTOM TAB BAR (< 1024px lg:hidden; PC uses left vertical hover bar) */}
      <nav
        aria-label="Mobile Primary Navigation"
        className={`lg:hidden fixed bottom-0 left-0 right-0 z-30 border-t backdrop-blur-md pb-safe transition-colors ${
          isDark
            ? 'bg-black/95 border-[#141928] text-slate-400'
            : 'bg-white/95 border-slate-200 text-slate-600 shadow-lg'
        }`}
      >
        <div className="grid grid-cols-5 items-center h-14 px-1 max-w-lg mx-auto">
          <button
            type="button"
            onClick={() => {
              handleNavigateSection('debates');
            }}
            className={`flex flex-col items-center justify-center h-full gap-0.5 cursor-pointer transition-colors ${
              !activeInfoPage && activeSection === 'debates'
                ? isDark ? 'text-white font-bold' : 'text-slate-900 font-bold'
                : ''
            }`}
          >
            <Scale className={`w-4 h-4 ${!activeInfoPage && activeSection === 'debates' ? 'text-sky-400' : ''}`} />
            <span className="text-[10px] tracking-tight whitespace-nowrap">{t('debates')}</span>
          </button>

          <button
            type="button"
            onClick={() => handleNavigateSection('posts')}
            className={`flex flex-col items-center justify-center h-full gap-0.5 cursor-pointer transition-colors ${
              !activeInfoPage && activeSection === 'posts'
                ? 'text-sky-400 font-bold'
                : ''
            }`}
          >
            <MessageSquareText className="w-4 h-4" />
            <span className="text-[10px] tracking-tight whitespace-nowrap">Posts</span>
          </button>

          {/* Center Primary CTA: Start New Debate */}
          <div className="flex items-center justify-center">
            <button
              type="button"
              onClick={() => {
                setDraftReferencePost(null);
                setIsCreateModalOpen(true);
              }}
              aria-label="Start New Debate"
              className="w-10 h-10 rounded-2xl bg-sky-500 hover:bg-sky-400 text-white flex items-center justify-center shadow-md active:scale-95 transition-transform cursor-pointer"
            >
              <Plus className="w-5 h-5 stroke-[2.5]" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => handleNavigateSection('trending')}
            className={`flex flex-col items-center justify-center h-full gap-0.5 cursor-pointer transition-colors ${
              !activeInfoPage && activeSection === 'trending'
                ? 'text-amber-400 font-bold'
                : ''
            }`}
          >
            <Flame className={`w-4 h-4 ${!activeInfoPage && activeSection === 'trending' ? 'fill-amber-400 text-amber-400' : ''}`} />
            <span className="text-[10px] tracking-tight whitespace-nowrap">Trending</span>
          </button>

          <button
            type="button"
            onClick={() => {
              handleOpenProfile(activeSection === 'posts' ? 'post' : 'debate');
            }}
            className={`flex flex-col items-center justify-center h-full gap-0.5 cursor-pointer transition-colors ${
              !activeInfoPage && activeSection === 'profile'
                ? isDark
                  ? 'text-sky-400 font-bold'
                  : 'text-sky-600 font-bold'
                : ''
            }`}
          >
            <User className={`w-4 h-4 ${!activeInfoPage && activeSection === 'profile' ? 'text-sky-400' : ''}`} />
            <span className="text-[10px] tracking-tight whitespace-nowrap">Profile</span>
          </button>
        </div>
      </nav>

      {/* Anonymous Moderation Report Modal */}
      <ReportModal
        isOpen={Boolean(reportTarget)}
        target={reportTarget}
        onClose={() => setReportTarget(null)}
        onSubmitReport={handleSubmitAnonymousReport}
      />

      {/* Create Debate Modal */}
      <CreateDebateModal
        isOpen={isCreateModalOpen}
        currentAuthor={currentAuthor}
        initialReferencePost={draftReferencePost}
        availablePosts={socialPosts}
        onClose={() => {
          setIsCreateModalOpen(false);
          setDraftReferencePost(null);
        }}
        onCreateDebate={handleCreateDebate}
      />

      {/* Floating 'Back to Top' Button (Appears when scrolling past initial screen) */}
      {showBackToTop && (
        <button
          type="button"
          onClick={handleScrollToTop}
          aria-label="Back to Top"
          title="Back to Top"
          className={`fixed bottom-20 right-4 lg:bottom-6 lg:right-6 z-40 inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-full text-xs font-bold border shadow-xl backdrop-blur-xl transition-all duration-200 cursor-pointer active:scale-95 ${
            isDark
              ? 'bg-[#0b1120]/90 border-sky-500/40 text-sky-300 hover:bg-sky-500 hover:text-white hover:border-sky-400 shadow-black/60'
              : 'bg-white/95 border-slate-300 text-slate-800 hover:bg-sky-600 hover:text-white hover:border-sky-600 shadow-slate-300/60'
          }`}
        >
          <ArrowUp className="w-3.5 h-3.5 stroke-[2.5]" />
          <span>Back to Top</span>
        </button>
      )}

      {/* Settings Modal */}
      <SettingsModal
        isOpen={isSettingsOpen}
        currentAuthor={currentAuthor}
        publicPostAuthor={publicPostAuthor}
        initialTab={settingsInitialTab}
        adPreferences={adPreferences}
        notificationPreferences={notificationPreferences}
        onUpdateNotificationPreferences={handleUpdateNotificationPreferences}
        onClearAllNotifications={handleClearAllNotifications}
        onTriggerTestPush={handleTriggerTestPush}
        onSendCustomPush={handleSendCustomPush}
        isAdminUser={isAdminUser}
        adminEmail={currentUserEmail}
        reports={moderationReports}
        aiModerationStatus={aiModerationStatus}
        systemCounts={{
          debates: debates.length,
          arguments: argumentsList.length,
          posts: socialPosts.length,
          comments: postComments.length,
        }}
        onRunAiModerationScan={() => runAiContentModerationPass(true)}
        onDismissReport={handleDismissModerationReport}
        onDeleteReportedTarget={handleDeleteReportedTarget}
        onClose={() => setIsSettingsOpen(false)}
        onUpdateAuthor={handleUpdateAuthor}
        onUpdatePublicPostAuthor={handleUpdatePublicPostAuthor}
        onTogglePersonalizedAds={handleTogglePersonalizedAds}
        onResetAdInterests={handleResetAdInterests}
        onNavigateInfoPage={handleNavigateInfoPage}
      />
    </div>
  );
}
