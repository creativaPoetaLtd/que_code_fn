"use client";

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { WalletCards, ChevronRight, Lock, ArrowUpFromLine, Plus, Loader2, Mail } from 'lucide-react';
import {
  useGetMySharedWalletsQuery,
  useGetPendingSharedWalletInvitationsQuery,
  useRespondToSharedWalletInvitationMutation,
} from '@/states/sharedWalletSlice';
import { useAccent } from '@/hooks/use-accent';
import { toast } from '@/hooks/use-toast';
import WithdrawFromSharedWalletModal from '@/components/Wallet/WithdrawFromSharedWalletModal';
import CreateSharedWalletModal from '@/components/Wallet/CreateSharedWalletModal';

interface SharedWallet {
  id: string;
  name: string;
  groupId?: string | null;
  memberCount: number;
  withdrawalPolicy?: 'free' | 'approval';
  balance: number;
  currency: string;
}

interface Invitation {
  id: string;
  sharedWalletId: string;
  sharedWalletName?: string;
  invitedByName?: string | null;
  withdrawalPolicy?: 'free' | 'approval' | null;
}

/** One pending invitation with Join / Not now. */
const InvitationRow: React.FC<{ invite: Invitation }> = ({ invite }) => {
  const router = useRouter();
  const [respond] = useRespondToSharedWalletInvitationMutation();
  const [busy, setBusy] = useState<'accept' | 'decline' | null>(null);
  const name = invite.sharedWalletName || 'a shared wallet';

  const answer = async (action: 'accept' | 'decline') => {
    setBusy(action);
    try {
      await respond({ sharedWalletId: invite.sharedWalletId, membershipId: invite.id, action }).unwrap();
      if (action === 'accept') {
        toast({ title: `You joined ${name}` });
        router.push(`/wallets/shared/${invite.sharedWalletId}`);
      } else {
        toast({ title: 'Invitation declined' });
      }
    } catch (err: any) {
      toast({ title: 'Could not answer the invitation', description: err?.data?.message, variant: 'destructive' });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300" aria-hidden="true">
          <Mail className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <p className="text-sm text-gray-900 dark:text-white">
            {invite.invitedByName ? <><span className="font-semibold">{invite.invitedByName}</span> invited you to </> : 'You’re invited to '}
            <span className="font-semibold">{name}</span>
          </p>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            {invite.withdrawalPolicy === 'free'
              ? 'Any member can withdraw from it'
              : invite.withdrawalPolicy === 'approval'
              ? 'Withdrawals need the other members to approve'
              : 'Shared wallet'}
          </p>
        </div>
      </div>
      <div className="flex gap-2 sm:shrink-0">
        <button
          type="button"
          onClick={() => answer('decline')}
          disabled={!!busy}
          className="inline-flex h-9 flex-1 items-center justify-center rounded-lg border border-gray-300 bg-white px-3 text-[13px] font-medium text-gray-900 hover:bg-gray-50 disabled:opacity-60 dark:border-darkBorder-medium dark:bg-darkBg-card dark:text-white sm:flex-none"
        >
          {busy === 'decline' && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
          Not now
        </button>
        <button
          type="button"
          onClick={() => answer('accept')}
          disabled={!!busy}
          className="inline-flex h-9 flex-1 items-center justify-center rounded-lg bg-[#0A7A16] px-3 text-[13px] font-semibold text-white hover:bg-[#086512] disabled:opacity-60 dark:bg-brand-gold dark:text-darkBg-main sm:flex-none"
        >
          {busy === 'accept' && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
          Join
        </button>
      </div>
    </div>
  );
};

export const SharedWallets: React.FC = () => {
  const accent = useAccent();
  const { data, isLoading } = useGetMySharedWalletsQuery(undefined);
  const { data: invitesData } = useGetPendingSharedWalletInvitationsQuery(undefined);
  const [withdrawTarget, setWithdrawTarget] = useState<SharedWallet | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  const wallets: SharedWallet[] = data?.data ?? [];
  const invites: Invitation[] = invitesData?.data ?? [];

  if (isLoading) return null;

  const cardBase = `bg-white ${accent.darkBgCard} border border-gray-100 dark:border-white/[0.06]`;

  return (
    <section id="shared-wallets-section" aria-labelledby="shared-wallets-title" className={`${cardBase} overflow-hidden rounded-2xl scroll-mt-4`}>
      <div className="flex items-center justify-between px-4 pt-3.5 pb-2">
        <div className="flex items-center gap-2">
          <h2 id="shared-wallets-title" className="text-[15px] font-semibold text-gray-900 dark:text-white">Shared wallets</h2>
          {wallets.length > 0 && (
            <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${accent.lightIconBg} ${accent.lightIconColor}`}>
              {wallets.length}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => setShowCreate(true)}
          className={`inline-flex h-8 items-center gap-1 text-xs font-semibold px-2.5 rounded-lg ${accent.lightIconBg} ${accent.lightIconColor} hover:opacity-80 transition-opacity`}
        >
          <Plus className="w-3.5 h-3.5" /> New
        </button>
      </div>

      {invites.length > 0 && (
        <div className="divide-y divide-amber-100 border-t border-amber-100 bg-amber-50/50 dark:divide-white/[0.06] dark:border-white/[0.06] dark:bg-amber-500/[0.04]">
          {invites.map((inv) => <InvitationRow key={inv.id} invite={inv} />)}
        </div>
      )}

      {wallets.length === 0 ? (
        <div className="px-4 pb-4 pt-1">
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Pool money with a few people, like rent, a trip or family savings. No group chat needed.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-gray-100 dark:divide-white/[0.06] border-t border-gray-100 dark:border-white/[0.06]">
          {wallets.map((w) => (
            <li key={w.id} className="flex items-center gap-1 pr-2 hover:bg-gray-50 dark:hover:bg-white/[0.03]">
              <Link
                href={`/wallets/shared/${w.id}`}
                className="flex min-w-0 flex-1 items-center gap-3 px-4 py-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-green"
              >
                <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${accent.lightIconBg} ${accent.lightIconColor}`} aria-hidden="true">
                  <WalletCards className="w-4 h-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-gray-900 dark:text-white truncate">{w.name}</span>
                  <span className="block text-xs text-gray-500 dark:text-gray-400 truncate">
                    {w.memberCount} {w.memberCount === 1 ? 'member' : 'members'}
                    {w.withdrawalPolicy === 'approval' && (
                      <span className="inline-flex items-center gap-0.5 ml-1.5">
                        <Lock className="w-2.5 h-2.5" aria-hidden="true" /> Approval needed
                      </span>
                    )}
                  </span>
                </span>
                <span className="text-sm font-semibold text-gray-900 dark:text-white shrink-0">
                  {w.balance.toLocaleString()} {w.currency}
                </span>
                <ChevronRight className="w-4 h-4 text-gray-400 shrink-0" aria-hidden="true" />
              </Link>
              <button
                type="button"
                onClick={() => setWithdrawTarget(w)}
                disabled={w.balance <= 0}
                title={w.withdrawalPolicy === 'approval' ? 'Ask to withdraw' : 'Withdraw'}
                aria-label={`${w.withdrawalPolicy === 'approval' ? 'Ask to withdraw from' : 'Withdraw from'} ${w.name}`}
                className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${accent.lightIconBg} ${accent.lightIconColor} hover:opacity-80 transition-opacity disabled:opacity-40`}
              >
                <ArrowUpFromLine className="w-4 h-4" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {withdrawTarget && (
        <WithdrawFromSharedWalletModal
          isOpen={!!withdrawTarget}
          onClose={() => setWithdrawTarget(null)}
          sharedWalletId={withdrawTarget.id}
          walletName={withdrawTarget.name}
          balance={withdrawTarget.balance}
          currency={withdrawTarget.currency}
          withdrawalPolicy={withdrawTarget.withdrawalPolicy || 'approval'}
          memberCount={withdrawTarget.memberCount}
        />
      )}

      <CreateSharedWalletModal isOpen={showCreate} onClose={() => setShowCreate(false)} />
    </section>
  );
};

export default SharedWallets;
