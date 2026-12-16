import { formatDistanceToNowStrict } from 'date-fns';
import type { PaymentRequest } from '@/types/dashboard';
import type { PaymentRequestTab } from '@/helpers/api';

/** Must match PAYMENT_REQUEST_TTL_DAYS and the remind cooldown on the server. */
export const REQUEST_TTL_DAYS = 30;
export const REMIND_COOLDOWN_MS = 24 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Splits a whole-franc total into `count` whole-franc shares that add back up exactly:
 * 10,000 between 3 is 3,334 + 3,333 + 3,333 (the first people take the leftover francs).
 */
export const splitWhole = (total: number, count: number): number[] => {
  if (count <= 0 || total <= 0) return [];
  const base = Math.floor(total / count);
  const leftover = total - base * count;
  return Array.from({ length: count }, (_, i) => base + (i < leftover ? 1 : 0));
};

/** "Request again" opens the create page with these filled in. */
export const requestAgainHref = (request: { recipientId: string; amount: number | string; note?: string | null; allowEditAmount?: boolean }, recipientName: string) => {
  const params = new URLSearchParams({
    recipientId: request.recipientId,
    recipientName,
    amount: String(Math.round(Number(request.amount) || 0)),
  });
  if (request.note) params.set('note', request.note);
  // The create page defaults to "they can choose", so say so explicitly either way.
  params.set('allowEdit', request.allowEditAmount ? '1' : '0');
  return `/home/request?${params}`;
};

