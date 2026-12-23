"use client";

import React from 'react';
import { useRouter } from 'next/navigation';
import { Send, HandCoins, QrCode, ScanLine, WalletCards } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAccent } from '@/hooks/use-accent';

interface QuickActionsProps {
  entityId: string;
  /** Opens the shared wallets list (the Overview tab scrolls to it). */
  onShowShared?: () => void;
  className?: string;
}

/**
 * Quick actions row — deep-links into the existing money flows so the wallet
 * page becomes the hub for send / ask / receive / scan.
 */
export const QuickActions: React.FC<QuickActionsProps> = ({ entityId, onShowShared, className }) => {
  const router = useRouter();
  const accent = useAccent();

  const actions = [
    { key: 'send', label: 'Send', icon: <Send className="w-5 h-5" />, go: () => router.push('/home/transfer') },
    { key: 'ask', label: 'Ask', icon: <HandCoins className="w-5 h-5" />, go: () => router.push('/home/request') },
    { key: 'receive', label: 'Receive', icon: <QrCode className="w-5 h-5" />, go: () => router.push(`/welcome/${entityId}`) },
    { key: 'scan', label: 'Scan', icon: <ScanLine className="w-5 h-5" />, go: () => router.push('/home/scan') },
    {
      key: 'shared',
      label: 'Shared',
      icon: <WalletCards className="w-5 h-5" />,
      go: () =>
        onShowShared
          ? onShowShared()
          : document.getElementById('shared-wallets-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
    },
  ];

  return (
    <div className={cn('grid grid-cols-5 gap-1', className)}>
      {actions.map((a) => (
        <button
          key={a.key}
          type="button"
          onClick={a.go}
          className="flex min-h-[44px] flex-col items-center gap-1.5 rounded-xl py-2.5 transition-colors hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-green dark:hover:bg-white/[0.04] dark:focus-visible:ring-brand-gold"
        >
          <span className={`flex h-11 w-11 items-center justify-center rounded-xl ${accent.lightIconBg} ${accent.lightIconColor}`}>
            {a.icon}
          </span>
          <span className="text-xs font-medium text-gray-800 dark:text-gray-200">{a.label}</span>
        </button>
      ))}
    </div>
  );
};

export default QuickActions;
