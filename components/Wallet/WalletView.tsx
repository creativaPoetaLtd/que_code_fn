"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Wallet as WalletIcon,
  Ticket,
  QrCode,
  AlertCircle,
  Plus,
  Pin,
  PinOff,
  Archive,
  Trash2,
  CreditCard,
  Tag,
  BadgeCheck,
  Bookmark,
  Gift,
  X,
  Eye,
  EyeOff,
  ChevronRight,
  Compass,
  Upload,
  FileText,
  Paperclip,
  ExternalLink,
  Pencil,
  Calendar,
  Hash,
  AlertTriangle,
  MoreHorizontal,
} from 'lucide-react';
import {
  getWalletSummary,
  createWalletItem,
  createWalletItemForm,
  updateWalletItem,
  updateWalletItemForm,
  deleteWalletItem,
} from '@/helpers/api';
import type {
  WalletSummary,
  WalletItem,
  WalletItemType,
  WalletPurchase,
} from '@/types/dashboard';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from '@/hooks/use-toast';
import { useAccent } from '@/hooks/use-accent';
import TicketQrDialog from '@/components/Wallet/TicketQrDialog';
import TransferTicketModal from '@/components/ActionPage/TransferTicketModal';
import QuickActions from '@/components/Wallet/QuickActions';
import RecentActivity from '@/components/Wallet/RecentActivity';
import SpendingInsights from '@/components/Wallet/SpendingInsights';
import Contributions from '@/components/Wallet/Contributions';
import SharedWallets from '@/components/Wallet/SharedWallets';
import BudgetsPanel from '@/components/Wallet/BudgetsPanel';
import IncomingRulesPanel from '@/components/Wallet/IncomingRulesPanel';
import { BackButton } from '@/components/shared/BackButton';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

interface WalletViewProps {
  entityId: string;
  entityType?: 'user' | 'organization';
}

const money = (amount: number, currency = 'RWF') =>
  `${Number(amount || 0).toLocaleString()} ${currency}`;

const daysUntil = (iso?: string | null): number | null => {
  if (!iso) return null;
  return Math.ceil((new Date(iso).getTime() - Date.now()) / (1000 * 60 * 60 * 24));
};

type TicketFilter = 'all' | 'active' | 'used' | 'expired';
type WalletTab = 'overview' | 'tickets' | 'items' | 'budgets';
const ticketBucket = (p: WalletPurchase): Exclude<TicketFilter, 'all'> => {
  const s = p.qrObject?.status;
  if (s === 'used') return 'used';
  if (s === 'expired' || s === 'revoked') return 'expired';
  return 'active';
};

const ITEM_TYPE_META: Record<
  WalletItemType,
  { label: string; plural: string; icon: React.ReactNode; accent: string }
> = {
  voucher: { label: 'Voucher', plural: 'Vouchers', icon: <Tag className="w-5 h-5" />, accent: 'text-amber-600 bg-amber-100 dark:text-amber-400 dark:bg-amber-500/10' },
  pass: { label: 'Pass', plural: 'Passes', icon: <BadgeCheck className="w-5 h-5" />, accent: 'text-emerald-600 bg-emerald-100 dark:text-emerald-400 dark:bg-emerald-500/10' },
  saved_action: { label: 'Saved', plural: 'Saved', icon: <Bookmark className="w-5 h-5" />, accent: 'text-blue-600 bg-blue-100 dark:text-blue-400 dark:bg-blue-500/10' },
  custom_card: { label: 'Card', plural: 'Cards', icon: <CreditCard className="w-5 h-5" />, accent: 'text-purple-600 bg-purple-100 dark:text-purple-400 dark:bg-purple-500/10' },
  transferred_item: { label: 'Received', plural: 'Received', icon: <Gift className="w-5 h-5" />, accent: 'text-pink-600 bg-pink-100 dark:text-pink-400 dark:bg-pink-500/10' },
  action_purchase_ref: { label: 'Purchase', plural: 'Purchases', icon: <Ticket className="w-5 h-5" />, accent: 'text-indigo-600 bg-indigo-100 dark:text-indigo-400 dark:bg-indigo-500/10' },
};

