import React, { useState, useRef, useEffect } from 'react';
import { AppNotification, NotificationPreferences } from '../types';
import {
  Bell,
  BellRing,
  BellOff,
  Heart,
  MessageCircle,
  Scale,
  Quote,
  CheckCheck,
  Trash2,
  X,
  Settings as SettingsIcon,
  Smartphone,
  Send,
} from 'lucide-react';
import { useTheme } from '../contexts/ThemeContext';
import { formatRelativeTime } from '../utils/format';
import {
  formatNotificationCopy,
  getSystemNotificationPermission,
  requestBrowserPushPermission,
  isRunningInIframe,
  PushDeliveryResult,
} from '../utils/pushNotifications';
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  isNotificationAllowed,
} from '../utils/storage';

interface NotificationBellProps {
  notifications: AppNotification[];
  pushEnabled: boolean;
  notificationPreferences?: NotificationPreferences;
  isAdminUser?: boolean;
  onTogglePushEnabled: (enabled: boolean) => void;
  onSelectNotification: (notif: AppNotification) => void;
  onMarkAsRead: (notifId: string) => void;
  onMarkAllAsRead: () => void;
  onDeleteNotification: (notifId: string) => void;
  onClearAll: () => void;
  onOpenNotificationSettings?: () => void;
  onTriggerTestPush?: () => Promise<PushDeliveryResult> | void;
  onSendCustomPush?: (input: {
    title: string;
    body: string;
    broadcastAll?: boolean;
  }) => Promise<PushDeliveryResult>;
}

