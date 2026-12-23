'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import axios from 'axios';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  Copy,
  Download,
  ExternalLink,
  EyeOff,
  Facebook,
  HandCoins,
  Instagram,
  Linkedin,
  MapPin,
  Phone,
  ReceiptText,
  Settings,
  Share2,
  Store,
  Ticket,
  Twitter,
  Users,
  Wallet as WalletIcon,
  UserRound,
} from 'lucide-react';
import baseUrl from '@/helpers/baseUrl';
import { getMyProfileSummary, ProfileSummary } from '@/helpers/api';
import { useAuthToken } from '@/hooks/use-auth-token';
import { useUserInfo } from '@/hooks/use-user-info';
import { useAccent } from '@/hooks/use-accent';
import { toast } from '@/hooks/use-toast';
import { BackButton } from '@/components/shared/BackButton';
import { UserAvatar } from '@/components/UserAvatar';
import type { ProfileData } from '@/types/settings.types';

interface Identity {
  name: string;
  firstName: string;
  lastName: string;
  phone: string;
  categoryName: string;
}

/** The profile as GET /profiles returns it; the shared type predates logo and social links. */
type PublicProfile = Partial<ProfileData> & {
  logo?: string;
  instagram?: string;
  facebook?: string;
  twitter?: string;
  linkedin?: string;
};

interface GalleryThumb {
  id: string;
  imageUrl: string;
  caption?: string;
}

/** A switch counts as on unless it was explicitly turned off, the same rule the public page uses. */
const shown = (value: boolean | undefined) => value !== false;