export const WalletView: React.FC<WalletViewProps> = ({
  entityId,
  entityType = 'user',
}) => {
  const accent = useAccent();
  const router = useRouter();
  const [summary, setSummary] = useState<WalletSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [showBalance, setShowBalance] = useState(true);

  const [tab, setTab] = useState<WalletTab>('overview');
  const [explainSetAside, setExplainSetAside] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<WalletItem | null>(null);
  const [ticketFilter, setTicketFilter] = useState<TicketFilter>('all');
  const [itemFilter, setItemFilter] = useState<'all' | WalletItemType>('all');

  const [activeQr, setActiveQr] = useState<WalletPurchase | null>(null);
  const [transferFor, setTransferFor] = useState<WalletPurchase | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [editItem, setEditItem] = useState<WalletItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [newItem, setNewItem] = useState<{
    itemType: WalletItemType;
    title: string;
    subtitle: string;
    expiresAt: string;
    cardNumber: string;
  }>({
    itemType: 'custom_card',
    title: '',
    subtitle: '',
    expiresAt: '',
    cardNumber: '',
  });

  // Attachment for the new item (photo or PDF) + local preview
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [filePreview, setFilePreview] = useState<string | null>(null);
  const fileKind: 'image' | 'pdf' | 'file' | null = !file
    ? null
    : file.type.startsWith('image/')
    ? 'image'
    : file.type === 'application/pdf'
    ? 'pdf'
    : 'file';

  // Viewer for an existing item's attachment
  const [viewFile, setViewFile] = useState<{ url: string; kind: string; name: string } | null>(null);

  const clearFile = () => {
    if (filePreview) URL.revokeObjectURL(filePreview);
    setFile(null);
    setFilePreview(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const onPickFile = (f: File | undefined) => {
    if (!f) return;
    const okType = f.type.startsWith('image/') || f.type === 'application/pdf';
    if (!okType) {
      toast({ title: 'Only images or PDF files are allowed', variant: 'destructive' });
      return;
    }
    if (f.size > 10 * 1024 * 1024) {
      toast({ title: 'File is too large (max 10MB)', variant: 'destructive' });
      return;
    }
    if (filePreview) URL.revokeObjectURL(filePreview);
    setFile(f);
    setFilePreview(URL.createObjectURL(f));
  };

  const cardBase = `bg-white ${accent.darkBgCard} border border-gray-100 dark:border-white/[0.06]`;
  const emptyBase = `text-sm text-gray-500 dark:text-gray-400 bg-gray-50 ${accent.darkBgCard} rounded-2xl p-5 border border-dashed border-gray-200 dark:border-white/[0.06]`;

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setNotFound(false);
    try {
      const res = await getWalletSummary(entityId, entityType);
      if (res?.success) setSummary(res.data);
      else setError(res?.message || 'Failed to load wallet');
    } catch (err: any) {
      // A 404 means this account simply has no wallet yet — show a calm empty
      // state rather than an error, so orgs/users without a wallet aren't alarmed.
      if (err?.response?.status === 404) setNotFound(true);
      else setError(err?.response?.data?.message || err?.message || 'Failed to load wallet');
    } finally {
      setLoading(false);
    }
  }, [entityId, entityType]);

  useEffect(() => {
    if (entityId) load();
  }, [entityId, load]);

  const walletId = summary?.wallet.id;
  const currency = summary?.wallet.currency || 'RWF';
  const hidden = '••••••';

  const ticketCounts = useMemo(() => {
    const c = { all: 0, active: 0, used: 0, expired: 0 } as Record<TicketFilter, number>;
    (summary?.purchases || []).forEach((p) => {
      c.all += 1;
      c[ticketBucket(p)] += 1;
    });
    return c;
  }, [summary]);

  const itemTypeCounts = useMemo(() => {
    const c: Record<string, number> = {};
    (summary?.items || []).forEach((i) => {
      c[i.itemType] = (c[i.itemType] || 0) + 1;
    });
    return c;
  }, [summary]);

  const visiblePurchases = useMemo(
    () => (summary?.purchases || []).filter((p) => ticketFilter === 'all' || ticketBucket(p) === ticketFilter),
    [summary, ticketFilter]
  );
  const visibleItems = useMemo(
    () => (summary?.items || []).filter((i) => itemFilter === 'all' || i.itemType === itemFilter),
    [summary, itemFilter]
  );

  const openAction = (actionId?: string | null) => {
    if (actionId) router.push(`/welcome/${entityId}/action/${actionId}`);
  };

  const resetForm = () =>
    setNewItem({ itemType: 'custom_card', title: '', subtitle: '', expiresAt: '', cardNumber: '' });

  const closeAdd = () => {
    setAddOpen(false);
    setEditItem(null);
    resetForm();
    clearFile();
  };

  const openEdit = (item: WalletItem) => {
    clearFile();
    setEditItem(item);
    setAddOpen(false);
    setNewItem({
      itemType: item.itemType,
      title: item.title,
      subtitle: item.subtitle || '',
      expiresAt: item.expiresAt ? item.expiresAt.slice(0, 10) : '',
      cardNumber: item.metadata?.cardNumber || '',
    });
  };

  const dialogOpen = addOpen || !!editItem;

  const handleSaveItem = async () => {
    if (!walletId || !newItem.title.trim()) return;
    const isCard = newItem.itemType === 'custom_card';
    setSaving(true);
    try {
      let res: any;
      const fields: Record<string, string> = {
        title: newItem.title.trim(),
        subtitle: newItem.subtitle.trim(),
        expiresAt: newItem.expiresAt || '',
      };
      if (isCard && newItem.cardNumber.trim()) fields.cardNumber = newItem.cardNumber.trim();

      if (editItem) {
        // EDIT
        if (file) {
          const fd = new FormData();
          Object.entries(fields).forEach(([k, v]) => fd.append(k, v));
          fd.append('file', file);
          res = await updateWalletItemForm(editItem.id, fd);
        } else {
          res = await updateWalletItem(editItem.id, {
            ...fields,
            subtitle: fields.subtitle || null,
            expiresAt: fields.expiresAt || null,
          });
        }
      } else {
        // ADD
        if (file) {
          const fd = new FormData();
          fd.append('itemType', newItem.itemType);
          Object.entries(fields).forEach(([k, v]) => v && fd.append(k, v));
          fd.append('file', file);
          res = await createWalletItemForm(walletId, fd);
        } else {
          res = await createWalletItem(walletId, {
            itemType: newItem.itemType,
            ...fields,
            subtitle: fields.subtitle || null,
            expiresAt: fields.expiresAt || null,
          });
        }
      }

      if (res?.success) {
        toast({ title: editItem ? 'Item updated' : 'Added to wallet' });
        closeAdd();
        load();
      } else {
        toast({ title: res?.message || 'Could not save item', variant: 'destructive' });
      }
    } catch (err: any) {
      toast({ title: err?.response?.data?.message || 'Could not save item', variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const mutateItem = async (fn: () => Promise<any>) => {
    try {
      await fn();
      load();
    } catch {
      toast({ title: 'Could not update item', variant: 'destructive' });
    }
  };

  // ── Small building blocks ──────────────────────────────────────────────
  const Pill = ({
    active,
    onClick,
    children,
    count,
  }: {
    active: boolean;
    onClick: () => void;
    children: React.ReactNode;
    count?: number;
  }) => (
    <button
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-full border transition-colors ${
        active
          ? `${accent.ring} ${accent.text} ${accent.lightIconBg}`
          : 'border-gray-200 dark:border-white/10 text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200'
      }`}
    >
      {children}
      {count != null && (
        <span className={`text-[10px] ${active ? '' : 'opacity-70'}`}>{count}</span>
      )}
    </button>
  );

  // ── Layout pieces ──────────────────────────────────────────────────────
  const balanceBg = accent.isOrg ? 'bg-blue-700' : 'bg-[#0A7A16]';
  const title = entityType === 'organization' ? 'Organization wallet' : 'Wallet';

  const header = (
    <div className="flex items-center gap-2">
      <BackButton label="" className="px-2" />
      <h1 className="flex-1 truncate text-xl lg:text-2xl font-bold text-gray-900 dark:text-white">{title}</h1>
      {summary && (
        <button
          type="button"
          onClick={() => setShowBalance((s) => !s)}
          aria-pressed={!showBalance}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 text-[13px] font-medium text-gray-900 hover:bg-gray-50 dark:border-darkBorder-medium dark:bg-darkBg-card dark:text-white dark:hover:bg-white/5"
        >
          {showBalance ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          <span className="hidden sm:inline">{showBalance ? 'Hide balance' : 'Show balance'}</span>
          <span className="sr-only sm:hidden">{showBalance ? 'Hide balance' : 'Show balance'}</span>
        </button>
      )}
    </div>
  );

  if (loading) {
    return (
      <div className="space-y-4">
        {header}
        <div className="flex flex-col gap-3 lg:flex-row">
          <div className="h-36 flex-1 rounded-2xl bg-gray-200 dark:bg-white/[0.04] animate-pulse" />
          <div className="h-24 lg:h-36 lg:w-[430px] rounded-2xl bg-gray-200 dark:bg-white/[0.04] animate-pulse" />
        </div>
        <div className="h-10 w-80 max-w-full rounded-lg bg-gray-200 dark:bg-white/[0.04] animate-pulse" />
        <div className="h-64 rounded-2xl bg-gray-200 dark:bg-white/[0.04] animate-pulse" />
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="space-y-4">
        {header}
        <div className={`rounded-2xl p-10 text-center ${cardBase}`}>
          <div className={`w-14 h-14 mx-auto rounded-2xl flex items-center justify-center ${accent.lightIconBg}`}>
            <WalletIcon className={`w-7 h-7 ${accent.lightIconColor}`} />
          </div>
          <h3 className="mt-4 font-semibold text-gray-900 dark:text-white">No wallet yet</h3>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400 max-w-sm mx-auto">
            This {entityType === 'organization' ? 'organization' : 'account'} doesn’t have a wallet yet.
            One is created automatically on the first transaction.
          </p>
          <Button variant="outline" className="mt-5" onClick={load}>
            Refresh
          </Button>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-4">
        {header}
        <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-2xl p-6">
          <div className="flex items-center space-x-2 text-red-700 dark:text-red-300">
            <AlertCircle className="w-5 h-5" />
            <span className="font-medium">Could not load wallet</span>
          </div>
          <p className="text-red-600 dark:text-red-400 text-sm mt-2">{error}</p>
          <Button variant="outline" className="mt-4" onClick={load}>
            Try again
          </Button>
        </div>
      </div>
    );
  }

  if (!summary) return null;

  const { balanceBreakdown, restrictions, items } = summary;
  const show = (n: number) => (showBalance ? money(n, currency) : `${hidden} ${currency}`);

  // Alerts: set-aside money exceeds balance, or nothing left to spend
  const hasHeld = balanceBreakdown.held > 0;
  const overBudget = balanceBreakdown.restricted > balanceBreakdown.total;
  const lowBalance = balanceBreakdown.total > 0 && balanceBreakdown.available <= 0 && !overBudget;
  const alert = overBudget
    ? `The money you set aside (${balanceBreakdown.restricted.toLocaleString()} ${currency}) is more than your balance (${balanceBreakdown.total.toLocaleString()} ${currency}).`
    : lowBalance
    ? hasHeld
      ? `Nothing is free to spend right now: ${balanceBreakdown.held.toLocaleString()} ${currency} is on hold for scheduled transfers${balanceBreakdown.restricted > 0 ? ' and the rest is set aside' : ''}.`
      : 'All your money is set aside for categories, so nothing is free to spend right now.'
    : null;

  const ticketLabel = (p: WalletPurchase) => {
    if (p.status === 'pending') return { text: 'Payment pending', cls: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300' };
    const bucket = ticketBucket(p);
    if (bucket === 'used') return { text: 'Used', cls: 'bg-gray-100 text-gray-700 dark:bg-white/10 dark:text-gray-300' };
    if (bucket === 'expired') return { text: 'Expired', cls: 'bg-gray-100 text-gray-700 dark:bg-white/10 dark:text-gray-300' };
    return { text: 'Ready to use', cls: 'bg-green-100 text-green-800 dark:bg-green-500/15 dark:text-green-300' };
  };

  const tabs: { id: WalletTab; label: string; count?: number }[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'tickets', label: 'Tickets', count: ticketCounts.all },
    { id: 'items', label: 'Cards & passes', count: items.length },
    { id: 'budgets', label: entityType === 'user' ? 'Budgets & rules' : 'Budgets' },
  ];

  const showShared = () => {
    setTab('overview');
    // Wait for the Overview tab to render before scrolling to it.
    setTimeout(() => document.getElementById('shared-wallets-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  };

  return (
    <div className="space-y-4">
      {header}

      {alert && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 dark:border-amber-900/40 bg-amber-50 dark:bg-amber-900/15 px-4 py-3 text-amber-800 dark:text-amber-300">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
          <p className="text-sm">{alert}</p>
        </div>
      )}

      {/* Balance + quick actions: always the first thing on screen */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-stretch">
        <section aria-label="Balance" className={`flex-1 rounded-2xl ${balanceBg} px-5 py-4 lg:px-6 lg:py-5 text-white`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] opacity-85">Total balance</span>
            {!summary.wallet.isActive && (
              <span className="rounded-full bg-red-500/40 px-2 py-0.5 text-xs font-medium">Wallet inactive</span>
            )}
          </div>
          <div className="mt-0.5 break-words text-[30px] lg:text-[36px] font-bold leading-tight tracking-tight">{show(balanceBreakdown.total)}</div>
          <div className="mt-3 flex flex-wrap gap-x-7 gap-y-2 text-[13px]">
            <div>
              <div className="opacity-80">Available to spend</div>
              <div className="text-[15px] font-semibold">{show(balanceBreakdown.available)}</div>
            </div>
            {balanceBreakdown.restricted > 0 && (
              <div>
                <div className="flex items-center gap-1 opacity-80">
                  Set aside
                  <button
                    type="button"
                    onClick={() => setExplainSetAside((v) => !v)}
                    aria-expanded={explainSetAside}
                    aria-label="What does set aside mean?"
                    className="flex h-5 w-5 items-center justify-center rounded-full bg-white/20 text-[10px] font-bold hover:bg-white/30"
                  >
                    ?
                  </button>
                </div>
                <div className="text-[15px] font-semibold">{show(balanceBreakdown.restricted)}</div>
              </div>
            )}
            {hasHeld && (
              <div>
                <div className="opacity-80">On hold</div>
                <div className="text-[15px] font-semibold">{show(balanceBreakdown.held)}</div>
              </div>
            )}
          </div>
          {explainSetAside && (
            <p className="mt-3 rounded-lg bg-white/15 px-3 py-2 text-xs leading-relaxed">
              Set-aside money is kept for one purpose and can only be spent in its category. Manage it under{' '}
              <button type="button" onClick={() => setTab('budgets')} className="font-semibold underline">
                Budgets
              </button>
              .{hasHeld ? ' On hold is money reserved for scheduled transfers that haven’t gone out yet.' : ''}
            </p>
          )}
        </section>

        {entityType === 'user' && (
          <section aria-label="Quick actions" className={`rounded-2xl p-1.5 lg:w-[430px] lg:self-stretch lg:flex lg:items-center ${cardBase}`}>
            <QuickActions entityId={entityId} onShowShared={showShared} className="w-full" />
          </section>
        )}
      </div>

      {/* Tabs */}
      <div role="tablist" aria-label="Wallet sections" className="flex gap-0.5 overflow-x-auto rounded-lg bg-gray-100 p-0.5 dark:bg-white/5 sm:inline-flex [scrollbar-width:none]">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-3.5 text-[13px] font-medium transition-colors ${
              tab === t.id
                ? 'bg-white text-gray-900 shadow-sm dark:bg-darkBg-card dark:text-white'
                : 'text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white'
            }`}
          >
            {t.label}
            {t.count != null && t.count > 0 && <span className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">{t.count}</span>}
          </button>
        ))}
      </div>

      {/* ── Overview ── */}
      {tab === 'overview' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 lg:items-start">
          <div className="lg:col-span-2">
            <RecentActivity walletId={summary.wallet.id} entityId={entityId} currency={currency} />
          </div>
          <div className="space-y-4">
            <SpendingInsights entityId={entityId} currency={currency} />
            <SharedWallets />
            <Contributions currency={currency} />
          </div>
        </div>
      )}

      {/* ── Tickets ── */}
      {tab === 'tickets' && (
        <div className="space-y-3">
          {ticketCounts.all > 0 && (
            <div className="flex flex-wrap gap-2">
              {(['all', 'active', 'used', 'expired'] as TicketFilter[]).map((f) => (
                <Pill key={f} active={ticketFilter === f} onClick={() => setTicketFilter(f)} count={ticketCounts[f]}>
                  {f === 'all' ? 'All' : f === 'active' ? 'Ready to use' : f === 'used' ? 'Used' : 'Expired'}
                </Pill>
              ))}
            </div>
          )}

          {ticketCounts.all === 0 ? (
            <div className={emptyBase}>
              <p>You haven’t bought any tickets yet.</p>
              <button
                onClick={() => router.push(`/action/${entityId}`)}
                className={`mt-3 inline-flex items-center gap-1.5 text-sm font-semibold px-3 py-1.5 rounded-xl text-white ${accent.solidDark}`}
              >
                <Compass className="w-4 h-4" /> Browse actions
              </button>
            </div>
          ) : visiblePurchases.length === 0 ? (
            <p className={emptyBase}>No tickets here.</p>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {visiblePurchases.map((p) => {
                const cover = p.action?.coverImage || p.subAction?.coverImage;
                const label = ticketLabel(p);
                return (
                  <div key={p.id} className={`${cardBase} rounded-2xl p-3 flex gap-3`}>
                    <button
                      type="button"
                      onClick={() => openAction(p.actionId)}
                      aria-label={`Open ${p.action?.name || 'action'}`}
                      className="w-16 h-16 shrink-0 rounded-xl overflow-hidden bg-gray-100 dark:bg-white/[0.04] flex items-center justify-center"
                    >
                      {cover ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={cover} alt="" className="w-full h-full object-cover" />
                      ) : (
                        <Ticket className="w-6 h-6 text-gray-400" />
                      )}
                    </button>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <button type="button" onClick={() => openAction(p.actionId)} className="min-w-0 truncate text-left font-medium text-gray-900 hover:underline dark:text-white">
                          {p.action?.name || 'Action'}
                        </button>
                        <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${label.cls}`}>{label.text}</span>
                      </div>
                      {p.subAction?.name && <p className="text-xs text-gray-500 dark:text-gray-400 truncate">{p.subAction.name}</p>}
                      <div className="mt-1 flex items-center justify-between text-sm">
                        <span className="font-semibold text-gray-900 dark:text-white">{money(p.totalAmount, p.currency || currency)}</span>
                        <span className="text-xs text-gray-500 dark:text-gray-400">× {p.quantity}</span>
                      </div>
                      {p.qrObject?.qrCodeData && (
                        <button
                          type="button"
                          onClick={() => setActiveQr(p)}
                          className={`mt-2 inline-flex min-h-[32px] items-center gap-1 text-xs font-semibold ${accent.lightIconColor} hover:underline`}
                        >
                          <QrCode className="w-3.5 h-3.5" /> Show ticket
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ── Cards & passes ── */}
      {tab === 'items' && (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <div className="flex flex-1 gap-2 overflow-x-auto [scrollbar-width:none]">
              <Pill active={itemFilter === 'all'} onClick={() => setItemFilter('all')} count={items.length}>
                All
              </Pill>
              {(Object.keys(itemTypeCounts) as WalletItemType[]).map((t) => (
                <Pill key={t} active={itemFilter === t} onClick={() => setItemFilter(t)} count={itemTypeCounts[t]}>
                  {ITEM_TYPE_META[t].plural}
                </Pill>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setAddOpen(true)}
              className={`inline-flex h-9 shrink-0 items-center gap-1 rounded-full px-3 text-[13px] font-semibold text-white transition-colors ${accent.solidDark}`}
            >
              <Plus className="w-4 h-4" /> Add
            </button>
          </div>

          {items.length === 0 ? (
            <p className={emptyBase}>No cards, vouchers or passes yet. Add one to keep it handy.</p>
          ) : visibleItems.length === 0 ? (
            <p className={emptyBase}>Nothing here in this filter.</p>
          ) : (
            <div className={`${cardBase} overflow-hidden rounded-2xl`}>
              {visibleItems.map((item, index) => {
                const meta = ITEM_TYPE_META[item.itemType];
                const days = daysUntil(item.expiresAt);
                const savedActionId = item.itemType === 'saved_action' ? item.referenceId : undefined;
                const fileUrl: string | undefined = item.metadata?.fileUrl;
                const fileType: string = item.metadata?.fileType || 'file';
                const cardQr: string | undefined = item.metadata?.cardQr;
                const cardNumber: string | undefined = item.metadata?.cardNumber;
                const archived = item.status === 'archived';
                return (
                  <div
                    key={item.id}
                    className={`flex items-center gap-3 px-3.5 py-3 ${index > 0 ? 'border-t border-gray-100 dark:border-white/[0.06]' : ''} ${archived ? 'opacity-60' : ''}`}
                  >
                    {item.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={item.imageUrl} alt="" className="w-10 h-10 rounded-xl object-cover shrink-0" />
                    ) : fileUrl && fileType === 'pdf' ? (
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-red-600 bg-red-100 dark:text-red-400 dark:bg-red-500/10">
                        <FileText className="w-5 h-5" />
                      </span>
                    ) : (
                      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${meta.accent}`}>{meta.icon}</span>
                    )}
                    <div className="min-w-0 flex-1">
                      {savedActionId ? (
                        <button type="button" onClick={() => openAction(savedActionId)} className="block max-w-full truncate text-left text-sm font-medium text-gray-900 hover:underline dark:text-white">
                          {item.title}
                        </button>
                      ) : (
                        <p className="truncate text-sm font-medium text-gray-900 dark:text-white">{item.title}</p>
                      )}
                      <p className="truncate text-xs">
                        {days != null && days <= 7 ? (
                          <span className={`font-semibold ${days < 0 ? 'text-red-700 dark:text-red-400' : 'text-amber-800 dark:text-amber-300'}`}>
                            {days < 0 ? 'Expired' : days === 0 ? 'Expires today' : `Expires in ${days} day${days === 1 ? '' : 's'}`}
                          </span>
                        ) : (
                          <span className="text-gray-500 dark:text-gray-400">
                            {[item.subtitle || meta.label, item.isPinned ? 'Pinned' : null, archived ? 'Archived' : null, fileUrl ? (fileType === 'pdf' ? 'PDF attached' : 'File attached') : null]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                        )}
                      </p>
                    </div>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button
                          type="button"
                          aria-label={`More options for ${item.title}`}
                          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-white/10"
                        >
                          <MoreHorizontal className="h-5 w-5" />
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-52">
                        {cardQr && (
                          <DropdownMenuItem onSelect={() => setViewFile({ url: cardQr, kind: 'image', name: cardNumber ? `Card ${cardNumber}` : 'Card' })}>
                            <QrCode className="mr-2 h-4 w-4" /> Show card
                          </DropdownMenuItem>
                        )}
                        {fileUrl && (
                          <DropdownMenuItem onSelect={() => setViewFile({ url: fileUrl, kind: fileType, name: item.metadata?.fileName || 'Attachment' })}>
                            {fileType === 'pdf' ? <FileText className="mr-2 h-4 w-4" /> : <Paperclip className="mr-2 h-4 w-4" />}
                            View {fileType === 'pdf' ? 'PDF' : 'file'}
                          </DropdownMenuItem>
                        )}
                        {savedActionId && (
                          <DropdownMenuItem onSelect={() => openAction(savedActionId)}>
                            <ChevronRight className="mr-2 h-4 w-4" /> Open action
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuItem onSelect={() => openEdit(item)}>
                          <Pencil className="mr-2 h-4 w-4" /> Edit
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => mutateItem(() => updateWalletItem(item.id, { isPinned: !item.isPinned }))}>
                          {item.isPinned ? <PinOff className="mr-2 h-4 w-4" /> : <Pin className="mr-2 h-4 w-4" />}
                          {item.isPinned ? 'Unpin' : 'Pin to top'}
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => mutateItem(() => updateWalletItem(item.id, { status: archived ? 'active' : 'archived' }))}>
                          <Archive className="mr-2 h-4 w-4" /> {archived ? 'Unarchive' : 'Archive'}
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem onSelect={() => setDeleteTarget(item)} className="text-red-700 focus:text-red-700 dark:text-red-400">
                          <Trash2 className="mr-2 h-4 w-4" /> Delete…
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ── Budgets & rules ── */}
      {tab === 'budgets' && (
        <div className={`grid grid-cols-1 gap-4 ${entityType === 'user' ? 'lg:grid-cols-2' : ''} lg:items-start`}>
          <BudgetsPanel
            walletId={walletId}
            restrictions={restrictions}
            total={balanceBreakdown.total}
            available={balanceBreakdown.available}
            currency={currency}
            showBalance={showBalance}
            onChanged={load}
          />
          {entityType === 'user' && <IncomingRulesPanel walletId={walletId} currency={currency} />}
        </div>
      )}

      {/* Attachment viewer */}
      <Dialog open={!!viewFile} onOpenChange={(o) => !o && setViewFile(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="truncate pr-6">{viewFile?.name}</DialogTitle>
          </DialogHeader>
          {viewFile && (
            <div className="space-y-3">
              {viewFile.kind === 'image' ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={viewFile.url} alt={viewFile.name} className="w-full max-h-[70vh] object-contain rounded-xl bg-gray-50 dark:bg-white/[0.03]" />
              ) : viewFile.kind === 'pdf' ? (
                <iframe src={viewFile.url} title={viewFile.name} className="w-full h-[70vh] rounded-xl bg-gray-50 dark:bg-white/[0.03]" />
              ) : (
                <p className="text-sm text-gray-500 dark:text-gray-400">This file type can’t be previewed inline.</p>
              )}
              <a
                href={viewFile.url}
                target="_blank"
                rel="noopener noreferrer"
                className={`inline-flex items-center gap-1.5 text-sm font-medium ${accent.lightIconColor} hover:underline`}
              >
                <ExternalLink className="w-4 h-4" /> Open in new tab
              </a>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Delete asks first, and offers archiving as the gentler option */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{deleteTarget?.title}”?</AlertDialogTitle>
            <AlertDialogDescription>
              It will be removed from your wallet{deleteTarget?.metadata?.fileUrl ? ', with its attachment' : ''}. This can’t be undone.
              {deleteTarget?.status !== 'archived' ? ' If you might need it later, archive it instead.' : ''}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2">
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            {deleteTarget && deleteTarget.status !== 'archived' && (
              <Button
                variant="outline"
                onClick={() => {
                  const target = deleteTarget;
                  setDeleteTarget(null);
                  mutateItem(() => updateWalletItem(target.id, { status: 'archived' }));
                }}
              >
                Archive instead
              </Button>
            )}
            <AlertDialogAction
              className="bg-red-700 text-white hover:bg-red-800"
              onClick={() => {
                if (!deleteTarget) return;
                const target = deleteTarget;
                setDeleteTarget(null);
                mutateItem(() => deleteWalletItem(target.id));
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Ticket QR dialog */}
      <TicketQrDialog
        open={!!activeQr}
        onOpenChange={(o) => !o && setActiveQr(null)}
        purchase={activeQr}
        canTransfer={entityType === 'user'}
        onTransfer={() => {
          setTransferFor(activeQr);
          setActiveQr(null);
        }}
      />

      {/* Transfer modal (reuses the ActionPage flow) */}
      {transferFor && (
        <TransferTicketModal
          open={!!transferFor}
          onClose={() => setTransferFor(null)}
          purchaseId={transferFor.id}
          ticketName={transferFor.action?.name || 'Ticket'}
          senderId={entityId}
          onTransferred={() => {
            setTransferFor(null);
            load();
          }}
        />
      )}

      {/* Add / edit item dialog */}
      <Dialog open={dialogOpen} onOpenChange={(o) => (o ? undefined : closeAdd())}>
        <DialogContent className="max-w-sm max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editItem ? 'Edit item' : 'Add to wallet'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            {!editItem && (
              <div>
                <label className="text-xs font-medium text-gray-600 dark:text-gray-300">Type</label>
                <div className="mt-1 flex flex-wrap gap-2">
                  {(['custom_card', 'voucher', 'pass', 'saved_action'] as WalletItemType[]).map((t) => (
                    <button
                      key={t}
                      onClick={() => setNewItem((s) => ({ ...s, itemType: t }))}
                      className={`text-xs px-3 py-1.5 rounded-full border transition-colors ${
                        newItem.itemType === t ? `${accent.ring} ${accent.text} ${accent.lightIconBg}` : 'border-gray-200 dark:border-white/10 text-gray-600 dark:text-gray-300'
                      }`}
                    >
                      {ITEM_TYPE_META[t].label}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div>
              <label className="text-xs font-medium text-gray-600 dark:text-gray-300">Title</label>
              <Input
                value={newItem.title}
                onChange={(e) => setNewItem((s) => ({ ...s, title: e.target.value }))}
                placeholder="e.g. Gym membership card"
                className="mt-1"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-gray-600 dark:text-gray-300">Subtitle (optional)</label>
              <Input
                value={newItem.subtitle}
                onChange={(e) => setNewItem((s) => ({ ...s, subtitle: e.target.value }))}
                placeholder="e.g. Member #12345"
                className="mt-1"
              />
            </div>

            {/* Card number (loyalty/membership) → generates a scannable QR */}
            {newItem.itemType === 'custom_card' && (
              <div>
                <label className="flex items-center gap-1 text-xs font-medium text-gray-600 dark:text-gray-300">
                  <Hash className="w-3 h-3" /> Card number (optional)
                </label>
                <Input
                  value={newItem.cardNumber}
                  onChange={(e) => setNewItem((s) => ({ ...s, cardNumber: e.target.value }))}
                  placeholder="e.g. 6012 3456 7890"
                  className="mt-1"
                />
                <p className="mt-1 text-[10px] text-gray-400">A scannable QR is generated so you can use it at the till.</p>
              </div>
            )}

            {/* Expiry */}
            <div>
              <label className="flex items-center gap-1 text-xs font-medium text-gray-600 dark:text-gray-300">
                <Calendar className="w-3 h-3" /> Expiry date (optional)
              </label>
              <Input
                type="date"
                value={newItem.expiresAt}
                onChange={(e) => setNewItem((s) => ({ ...s, expiresAt: e.target.value }))}
                className="mt-1"
              />
            </div>

            {/* Attachment (photo or PDF) */}
            <div>
              <label className="text-xs font-medium text-gray-600 dark:text-gray-300">Attachment (optional)</label>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,application/pdf"
                className="hidden"
                onChange={(e) => onPickFile(e.target.files?.[0])}
              />
              {!file ? (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="mt-1 w-full flex flex-col items-center justify-center gap-1.5 py-5 rounded-xl border border-dashed border-gray-300 dark:border-white/15 text-gray-500 dark:text-gray-400 hover:border-gray-400 dark:hover:border-white/25 transition-colors"
                >
                  <Upload className="w-5 h-5" />
                  <span className="text-xs font-medium">Upload photo or PDF</span>
                  <span className="text-[10px] text-gray-400">Max 10MB</span>
                </button>
              ) : (
                <div className="mt-1 rounded-xl border border-gray-200 dark:border-white/10 overflow-hidden">
                  {fileKind === 'image' && filePreview ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={filePreview} alt={file.name} className="w-full max-h-44 object-contain bg-gray-50 dark:bg-white/[0.03]" />
                  ) : fileKind === 'pdf' && filePreview ? (
                    <object data={filePreview} type="application/pdf" className="w-full h-44 bg-gray-50 dark:bg-white/[0.03]">
                      <div className="flex flex-col items-center justify-center h-44 text-gray-500 dark:text-gray-400">
                        <FileText className="w-8 h-8" />
                        <span className="text-xs mt-1">PDF ready to upload</span>
                      </div>
                    </object>
                  ) : null}
                  <div className="flex items-center gap-2 px-3 py-2 border-t border-gray-100 dark:border-white/10">
                    {fileKind === 'pdf' ? <FileText className="w-4 h-4 text-red-500 shrink-0" /> : <Paperclip className="w-4 h-4 text-gray-400 shrink-0" />}
                    <span className="text-xs text-gray-700 dark:text-gray-200 truncate flex-1">{file.name}</span>
                    <button type="button" onClick={clearFile} className="text-gray-400 hover:text-red-500" title="Remove">
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={closeAdd} disabled={saving}>
              <X className="w-4 h-4 mr-1" /> Cancel
            </Button>
            <Button onClick={handleSaveItem} disabled={saving || !newItem.title.trim()} className={`text-white ${accent.solidDark}`}>
              {saving ? 'Saving…' : editItem ? 'Save' : 'Add'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default WalletView;
