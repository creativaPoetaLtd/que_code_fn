"use client"

import React, { useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
    WalletCards, Lock, Unlock, ArrowUpFromLine, ArrowDownToLine, MessageCircle, Loader2, Clock,
    UserPlus, LogOut, Crown, Trash2, MoreHorizontal, AlertCircle, Check, X, UserMinus, Users,
} from "lucide-react"
import { BackButton } from "@/components/shared/BackButton"
import { useAccent } from "@/hooks/use-accent"
import { toast } from "@/hooks/use-toast"
import { getViewerUserId } from "@/utils/tokenUtils"
import { PinSetupModal } from "@/components/PinSetupModal"
import PinEntry from "@/components/transfer/PinEntry"
import { cn } from "@/lib/utils"
import {
    useGetSharedWalletByIdQuery,
    useGetSharedWalletActivityQuery,
    useGetSharedWalletMembersQuery,
    useGetSharedWalletPendingMembersQuery,
    useRemoveSharedWalletMemberMutation,
    useLeaveSharedWalletMutation,
    useTransferSharedWalletOwnershipMutation,
    useDeleteSharedWalletMutation,
    useApproveSharedWalletWithdrawalMutation,
    useDeclineSharedWalletWithdrawalMutation,
    useCancelSharedWalletWithdrawalMutation,
    useTightenSharedWalletPolicyMutation,
    useGetPendingSharedWalletPolicyChangeQuery,
    useProposeSharedWalletPolicyChangeMutation,
    useApproveSharedWalletPolicyChangeMutation,
    useDeclineSharedWalletPolicyChangeMutation,
    useCancelSharedWalletPolicyChangeMutation,
} from "@/states/sharedWalletSlice"
import socketService from "@/services/socketService"
import WithdrawFromSharedWalletModal from "@/components/Wallet/WithdrawFromSharedWalletModal"
import DepositIntoSharedWalletModal from "@/components/Wallet/DepositIntoSharedWalletModal"
import AddSharedWalletMemberModal from "@/components/Wallet/AddSharedWalletMemberModal"

// ── Helpers ────────────────────────────────────────────────────────────────

const money = (amount: number, currency = "RWF") => `${Number(amount || 0).toLocaleString()} ${currency}`

const dateTime = (iso: string) =>
    new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" })