export const NotificationBell: React.FC<NotificationBellProps> = ({
  notifications,
  pushEnabled,
  notificationPreferences = DEFAULT_NOTIFICATION_PREFERENCES,
  isAdminUser = false,
  onSelectNotification,
  onMarkAsRead,
  onMarkAllAsRead,
  onDeleteNotification,
  onClearAll,
  onOpenNotificationSettings,
  onTriggerTestPush,
  onSendCustomPush,
}) => {
  const { isDark } = useTheme();
  const [isOpen, setIsOpen] = useState(false);
  const [showUnreadOnly, setShowUnreadOnly] = useState(false);
  const [isRinging, setIsRinging] = useState(false);
  const [showComposer, setShowComposer] = useState(false);
  const [pushTitle, setPushTitle] = useState('');
  const [pushBody, setPushBody] = useState('');
  const [broadcastAll, setBroadcastAll] = useState(false);
  const [isSendingPush, setIsSendingPush] = useState(false);
  const [deliveryFeedback, setDeliveryFeedback] = useState<string | null>(null);
  const [osPermission, setOsPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    getSystemNotificationPermission()
  );
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Filter notifications to only those allowed by the user's notification preferences
  const relevantNotifications = notifications.filter((n) =>
    isNotificationAllowed(n.type, notificationPreferences)
  );
  const unreadCount = relevantNotifications.filter((n) => !n.read).length;
  const prevCountRef = useRef(relevantNotifications.length);

  // Subtle bell animation when a new relevant notification arrives
  useEffect(() => {
    if (relevantNotifications.length > prevCountRef.current) {
      setIsRinging(true);
      const timer = setTimeout(() => setIsRinging(false), 1200);
      prevCountRef.current = relevantNotifications.length;
      return () => clearTimeout(timer);
    }
    prevCountRef.current = relevantNotifications.length;
  }, [relevantNotifications.length]);

  // Refresh OS permission status when dropdown opens
  useEffect(() => {
    if (isOpen) {
      setOsPermission(getSystemNotificationPermission());
    }
  }, [isOpen]);

  // Close dropdown on outside click
  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  const describeDelivery = (res?: PushDeliveryResult | void, wasBroadcast = false) => {
    if (!res) {
      return wasBroadcast
        ? 'Broadcast pushed to live users.'
        : 'Push notification sent.';
    }
    setOsPermission(res.permission);
    if (res.delivered) {
      return wasBroadcast
        ? 'Broadcast sent to OS Notification Panel & live users.'
        : 'Delivered to your device OS Notification Panel.';
    }
    if (res.permission === 'denied') {
      return 'Shown in-app. Browser blocked OS alerts — enable notifications in site settings.';
    }
    if (isRunningInIframe()) {
      return 'Shown in-app. Open the app in a standalone tab or installed PWA for OS panel alerts.';
    }
    return 'Shown in-app. Click Allow above to also show in your device OS panel.';
  };

  const handleEnableDevicePanel = async () => {
    const res = await requestBrowserPushPermission();
    setOsPermission(res);
    if (onTriggerTestPush) {
      const delivery = await onTriggerTestPush();
      setDeliveryFeedback(describeDelivery(delivery));
    }
  };

  const handleQuickPushSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSendCustomPush) return;
    if (!pushTitle.trim() && !pushBody.trim()) return;
    setIsSendingPush(true);
    try {
      const delivery = await onSendCustomPush({
        title: pushTitle.trim() || 'evaad — Live Update',
        body: pushBody.trim() || pushTitle.trim(),
        broadcastAll: isAdminUser && broadcastAll,
      });
      setDeliveryFeedback(describeDelivery(delivery, isAdminUser && broadcastAll));
      setPushTitle('');
      setPushBody('');
      setShowComposer(false);
    } finally {
      setIsSendingPush(false);
    }
  };

  const displayedNotifications = showUnreadOnly
    ? relevantNotifications.filter((n) => !n.read)
    : relevantNotifications;

  const isNotificationsActive =
    notificationPreferences.masterEnabled && pushEnabled;

  const renderTypeBadge = (notif: AppNotification) => {
    if (
      notif.type === 'debate_like' ||
      notif.type === 'post_like' ||
      notif.type === 'argument_like' ||
      notif.type === 'post_comment_like'
    ) {
      return (
        <div className="w-4 h-4 rounded-full bg-rose-500/20 border border-rose-500/40 flex items-center justify-center text-rose-400 shrink-0">
          <Heart className="w-2.5 h-2.5 fill-rose-500 text-rose-500" />
        </div>
      );
    }
    if (notif.type === 'debate_comment') {
      return (
        <div
          className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 border ${
            notif.side === 'against'
              ? 'bg-rose-500/20 border-rose-500/40 text-rose-400'
              : 'bg-sky-500/20 border-sky-500/40 text-sky-400'
          }`}
        >
          <Scale className="w-2.5 h-2.5" />
        </div>
      );
    }
    if (notif.type === 'post_referenced') {
      return (
        <div className="w-4 h-4 rounded-full bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400 shrink-0">
          <Quote className="w-2.5 h-2.5" />
        </div>
      );
    }
    if (notif.type === 'broadcast') {
      return (
        <div className="w-4 h-4 rounded-full bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400 shrink-0">
          <BellRing className="w-2.5 h-2.5" />
        </div>
      );
    }
    return (
      <div className="w-4 h-4 rounded-full bg-sky-500/20 border border-sky-500/40 flex items-center justify-center text-sky-400 shrink-0">
        <MessageCircle className="w-2.5 h-2.5" />
      </div>
    );
  };

  return (
    <div className="relative" ref={dropdownRef}>
      {/* Clean Header Bell Icon Button */}
      <button
        type="button"
        onClick={async () => {
          const nextOpen = !isOpen;
          setIsOpen(nextOpen);
          if (
            nextOpen &&
            notificationPreferences.masterEnabled &&
            notificationPreferences.browserPushEnabled &&
            getSystemNotificationPermission() === 'default'
          ) {
            const perm = await requestBrowserPushPermission();
            setOsPermission(perm);
          }
        }}
        title="Notifications"
        aria-label="Notifications"
        className={`relative flex items-center justify-center w-8 h-8 sm:w-8.5 sm:h-8.5 rounded-full border transition-all cursor-pointer shrink-0 ${
          isOpen
            ? isDark
              ? 'bg-sky-500/20 border-sky-500/40 text-sky-300'
              : 'bg-sky-50 border-sky-300 text-sky-700'
            : isDark
            ? 'bg-white/[0.04] border-white/[0.08] hover:bg-white/[0.09] text-slate-200'
            : 'bg-slate-100 border-slate-200 hover:bg-slate-200 text-slate-700'
        }`}
      >
        {isRinging ? (
          <BellRing className="w-4 h-4 text-sky-400 animate-bounce" />
        ) : isNotificationsActive ? (
          <Bell className="w-4 h-4" />
        ) : (
          <BellOff className="w-4 h-4 text-slate-400" />
        )}

        {/* Unread Count Badge */}
        {unreadCount > 0 && notificationPreferences.masterEnabled && (
          <span className="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-500 text-white font-mono font-bold text-[10px] flex items-center justify-center shadow-xs border border-black/30">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {/* Simple & Usable Notification Dropdown */}
      {isOpen && (
        <div
          className={`fixed sm:absolute right-2 sm:right-0 top-13 sm:top-full sm:mt-2 w-[calc(100vw-1rem)] max-w-sm sm:w-92 rounded-2xl border shadow-2xl z-50 overflow-hidden transition-all ${
            isDark
              ? 'bg-[#080c17] border-[#182238] text-white shadow-black/80'
              : 'bg-white border-slate-200 text-slate-900 shadow-slate-900/15'
          }`}
        >
          {/* Single Clean Header Bar */}
          <div
            className={`px-3.5 py-2.5 border-b flex items-center justify-between gap-2 ${
              isDark ? 'border-[#141c30] bg-[#0a0f1e]' : 'border-slate-100 bg-slate-50/80'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-xs sm:text-sm font-bold tracking-tight">
                Notifications
              </span>
              {unreadCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-sky-500/15 text-sky-400">
                  {unreadCount}
                </span>
              )}
              {osPermission === 'granted' && notificationPreferences.masterEnabled && (
                <span
                  title="Connected to your device's system notification panel"
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-mono font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  <span>OS Panel Active</span>
                </span>
              )}
            </div>

            <div className="flex items-center gap-1">
              {/* All / Unread Quick Filter */}
              <button
                type="button"
                onClick={() => setShowUnreadOnly((prev) => !prev)}
                className={`px-2 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                  showUnreadOnly
                    ? 'bg-sky-500 text-white'
                    : isDark
                    ? 'text-slate-400 hover:text-white hover:bg-white/[0.05]'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/70'
                }`}
              >
                {showUnreadOnly ? 'Unread' : 'All'}
              </button>

              {/* Mark All Read */}
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={onMarkAllAsRead}
                  title="Mark all as read"
                  className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                    isDark
                      ? 'text-sky-400 hover:bg-sky-500/15'
                      : 'text-sky-600 hover:bg-sky-50'
                  }`}
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                </button>
              )}

              {/* Open Notification Settings */}
              {onOpenNotificationSettings && (
                <button
                  type="button"
                  onClick={() => {
                    setIsOpen(false);
                    onOpenNotificationSettings();
                  }}
                  title="Notification Settings"
                  aria-label="Notification Settings"
                  className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                    isDark
                      ? 'text-slate-400 hover:text-white hover:bg-white/[0.06]'
                      : 'text-slate-500 hover:text-slate-900 hover:bg-slate-200/70'
                  }`}
                >
                  <SettingsIcon className="w-3.5 h-3.5" />
                </button>
              )}

              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white cursor-pointer sm:hidden"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* 1-Tap OS Notification Panel Activation Bar (shown when OS permission is not yet granted) */}
          {notificationPreferences.masterEnabled && osPermission !== 'granted' && (
            <div
              className={`px-3.5 py-2 border-b flex items-center justify-between gap-2 ${
                isDark
                  ? 'bg-sky-500/[0.08] border-[#152038]'
                  : 'bg-sky-50/80 border-sky-100'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <Smartphone className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                <span
                  className={`text-[11px] font-medium leading-tight ${
                    isDark ? 'text-slate-200' : 'text-slate-700'
                  }`}
                >
                  Receive alerts in your device notification panel
                </span>
              </div>
              <button
                type="button"
                onClick={handleEnableDevicePanel}
                className="px-2.5 py-1 rounded-lg bg-sky-500 hover:bg-sky-400 text-white text-[11px] font-bold shrink-0 transition-colors cursor-pointer"
              >
                Allow
              </button>
            </div>
          )}

          {/* Notification Items List */}
          <div className="max-h-80 sm:max-h-96 overflow-y-auto divide-y divide-slate-100 dark:divide-[#12192b] custom-comments-scrollbar overscroll-contain">
            {!notificationPreferences.masterEnabled ? (
              <div className="py-8 px-4 text-center">
                <BellOff
                  className={`w-6 h-6 mx-auto mb-2 opacity-40 ${
                    isDark ? 'text-slate-400' : 'text-slate-500'
                  }`}
                />
                <p
                  className={`text-xs font-semibold ${
                    isDark ? 'text-slate-300' : 'text-slate-700'
                  }`}
                >
                  Notifications are turned off
                </p>
                {onOpenNotificationSettings && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsOpen(false);
                      onOpenNotificationSettings();
                    }}
                    className="mt-2.5 px-3 py-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-white text-xs font-bold transition-colors cursor-pointer"
                  >
                    Manage Notification Settings
                  </button>
                )}
              </div>
            ) : displayedNotifications.length === 0 ? (
              <div className="py-8 px-4 text-center">
                <Bell
                  className={`w-6 h-6 mx-auto mb-2 opacity-30 ${
                    isDark ? 'text-slate-500' : 'text-slate-400'
                  }`}
                />
                <p
                  className={`text-xs font-medium ${
                    isDark ? 'text-slate-400' : 'text-slate-500'
                  }`}
                >
                  {showUnreadOnly ? 'You’re all caught up.' : 'No notifications yet.'}
                </p>
              </div>
            ) : (
              displayedNotifications.map((notif) => {
                const copy = formatNotificationCopy(notif);
                return (
                  <div
                    key={notif.id}
                    onClick={() => {
                      onMarkAsRead(notif.id);
                      onSelectNotification(notif);
                      setIsOpen(false);
                    }}
                    className={`group px-3.5 py-2.5 flex items-start gap-2.5 cursor-pointer transition-colors ${
                      !notif.read
                        ? isDark
                          ? 'bg-sky-500/[0.07] hover:bg-sky-500/[0.12]'
                          : 'bg-sky-50/70 hover:bg-sky-100/60'
                        : isDark
                        ? 'hover:bg-white/[0.03]'
                        : 'hover:bg-slate-50'
                    }`}
                  >
                    {/* Actor Avatar + Small Type Icon */}
                    <div className="relative shrink-0 mt-0.5">
                      <div
                        className="w-7 h-7 rounded-full flex items-center justify-center font-bold text-[10px] text-white"
                        style={{ backgroundColor: notif.actor.avatarColor || '#0284c7' }}
                      >
                        {notif.actor.initials || 'U'}
                      </div>
                      <div className="absolute -bottom-0.5 -right-0.5">
                        {renderTypeBadge(notif)}
                      </div>
                    </div>

                    {/* Concise, Scannable Content */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-baseline justify-between gap-1.5">
                        <p
                          className={`text-xs leading-snug truncate ${
                            isDark ? 'text-slate-100' : 'text-slate-900'
                          }`}
                        >
                          <span className="font-bold">
                            {notif.actor.handle || notif.actor.name}
                          </span>{' '}
                          <span className={isDark ? 'text-slate-400' : 'text-slate-600'}>
                            {copy.actionLabel}
                          </span>
                        </p>
                        <span
                          className={`text-[10px] font-mono shrink-0 ${
                            isDark ? 'text-slate-500' : 'text-slate-400'
                          }`}
                        >
                          {formatRelativeTime(notif.createdAt)}
                        </span>
                      </div>

                      <p
                        className={`mt-0.5 text-[11px] truncate ${
                          notif.commentSnippet
                            ? isDark
                              ? 'text-slate-300'
                              : 'text-slate-700'
                            : isDark
                            ? 'text-sky-400/90'
                            : 'text-sky-700'
                        }`}
                      >
                        {notif.commentSnippet
                          ? `“${notif.commentSnippet}”`
                          : notif.targetTitle}
                      </p>
                    </div>

                    {/* Unread Indicator & Hover Delete */}
                    <div className="flex items-center gap-1 shrink-0 self-center">
                      {!notif.read && (
                        <span
                          className="w-2 h-2 rounded-full bg-sky-400 shrink-0"
                          title="Unread"
                        />
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteNotification(notif.id);
                        }}
                        title="Remove"
                        className="opacity-0 group-hover:opacity-100 p-1 rounded-md text-slate-500 hover:text-rose-400 transition-opacity cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Optional Inline Push Notification Composer */}
          {showComposer && onSendCustomPush && (
            <form
              onSubmit={handleQuickPushSubmit}
              className={`px-3.5 py-2.5 border-t space-y-2 ${
                isDark
                  ? 'border-[#141c30] bg-[#0a1020]'
                  : 'border-slate-200 bg-slate-50/90'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-emerald-400">
                  Push a Notification
                </span>
                <button
                  type="button"
                  onClick={() => setShowComposer(false)}
                  className="text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <input
                type="text"
                value={pushTitle}
                onChange={(e) => setPushTitle(e.target.value)}
                placeholder="Headline (e.g. New Trending Debate Live)"
                maxLength={120}
                className={`w-full px-2.5 py-1.5 rounded-lg text-xs border outline-none ${
                  isDark
                    ? 'bg-[#050811] border-[#1a243d] text-white placeholder:text-slate-500 focus:border-sky-500'
                    : 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400 focus:border-sky-500'
                }`}
              />

              <textarea
                value={pushBody}
                onChange={(e) => setPushBody(e.target.value)}
                placeholder="Message to push to the notification panel..."
                rows={2}
                maxLength={300}
                className={`w-full px-2.5 py-1.5 rounded-lg text-xs border outline-none resize-none ${
                  isDark
                    ? 'bg-[#050811] border-[#1a243d] text-white placeholder:text-slate-500 focus:border-sky-500'
                    : 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400 focus:border-sky-500'
                }`}
              />

              <div className="flex items-center justify-between gap-2">
                {isAdminUser ? (
                  <label className="inline-flex items-center gap-1.5 text-[11px] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={broadcastAll}
                      onChange={(e) => setBroadcastAll(e.target.checked)}
                      className="rounded border-slate-600 accent-emerald-500"
                    />
                    <span className={isDark ? 'text-slate-300' : 'text-slate-700'}>
                      Broadcast to all users
                    </span>
                  </label>
                ) : (
                  <span className="text-[10px] text-slate-400">
                    Sends directly to your notification panel
                  </span>
                )}

                <button
                  type="submit"
                  disabled={isSendingPush || (!pushTitle.trim() && !pushBody.trim())}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-white text-[11px] font-bold transition-colors cursor-pointer shrink-0"
                >
                  <Send className="w-3 h-3" />
                  <span>{isSendingPush ? 'Pushing...' : 'Push Now'}</span>
                </button>
              </div>
            </form>
          )}

          {/* Delivery Status Feedback */}
          {deliveryFeedback && (
            <div
              className={`px-3.5 py-1.5 border-t text-[10px] flex items-center justify-between gap-2 ${
                isDark
                  ? 'border-[#141c30] bg-emerald-500/10 text-emerald-300'
                  : 'border-emerald-100 bg-emerald-50 text-emerald-800'
              }`}
            >
              <span className="leading-snug">{deliveryFeedback}</span>
              <button
                type="button"
                onClick={() => setDeliveryFeedback(null)}
                className="opacity-70 hover:opacity-100 cursor-pointer shrink-0"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}

          {/* Clean Footer Bar with Instant Push & Custom Push Actions */}
          <div
            className={`px-3.5 py-2 border-t flex items-center justify-between gap-2 text-[11px] ${
              isDark
                ? 'border-[#141c30] bg-[#090d19] text-slate-400'
                : 'border-slate-100 bg-slate-50 text-slate-500'
            }`}
          >
            <div className="flex items-center gap-2 flex-wrap">
              {onTriggerTestPush && (
                <button
                  type="button"
                  onClick={async () => {
                    if (getSystemNotificationPermission() === 'default') {
                      const perm = await requestBrowserPushPermission();
                      setOsPermission(perm);
                    }
                    const delivery = await onTriggerTestPush();
                    setDeliveryFeedback(describeDelivery(delivery));
                  }}
                  title="Push a live notification to your notification panel now"
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-mono font-semibold transition-colors cursor-pointer border ${
                    isDark
                      ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/25'
                      : 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                  }`}
                >
                  <Send className="w-2.5 h-2.5" />
                  <span>Push Alert</span>
                </button>
              )}

              {onSendCustomPush && (
                <button
                  type="button"
                  onClick={() => setShowComposer((prev) => !prev)}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-mono font-semibold transition-colors cursor-pointer border ${
                    showComposer
                      ? 'bg-sky-500 text-white border-sky-500'
                      : isDark
                      ? 'bg-sky-500/15 border-sky-500/30 text-sky-300 hover:bg-sky-500/25'
                      : 'bg-sky-50 border-sky-200 text-sky-700 hover:bg-sky-100'
                  }`}
                >
                  <span>Compose</span>
                </button>
              )}

              {onOpenNotificationSettings && (
                <button
                  type="button"
                  onClick={() => {
                    setIsOpen(false);
                    onOpenNotificationSettings();
                  }}
                  className="inline-flex items-center gap-1 text-slate-400 hover:text-sky-400 font-semibold cursor-pointer"
                >
                  <SettingsIcon className="w-3 h-3" />
                  <span>Settings</span>
                </button>
              )}
            </div>

            {relevantNotifications.length > 0 && (
              <button
                type="button"
                onClick={onClearAll}
                className="text-rose-400 hover:text-rose-300 font-semibold cursor-pointer shrink-0"
              >
                Clear
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

interface PushNotificationToastProps {
  notification: AppNotification | null;
  onClose: () => void;
  onSelect: (notif: AppNotification) => void;
}

/**
 * Native Android / iOS Notification Shade Heads-Up Banner.
 * Drops down from the top center of the screen just like a real system notification panel alert,
 * alongside the native OS ServiceWorkerRegistration.showNotification alert.
 */
export const PushNotificationToast: React.FC<PushNotificationToastProps> = ({
  notification,
  onClose,
  onSelect,
}) => {
  const { isDark } = useTheme();
  if (!notification) return null;

  const copy = formatNotificationCopy(notification);
  const isLike =
    notification.type === 'debate_like' ||
    notification.type === 'post_like' ||
    notification.type === 'argument_like' ||
    notification.type === 'post_comment_like';

  return (
    <div
      role="alert"
      aria-live="polite"
      className="fixed top-2.5 left-1/2 -translate-x-1/2 z-[100] w-[calc(100vw-1.25rem)] max-w-md animate-in fade-in slide-in-from-top-4 duration-250"
    >
      <div
        onClick={() => {
          onSelect(notification);
          onClose();
        }}
        className={`rounded-2xl border shadow-2xl cursor-pointer overflow-hidden backdrop-blur-xl transition-all ${
          isDark
            ? 'bg-[#0b1120]/95 border-[#223152] text-white shadow-black/90 ring-1 ring-sky-500/30'
            : 'bg-white/95 border-slate-200 text-slate-900 shadow-slate-900/20 ring-1 ring-sky-500/20'
        }`}
      >
        {/* System Notification Header Row (App Icon + App Name + Timestamp + Close) */}
        <div
          className={`px-3.5 pt-2.5 pb-1.5 flex items-center justify-between gap-2 text-[11px] ${
            isDark ? 'text-slate-300' : 'text-slate-600'
          }`}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <img
              src="/favicon.png"
              alt="evaad"
              className="w-4 h-4 rounded-sm object-contain shrink-0"
            />
            <span className="font-bold tracking-tight text-sky-400">evaad</span>
            <span className="opacity-50">•</span>
            <span className="font-mono text-[10px] opacity-75">now</span>
            <span
              className={`ml-1 px-1.5 py-0.2 rounded text-[9px] font-mono uppercase tracking-wider ${
                isDark
                  ? 'bg-white/[0.06] text-slate-300'
                  : 'bg-slate-100 text-slate-600'
              }`}
            >
              {notification.type === 'broadcast'
                ? 'Live Push'
                : notification.targetType === 'debate'
                ? 'Debate Alert'
                : 'Post Alert'}
            </span>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
            aria-label="Dismiss notification"
            className="p-1 rounded-lg text-slate-400 hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Main Notification Panel Body */}
        <div className="px-3.5 pb-2.5 flex items-start gap-3">
          <div className="relative shrink-0 mt-0.5">
            <div
              className="w-9 h-9 rounded-full flex items-center justify-center font-bold text-xs text-white shadow-xs"
              style={{ backgroundColor: notification.actor.avatarColor || '#0284c7' }}
            >
              {notification.actor.initials || 'U'}
            </div>
            <div
              className={`absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full flex items-center justify-center border ${
                isLike
                  ? 'bg-rose-500 border-black text-white'
                  : 'bg-sky-500 border-black text-white'
              }`}
            >
              {isLike ? (
                <Heart className="w-2.5 h-2.5 fill-white" />
              ) : (
                <BellRing className="w-2.5 h-2.5" />
              )}
            </div>
          </div>

          <div className="flex-1 min-w-0">
            <p className="text-xs sm:text-[13px] font-bold leading-snug line-clamp-1">
              {copy.title}
            </p>
            <p
              className={`text-xs leading-snug line-clamp-2 mt-0.5 ${
                isDark ? 'text-slate-300' : 'text-slate-600'
              }`}
            >
              {copy.body}
            </p>

            {/* Quick Notification Panel Action Buttons */}
            <div className="mt-2 flex items-center gap-3 text-[11px] font-mono font-bold">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelect(notification);
                  onClose();
                }}
                className="text-sky-400 hover:text-sky-300 cursor-pointer"
              >
                OPEN
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onClose();
                }}
                className={
                  isDark
                    ? 'text-slate-400 hover:text-slate-200 cursor-pointer'
                    : 'text-slate-500 hover:text-slate-800 cursor-pointer'
                }
              >
                DISMISS
              </button>
            </div>
          </div>
        </div>

        {/* Bottom Android/iOS Notification Shade Handle Bar */}
        <div className="pb-1.5 flex justify-center">
          <div
            className={`w-8 h-1 rounded-full ${
              isDark ? 'bg-white/20' : 'bg-slate-300'
            }`}
          />
        </div>
      </div>
    </div>
  );
};
