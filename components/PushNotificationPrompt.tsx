'use client';

import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Bell, X, Share, SquarePlus } from 'lucide-react';
import { usePushNotifications } from '@/hooks/use-push-notifications';
import { useAuthToken } from '@/hooks/use-auth-token';
import { isIOSDevice } from '@/services/webPushService';

const IOS_INSTALL_DISMISSED_KEY = 'qc_ios_install_prompt_dismissed';
// "Later" hides the push prompt for a week instead of until the next page load.
const PUSH_PROMPT_SNOOZED_UNTIL_KEY = 'qc_push_prompt_snoozed_until';
const PUSH_PROMPT_SNOOZE_MS = 7 * 24 * 60 * 60 * 1000;
const isPushPromptSnoozed = () => {
  try {
    return Number(window.localStorage.getItem(PUSH_PROMPT_SNOOZED_UNTIL_KEY)) > Date.now();
  } catch {
    return false;
  }
};

/**
 * iPhone/iPad Safari has no `beforeinstallprompt` API and never delivers web push
 * unless the app is added to the Home Screen first (iOS 16.4+ restriction) — there is
 * no way to request push permission from a regular Safari tab. This banner is the only
 * place iOS users are told that, with the manual Share -> Add to Home Screen steps.
 */
function IOSInstallForPushPrompt() {
  const [dismissed, setDismissed] = useState(true);

  useEffect(() => {
    setDismissed(window.localStorage.getItem(IOS_INSTALL_DISMISSED_KEY) === 'true');
  }, []);

  const handleDismiss = () => {
    window.localStorage.setItem(IOS_INSTALL_DISMISSED_KEY, 'true');
    setDismissed(true);
  };

  if (dismissed) {
    return null;
  }

  return (
    <div className="fixed bottom-4 right-4 left-4 sm:left-auto z-50 sm:max-w-sm bg-white dark:bg-darkBg-card rounded-lg shadow-xl border border-gray-200 dark:border-darkBorder-light p-4">
      <button
        onClick={handleDismiss}
        className="absolute top-2 right-2 text-gray-400 hover:text-gray-600"
        aria-label="Dismiss"
      >
        <X size={16} />
      </button>
      <div className="flex items-start gap-3">
        <div className="p-2 bg-brand-green/10 dark:bg-brand-gold/10 rounded-full">
          <Bell size={20} className="text-brand-green dark:text-brand-gold" />
        </div>
        <div className="flex-1">
          <h3 className="font-semibold text-sm mb-1">Enable notifications on iPhone</h3>
          <p className="text-xs text-gray-600 dark:text-gray-400 mb-2">
            iPhone only delivers message notifications to the installed app, not this browser tab. Add QiewCode to your Home Screen first:
          </p>
          <ol className="text-xs text-gray-600 dark:text-gray-400 mb-3 space-y-1 list-decimal list-inside">
            <li className="flex items-center gap-1 flex-wrap">
              Tap <Share size={14} className="inline text-brand-green dark:text-brand-gold" /> Share in Safari&apos;s toolbar
            </li>
            <li className="flex items-center gap-1 flex-wrap">
              Tap <SquarePlus size={14} className="inline text-brand-green dark:text-brand-gold" /> &ldquo;Add to Home Screen&rdquo;
            </li>
            <li>Open QiewCode from the Home Screen icon, then enable notifications there</li>
          </ol>
          <Button onClick={handleDismiss} variant="outline" size="sm" className="w-full">
            Got it
          </Button>
        </div>
      </div>
    </div>
  );
}

export default function PushNotificationPrompt() {
  const [showPrompt, setShowPrompt] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const { getToken } = useAuthToken();
  const token = getToken();
  const {
    isConfigured,
    isSupported,
    requiresInstall,
    permission,
    isSubscribed,
    requestPermission,
  } = usePushNotifications();

  const browserNeedsSubscription = permission === 'granted' && !isSubscribed;
  const helperText = browserNeedsSubscription
    ? 'Browser permission is already allowed, but this browser still needs a live QC push subscription.'
    : 'Stay updated with messages, payments, and group activities. This enables true push notifications for the installed app.';

  useEffect(() => {
    if (
      dismissed ||
      isPushPromptSnoozed() ||
      !token ||
      !isConfigured ||
      !isSupported ||
      requiresInstall ||
      permission === 'denied' ||
      isSubscribed
    ) {
      setShowPrompt(false);
      return;
    }

    const timer = window.setTimeout(() => setShowPrompt(true), 2000);
    return () => window.clearTimeout(timer);
  }, [dismissed, token, isConfigured, isSupported, requiresInstall, permission, isSubscribed]);

  const handleEnableNotifications = async () => {
    setErrorMessage(null);

    try {
      const success = await requestPermission();
      if (success) {
        setShowPrompt(false);
        return;
      }

      setErrorMessage(
        permission === 'granted'
          ? 'Permission is granted, but QC could not attach a live push subscription yet. Refresh once, use a normal window, then retry.'
          : 'Notifications not enabled yet. Accept the browser permission, then retry.',
      );
    } catch (error) {
      console.error('Error requesting notification permission:', error);
      setErrorMessage(
        permission === 'granted'
          ? 'QC still could not register this browser for push notifications. Refresh and retry in a normal browser window.'
          : 'Failed to enable notifications. Please retry.',
      );
    }
  };

  const handleDismiss = () => {
    try {
      window.localStorage.setItem(PUSH_PROMPT_SNOOZED_UNTIL_KEY, String(Date.now() + PUSH_PROMPT_SNOOZE_MS));
    } catch {
      // Private mode: it still hides for this page
    }
    setDismissed(true);
    setShowPrompt(false);
  };

  if (!token || !isConfigured || !isSupported) {
    return null;
  }

  if (requiresInstall) {
    return isIOSDevice() ? <IOSInstallForPushPrompt /> : null;
  }

  if (isSubscribed || !showPrompt) {
    return null;
  }

  return (
    <div className="fixed bottom-4 right-4 z-50 max-w-sm bg-white dark:bg-darkBg-card rounded-lg shadow-xl border border-gray-200 dark:border-darkBorder-light p-4">
      <button
        onClick={handleDismiss}
        className="absolute top-2 right-2 text-gray-400 hover:text-gray-600"
      >
        <X size={16} />
      </button>
      <div className="flex items-start gap-3">
        <div className="p-2 bg-brand-green/10 dark:bg-brand-gold/10 rounded-full">
          <Bell size={20} className="text-brand-green dark:text-brand-gold" />
        </div>
        <div className="flex-1">
          <h3 className="font-semibold text-sm mb-1">Enable Notifications</h3>
          <p className="text-xs text-gray-600 dark:text-gray-400 mb-3">
            {helperText}
          </p>
          {errorMessage ? (
            <p className="text-xs text-red-600 dark:text-red-400 mb-3">{errorMessage}</p>
          ) : null}
          <div className="flex gap-2">
            <Button
              onClick={handleEnableNotifications}
              size="sm"
              className="flex-1 bg-brand-green dark:bg-brand-gold hover:bg-brand-green/90 dark:hover:bg-brand-gold/90 text-white dark:text-darkBg-main"
            >
              Enable
            </Button>
            <Button
              onClick={handleDismiss}
              variant="outline"
              size="sm"
              className="flex-1"
            >
              Later
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