const initials = (name?: string | null) =>
    (name || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("") || "?"

const ROLE_LABEL: Record<string, string> = { owner: "Owner", admin: "Admin", member: "Member" }

/** Mirrors the server: a majority of the OTHER active members must approve. */
const requiredApprovalsFor = (memberCount: number) => {
    const others = Math.max(memberCount - 1, 0)
    return others === 0 ? 0 : Math.floor(others / 2) + 1
}

const ruleSentence = (policy: "free" | "approval", memberCount: number) => {
    if (policy === "free") return "Any member can withdraw right away"
    const n = requiredApprovalsFor(memberCount)
    if (n === 0) return "Withdrawals need approval once someone else joins"
    return `Withdrawals need ${n} ${n === 1 ? "member" : "members"} to approve`
}

const errMessage = (err: any, fallback = "Something went wrong") => err?.data?.message || fallback

type Vote = { userId: string; userName: string | null; decision: "approve" | "decline" }

const cardBaseFor = (darkBgCard: string) => `bg-white ${darkBgCard} border border-gray-100 dark:border-white/[0.06]`

function Avatar({ name, className }: { name?: string | null; className?: string }) {
    return (
        <span
            aria-hidden="true"
            className={cn(
                "flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gray-100 text-xs font-semibold text-gray-700 dark:bg-white/10 dark:text-gray-200",
                className,
            )}
        >
            {initials(name)}
        </span>
    )
}

/** "1 of 2 approved" with a bar, plus who has voted so far. */
function VoteProgress({ approveCount, requiredApprovals, votes }: { approveCount: number; requiredApprovals: number; votes: Vote[] }) {
    const pct = requiredApprovals > 0 ? Math.min(100, Math.round((approveCount / requiredApprovals) * 100)) : 0
    const approved = votes.filter((v) => v.decision === "approve")
    const declined = votes.filter((v) => v.decision === "decline")
    const left = Math.max(requiredApprovals - approveCount, 0)
    return (
        <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-gray-700 dark:text-gray-300">
                    {approveCount} of {requiredApprovals} approved
                </span>
                {left > 0 && (
                    <span className="text-gray-500 dark:text-gray-400">
                        {left} more {left === 1 ? "approval" : "approvals"} needed
                    </span>
                )}
            </div>
            <div
                className="h-1.5 overflow-hidden rounded-full bg-gray-100 dark:bg-white/10"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={requiredApprovals}
                aria-valuenow={approveCount}
                aria-label="Approvals"
            >
                <div className="h-full rounded-full bg-[#0A7A16] dark:bg-brand-gold" style={{ width: `${pct}%` }} />
            </div>
            {(approved.length > 0 || declined.length > 0) && (
                <p className="text-xs text-gray-500 dark:text-gray-400">
                    {approved.length > 0 && <>Approved by {approved.map((v) => v.userName || "a member").join(", ")}</>}
                    {approved.length > 0 && declined.length > 0 && " · "}
                    {declined.length > 0 && <>Declined by {declined.map((v) => v.userName || "a member").join(", ")}</>}
                </p>
            )}
        </div>
    )
}

/** Small yes/no confirmation used by every irreversible action on this page. */
function Confirm({
    open, onOpenChange, title, body, confirmLabel, onConfirm, busy, destructive = true,
}: {
    open: boolean
    onOpenChange: (open: boolean) => void
    title: string
    body: React.ReactNode
    confirmLabel: string
    onConfirm: () => void
    busy?: boolean
    destructive?: boolean
}) {
    return (
        <AlertDialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
            <AlertDialogContent className="max-w-md">
                <AlertDialogHeader>
                    <AlertDialogTitle>{title}</AlertDialogTitle>
                    <AlertDialogDescription className="leading-relaxed text-gray-600 dark:text-gray-400">{body}</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter className="gap-2">
                    <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
                    <AlertDialogAction
                        onClick={(e) => { e.preventDefault(); onConfirm() }}
                        disabled={busy}
                        className={destructive ? "bg-red-600 text-white hover:bg-red-700" : undefined}
                    >
                        {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                        {confirmLabel}
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    )
}

// ── Pending withdrawal request ─────────────────────────────────────────────

function PendingWithdrawal({ sharedWalletId, entry, viewerId, onChanged }: { sharedWalletId: string; entry: any; viewerId: string | null; onChanged: () => void }) {
    const isRequester = !!viewerId && entry.requestedByUserId === viewerId
    const votes: Vote[] = entry.votes ?? []
    const myVote = votes.find((v) => v.userId === viewerId)

    const [pinOpen, setPinOpen] = useState(false)
    const [pin, setPin] = useState("")
    const [showPinDigits, setShowPinDigits] = useState(false)
    const [pinError, setPinError] = useState("")
    const [showPinSetup, setShowPinSetup] = useState(false)
    const [confirmDecline, setConfirmDecline] = useState(false)
    const [confirmCancel, setConfirmCancel] = useState(false)

    const [approve, { isLoading: approving }] = useApproveSharedWalletWithdrawalMutation()
    const [decline, { isLoading: declining }] = useDeclineSharedWalletWithdrawalMutation()
    const [cancel, { isLoading: cancelling }] = useCancelSharedWalletWithdrawalMutation()

    const who = isRequester ? "You" : entry.requestedByName || "A member"
    const amount = money(entry.amount, entry.currency)

    const handleApprove = async () => {
        if (pin.length !== 4) { setPinError("Enter your 4-digit PIN"); return }
        setPinError("")
        try {
            const res: any = await approve({ sharedWalletId, withdrawalId: entry.id, pin }).unwrap()
            const done = res?.data?.status === "approved" || res?.data?.status === "executed"
            toast({
                title: done ? "Approved, money sent" : "You approved",
                description: done
                    ? `${amount} went to ${entry.requestedByName || "the member"}.`
                    : `${Math.max(entry.requiredApprovals - (entry.approveCount + 1), 0)} more needed.`,
            })
            setPinOpen(false)
            setPin("")
            onChanged()
        } catch (err: any) {
            const data = err?.data || {}
            setPin("")
            if (data.requiresPinSetup) {
                setPinOpen(false)
                setShowPinSetup(true)
            } else {
                setPinError(data.message || "Could not approve")
            }
        }
    }

    const handleDecline = async () => {
        try {
            await decline({ sharedWalletId, withdrawalId: entry.id }).unwrap()
            toast({ title: "You declined", description: `${who === "You" ? "Your" : `${who}'s`} request for ${amount}.` })
            setConfirmDecline(false)
            onChanged()
        } catch (err: any) {
            toast({ title: "Could not decline", description: errMessage(err), variant: "destructive" })
        }
    }

    const handleCancel = async () => {
        try {
            await cancel({ sharedWalletId, withdrawalId: entry.id }).unwrap()
            toast({ title: "Request withdrawn" })
            setConfirmCancel(false)
            onChanged()
        } catch (err: any) {
            toast({ title: "Could not withdraw the request", description: errMessage(err), variant: "destructive" })
        }
    }

    return (
        <div className="flex gap-3 px-4 py-3.5">
            <Avatar name={isRequester ? "You" : entry.requestedByName} />
            <div className="min-w-0 flex-1 space-y-2">
                <div>
                    <p className="text-sm text-gray-900 dark:text-white">
                        <span className="font-semibold">{who}</span> {isRequester ? "asked" : "wants"} to withdraw{" "}
                        <span className="font-semibold">{amount}</span>
                    </p>
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                        {dateTime(entry.createdAt)}
                        {entry.note ? <> · &ldquo;{entry.note}&rdquo;</> : null}
                    </p>
                </div>
                <VoteProgress approveCount={entry.approveCount} requiredApprovals={entry.requiredApprovals} votes={votes} />
                <div className="flex flex-wrap gap-2">
                    {isRequester ? (
                        <Button size="sm" variant="outline" className="h-9" onClick={() => setConfirmCancel(true)}>
                            Withdraw request
                        </Button>
                    ) : myVote ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-gray-600 dark:text-gray-300">
                            {myVote.decision === "approve" ? <Check className="h-3.5 w-3.5 text-[#0A7A16]" /> : <X className="h-3.5 w-3.5 text-red-600" />}
                            You {myVote.decision === "approve" ? "approved" : "declined"}
                        </span>
                    ) : (
                        <>
                            <Button size="sm" className="h-9 bg-[#0A7A16] text-white hover:bg-[#086512] dark:bg-brand-gold dark:text-darkBg-main" onClick={() => { setPin(""); setPinError(""); setPinOpen(true) }}>
                                Approve
                            </Button>
                            <Button size="sm" variant="outline" className="h-9" onClick={() => setConfirmDecline(true)}>
                                Decline
                            </Button>
                        </>
                    )}
                </div>
            </div>

            <Dialog open={pinOpen} onOpenChange={(o) => !approving && setPinOpen(o)}>
                <DialogContent className="sm:max-w-sm">
                    <DialogHeader>
                        <DialogTitle>Approve {amount}</DialogTitle>
                        <DialogDescription>
                            Enter your PIN to approve {entry.requestedByName || "this member"}&apos;s withdrawal.
                            {entry.approveCount + 1 >= entry.requiredApprovals ? " Your approval sends the money now." : ""}
                        </DialogDescription>
                    </DialogHeader>
                    <PinEntry pin={pin} setPin={setPin} showPin={showPinDigits} setShowPin={setShowPinDigits} error={pinError} />
                    <DialogFooter className="gap-2">
                        <Button variant="outline" onClick={() => setPinOpen(false)} disabled={approving}>Cancel</Button>
                        <Button onClick={handleApprove} disabled={approving || pin.length !== 4} className="bg-[#0A7A16] text-white hover:bg-[#086512] dark:bg-brand-gold dark:text-darkBg-main">
                            {approving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                            Approve
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <PinSetupModal
                open={showPinSetup}
                onOpenChange={setShowPinSetup}
                onSuccess={() => { setShowPinSetup(false); setPinOpen(true) }}
            />

            <Confirm
                open={confirmDecline}
                onOpenChange={setConfirmDecline}
                title={`Decline ${amount}?`}
                body={<>You can&apos;t change your vote afterwards. If too many members decline, the request closes and no money moves.</>}
                confirmLabel="Decline"
                onConfirm={handleDecline}
                busy={declining}
            />
            <Confirm
                open={confirmCancel}
                onOpenChange={setConfirmCancel}
                title="Withdraw your request?"
                body={<>Your request for {amount} will be closed and no money will move. You can ask again later.</>}
                confirmLabel="Withdraw request"
                onConfirm={handleCancel}
                busy={cancelling}
            />
        </div>
    )
}

// ── Pending rule change (approval → free) ──────────────────────────────────

function PendingRuleChange({ sharedWalletId, change, viewerId, onChanged }: { sharedWalletId: string; change: any; viewerId: string | null; onChanged: () => void }) {
    const isProposer = !!viewerId && change.proposedByUserId === viewerId
    const votes: Vote[] = change.votes ?? []
    const myVote = votes.find((v) => v.userId === viewerId)
    const proposer = isProposer ? "You" : change.proposedByName || "A member"
    const [confirmDecline, setConfirmDecline] = useState(false)
    const [confirmCancel, setConfirmCancel] = useState(false)

    const [approve, { isLoading: approving }] = useApproveSharedWalletPolicyChangeMutation()
    const [decline, { isLoading: declining }] = useDeclineSharedWalletPolicyChangeMutation()
    const [cancel, { isLoading: cancelling }] = useCancelSharedWalletPolicyChangeMutation()

    const run = async (fn: () => Promise<unknown>, ok: string, fail: string, after?: () => void) => {
        try {
            await fn()
            toast({ title: ok })
            after?.()
            onChanged()
        } catch (err: any) {
            toast({ title: fail, description: errMessage(err), variant: "destructive" })
        }
    }

    return (
        <div className="flex gap-3 px-4 py-3.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300" aria-hidden="true">
                <Unlock className="h-4 w-4" />
            </span>
            <div className="min-w-0 flex-1 space-y-2">
                <div>
                    <p className="text-sm text-gray-900 dark:text-white">
                        <span className="font-semibold">{proposer}</span> {isProposer ? "proposed" : "proposes"} letting any member withdraw without approval
                    </p>
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                        {change.createdAt ? dateTime(change.createdAt) : null} · The rule changes only if enough members agree.
                    </p>
                </div>
                <VoteProgress approveCount={change.approveCount} requiredApprovals={change.requiredApprovals} votes={votes} />
                <div className="flex flex-wrap gap-2">
                    {isProposer ? (
                        <Button size="sm" variant="outline" className="h-9" onClick={() => setConfirmCancel(true)}>
                            Withdraw proposal
                        </Button>
                    ) : myVote ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-gray-600 dark:text-gray-300">
                            {myVote.decision === "approve" ? <Check className="h-3.5 w-3.5 text-[#0A7A16]" /> : <X className="h-3.5 w-3.5 text-red-600" />}
                            You {myVote.decision === "approve" ? "agreed" : "declined"}
                        </span>
                    ) : (
                        <>
                            <Button
                                size="sm"
                                className="h-9 bg-[#0A7A16] text-white hover:bg-[#086512] dark:bg-brand-gold dark:text-darkBg-main"
                                disabled={approving}
                                onClick={() => run(() => approve({ sharedWalletId, policyChangeId: change.id }).unwrap(), "You agreed", "Could not record your vote")}
                            >
                                {approving && <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />}
                                Agree
                            </Button>
                            <Button size="sm" variant="outline" className="h-9" onClick={() => setConfirmDecline(true)}>
                                Decline
                            </Button>
                        </>
                    )}
                </div>
            </div>
            <Confirm
                open={confirmDecline}
                onOpenChange={setConfirmDecline}
                title="Keep approvals on?"
                body="Withdrawals will keep needing approval. You can't change your vote afterwards."
                confirmLabel="Decline"
                onConfirm={() => run(() => decline({ sharedWalletId, policyChangeId: change.id }).unwrap(), "You declined", "Could not record your vote", () => setConfirmDecline(false))}
                busy={declining}
            />
            <Confirm
                open={confirmCancel}
                onOpenChange={setConfirmCancel}
                title="Withdraw your proposal?"
                body="Withdrawals will keep needing approval. You can propose it again later."
                confirmLabel="Withdraw proposal"
                onConfirm={() => run(() => cancel({ sharedWalletId, policyChangeId: change.id }).unwrap(), "Proposal withdrawn", "Could not withdraw the proposal", () => setConfirmCancel(false))}
                busy={cancelling}
            />
        </div>
    )
}

// ── Page ───────────────────────────────────────────────────────────────────

type Tab = "activity" | "members" | "settings"

export default function SharedWalletDetail({ sharedWalletId }: { sharedWalletId: string }) {
    const router = useRouter()
    const accent = useAccent()
    const [viewerId, setViewerId] = useState<string | null>(null)
    useEffect(() => setViewerId(getViewerUserId()), [])

    const { data: walletResp, isLoading, isError, error, refetch } = useGetSharedWalletByIdQuery(sharedWalletId)
    const { data: activityResp, isLoading: activityLoading, refetch: refetchActivity } = useGetSharedWalletActivityQuery(sharedWalletId)
    const { data: membersResp, refetch: refetchMembers } = useGetSharedWalletMembersQuery(sharedWalletId)
    const { data: policyChangeResp, refetch: refetchPolicyChange } = useGetPendingSharedWalletPolicyChangeQuery(sharedWalletId)

    const [removeMember, { isLoading: removing }] = useRemoveSharedWalletMemberMutation()
    const [cancelInvite, { isLoading: cancellingInvite }] = useRemoveSharedWalletMemberMutation()
    const [leaveWallet, { isLoading: leaving }] = useLeaveSharedWalletMutation()
    const [transferOwnership, { isLoading: transferring }] = useTransferSharedWalletOwnershipMutation()
    const [deleteWallet, { isLoading: deleting }] = useDeleteSharedWalletMutation()
    const [tightenPolicy, { isLoading: tightening }] = useTightenSharedWalletPolicyMutation()
    const [proposePolicyChange, { isLoading: proposing }] = useProposeSharedWalletPolicyChangeMutation()

    const [tab, setTab] = useState<Tab>("activity")
    const [showWithdraw, setShowWithdraw] = useState(false)
    const [showDeposit, setShowDeposit] = useState(false)
    const [showAddMember, setShowAddMember] = useState(false)
    const [removeTarget, setRemoveTarget] = useState<{ userId: string; userName: string } | null>(null)
    const [inviteTarget, setInviteTarget] = useState<{ userId: string; userName: string } | null>(null)
    const [transferTarget, setTransferTarget] = useState<{ userId: string; userName: string } | null>(null)
    const [confirmLeave, setConfirmLeave] = useState(false)
    const [confirmDelete, setConfirmDelete] = useState(false)
    const [confirmTighten, setConfirmTighten] = useState(false)
    const [confirmPropose, setConfirmPropose] = useState(false)

    const wallet = walletResp?.data
    const members: any[] = membersResp?.data ?? []
    const pendingChange = policyChangeResp?.data ?? null
    const myMembership = members.find((m) => m.userId === viewerId)
    const myRole: string | undefined = myMembership?.role ?? wallet?.userRole
    const isOwner = myRole === "owner"
    const canManage = myRole === "owner" || myRole === "admin"
    const isGroupWallet = !!wallet?.groupId

    const { data: pendingMembersResp } = useGetSharedWalletPendingMembersQuery(sharedWalletId, { skip: !canManage || isGroupWallet })
    const pendingMembers: any[] = pendingMembersResp?.data ?? []

    const activityData = activityResp?.data
    const pendingWithdrawals: any[] = useMemo(() => (activityData ?? []).filter((e: any) => e.kind === "withdrawal_request"), [activityData])
    const history: any[] = useMemo(() => (activityData ?? []).filter((e: any) => e.kind !== "withdrawal_request"), [activityData])

    useEffect(() => {
        const mine = (d: { sharedWalletId: string }) => d.sharedWalletId === sharedWalletId
        const onBalance = (d: { sharedWalletId: string }) => { if (mine(d)) { refetch(); refetchActivity() } }
        const onWithdrawal = (d: { sharedWalletId: string }) => { if (mine(d)) { refetch(); refetchActivity() } }
        const onPolicyChange = (d: { sharedWalletId: string }) => { if (mine(d)) { refetch(); refetchPolicyChange() } }
        socketService.onSharedWalletBalanceUpdate(onBalance)
        socketService.onSharedWalletWithdrawalUpdated(onWithdrawal)
        socketService.onSharedWalletPolicyChangeUpdated(onPolicyChange)
        return () => {
            socketService.offSharedWalletBalanceUpdate(onBalance)
            socketService.offSharedWalletWithdrawalUpdated(onWithdrawal)
            socketService.offSharedWalletPolicyChangeUpdated(onPolicyChange)
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [sharedWalletId])

    const cardBase = cardBaseFor(accent.darkBgCard)
    const balanceBg = accent.isOrg ? "bg-blue-700" : "bg-[#0A7A16]"
    const backToWallet = () => router.push(viewerId ? `/wallet/${viewerId}` : "/home")

    const menu = wallet && (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <button
                    type="button"
                    aria-label="Wallet options"
                    className="flex h-9 w-9 items-center justify-center rounded-lg border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 dark:border-darkBorder-medium dark:bg-darkBg-card dark:text-gray-200 dark:hover:bg-white/5"
                >
                    <MoreHorizontal className="h-4 w-4" />
                </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
                {wallet.chatId && (
                    <DropdownMenuItem onSelect={() => router.push(`/chat?chatId=${wallet.chatId}`)}>
                        <MessageCircle className="mr-2 h-4 w-4" /> Open group chat
                    </DropdownMenuItem>
                )}
                {!isGroupWallet && canManage && (
                    <DropdownMenuItem onSelect={() => setShowAddMember(true)}>
                        <UserPlus className="mr-2 h-4 w-4" /> Invite members
                    </DropdownMenuItem>
                )}
                <DropdownMenuItem onSelect={() => setTab("settings")}>
                    <Lock className="mr-2 h-4 w-4" /> Withdrawal rule
                </DropdownMenuItem>
                {!isGroupWallet && !!myRole && <DropdownMenuSeparator />}
                {!isGroupWallet && myRole && !isOwner && (
                    <DropdownMenuItem onSelect={() => setConfirmLeave(true)} className="text-red-600 focus:text-red-700">
                        <LogOut className="mr-2 h-4 w-4" /> Leave wallet
                    </DropdownMenuItem>
                )}
                {!isGroupWallet && isOwner && (
                    <DropdownMenuItem onSelect={() => setTab("settings")} className="text-red-600 focus:text-red-700">
                        <Trash2 className="mr-2 h-4 w-4" /> Delete wallet
                    </DropdownMenuItem>
                )}
            </DropdownMenuContent>
        </DropdownMenu>
    )

    const header = (
        <div className="flex items-center gap-2">
            <BackButton label="" className="px-2" />
            <div className="min-w-0 flex-1">
                <h1 className="truncate text-xl font-bold text-gray-900 dark:text-white lg:text-2xl">{wallet?.name || "Shared wallet"}</h1>
                {wallet && (
                    <p className="truncate text-xs text-gray-500 dark:text-gray-400">
                        Shared wallet{isGroupWallet && wallet.groupName ? ` · ${wallet.groupName} group` : ""}
                    </p>
                )}
            </div>
            {menu}
        </div>
    )

    // ── Loading / error states ──
    if (isLoading) {
        return (
            <div className="space-y-4" aria-busy="true">
                {header}
                <div className="h-40 rounded-2xl bg-gray-200 animate-pulse dark:bg-white/[0.04]" />
                <div className="h-10 w-72 max-w-full rounded-lg bg-gray-200 animate-pulse dark:bg-white/[0.04]" />
                <div className="h-64 rounded-2xl bg-gray-200 animate-pulse dark:bg-white/[0.04]" />
            </div>
        )
    }

    if (isError || !wallet) {
        const status = (error as any)?.status
        const notFound = status === 404
        const noAccess = status === 403
        return (
            <div className="space-y-4">
                {header}
                <div className={`rounded-2xl p-10 text-center ${cardBase}`}>
                    <div className={`mx-auto flex h-14 w-14 items-center justify-center rounded-2xl ${notFound || noAccess ? accent.lightIconBg : "bg-red-50 dark:bg-red-900/20"}`}>
                        {notFound || noAccess
                            ? <WalletCards className={`h-7 w-7 ${accent.lightIconColor}`} />
                            : <AlertCircle className="h-7 w-7 text-red-600 dark:text-red-400" />}
                    </div>
                    <h2 className="mt-4 font-semibold text-gray-900 dark:text-white">
                        {notFound ? "This shared wallet doesn’t exist" : noAccess ? "You’re not in this wallet" : "Couldn’t load this wallet"}
                    </h2>
                    <p className="mx-auto mt-1 max-w-sm text-sm text-gray-500 dark:text-gray-400">
                        {notFound
                            ? "It may have been deleted, or the link is wrong."
                            : noAccess
                            ? "Only members can see it. Ask a member to invite you, or accept your invitation first."
                            : errMessage(error, "Check your connection and try again.")}
                    </p>
                    <div className="mt-5 flex justify-center gap-2">
                        {!notFound && !noAccess && <Button variant="outline" onClick={() => refetch()}>Try again</Button>}
                        <Button variant={notFound || noAccess ? "outline" : "ghost"} onClick={backToWallet}>Back to wallet</Button>
                    </div>
                </div>
            </div>
        )
    }

    // ── Actions ──
    const handleLeave = async () => {
        try {
            await leaveWallet(sharedWalletId).unwrap()
            toast({ title: `You left ${wallet.name}` })
            backToWallet()
        } catch (err: any) {
            toast({ title: "Could not leave", description: errMessage(err), variant: "destructive" })
            setConfirmLeave(false)
        }
    }

    const handleRemove = async () => {
        if (!removeTarget) return
        try {
            await removeMember({ sharedWalletId, userId: removeTarget.userId }).unwrap()
            toast({ title: `${removeTarget.userName} was removed` })
            setRemoveTarget(null)
            refetch()
        } catch (err: any) {
            toast({ title: "Could not remove member", description: errMessage(err), variant: "destructive" })
        }
    }

    const handleCancelInvite = async () => {
        if (!inviteTarget) return
        try {
            await cancelInvite({ sharedWalletId, userId: inviteTarget.userId }).unwrap()
            toast({ title: `Invitation to ${inviteTarget.userName} cancelled` })
            setInviteTarget(null)
        } catch (err: any) {
            toast({ title: "Could not cancel invitation", description: errMessage(err), variant: "destructive" })
        }
    }

    const handleTransfer = async () => {
        if (!transferTarget) return
        try {
            await transferOwnership({ sharedWalletId, newOwnerUserId: transferTarget.userId }).unwrap()
            toast({ title: `${transferTarget.userName} is now the owner` })
            setTransferTarget(null)
            refetchMembers()
            refetch()
        } catch (err: any) {
            toast({ title: "Could not transfer ownership", description: errMessage(err), variant: "destructive" })
        }
    }

    const handleTighten = async () => {
        try {
            await tightenPolicy(sharedWalletId).unwrap()
            toast({ title: "Approvals are on", description: ruleSentence("approval", wallet.memberCount) + "." })
            setConfirmTighten(false)
            refetch()
        } catch (err: any) {
            toast({ title: "Could not change the rule", description: errMessage(err), variant: "destructive" })
        }
    }

    const handlePropose = async () => {
        try {
            await proposePolicyChange(sharedWalletId).unwrap()
            toast({ title: "Proposal sent", description: "The other members will vote on it." })
            setConfirmPropose(false)
            refetchPolicyChange()
        } catch (err: any) {
            toast({ title: "Could not send the proposal", description: errMessage(err), variant: "destructive" })
        }
    }

    const handleDelete = async () => {
        try {
            await deleteWallet(sharedWalletId).unwrap()
            toast({ title: `${wallet.name} was deleted` })
            backToWallet()
        } catch (err: any) {
            toast({ title: "Could not delete wallet", description: errMessage(err), variant: "destructive" })
            setConfirmDelete(false)
        }
    }

    const attentionCount = pendingWithdrawals.length + (pendingChange ? 1 : 0)
    const needed = requiredApprovalsFor(wallet.memberCount)
    const tabs: { id: Tab; label: string; count?: number }[] = [
        { id: "activity", label: "Activity" },
        { id: "members", label: "Members", count: members.length },
        { id: "settings", label: "Settings" },
    ]

    return (
        <div className="space-y-4">
            {header}

            {/* Balance */}
            <section aria-label="Balance" className={`rounded-2xl ${balanceBg} px-5 py-4 text-white lg:px-6 lg:py-5`}>
                <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                    <div className="min-w-0">
                        <span className="text-[13px] opacity-85">Balance</span>
                        <div className="mt-0.5 break-words text-[30px] font-bold leading-tight tracking-tight lg:text-[36px]">
                            {money(wallet.balance, wallet.currency)}
                        </div>
                        <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] opacity-90">
                            <span className="inline-flex items-center gap-1"><Users className="h-3.5 w-3.5" /> {wallet.memberCount} {wallet.memberCount === 1 ? "member" : "members"}</span>
                            <span className="inline-flex items-center gap-1">
                                {wallet.withdrawalPolicy === "approval" ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
                                {ruleSentence(wallet.withdrawalPolicy, wallet.memberCount)}
                            </span>
                        </p>
                    </div>
                    <div className="flex gap-2 sm:shrink-0">
                        <button
                            type="button"
                            onClick={() => setShowDeposit(true)}
                            className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-lg bg-white px-4 text-sm font-semibold text-gray-900 hover:bg-white/90 sm:flex-none"
                        >
                            <ArrowDownToLine className="h-4 w-4" /> Deposit
                        </button>
                        <button
                            type="button"
                            onClick={() => setShowWithdraw(true)}
                            disabled={wallet.balance <= 0}
                            className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-lg border border-white/50 px-4 text-sm font-semibold text-white hover:bg-white/10 disabled:opacity-50 sm:flex-none"
                        >
                            <ArrowUpFromLine className="h-4 w-4" /> {wallet.withdrawalPolicy === "approval" ? "Ask to withdraw" : "Withdraw"}
                        </button>
                    </div>
                </div>
            </section>

            {/* Needs your attention */}
            {attentionCount > 0 && (
                <section aria-labelledby="attention-title" className={`overflow-hidden rounded-2xl ${cardBase}`}>
                    <div className="flex items-center gap-2 px-4 pb-1 pt-3.5">
                        <Clock className="h-4 w-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                        <h2 id="attention-title" className="text-[15px] font-semibold text-gray-900 dark:text-white">Waiting for votes</h2>
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">{attentionCount}</span>
                    </div>
                    <div className="divide-y divide-gray-100 dark:divide-white/[0.06]">
                        {pendingChange && (
                            <PendingRuleChange
                                sharedWalletId={sharedWalletId}
                                change={pendingChange}
                                viewerId={viewerId}
                                onChanged={() => { refetchPolicyChange(); refetch() }}
                            />
                        )}
                        {pendingWithdrawals.map((entry) => (
                            <PendingWithdrawal
                                key={entry.id}
                                sharedWalletId={sharedWalletId}
                                entry={entry}
                                viewerId={viewerId}
                                onChanged={() => { refetchActivity(); refetch() }}
                            />
                        ))}
                    </div>
                </section>
            )}

            {/* Tabs */}
            <div role="tablist" aria-label="Shared wallet sections" className="flex gap-0.5 overflow-x-auto rounded-lg bg-gray-100 p-0.5 dark:bg-white/5 sm:inline-flex [scrollbar-width:none]">
                {tabs.map((t) => (
                    <button
                        key={t.id}
                        type="button"
                        role="tab"
                        aria-selected={tab === t.id}
                        onClick={() => setTab(t.id)}
                        className={`flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-3.5 text-[13px] font-medium transition-colors ${
                            tab === t.id
                                ? "bg-white text-gray-900 shadow-sm dark:bg-darkBg-card dark:text-white"
                                : "text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white"
                        }`}
                    >
                        {t.label}
                        {t.count != null && t.count > 0 && <span className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">{t.count}</span>}
                    </button>
                ))}
            </div>

            {/* Activity */}
            {tab === "activity" && (
                <section aria-label="Activity" className={`overflow-hidden rounded-2xl ${cardBase}`}>
                    {activityLoading ? (
                        <div className="space-y-2 p-4">
                            {[0, 1, 2].map((i) => <div key={i} className="h-10 rounded-lg bg-gray-100 animate-pulse dark:bg-white/[0.04]" />)}
                        </div>
                    ) : history.length === 0 ? (
                        <div className="px-4 py-10 text-center">
                            <p className="text-sm font-medium text-gray-900 dark:text-white">No money in or out yet</p>
                            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Deposits and withdrawals by any member show up here.</p>
                            <Button variant="outline" className="mt-4" onClick={() => setShowDeposit(true)}>
                                <ArrowDownToLine className="mr-2 h-4 w-4" /> Make the first deposit
                            </Button>
                        </div>
                    ) : (
                        <>
                            {/* Desktop: headed table */}
                            <div className="hidden overflow-x-auto md:block">
                                <table className="w-full min-w-[640px] text-sm">
                                    <thead className="border-b border-gray-200 bg-gray-50 dark:border-darkBorder-light dark:bg-white/[0.03]">
                                        <tr>
                                            <th scope="col" className="w-48 px-4 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Date &amp; time</th>
                                            <th scope="col" className="px-4 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Member</th>
                                            <th scope="col" className="w-32 px-4 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Type</th>
                                            <th scope="col" className="px-4 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Note</th>
                                            <th scope="col" className="w-40 px-4 py-2.5 text-right text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Amount</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-100 dark:divide-white/[0.06]">
                                        {history.map((e) => {
                                            const isDeposit = e.type === "deposit"
                                            return (
                                                <tr key={e.id}>
                                                    <td className="whitespace-nowrap px-4 py-3 text-gray-700 dark:text-gray-300">{dateTime(e.createdAt)}</td>
                                                    <td className="px-4 py-3">
                                                        <div className="flex items-center gap-2">
                                                            <Avatar name={e.personName} className="h-7 w-7 text-[10px]" />
                                                            <span className="truncate font-medium text-gray-900 dark:text-white">{e.personName || "—"}</span>
                                                        </div>
                                                    </td>
                                                    <td className="px-4 py-3">
                                                        <span className={cn(
                                                            "inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold",
                                                            isDeposit ? "bg-green-100 text-green-800 dark:bg-green-500/15 dark:text-green-300" : "bg-gray-100 text-gray-700 dark:bg-white/10 dark:text-gray-300",
                                                        )}>
                                                            {isDeposit ? <ArrowDownToLine className="h-3 w-3" /> : <ArrowUpFromLine className="h-3 w-3" />}
                                                            {isDeposit ? "Deposit" : "Withdrawal"}
                                                        </span>
                                                    </td>
                                                    <td className="max-w-[260px] truncate px-4 py-3 text-gray-500 dark:text-gray-400">{e.description || "—"}</td>
                                                    <td className={cn("whitespace-nowrap px-4 py-3 text-right font-semibold", isDeposit ? "text-[#0A7A16] dark:text-green-400" : "text-gray-900 dark:text-white")}>
                                                        {isDeposit ? "+" : "−"}{money(e.amount, e.currency)}
                                                    </td>
                                                </tr>
                                            )
                                        })}
                                    </tbody>
                                </table>
                            </div>
                            {/* Mobile: compact list */}
                            <ul className="divide-y divide-gray-100 dark:divide-white/[0.06] md:hidden">
                                {history.map((e) => {
                                    const isDeposit = e.type === "deposit"
                                    return (
                                        <li key={e.id} className="flex items-center gap-3 px-4 py-3">
                                            <span className={cn(
                                                "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl",
                                                isDeposit ? "bg-green-100 text-green-800 dark:bg-green-500/15 dark:text-green-300" : "bg-gray-100 text-gray-700 dark:bg-white/10 dark:text-gray-300",
                                            )} aria-hidden="true">
                                                {isDeposit ? <ArrowDownToLine className="h-4 w-4" /> : <ArrowUpFromLine className="h-4 w-4" />}
                                            </span>
                                            <div className="min-w-0 flex-1">
                                                <p className="truncate text-sm font-medium text-gray-900 dark:text-white">
                                                    {e.personName ? `${e.personName} ${isDeposit ? "deposited" : "withdrew"}` : isDeposit ? "Deposit" : "Withdrawal"}
                                                </p>
                                                <p className="truncate text-xs text-gray-500 dark:text-gray-400">
                                                    {dateTime(e.createdAt)}{e.description ? ` · ${e.description}` : ""}
                                                </p>
                                            </div>
                                            <span className={cn("shrink-0 text-sm font-semibold", isDeposit ? "text-[#0A7A16] dark:text-green-400" : "text-gray-900 dark:text-white")}>
                                                {isDeposit ? "+" : "−"}{money(e.amount, e.currency)}
                                            </span>
                                        </li>
                                    )
                                })}
                            </ul>
                        </>
                    )}
                </section>
            )}

            {/* Members */}
            {tab === "members" && (
                <section aria-label="Members" className={`overflow-hidden rounded-2xl ${cardBase}`}>
                    <div className="flex items-center justify-between gap-3 px-4 pb-2 pt-3.5">
                        <div>
                            <h2 className="text-[15px] font-semibold text-gray-900 dark:text-white">Members</h2>
                            {isGroupWallet && (
                                <p className="text-xs text-gray-500 dark:text-gray-400">Members follow the {wallet.groupName || "group"} group. Manage them from the group.</p>
                            )}
                        </div>
                        {!isGroupWallet && canManage && (
                            <Button size="sm" variant="outline" className="h-9" onClick={() => setShowAddMember(true)}>
                                <UserPlus className="mr-1.5 h-4 w-4" /> Invite
                            </Button>
                        )}
                    </div>
                    <ul className="divide-y divide-gray-100 border-t border-gray-100 dark:divide-white/[0.06] dark:border-white/[0.06]">
                        {members.map((m) => {
                            const isMe = m.userId === viewerId
                            const canAct = !isGroupWallet && !isMe && m.role !== "owner" && canManage
                            return (
                                <li key={m.userId} className="flex items-center gap-3 px-4 py-3">
                                    <Avatar name={m.userName} />
                                    <div className="min-w-0 flex-1">
                                        <p className="truncate text-sm font-medium text-gray-900 dark:text-white">
                                            {m.userName}{isMe && <span className="font-normal text-gray-500 dark:text-gray-400"> (you)</span>}
                                        </p>
                                        <p className="text-xs text-gray-500 dark:text-gray-400">{ROLE_LABEL[m.role] || m.role}</p>
                                    </div>
                                    {m.role === "owner" && <Crown className="h-4 w-4 text-amber-500" aria-label="Owner" />}
                                    {canAct && (
                                        <DropdownMenu>
                                            <DropdownMenuTrigger asChild>
                                                <button
                                                    type="button"
                                                    aria-label={`Options for ${m.userName}`}
                                                    className="flex h-9 w-9 items-center justify-center rounded-lg text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/5"
                                                >
                                                    <MoreHorizontal className="h-4 w-4" />
                                                </button>
                                            </DropdownMenuTrigger>
                                            <DropdownMenuContent align="end">
                                                {isOwner && (
                                                    <DropdownMenuItem onSelect={() => setTransferTarget({ userId: m.userId, userName: m.userName })}>
                                                        <Crown className="mr-2 h-4 w-4" /> Make owner
                                                    </DropdownMenuItem>
                                                )}
                                                <DropdownMenuItem
                                                    onSelect={() => setRemoveTarget({ userId: m.userId, userName: m.userName })}
                                                    className="text-red-600 focus:text-red-700"
                                                >
                                                    <UserMinus className="mr-2 h-4 w-4" /> Remove from wallet
                                                </DropdownMenuItem>
                                            </DropdownMenuContent>
                                        </DropdownMenu>
                                    )}
                                </li>
                            )
                        })}
                    </ul>
                    {!isGroupWallet && canManage && pendingMembers.length > 0 && (
                        <>
                            <h3 className="border-t border-gray-100 bg-gray-50 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:border-white/[0.06] dark:bg-white/[0.03] dark:text-gray-400">
                                Invited · waiting for them to accept
                            </h3>
                            <ul className="divide-y divide-gray-100 dark:divide-white/[0.06]">
                                {pendingMembers.map((m) => (
                                    <li key={m.userId} className="flex items-center gap-3 px-4 py-3">
                                        <Avatar name={m.userName} className="opacity-70" />
                                        <p className="min-w-0 flex-1 truncate text-sm text-gray-700 dark:text-gray-300">{m.userName}</p>
                                        <Button size="sm" variant="ghost" className="h-9 text-red-600 hover:text-red-700" onClick={() => setInviteTarget({ userId: m.userId, userName: m.userName })}>
                                            Cancel invite
                                        </Button>
                                    </li>
                                ))}
                            </ul>
                        </>
                    )}
                </section>
            )}

            {/* Settings */}
            {tab === "settings" && (
                <div className="space-y-3">
                    <section aria-labelledby="rule-title" className={`rounded-2xl p-4 ${cardBase}`}>
                        <h2 id="rule-title" className="text-[15px] font-semibold text-gray-900 dark:text-white">Withdrawal rule</h2>
                        <div className="mt-3 flex items-start gap-3 rounded-xl bg-gray-50 p-3 dark:bg-white/[0.03]">
                            <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${accent.lightIconBg} ${accent.lightIconColor}`} aria-hidden="true">
                                {wallet.withdrawalPolicy === "approval" ? <Lock className="h-4 w-4" /> : <Unlock className="h-4 w-4" />}
                            </span>
                            <div className="text-sm">
                                <p className="font-medium text-gray-900 dark:text-white">
                                    {wallet.withdrawalPolicy === "approval" ? "Approval needed" : "Free withdrawals"}
                                </p>
                                <p className="mt-0.5 text-gray-600 dark:text-gray-400">
                                    {wallet.withdrawalPolicy === "approval"
                                        ? `When someone asks to take money out, more than half of the other members must approve. Right now that's ${needed} ${needed === 1 ? "person" : "people"}.`
                                        : "Any member can move money from this wallet to their own wallet straight away, without asking."}
                                </p>
                            </div>
                        </div>

                        {isGroupWallet ? null : wallet.withdrawalPolicy === "free" ? (
                            canManage ? (
                                <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                                    <p className="text-xs text-gray-500 dark:text-gray-400">Turning approvals on takes effect immediately, no vote needed.</p>
                                    <Button variant="outline" className="h-9 shrink-0" onClick={() => setConfirmTighten(true)}>
                                        <Lock className="mr-1.5 h-4 w-4" /> Require approval
                                    </Button>
                                </div>
                            ) : (
                                <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">Only the owner or an admin can turn approvals on.</p>
                            )
                        ) : pendingChange ? (
                            <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">A proposal to allow free withdrawals is waiting for votes above.</p>
                        ) : myRole ? (
                            <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                                <p className="text-xs text-gray-500 dark:text-gray-400">
                                    Turning approvals off needs a vote: {needed} other {needed === 1 ? "member" : "members"} must agree.
                                </p>
                                <Button variant="outline" className="h-9 shrink-0" onClick={() => setConfirmPropose(true)} disabled={needed === 0}>
                                    <Unlock className="mr-1.5 h-4 w-4" /> Propose free withdrawals
                                </Button>
                            </div>
                        ) : null}
                    </section>

                    {!isGroupWallet && myRole && (
                        <section aria-labelledby="leave-title" className={`rounded-2xl p-4 ${cardBase}`}>
                            <h2 id="leave-title" className="text-[15px] font-semibold text-gray-900 dark:text-white">
                                {isOwner ? "Delete this wallet" : "Leave this wallet"}
                            </h2>
                            {isOwner ? (
                                <>
                                    <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
                                        {wallet.balance > 0
                                            ? `The wallet still holds ${money(wallet.balance, wallet.currency)}. Withdraw it all first, then you can delete the wallet.`
                                            : "Deleting removes the wallet for everyone. Its history stays in each member's transactions."}
                                    </p>
                                    <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                                        Want to step back instead? Make another member the owner from the Members tab, then leave.
                                    </p>
                                    <div className="mt-3 flex flex-wrap gap-2">
                                        {wallet.balance > 0 && (
                                            <Button variant="outline" className="h-9" onClick={() => setShowWithdraw(true)}>
                                                <ArrowUpFromLine className="mr-1.5 h-4 w-4" /> Withdraw balance
                                            </Button>
                                        )}
                                        <Button variant="outline" className="h-9 text-red-600 hover:text-red-700" disabled={wallet.balance > 0} onClick={() => setConfirmDelete(true)}>
                                            <Trash2 className="mr-1.5 h-4 w-4" /> Delete wallet
                                        </Button>
                                    </div>
                                </>
                            ) : (
                                <>
                                    <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
                                        You&apos;ll lose access to this wallet and its money stays with the other members. Withdraw your share first if you need it.
                                    </p>
                                    <Button variant="outline" className="mt-3 h-9 text-red-600 hover:text-red-700" onClick={() => setConfirmLeave(true)}>
                                        <LogOut className="mr-1.5 h-4 w-4" /> Leave wallet
                                    </Button>
                                </>
                            )}
                        </section>
                    )}
                </div>
            )}

            {/* Confirmations */}
            <Confirm
                open={confirmLeave}
                onOpenChange={setConfirmLeave}
                title={`Leave ${wallet.name}?`}
                body={<>You won&apos;t see this wallet or be able to deposit or withdraw anymore. A member would need to invite you again.</>}
                confirmLabel="Leave wallet"
                onConfirm={handleLeave}
                busy={leaving}
            />
            <Confirm
                open={confirmDelete}
                onOpenChange={setConfirmDelete}
                title={`Delete ${wallet.name}?`}
                body="All members lose access straight away. This can't be undone."
                confirmLabel="Delete wallet"
                onConfirm={handleDelete}
                busy={deleting}
            />
            <Confirm
                open={!!removeTarget}
                onOpenChange={(o) => !o && setRemoveTarget(null)}
                title={`Remove ${removeTarget?.userName ?? "member"}?`}
                body={<>They&apos;ll lose access to {wallet.name} immediately. Money they deposited stays in the wallet.</>}
                confirmLabel="Remove"
                onConfirm={handleRemove}
                busy={removing}
            />
            <Confirm
                open={!!inviteTarget}
                onOpenChange={(o) => !o && setInviteTarget(null)}
                title={`Cancel ${inviteTarget?.userName ?? "this"}'s invitation?`}
                body="They won't be able to join with this invitation. You can invite them again later."
                confirmLabel="Cancel invite"
                onConfirm={handleCancelInvite}
                busy={cancellingInvite}
            />
            <Confirm
                open={!!transferTarget}
                onOpenChange={(o) => !o && setTransferTarget(null)}
                title={`Make ${transferTarget?.userName ?? "them"} the owner?`}
                body="You'll become an admin. Only the new owner can delete the wallet or hand ownership on."
                confirmLabel="Make owner"
                onConfirm={handleTransfer}
                busy={transferring}
                destructive={false}
            />
            <Confirm
                open={confirmTighten}
                onOpenChange={setConfirmTighten}
                title="Require approval for withdrawals?"
                body={`From now on, ${ruleSentence("approval", wallet.memberCount).toLowerCase()} before money leaves the wallet. Turning this off later needs a vote.`}
                confirmLabel="Require approval"
                onConfirm={handleTighten}
                busy={tightening}
                destructive={false}
            />
            <Confirm
                open={confirmPropose}
                onOpenChange={setConfirmPropose}
                title="Propose free withdrawals?"
                body={`If ${needed} other ${needed === 1 ? "member agrees" : "members agree"}, anyone will be able to withdraw without asking. Everyone gets notified to vote.`}
                confirmLabel="Send proposal"
                onConfirm={handlePropose}
                busy={proposing}
                destructive={false}
            />

            <AddSharedWalletMemberModal
                isOpen={showAddMember}
                onClose={() => setShowAddMember(false)}
                sharedWalletId={sharedWalletId}
                existingMemberIds={[...members.map((m) => m.userId), ...pendingMembers.map((m) => m.userId)]}
            />
            <WithdrawFromSharedWalletModal
                isOpen={showWithdraw}
                onClose={() => setShowWithdraw(false)}
                sharedWalletId={sharedWalletId}
                walletName={wallet.name}
                balance={wallet.balance}
                currency={wallet.currency}
                withdrawalPolicy={wallet.withdrawalPolicy}
                memberCount={wallet.memberCount}
            />
            <DepositIntoSharedWalletModal
                isOpen={showDeposit}
                onClose={() => setShowDeposit(false)}
                sharedWalletId={sharedWalletId}
                walletName={wallet.name}
                currency={wallet.currency}
            />
        </div>
    )
}
