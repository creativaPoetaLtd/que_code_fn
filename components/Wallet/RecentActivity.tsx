"use client";

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowDownLeft, ArrowUpRight, Receipt, ChevronRight, HandCoins, Users } from 'lucide-react';
import { getWalletHistory, downloadTransactionReceipt } from '@/helpers/api';
import { toast } from '@/hooks/use-toast';
import { useAccent } from '@/hooks/use-accent';
import SplitBillHistoryDialog, { splitBillRowInfo } from '@/components/bills/SplitBillHistoryDialog';

interface RecentActivityProps {
  walletId: string;
  entityId: string;
  currency: string;
}

const partyName = (wallet: any): string => {
  if (!wallet) return 'Unknown';
  if (wallet.user) return `${wallet.user.firstName || ''} ${wallet.user.lastName || ''}`.trim() || wallet.user.email || 'User';
  if (wallet.organization) return wallet.organization.name || 'Organization';
  if (wallet.group) return wallet.group.name || 'Group';
  if (wallet.publicContribution) return wallet.publicContribution.title || 'Contribution';
  return 'Unknown';
};

export const RecentActivity: React.FC<RecentActivityProps> = ({ walletId, entityId, currency }) => {
  const router = useRouter();
  const accent = useAccent();
  const [tx, setTx] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState<string | null>(null);
  const [openSplit, setOpenSplit] = useState<any | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getWalletHistory(walletId, { limit: 5 });
      if (res?.success) setTx(res.data?.transactions || []);
    } catch {
      /* non-fatal: activity is supplementary */
    } finally {
      setLoading(false);
    }
  }, [walletId]);

  useEffect(() => {
    if (walletId) load();
  }, [walletId, load]);

  const handleReceipt = async (id: string) => {
    setDownloading(id);
    try {
      await downloadTransactionReceipt(id);
    } catch {
      toast({ title: 'Could not download receipt', variant: 'destructive' });
    } finally {
      setDownloading(null);
    }
  };

  const cardBase = `bg-white ${accent.darkBgCard} border border-gray-100 dark:border-white/[0.06]`;

  return (
    <section className={`${cardBase} overflow-hidden rounded-2xl`}>
      <div className="flex items-center justify-between px-4 pt-3.5 pb-2">
        <div className="flex items-center gap-2">

          <h2 className="text-[15px] font-semibold text-gray-900 dark:text-white">Recent activity</h2>
        </div>
        <button
          onClick={() => router.push(`/transactions`)}
          className={`inline-flex min-h-[32px] items-center gap-1 text-[13px] font-medium ${accent.lightIconColor} hover:underline`}
        >
          View all <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {loading ? (
        <div className="divide-y divide-gray-100 dark:divide-white/[0.06] border-t border-gray-100 dark:border-white/[0.06]">
          {[0, 1, 2].map((i) => (
            <div key={i} className="mx-4 my-2 h-11 rounded-lg bg-gray-200 dark:bg-white/[0.04] animate-pulse" />
          ))}
        </div>
      ) : tx.length === 0 ? (
        <p className="px-4 pb-5 pt-2 text-sm text-gray-500 dark:text-gray-400">
          No transactions yet.
        </p>
      ) : (
        <div className="divide-y divide-gray-100 dark:divide-white/[0.06] border-t border-gray-100 dark:border-white/[0.06]">
          {tx.map((t) => {
            const split = splitBillRowInfo(t);
            if (split) {
              const covered = split.sign === '';
              return (
                <button
                  key={t.id}
                  onClick={() => setOpenSplit(t)}
                  className="w-full text-left px-4 py-2.5 flex items-center gap-3 hover:bg-gray-50 dark:hover:bg-white/[0.03]"
                >
                  <span
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                      covered
                        ? 'bg-gray-100 text-gray-600 dark:bg-white/[0.06] dark:text-gray-300'
                        : 'bg-green-100 text-green-600 dark:bg-green-500/10 dark:text-green-400'
                    }`}
                  >
                    {covered ? <HandCoins className="w-4 h-4" /> : <Users className="w-4 h-4" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-gray-900 dark:text-white truncate">{split.title}</p>
                    <p className="text-xs text-gray-500 dark:text-gray-400 truncate">
                      {split.subtitle} · {new Date(t.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                  <p className={`text-sm font-semibold shrink-0 ${covered ? 'text-gray-500 dark:text-gray-400' : 'text-green-600 dark:text-green-400'}`}>
                    {split.sign}
                    {Number(split.amount || 0).toLocaleString()} {t.currency || currency}
                  </p>
                </button>
              );
            }
            const outgoing = t.senderWalletId === walletId;
            const other = outgoing ? t.receiverWallet : t.senderWallet;
            const cur = t.currency || currency;
            return (
              <div key={t.id} className="px-4 py-2.5 flex items-center gap-3">
                <span
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                    outgoing
                      ? 'bg-red-100 text-red-600 dark:bg-red-500/10 dark:text-red-400'
                      : 'bg-green-100 text-green-600 dark:bg-green-500/10 dark:text-green-400'
                  }`}
                >
                  {outgoing ? <ArrowUpRight className="w-4 h-4" /> : <ArrowDownLeft className="w-4 h-4" />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-gray-900 dark:text-white truncate">
                    {outgoing ? 'To ' : 'From '}
                    {partyName(other)}
                  </p>
                  <p className="text-xs text-gray-500 dark:text-gray-400 truncate">
                    {outgoing ? 'Sent' : 'Received'} · {new Date(t.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                    {t.status !== 'completed' ? ` · ${t.status}` : ''}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className={`text-sm font-semibold ${outgoing ? 'text-gray-900 dark:text-white' : 'text-green-600 dark:text-green-400'}`}>
                    {outgoing ? '-' : '+'}
                    {Number(t.amount || 0).toLocaleString()} {cur}
                  </p>
                  {t.status === 'completed' && (
                    <button
                      onClick={() => handleReceipt(t.id)}
                      disabled={downloading === t.id}
                      className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 disabled:opacity-50"
                    >
                      <Receipt className="w-3 h-3" /> {downloading === t.id ? '…' : 'Receipt'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {openSplit && <SplitBillHistoryDialog transaction={openSplit} onClose={() => setOpenSplit(null)} />}
    </section>
  );
};

export default RecentActivity;