export const formatAmount = (amount: number | string, currency = 'RWF') =>
  `${currency} ${Number(amount || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;

export const dateLabel = (iso: string) =>
  new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

export const timeLabel = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });

export const fullName = (person?: { firstName?: string; lastName?: string } | null) =>
  person ? `${person.firstName || ''} ${person.lastName || ''}`.trim() || 'Someone' : 'Someone';

/** The person on the other side of a request, from the viewer's point of view. */
export const otherParty = (request: PaymentRequest, viewerId: string | null) => {
  const iAsked = request.senderId === viewerId;
  const person = iAsked ? request.recipient : request.sender;
  return {
    person,
    name: fullName(person),
    photo: person?.profile?.profileImage || person?.profile?.avatar,
    /** "From" when they asked me, "To" when I asked them. */
    direction: iAsked ? ('To' as const) : ('From' as const),
  };
};

/** When a request created at `createdAt` stops being payable. */
export const expiresAt = (createdAt: string) => new Date(createdAt).getTime() + REQUEST_TTL_DAYS * DAY_MS;

/**
 * A pending request whose 30 days are up. The server marks it "expired" on its own; this
 * covers the moment before that (or a page left open), so nobody is offered a Pay button
 * the server will refuse.
 */
export const isOverdue = (request: Pick<PaymentRequest, 'status' | 'createdAt'>) =>
  request.status === 'pending' && expiresAt(request.createdAt) <= Date.now();

/** The status to show: overdue pending requests already read as expired. */
export const effectiveStatus = (request: PaymentRequest): PaymentRequest['status'] =>
  isOverdue(request) ? 'expired' : request.status;

/** Show the countdown only in the last week, when it matters. */
export const expiryHint = (request: Pick<PaymentRequest, 'status' | 'createdAt'>) => {
  if (request.status !== 'pending' || isOverdue(request)) return null;
  const msLeft = expiresAt(request.createdAt) - Date.now();
  if (msLeft < DAY_MS) {
    const hours = Math.max(1, Math.ceil(msLeft / 3_600_000));
    return `Closes in ${hours} hour${hours === 1 ? '' : 's'}`;
  }
  const days = Math.ceil(msLeft / DAY_MS);
  if (days > 7) return null;
  return `Closes in ${days} day${days === 1 ? '' : 's'}`;
};

export const remindedAgo = (request: PaymentRequest) =>
  request.lastRemindedAt ? formatDistanceToNowStrict(new Date(request.lastRemindedAt), { addSuffix: true }) : null;

/** When the requester may send the next reminder; null when they can now. */
export const nextReminderAt = (request: PaymentRequest) => {
  if (!request.lastRemindedAt) return null;
  const next = new Date(request.lastRemindedAt).getTime() + REMIND_COOLDOWN_MS;
  return next > Date.now() ? new Date(next) : null;
};

// Asks are requests for support (a child asking a parent, someone asking a sponsor), so the
// words stay kind: "Not now" rather than "Declined", "Closed" rather than "Expired".
export const STATUS_BADGES: Record<PaymentRequest['status'], { label: string; className: string }> = {
  pending: { label: 'Waiting', className: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300' },
  paid: { label: 'Sent', className: 'bg-green-100 text-green-800 dark:bg-green-500/15 dark:text-green-300' },
  declined: { label: 'Not now', className: 'bg-gray-100 text-gray-700 dark:bg-white/10 dark:text-gray-300' },
  cancelled: { label: 'Withdrawn', className: 'bg-gray-100 text-gray-700 dark:bg-white/10 dark:text-gray-300' },
  expired: { label: 'Closed', className: 'bg-gray-100 text-gray-700 dark:bg-white/10 dark:text-gray-300' },
};

/** The badge from the viewer's side: an ask you made that was paid reads "Received". */
export const statusBadge = (request: PaymentRequest, viewerId: string | null) => {
  const status = effectiveStatus(request);
  const badge = STATUS_BADGES[status];
  if (status === 'paid' && request.senderId === viewerId) return { ...badge, label: 'Received' };
  return badge;
};

export const TABS: { id: PaymentRequestTab; label: string }[] = [
  { id: 'to_pay', label: 'Asked of you' },
  { id: 'requested', label: 'Your asks' },
  { id: 'history', label: 'History' },
];

export const EMPTY_STATES: Record<PaymentRequestTab, { title: string; body: string }> = {
  to_pay: { title: 'Nobody has asked you for money', body: 'When someone asks you for help, it shows up here.' },
  requested: { title: 'No open asks', body: 'Ask someone you trust for money and follow it here.' },
  history: { title: 'Nothing here yet', body: 'Asks that were sent, answered, withdrawn or closed end up here.' },
};

/** True when the viewer asked, the money came, and they haven't said thanks yet. */
export const canSayThanks = (request: PaymentRequest, viewerId: string | null) =>
  request.senderId === viewerId && request.status === 'paid' && !request.thankedAt;

export interface ActivityItem {
  label: string;
  at: string;
  tone: 'done' | 'info' | 'muted';
}

/**
 * What happened to an ask, newest first, from what the request records: when it was made,
 * the last reminder, how it ended, and the thank-you.
 */
export const activityFor = (request: PaymentRequest, viewerId: string | null): ActivityItem[] => {
  const iAsked = request.senderId === viewerId;
  const name = otherParty(request, viewerId).name;
  const first = name.split(' ')[0];
  const amount = formatAmount(request.amount, request.currency);
  const items: ActivityItem[] = [
    { label: iAsked ? `You asked ${first} for ${amount}` : `${first} asked you for ${amount}`, at: request.createdAt, tone: 'muted' },
  ];
  if (request.lastRemindedAt) {
    items.push({ label: iAsked ? 'You sent a gentle reminder' : `${first} sent a gentle reminder`, at: request.lastRemindedAt, tone: 'info' });
  }
  const status = effectiveStatus(request);
  const endedAt = request.updatedAt;
  if (status === 'paid') items.push({ label: iAsked ? `${first} sent the money` : 'You sent the money', at: endedAt, tone: 'done' });
  if (status === 'declined') items.push({ label: iAsked ? `${first} said not now` : 'You said not now', at: endedAt, tone: 'muted' });
  if (status === 'cancelled') items.push({ label: iAsked ? 'You withdrew the ask' : `${first} withdrew the ask`, at: endedAt, tone: 'muted' });
  if (status === 'expired') {
    items.push({ label: 'The ask closed after 30 days', at: new Date(expiresAt(request.createdAt)).toISOString(), tone: 'muted' });
  }
  if (request.thankedAt) items.push({ label: iAsked ? 'You said thanks' : `${first} said thanks`, at: request.thankedAt, tone: 'done' });
  return items.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
};
