import baseUrl from '@/helpers/baseUrl';
import { storeAuthTokens } from '@/utils/tokenUtils';

/**
 * "Continue with Google", browser side. The backend talks to Google and answers with one of
 * three outcomes, either posted from the popup or in the URL fragment of /auth/google.
 */
export type GoogleOutcome = { source: 'qc-google-auth'; nonce: string } & (
    | { status: 'login'; token: string; refreshToken: string; refreshExpiresAt: string }
    | ({ status: 'needs_profile' } & GoogleSignup)
    | { status: 'error'; code: string; message: string }
);

export interface GoogleSignup {
    signupToken: string;
    email: string;
    firstName: string;
    lastName: string;
}

const REQUEST_KEY = 'qc:googleRequest';
const SIGNUP_KEY = 'qc:googleSignup';

export const googleApiOrigin = (): string | null => {
    try {
        return new URL(baseUrl || '').origin;
    } catch {
        return null;
    }
};

/**
 * Remembers this attempt and returns the address to open. The nonce comes back with the
 * answer, so an answer this browser never asked for (a planted link) is ignored.
 */
export const beginGoogleSignIn = (mode: 'popup' | 'redirect', returnUrl?: string): string => {
    const nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
    localStorage.setItem(REQUEST_KEY, JSON.stringify({ nonce, returnUrl }));
    return `${baseUrl}/auth/google?mode=${mode}&nonce=${nonce}`;
};

/** The page to open after login. Only pages of this app are allowed. */
export const getPostLoginPath = (returnUrl: string | null | undefined, userId: string): string => {
    if (returnUrl) {
        try {
            const url = new URL(returnUrl, window.location.origin);
            const isAppPage = url.origin === window.location.origin || returnUrl.startsWith('http');
            const path = url.pathname.replace(/\/+$/, '');
            if (isAppPage && path && path !== '/home' && path !== '/logout' && !path.startsWith('//')) {
                return url.pathname + url.search;
            }
        } catch {
            // not a usable address: go home
        }
    }
    return `/home/${userId}`;
};

const tokenUserId = (token: string): string => {
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(payload)).id;
};

const saveLogin = (tokens: { token: string; refreshToken: string; refreshExpiresAt: string }) => {
    storeAuthTokens(tokens);
    // They just proved who they are, so an older app lock no longer applies.
    localStorage.removeItem('qc:appLocked');
    localStorage.removeItem('qc:lastActivityAt');
};

/** Applies an answer. Returns where to go next, or throws with a message for the user. */
export const acceptGoogleOutcome = (outcome: GoogleOutcome): string => {
    const request = JSON.parse(localStorage.getItem(REQUEST_KEY) || 'null');
    if (!request?.nonce || request.nonce !== outcome?.nonce) {
        throw new Error('Google sign-in expired. Please try again.');
    }
    localStorage.removeItem(REQUEST_KEY);

    if (outcome.status === 'login') {
        saveLogin(outcome);
        return getPostLoginPath(request.returnUrl, tokenUserId(outcome.token));
    }
    if (outcome.status === 'needs_profile') {
        const { signupToken, email, firstName, lastName } = outcome;
        sessionStorage.setItem(SIGNUP_KEY, JSON.stringify({ signupToken, email, firstName, lastName }));
        return '/auth/signup/google';
    }
    throw new Error(outcome.message || 'Google sign-in failed. Please try again.');
};

/** Reads the answer from the URL fragment of /auth/google and removes it from the address bar. */
export const takeOutcomeFromUrl = (): GoogleOutcome | null => {
    const encoded = window.location.hash.slice(1);
    window.history.replaceState(null, '', window.location.pathname);
    try {
        const binary = atob(encoded.replace(/-/g, '+').replace(/_/g, '/'));
        const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
        return JSON.parse(new TextDecoder().decode(bytes));
    } catch {
        return null;
    }
};

export const readGoogleSignup = (): GoogleSignup | null => {
    try {
        return JSON.parse(sessionStorage.getItem(SIGNUP_KEY) || 'null');
    } catch {
        return null;
    }
};

export const clearGoogleSignup = () => sessionStorage.removeItem(SIGNUP_KEY);

export const finishGoogleSignup = (tokens: { token: string; refreshToken: string; refreshExpiresAt: string }) => {
    saveLogin(tokens);
    clearGoogleSignup();
};
