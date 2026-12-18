'use client';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { GoogleOutlined } from '@ant-design/icons';
import { notification } from 'antd';
import Button from '@/components/ui/Button-ant';
import { acceptGoogleOutcome, beginGoogleSignIn, googleApiOrigin } from '@/utils/googleAuth';

interface GoogleSignInButtonProps {
    /** Page to open after logging in; the user's home by default. */
    returnUrl?: string;
    disabled?: boolean;
}

// Installed apps have no reliable popups, so there the whole window goes to Google and back.
const isInstalledApp = () =>
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true;

const GoogleSignInButton: React.FC<GoogleSignInButtonProps> = ({ returnUrl, disabled }) => {
    const router = useRouter();
    const [waiting, setWaiting] = useState(false);
    const closedTimer = useRef<number>();

    const stopWaiting = useCallback(() => {
        window.clearInterval(closedTimer.current);
        setWaiting(false);
    }, []);

    useEffect(() => {
        const onMessage = (event: MessageEvent) => {
            if (event.origin !== googleApiOrigin() || event.data?.source !== 'qc-google-auth') return;
            stopWaiting();
            try {
                router.replace(acceptGoogleOutcome(event.data));
            } catch (error) {
                const cancelled = event.data.code === 'cancelled';
                notification[cancelled ? 'info' : 'error']({
                    message: cancelled ? 'Sign-in cancelled' : 'Google sign-in failed',
                    description: (error as Error).message,
                    placement: 'topRight',
                });
            }
        };

        window.addEventListener('message', onMessage);
        return () => {
            window.removeEventListener('message', onMessage);
            window.clearInterval(closedTimer.current);
        };
    }, [router, stopWaiting]);

    const signIn = () => {
        if (isInstalledApp()) {
            window.location.assign(beginGoogleSignIn('redirect', returnUrl));
            return;
        }

        const width = 500;
        const height = 600;
        const left = window.screenX + (window.outerWidth - width) / 2;
        const top = window.screenY + (window.outerHeight - height) / 2;
        const popup = window.open(
            beginGoogleSignIn('popup', returnUrl),
            'GoogleLogin',
            `width=${width},height=${height},left=${left},top=${top}`
        );
        if (!popup) {
            // Popup blocked: do it in this window instead.
            window.location.assign(beginGoogleSignIn('redirect', returnUrl));
            return;
        }

        setWaiting(true);
        window.clearInterval(closedTimer.current);
        let closedChecks = 0;
        closedTimer.current = window.setInterval(() => {
            // The answer can arrive just after the window closes, so wait one more check.
            if (!popup.closed || ++closedChecks < 2) return;
            stopWaiting();
            notification.info({
                message: 'Sign-in cancelled',
                description: 'The Google window was closed before you finished.',
                placement: 'topRight',
            });
        }, 500);
    };

    return (
        <Button
            icon={<GoogleOutlined />}
            className="w-full flex justify-center items-center bg-gray-100 border-gray-300 text-gray-700 hover:text-white"
            onClick={signIn}
            disabled={disabled || waiting}
        >
            {waiting ? 'Waiting for Google...' : 'Continue with Google'}
        </Button>
    );
};

export default GoogleSignInButton;
