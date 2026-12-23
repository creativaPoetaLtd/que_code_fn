'use client';
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ClipLoader } from 'react-spinners';
import { acceptGoogleOutcome, takeOutcomeFromUrl } from '@/utils/googleAuth';

type Result = { path: string } | { error: string };

// The answer can be used only once, and the app may remount this page while it starts up, so
// the result is kept for the whole page load instead of in the component.
let result: Result | null = null;

const readResult = (): Result => {
    try {
        const outcome = takeOutcomeFromUrl();
        if (!outcome) throw new Error('Google sign-in expired. Please try again.');
        return { path: acceptGoogleOutcome(outcome) };
    } catch (caught) {
        return { error: (caught as Error).message };
    }
};

/** Where Google sign-in lands when there is no popup to answer (installed app, blocked popup). */
const GoogleReturnPage: React.FC = () => {
    const [error, setError] = useState('');

    useEffect(() => {
        result ??= readResult();
        if ('error' in result) setError(result.error);
        // A full page load: a remount cannot cancel it.
        else window.location.replace(result.path);
    }, []);

    return (
        <main className="flex min-h-screen flex-col items-center justify-center px-6 text-center">
            {error ? (
                <>
                    <h1 className="text-2xl font-bold">We couldn&apos;t sign you in</h1>
                    <p className="mt-2 max-w-sm text-gray-600">{error}</p>
                    <Link href="/auth/login" className="mt-6 text-[#00B512] hover:underline">
                        Back to login
                    </Link>
                </>
            ) : (
                <>
                    <ClipLoader color="#00B512" size={36} />
                    <p className="mt-4 text-gray-600">Signing you in...</p>
                </>
            )}
        </main>
    );
};

export default GoogleReturnPage;
