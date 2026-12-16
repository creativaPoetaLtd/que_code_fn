"use client";

import { useParams } from 'next/navigation';
import { Header } from '@/components/Header';
import Navigation from '@/components/Navigation';
import { useSidebar } from '@/context/SidebarContext';
import { cn } from '@/lib/utils';
import { useAccent } from '@/hooks/use-accent';
import { useUserInfo } from '@/hooks/use-user-info';
import WalletView from '@/components/Wallet/WalletView';

export default function WalletPage() {
  const params = useParams();
  const userId = params?.userId as string;
  const { isExpanded } = useSidebar();
  const accent = useAccent();
  const { accountType } = useUserInfo();
  const entityType = accountType === 'organization' ? 'organization' : 'user';

  return (
    <div className={`flex min-h-screen bg-gray-50 ${accent.darkBgPage}`}>
      {/* Sidebar navigation */}
      <Navigation />
      {/* Main content */}
      <div
        className={cn(
          'flex-1 min-w-0 transition-all duration-300',
          isExpanded ? 'lg:ml-64' : 'lg:ml-20'
        )}
      >
        {/* Header */}
        <div className="px-4 lg:px-6 pt-3 lg:pt-5">
          <Header />
        </div>

        {/* Page Content: WalletView brings its own compact title row */}
        <div className="px-4 lg:px-6 pt-3 pb-24 lg:pb-8">
          <div className="max-w-6xl mx-auto">
            {userId && <WalletView entityId={userId} entityType={entityType} />}
          </div>
        </div>
      </div>
    </div>
  );
}
