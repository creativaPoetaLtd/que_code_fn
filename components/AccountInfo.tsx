"use client"
import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { useRouter } from 'next/navigation';
import { Copy, CreditCard, Send, Share2, User, Download, Square, Plus, Check, QrCode } from 'lucide-react';
import baseUrl from '@/helpers/baseUrl';
import { useAuthToken } from '@/hooks/use-auth-token';
import { cn } from '@/lib/utils';
import { DASHBOARD_SURFACE } from './Dashboard/DashboardCard';
import TopUpModal from '@/components/Wallet/TopUpModal';

interface AccountInfoProps {
    userId: string;
    /**
     * "full" keeps the standalone card (profile link, large QR, its own action
     * grid). "compact" is the dashboard sidebar form: the hero already carries
     * the actions, so this is just the code and the link to share it.
     */
    variant?: 'full' | 'compact';
    /** Drops the standalone card chrome — the caller (the mobile wallet hero)
     *  already provides the surrounding card, so this would otherwise double it up. */
    embedded?: boolean;
}

const AccountInfo: React.FC<AccountInfoProps> = ({ userId, variant = 'full', embedded = false }) => {
    const isCompact = variant === 'compact';
    const router = useRouter();
    const { getToken } = useAuthToken();

    const [user, setUser] = useState({ firstName: '', lastName: '', qrCode: '' });
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [copied, setCopied] = useState(false);
    const [isTopUpOpen, setIsTopUpOpen] = useState(false);

    useEffect(() => {
        const fetchUserData = async () => {
            if (!userId || userId === 'undefined') {
                setError('User ID is not available. Please try logging in again.');
                setLoading(false);
                return;
            }
            // Runs again once the token has loaded; asking without it only gets a 401.
            if (!getToken()) return;
            await fetchUserDataById(userId);
        };

        const fetchUserDataById = async (id: string) => {
            try {
                setLoading(true);
                setError(null);

                const headers = { Authorization: `Bearer ${getToken()}` };
                // Try user endpoint first, then organization endpoint
                const userUrl = `${baseUrl}/users/${id}`;
                const organizationUrl = `${baseUrl}/organizations/${id}`;
                const profileUrl = `${baseUrl}/profiles?userId=${encodeURIComponent(id)}&organizationId=${encodeURIComponent(id)}`;

                const [userRes, organizationRes, profileRes] = await Promise.allSettled([
                    axios.get(userUrl, { headers }),
                    axios.get(organizationUrl, { headers }),
                    axios.get(profileUrl, { headers }),
                ]);

                let firstName = '';
                let lastName = '';
                let qrCode = '';

                // Check if user data was successful
                if (userRes.status === 'fulfilled') {
                    const userData = userRes.value.data;
                    firstName = userData.firstName || '';
                    lastName = userData.lastName || '';
                } else if (organizationRes.status === 'fulfilled') {
                    // If user failed but organization succeeded, use organization data
                    const orgData = organizationRes.value.data;
                    firstName = orgData.name || '';
                    lastName = '';
                } else {
                    const userErr = userRes.reason;
                    const orgErr = organizationRes.reason;
                }

                if (profileRes.status === 'fulfilled') {
                    const profile = profileRes.value.data;
                    qrCode = profile.qrCode || '';
                } else {
                    const err = profileRes.reason;
                    if (axios.isAxiosError(err)) {
                        const status = err.response?.status;
                        if (status === 400) {
                            // Keep non-blocking; still show user names if available
                            setError((prev) => prev ?? 'Missing profile query.');
                        }
                    }
                }

                if (!firstName && !lastName && !qrCode) {
                    setError('Failed to load user data. Please try again.');
                }

                setUser({
                    firstName,
                    lastName,
                    qrCode,
                });
            } catch (error) {
                setError('Failed to load user data. Please try again.');
            } finally {
                setLoading(false);
            }
        };

        fetchUserData();
    }, [userId, getToken]);

    const handleCopy = async () => {
        try {
            const userLink = `${window.location.origin}/welcome/${userId}`;
            await navigator.clipboard.writeText(userLink);
            setCopied(true);
            setTimeout(() => setCopied(false), 1000);
        } catch (error) {
            throw new Error('Failed to copy link');
        }
    };

    const handleShare = async () => {
        if (navigator.share) {
            try {
                const userLink = `${window.location.origin}/welcome/${userId}`;
                await navigator.share({
                    title: 'My QR Code',
                    url: userLink,
                });
            } catch (error) {
                throw new Error('Failed to share link');
            }
        } else {
            handleCopy();
        }
    };

    if (loading) {
        const loadingContent = (
            <div className="flex justify-center items-center h-32">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-brand-green dark:border-brand-gold"></div>
                <p className="ml-4 text-gray-600 dark:text-gray-400">Loading user data...</p>
            </div>
        );
        return embedded ? loadingContent : (
            <div className="bg-white dark:bg-darkBg-card rounded-lg shadow-sm p-4 sm:p-6 md:p-8 border border-gray-100 dark:border-darkBorder-light">
                {loadingContent}
            </div>
        );
    }

    if (error) {
        const errorContent = (
            <div className="flex justify-center items-center py-6">
                <div className="text-center">
                    <p className="text-red-500 dark:text-red-400 mb-4 font-medium">{error}</p>
                    <div className="space-x-2">
                        <button
                            onClick={() => window.location.reload()}
                            className="px-4 py-2 bg-brand-green dark:bg-brand-gold text-white dark:text-darkBg-main rounded hover:opacity-90 transition font-medium"
                        >
                            Retry
                        </button>
                        <button
                            onClick={() => {
                                router.push('/logout');
                            }}
                            className="px-4 py-2 bg-red-500 dark:bg-red-600 text-white rounded hover:opacity-90 transition font-medium"
                        >
                            Re-login
                        </button>
                    </div>
                </div>
            </div>
        );
        return embedded ? errorContent : (
            <div className="bg-white dark:bg-darkBg-card rounded-lg shadow-sm p-4 sm:p-6 md:p-8 border border-gray-100 dark:border-darkBorder-light">
                {errorContent}
            </div>
        );
    }

    const userLink = `${typeof window === 'undefined' ? '' : window.location.origin}/welcome/${userId}`;


    return (
        <div className={embedded ? "" : cn(DASHBOARD_SURFACE, "overflow-hidden")}>
            {/* Header with Profile Link */}
            {!isCompact && (
            <div className="px-4 py-3 border-b border-gray-100 dark:border-darkBorder-light flex justify-end">
    <button
        onClick={() => window.location.href = `${window.location.origin}/welcome/${userId}`}
        className="flex items-center gap-2 px-4 py-2 rounded-full border-2 border-brand-green dark:border-brand-gold text-brand-green dark:text-brand-gold hover:bg-brand-green/5 dark:hover:bg-brand-gold/5 transition-colors text-sm font-medium"
    >
        <User size={18} />
        <span>See your profile page</span>
    </button>
</div>
            )}

            {isCompact && (
                <div className="flex items-center justify-between gap-3 border-b border-gray-100 px-4 py-3 dark:border-darkBorder-light">
                    <h3 className="truncate text-sm font-semibold text-[#00313A] dark:text-white">Receive</h3>
                    <button
                        type="button"
                        onClick={() => window.location.href = `${window.location.origin}/welcome/${userId}`}
                        className="text-xs font-semibold text-brand-green transition-opacity hover:opacity-70 dark:text-brand-gold"
                    >
                        Profile
                    </button>
                </div>
            )}

            {/* QR Code Section */}
            <div className="p-4 flex flex-col items-center">
                <div className="bg-brand-green/10 dark:bg-brand-gold/10 border-2 border-brand-green dark:border-brand-gold p-4 rounded-2xl mb-4">
                    {user.qrCode ? (
                        <img
                            src={user.qrCode}
                            alt="QR Code"
                            className={`${isCompact ? "w-36" : "w-40 sm:w-44"} h-auto object-contain`}
                        />
                    ) : (
                        <div className={`${isCompact ? "w-36 h-36" : "w-40 sm:w-44 h-40 sm:h-44"} bg-gray-300 rounded-lg flex items-center justify-center`}>
                            <span className="text-gray-600">No QR Code</span>
                        </div>
                    )}
                </div>

                {/* Share Link Section */}
                <div className={`w-full max-w-2xl ${isCompact ? "" : "mb-4"}`}>
                    <div className="flex flex-row items-center gap-2 bg-gray-50 dark:bg-darkBg-interactive rounded-2xl p-2 border border-gray-200 dark:border-darkBorder-light">
                        <input
                            type="text"
                            value={userLink}
                            readOnly
                            className="flex-1 bg-transparent text-xs sm:text-sm text-gray-600 dark:text-gray-300 outline-none min-w-0 text-ellipsis"
                        />
                        <div className="flex gap-2">
                            <button
                                onClick={handleCopy}
                                className={`flex items-center justify-center w-10 h-10 rounded-full transition text-white dark:text-brand-gold bg-[#00313A] dark:bg-darkBg-overlay hover:bg-[#004D5C] dark:hover:bg-darkBg-main`}
                                aria-label={copied ? "Copied" : "Copy"}
                                title={copied ? "Copied" : "Copy"}
                            >
                                {copied ? <Check size={18} /> : <Copy size={18} />}
                            </button>
                            <button
                                onClick={handleShare}
                                className="flex items-center justify-center w-10 h-10 rounded-full bg-[#00313A] dark:bg-darkBg-overlay hover:bg-[#004D5C] dark:hover:bg-darkBg-main transition text-white dark:text-brand-gold"
                                aria-label="Share"
                                title="Share"
                            >
                                <Share2 size={18} />
                            </button>
                        </div>
                    </div>
                </div>

                {/* Action Buttons — the dashboard hero already carries these */}
                {!isCompact && (
                <div className="w-full grid grid-cols-4 gap-2">
                    <button
                        onClick={() => router.push('/home/transfer')}
                        className="flex flex-col items-center justify-center gap-1 p-2 sm:p-3 rounded-xl border-2 border-gray-200 dark:border-darkBorder-light hover:border-brand-green dark:hover:border-brand-gold hover:bg-brand-green/5 dark:hover:bg-brand-gold/5 transition-colors group"
                    >
                        <Send size={24} className="text-green-500 dark:text-brand-gold group-hover:text-brand-green dark:group-hover:text-brand-gold" />
                        <span className="text-[10px] sm:text-sm font-normal text-gray-700 dark:text-gray-300">Send</span>
                    </button>

                    <button 
                        onClick={() => router.push('/home/request')}
                        className="flex flex-col items-center justify-center gap-1 p-2 sm:p-3 rounded-xl border-2 border-gray-200 dark:border-darkBorder-light hover:border-brand-green dark:hover:border-brand-gold hover:bg-brand-green/5 dark:hover:bg-brand-gold/5 transition-colors group"
                    >
                        <Download size={24} className="text-green-500 dark:text-brand-gold group-hover:text-brand-green dark:group-hover:text-brand-gold" />
                        <span className="text-[10px] sm:text-sm font-normal text-gray-700 dark:text-gray-300">Request</span>
                    </button>

                    <button
                        onClick={() => router.push('/home/scan')}
                        className="flex flex-col items-center justify-center gap-1 p-2 sm:p-3 rounded-xl border-2 border-gray-200 dark:border-darkBorder-light hover:border-brand-green dark:hover:border-brand-gold hover:bg-brand-green/5 dark:hover:bg-brand-gold/5 transition-colors group"
                    >
                        <QrCode size={24} className="text-green-500 dark:text-brand-gold group-hover:text-brand-green dark:group-hover:text-brand-gold" />
                        <span className="text-[10px] sm:text-sm font-normal text-gray-700 dark:text-gray-300">Scan QR</span>
                    </button>

                    <button
                        onClick={() => setIsTopUpOpen(true)}
                        className="flex flex-col items-center justify-center gap-1 p-2 sm:p-3 rounded-xl border-2 border-gray-200 dark:border-darkBorder-light hover:border-brand-green dark:hover:border-brand-gold hover:bg-brand-green/5 dark:hover:bg-brand-gold/5 transition-colors group"
                    >
                        <Plus size={24} className="text-green-500 dark:text-brand-gold group-hover:text-brand-green dark:group-hover:text-brand-gold" />
                        <span className="text-[10px] sm:text-sm font-normal text-gray-700 dark:text-gray-300 whitespace-nowrap">Top up</span>
                    </button>
                </div>
                )}
            </div>

            <TopUpModal isOpen={isTopUpOpen} onClose={() => setIsTopUpOpen(false)} />
        </div>
    );
};

export default AccountInfo;