const money = (value: number, currency: string) =>
  `${currency} ${Number(value || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;

const secondaryButton =
  'inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 text-[13px] font-medium text-gray-900 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-darkBorder-medium dark:bg-darkBg-card dark:text-white dark:hover:bg-white/5';

/**
 * The owner's own profile: how others see them, a way to share it, and a private summary.
 * Nothing here is edited in place; every change goes through Settings.
 */
export default function MyProfileView() {
  const { getToken } = useAuthToken();
  const { userId, accountType } = useUserInfo();
  const accent = useAccent();
  const isOrg = accountType === 'organization';

  const [identity, setIdentity] = useState<Identity | null>(null);
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [gallery, setGallery] = useState<GalleryThumb[]>([]);
  const [summary, setSummary] = useState<ProfileSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [copied, setCopied] = useState(false);
  const [publicUrl, setPublicUrl] = useState('');

  useEffect(() => {
    if (userId) setPublicUrl(`${window.location.origin}/welcome/${userId}`);
  }, [userId]);

  useEffect(() => {
    // The token loads after mount; the app's auth guard handles a missing one.
    if (!userId) return;
    const controller = new AbortController();
    const token = getToken();
    const headers = token ? { Authorization: `Bearer ${token}` } : {};
    const opts = { headers, signal: controller.signal };
    setLoading(true);
    setError(null);

    const loadIdentity = async (): Promise<Identity> => {
      if (isOrg) {
        const { data } = await axios.get(`${baseUrl}/organizations/${userId}`, opts);
        return { name: data.name || 'Organization', firstName: data.name || '', lastName: '', phone: data.contactPhone || '', categoryName: data.Category?.name || '' };
      }
      const { data } = await axios.get(`${baseUrl}/users/${userId}`, opts);
      return {
        name: `${data.firstName || ''} ${data.lastName || ''}`.trim() || 'You',
        firstName: data.firstName || '',
        lastName: data.lastName || '',
        phone: data.phone || '',
        categoryName: '',
      };
    };

    const profileQuery = isOrg ? `organizationId=${userId}` : `userId=${userId}`;
    const galleryUrl = isOrg ? `${baseUrl}/organizations/${userId}/gallery` : `${baseUrl}/profiles/${userId}/gallery`;

    Promise.all([
      loadIdentity(),
      axios.get(`${baseUrl}/profiles?${profileQuery}`, opts).then((r) => r.data).catch(() => ({})),
      axios.get(galleryUrl, opts).then((r) => (Array.isArray(r.data?.items) ? r.data.items : [])).catch(() => []),
      getMyProfileSummary({ signal: controller.signal }).catch(() => null),
    ])
      .then(([who, prof, items, sum]) => {
        setIdentity(who);
        setProfile(prof || {});
        setGallery(items);
        setSummary(sum);
      })
      .catch((err) => {
        if (axios.isCancel(err)) return;
        console.error('Failed to load profile:', err);
        setError('We couldn’t load your profile.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [userId, isOrg, getToken, reloadToken]);

  const cardBase = `bg-white ${accent.darkBgCard} border border-gray-100 dark:border-white/[0.06]`;

  // ── What the public sees ─────────────────────────────────────────────────
  const p: PublicProfile = profile || {};
  const photo = isOrg ? p.logo || p.profileImage : p.profileImage;
  const showPhoto = shown(isOrg ? p.showLogoOnWelcome : p.showProfileImageOnWelcome);
  const location = [p.district, p.sector, p.province].filter(Boolean).join(', ');
  const socials = [
    { key: 'instagram', url: p.instagram, Icon: Instagram, label: 'Instagram' },
    { key: 'facebook', url: p.facebook, Icon: Facebook, label: 'Facebook' },
    { key: 'twitter', url: p.twitter, Icon: Twitter, label: 'Twitter / X' },
    { key: 'linkedin', url: p.linkedin, Icon: Linkedin, label: 'LinkedIn' },
  ].filter((s) => !!s.url);

  /** Sections that have something to show but are switched off for visitors. */
  const hidden = useMemo(() => {
    if (!profile) return [];
    const list: string[] = [];
    if (photo && !showPhoto) list.push(isOrg ? 'logo' : 'photo');
    if (p.statusMessage && !shown(p.showStatusMessageOnWelcome)) list.push('status');
    if (identity?.phone && !shown(p.showPhoneOnWelcome)) list.push('phone');
    if (location && !shown(p.showLocationOnWelcome)) list.push('location');
    if (socials.length > 0 && !shown(p.showSocialLinksOnWelcome)) list.push('social links');
    if (gallery.length > 0 && !shown(p.showGalleryOnWelcome)) list.push('gallery');
    if (!shown(p.showSendMoneyOnWelcome)) list.push('send money button');
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile, identity, gallery.length]);

  // ── Profile completeness ─────────────────────────────────────────────────
  const checklist = useMemo(() => {
    const items = [
      { label: isOrg ? 'Add your logo' : 'Add a profile photo', done: !!photo },
      { label: 'Write a status message', done: !!p.statusMessage },
      { label: 'Add your location', done: !!(p.district || p.province) },
      { label: 'Link a social account', done: socials.length > 0 },
    ];
    if (isOrg) items.push({ label: 'Add photos to your gallery', done: gallery.length > 0 });
    else items.push({ label: 'Set your transaction PIN', done: !!summary?.hasPinSet });
    return items;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile, gallery.length, summary, isOrg]);
  const doneCount = checklist.filter((c) => c.done).length;

  // ── Share ────────────────────────────────────────────────────────────────
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(publicUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast({ title: 'Couldn’t copy the link', description: publicUrl, variant: 'destructive' });
    }
  };

  const shareLink = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: identity?.name || 'My profile', url: publicUrl });
      } catch {
        // Closing the share sheet is not an error.
      }
      return;
    }
    copyLink();
  };

  const header = (
    <div className="flex items-center gap-2">
      <BackButton label="" className="px-2" />
      <h1 className="flex-1 truncate text-xl lg:text-2xl font-bold text-gray-900 dark:text-white">Profile</h1>
      <Link href="/settings" className={secondaryButton}>
        <Settings className="h-4 w-4" />
        <span className="hidden sm:inline">Edit in Settings</span>
        <span className="sr-only sm:hidden">Edit in Settings</span>
      </Link>
    </div>
  );

  if (loading) {
    return (
      <div className="space-y-4" aria-busy="true">
        {header}
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-12 lg:gap-4">
          <div className="h-64 rounded-2xl bg-gray-200 dark:bg-white/[0.04] animate-pulse lg:col-span-7" />
          <div className="h-64 rounded-2xl bg-gray-200 dark:bg-white/[0.04] animate-pulse lg:col-span-5" />
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-28 rounded-2xl bg-gray-200 dark:bg-white/[0.04] animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !identity) {
    return (
      <div className="space-y-4">
        {header}
        <div className={`rounded-2xl p-10 text-center ${cardBase}`}>
          <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-gray-100 text-gray-500 dark:bg-white/10 dark:text-gray-400">
            <AlertCircle className="h-5 w-5" />
          </span>
          <p className="mt-3 text-sm font-semibold text-gray-900 dark:text-white">{error || 'We couldn’t load your profile.'}</p>
          <button type="button" onClick={() => setReloadToken((n) => n + 1)} className={`${secondaryButton} mt-4`}>
            Try again
          </button>
        </div>
      </div>
    );
  }

  const currency = summary?.month.currency || 'RWF';

  return (
    <div className="space-y-4">
      {header}

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12 lg:gap-4">
        {/* How others see you: the same fields and switches as the public page */}
        <section aria-labelledby="public-card-title" className={`rounded-2xl ${cardBase} p-4 lg:p-5 lg:col-span-7`}>
          <div className="flex items-center justify-between gap-2">
            <h2 id="public-card-title" className="text-[13px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
              How others see you
            </h2>
            <Link href={publicUrl ? `/welcome/${userId}` : '#'} className={`inline-flex items-center gap-1 text-[13px] font-semibold ${accent.lightIconColor} hover:underline`}>
              View as visitor <ExternalLink className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="mt-4 flex items-start gap-4">
            {showPhoto && photo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={photo} alt="" className="h-20 w-20 shrink-0 rounded-full object-cover ring-2 ring-white dark:ring-white/10" />
            ) : (
              <UserAvatar
                firstName={identity.firstName}
                lastName={identity.lastName}
                userType={isOrg ? 'organization' : 'user'}
                className="h-20 w-20 shrink-0 text-xl"
                disableClick
              />
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-xl font-bold text-gray-900 dark:text-white">{identity.name}</p>
              {isOrg && identity.categoryName && shown(p.showCategoryOnWelcome) && (
                <p className="text-sm text-gray-500 dark:text-gray-400">{identity.categoryName}</p>
              )}
              {p.statusMessage && shown(p.showStatusMessageOnWelcome) && (
                <p className="mt-1 text-sm text-gray-700 dark:text-gray-300">{p.statusMessage}</p>
              )}
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-gray-500 dark:text-gray-400">
                {location && shown(p.showLocationOnWelcome) && (
                  <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" />{location}</span>
                )}
                {identity.phone && shown(p.showPhoneOnWelcome) && (
                  <span className="inline-flex items-center gap-1"><Phone className="h-3.5 w-3.5" />{identity.phone}</span>
                )}
              </div>
              {socials.length > 0 && shown(p.showSocialLinksOnWelcome) && (
                <div className="mt-3 flex gap-2">
                  {socials.map(({ key, url, Icon, label }) => (
                    <a
                      key={key}
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={label}
                      className="flex h-8 w-8 items-center justify-center rounded-full border border-gray-200 text-gray-600 hover:bg-gray-50 dark:border-white/10 dark:text-gray-300 dark:hover:bg-white/5"
                    >
                      <Icon className="h-4 w-4" />
                    </a>
                  ))}
                </div>
              )}
            </div>
          </div>

          {gallery.length > 0 && shown(p.showGalleryOnWelcome) && (
            <div className="mt-4 grid grid-cols-4 gap-2">
              {gallery.slice(0, 4).map((item) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={item.id} src={item.imageUrl} alt={item.caption || ''} className="aspect-square w-full rounded-xl object-cover" />
              ))}
            </div>
          )}

          {hidden.length > 0 && (
            <p className="mt-4 flex items-start gap-1.5 rounded-xl bg-gray-50 px-3 py-2 text-[13px] text-gray-600 dark:bg-white/[0.04] dark:text-gray-400">
              <EyeOff className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                Hidden from visitors: {hidden.join(', ')}.{' '}
                <Link href="/settings" className={`font-semibold ${accent.lightIconColor} hover:underline`}>Change in Settings</Link>
              </span>
            </p>
          )}
        </section>

        {/* Share */}
        <section aria-labelledby="share-title" className={`rounded-2xl ${cardBase} p-4 lg:p-5 lg:col-span-5`}>
          <h2 id="share-title" className="text-[13px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
            Share your profile
          </h2>
          <div className="mt-4 flex items-center gap-4">
            {p.qrCode ? (
              // White behind the code so phones can scan it in dark mode too.
              // eslint-disable-next-line @next/next/no-img-element
              <img src={p.qrCode} alt="QR code for your public profile" className="h-32 w-32 shrink-0 rounded-xl bg-white p-1.5 ring-1 ring-gray-200 dark:ring-white/10" />
            ) : (
              <div className="flex h-32 w-32 shrink-0 items-center justify-center rounded-xl bg-gray-50 text-center text-xs text-gray-400 dark:bg-white/[0.04]">
                No QR code yet
              </div>
            )}
            <p className="text-sm text-gray-600 dark:text-gray-400">
              People can scan this or open your link to see your profile and send you money.
            </p>
          </div>

          <div className="mt-4 flex items-center gap-2 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 dark:border-white/10 dark:bg-white/[0.04]">
            <span className="min-w-0 flex-1 truncate text-[13px] text-gray-700 dark:text-gray-300">{publicUrl}</span>
          </div>

          <div className="mt-3 grid grid-cols-3 gap-2">
            <button type="button" onClick={copyLink} className={secondaryButton}>
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
            <button type="button" onClick={shareLink} className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-lg px-3 text-[13px] font-semibold text-white ${accent.solidDark}`}>
              <Share2 className="h-4 w-4" /> Share
            </button>
            {p.qrCode ? (
              <a href={p.qrCode} download={`${identity.name.replace(/\s+/g, '-').toLowerCase() || 'profile'}-qr.png`} className={secondaryButton}>
                <Download className="h-4 w-4" /> QR
              </a>
            ) : (
              <button type="button" disabled className={secondaryButton}>
                <Download className="h-4 w-4" /> QR
              </button>
            )}
          </div>
        </section>
      </div>

      {/* Only you see this */}
      <section aria-labelledby="private-title" className="space-y-3">
        <div className="flex items-baseline justify-between gap-2">
          <h2 id="private-title" className="text-[13px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
            Only you see this
          </h2>
          {summary?.memberSince && (
            <span className="text-[13px] text-gray-500 dark:text-gray-400">
              Member since {new Date(summary.memberSince).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
            </span>
          )}
        </div>

        {summary ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard cardBase={cardBase} title="This month" href="/transactions">
              <div className="space-y-1.5">
                <p className="flex items-center justify-between gap-2 text-sm">
                  <span className="inline-flex items-center gap-1 text-gray-500 dark:text-gray-400"><ArrowDownLeft className="h-3.5 w-3.5 text-green-600 dark:text-green-400" />In</span>
                  <span className="font-semibold text-gray-900 dark:text-white">{money(summary.month.moneyIn, currency)}</span>
                </p>
                <p className="flex items-center justify-between gap-2 text-sm">
                  <span className="inline-flex items-center gap-1 text-gray-500 dark:text-gray-400"><ArrowUpRight className="h-3.5 w-3.5 text-red-600 dark:text-red-400" />Out</span>
                  <span className="font-semibold text-gray-900 dark:text-white">{money(summary.month.moneyOut, currency)}</span>
                </p>
              </div>
            </StatCard>

            {isOrg && summary.actions ? (
              <>
                <StatCard cardBase={cardBase} title="Your actions" href={`/action/${userId}`}>
                  <BigNumber icon={<Store className="h-4 w-4" />} value={summary.actions.published} label="published" />
                </StatCard>
                <StatCard cardBase={cardBase} title="Sales this month" href={`/action/${userId}`}>
                  <BigNumber icon={<ReceiptText className="h-4 w-4" />} value={summary.actions.salesThisMonth} label={money(summary.actions.salesTotalThisMonth, currency)} />
                </StatCard>
              </>
            ) : (
              <>
                <StatCard cardBase={cardBase} title="Waiting on you">
                  <CountLink href="/home/requests" icon={<HandCoins className="h-3.5 w-3.5" />} count={summary.waiting?.requestsToPay ?? 0} label="requests to pay" />
                  <CountLink href="/home/bills" icon={<ReceiptText className="h-3.5 w-3.5" />} count={summary.waiting?.billSharesDue ?? 0} label="bill shares due" />
                </StatCard>
                <StatCard cardBase={cardBase} title="Your circles">
                  <CountLink href="/contacts" icon={<UserRound className="h-3.5 w-3.5" />} count={summary.circles?.contacts ?? 0} label="contacts" />
                  <CountLink href="/groups" icon={<Users className="h-3.5 w-3.5" />} count={summary.circles?.groups ?? 0} label="groups" />
                  <CountLink href={`/wallet/${userId}`} icon={<WalletIcon className="h-3.5 w-3.5" />} count={summary.circles?.sharedWallets ?? 0} label="shared wallets" />
                </StatCard>
              </>
            )}

            {!isOrg && (
              <StatCard cardBase={cardBase} title="Tickets & passes" href={`/wallet/${userId}`}>
                <BigNumber icon={<Ticket className="h-4 w-4" />} value={summary.tickets ?? 0} label="ready to use" />
              </StatCard>
            )}
          </div>
        ) : (
          <p className={`rounded-2xl p-5 text-sm text-gray-500 dark:text-gray-400 border border-dashed border-gray-200 dark:border-white/[0.06] bg-gray-50 ${accent.darkBgCard}`}>
            Your summary isn’t available right now.
          </p>
        )}

        {/* Profile completeness */}
        <div className={`rounded-2xl ${cardBase} p-4 lg:p-5`}>
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-semibold text-gray-900 dark:text-white">
              Profile {doneCount} of {checklist.length} complete
            </p>
            {doneCount < checklist.length && (
              <Link href="/settings" className={`text-[13px] font-semibold ${accent.lightIconColor} hover:underline`}>
                Finish in Settings
              </Link>
            )}
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-gray-100 dark:bg-white/10" role="progressbar" aria-valuemin={0} aria-valuemax={checklist.length} aria-valuenow={doneCount}>
            <div className={`h-full rounded-full ${accent.isOrg ? 'bg-blue-600' : 'bg-[#0A7A16]'}`} style={{ width: `${(doneCount / checklist.length) * 100}%` }} />
          </div>
          <ul className="mt-3 grid grid-cols-1 gap-x-6 gap-y-1.5 sm:grid-cols-2">
            {checklist.map((item) => (
              <li key={item.label} className={`flex items-center gap-2 text-[13px] ${item.done ? 'text-gray-400 line-through dark:text-gray-500' : 'text-gray-700 dark:text-gray-300'}`}>
                <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full ${item.done ? 'bg-green-100 text-green-700 dark:bg-green-500/15 dark:text-green-300' : 'border border-gray-300 dark:border-white/20'}`}>
                  {item.done && <Check className="h-3 w-3" />}
                </span>
                {item.label}
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}

const StatCard = ({ cardBase, title, href, children }: { cardBase: string; title: string; href?: string; children: React.ReactNode }) => (
  <div className={`rounded-2xl ${cardBase} p-4`}>
    <div className="mb-3 flex items-center justify-between gap-2">
      <h3 className="text-[13px] font-medium text-gray-500 dark:text-gray-400">{title}</h3>
      {href && (
        <Link href={href} className="text-[12px] font-semibold text-gray-500 hover:text-gray-900 hover:underline dark:text-gray-400 dark:hover:text-white">
          View
        </Link>
      )}
    </div>
    <div className="space-y-1.5">{children}</div>
  </div>
);

const BigNumber = ({ icon, value, label }: { icon: React.ReactNode; value: number; label: string }) => (
  <div className="flex items-end gap-2">
    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gray-100 text-gray-600 dark:bg-white/10 dark:text-gray-300">{icon}</span>
    <span className="text-2xl font-bold leading-none text-gray-900 dark:text-white">{value.toLocaleString('en-US')}</span>
    <span className="pb-0.5 text-[13px] text-gray-500 dark:text-gray-400">{label}</span>
  </div>
);

const CountLink = ({ href, icon, count, label }: { href: string; icon: React.ReactNode; count: number; label: string }) => (
  <Link href={href} className="flex items-center justify-between gap-2 rounded-lg px-1 py-0.5 text-sm hover:bg-gray-50 dark:hover:bg-white/5">
    <span className="inline-flex items-center gap-1.5 text-gray-600 dark:text-gray-300">{icon}{label}</span>
    <span className={`font-semibold ${count > 0 ? 'text-gray-900 dark:text-white' : 'text-gray-400 dark:text-gray-500'}`}>{count}</span>
  </Link>
);
