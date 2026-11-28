import { AppNotification } from '../types';

/**
 * Formats a human-readable notification headline & body for push alerts and dropdown items.
 */
export function formatNotificationCopy(notif: AppNotification): {
  title: string;
  actionLabel: string;
  body: string;
} {
  const actorName = notif.actor.handle || notif.actor.name || 'Someone';

  switch (notif.type) {
    case 'debate_comment':
      return {
        title: `${actorName} argued ${notif.side === 'against' ? 'AGAINST' : 'FOR'} on your debate`,
        actionLabel: `commented ${notif.side === 'against' ? 'AGAINST' : 'FOR'} on your debate`,
        body: notif.commentSnippet
          ? `"${notif.commentSnippet.slice(0, 110)}${notif.commentSnippet.length > 110 ? '…' : ''}"`
          : notif.targetTitle,
      };
    case 'debate_like':
      return {
        title: `${actorName} liked your debate`,
        actionLabel: 'liked your debate topic',
        body: notif.targetTitle,
      };
    case 'argument_like':
      return {
        title: `${actorName} liked your debate argument`,
        actionLabel: 'liked your argument in',
        body: notif.commentSnippet || notif.targetTitle,
      };
    case 'post_comment':
      return {
        title: `${actorName} commented on your post`,
        actionLabel: 'replied to your post',
        body: notif.commentSnippet
          ? `"${notif.commentSnippet.slice(0, 110)}${notif.commentSnippet.length > 110 ? '…' : ''}"`
          : notif.targetTitle,
      };
    case 'post_like':
      return {
        title: `${actorName} liked your post`,
        actionLabel: 'liked your post',
        body: notif.targetTitle,
      };
    case 'post_comment_like':
      return {
        title: `${actorName} liked your comment`,
        actionLabel: 'liked your comment on',
        body: notif.commentSnippet || notif.targetTitle,
      };
    case 'post_referenced':
      return {
        title: `${actorName} started a debate from your post`,
        actionLabel: 'referenced your post in a debate',
        body: notif.targetTitle,
      };
    case 'broadcast':
      return {
        title: notif.targetTitle || 'evaad — Live Update',
        actionLabel: 'sent a live notification',
        body: notif.commentSnippet || notif.targetTitle,
      };
    default:
      return {
        title: `${actorName} interacted with your post`,
        actionLabel: 'interacted with your post',
        body: notif.targetTitle,
      };
  }
}

/**
 * Plays a soft, pleasant two-tone notification chime using the Web Audio API.
 */
export function playNotificationChime(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(587.33, now); // D5
    osc1.frequency.setValueAtTime(880, now + 0.09); // A5

    gain1.gain.setValueAtTime(0.001, now);
    gain1.gain.exponentialRampToValueAtTime(0.08, now + 0.02);
    gain1.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);

    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.3);
  } catch {
    // AudioContext blocked before user gesture — ignore silently
  }
}

/**
 * Returns the current OS/browser notification permission state.
 */
export function getSystemNotificationPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

/**
 * Requests browser / OS Notification Panel permission safely.
 */
export async function requestBrowserPushPermission(): Promise<
  'granted' | 'denied' | 'default' | 'unsupported'
> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') {
    return 'granted';
  }
  try {
    const result = await Notification.requestPermission();
    return result;
  } catch {
    return 'unsupported';
  }
}

export interface PushDeliveryResult {
  delivered: boolean;
  channel: 'service-worker' | 'web-notification' | 'in-app-only';
  permission: NotificationPermission | 'unsupported';
}

export function isRunningInIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

/**
 * Sends a real native OS / Android / Desktop notification to the device notification panel
 * via ServiceWorkerRegistration.showNotification (primary) with Web Notification API fallback.
 */
export async function triggerBrowserPushNotification(
  notif: AppNotification,
  onClickNotification?: (notif: AppNotification) => void
): Promise<PushDeliveryResult> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return { delivered: false, channel: 'in-app-only', permission: 'unsupported' };
  }

  // Trigger subtle haptic vibration on mobile devices if supported
  try {
    if ('vibrate' in navigator) {
      navigator.vibrate([150, 70, 150]);
    }
  } catch {
    // ignore
  }

  const permission = Notification.permission;
  if (permission !== 'granted') {
    return { delivered: false, channel: 'in-app-only', permission };
  }

  const { title, body } = formatNotificationCopy(notif);
  const targetUrl =
    notif.targetId === 'home'
      ? '/'
      : notif.targetType === 'debate'
      ? `/?debate=${encodeURIComponent(notif.targetId)}`
      : `/?post=${encodeURIComponent(notif.targetId)}`;

  const notifOptions: NotificationOptions & Record<string, unknown> = {
    body,
    icon: '/pwa-192x192.png',
    badge: '/favicon.png',
    tag: notif.id,
    renotify: true,
    vibrate: [180, 80, 180],
    timestamp: Date.now(),
    data: {
      notif,
      url: targetUrl,
    },
  };

  // 1. Primary path: Service Worker Registration (required on Android Chrome/PWA and works on Desktop OS notification shade)
  if ('serviceWorker' in navigator) {
    try {
      let reg = await navigator.serviceWorker.getRegistration();
      if (!reg) {
        reg = await navigator.serviceWorker.register('/sw-notifications.js', { scope: '/' });
      }
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, {
          ...notifOptions,
          actions: [
            { action: 'open', title: 'Open in evaad' },
            { action: 'dismiss', title: 'Dismiss' },
          ],
        } as NotificationOptions);
        return { delivered: true, channel: 'service-worker', permission };
      }
    } catch {
      // Fall through to standard Notification constructor
    }
  }

  // 2. Fallback path: Standard Desktop Web Notification API
  try {
    const browserNotif = new Notification(title, {
      body,
      icon: '/pwa-192x192.png',
      badge: '/favicon.png',
      tag: notif.id,
    });
    browserNotif.onclick = () => {
      window.focus();
      if (onClickNotification) {
        onClickNotification(notif);
      }
      browserNotif.close();
    };
    return { delivered: true, channel: 'web-notification', permission };
  } catch {
    return { delivered: false, channel: 'in-app-only', permission };
  }
}
