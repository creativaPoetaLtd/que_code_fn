"use client"

import React, { Suspense, useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import axios from "axios"
import { AlertCircle, BellRing, HandCoins, Heart, Loader2, Plus, QrCode } from "lucide-react"
import RequestQRModal from "@/components/payments/RequestQRModal"
import { useAuthToken } from "@/hooks/use-auth-token"
import {
    PaymentRequestTab,
    cancelPaymentRequest,
    declinePaymentRequest,
    getPaymentRequestsTab,
    remindPaymentRequest,
    thankPaymentRequest,
} from "@/helpers/api"
import { Header } from "@/components/Header"
import Navigation from "@/components/Navigation"
import { useSidebar } from "@/context/SidebarContext"
import { cn } from "@/lib/utils"
import { BackButton } from "@/components/shared/BackButton"
import { Card } from "@/components/ui/card"
import { UserAvatar } from "@/components/UserAvatar"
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
import type { PaymentRequest } from "@/types/dashboard"
import { toast } from "@/hooks/use-toast"
import { useAccent } from "@/hooks/use-accent"
import socketService from "@/services/socketService"
import { RequestDetails } from "@/components/requests/RequestDetails"
import {
    EMPTY_STATES,
    STATUS_BADGES,
    TABS,
    canSayThanks,
    dateLabel,
    expiryHint,
    formatAmount,
    isOverdue,
    nextReminderAt,
    otherParty,
    remindedAgo,
    requestAgainHref,
    statusBadge,
    timeLabel,
} from "@/components/requests/requestHelpers"

const PAGE_SIZE = 10

/** Withdraw needs only a yes; Not now, Remind and Say thanks carry the person's own words. */
type Dialog = { kind: "withdraw" | "not_now" | "remind" | "thanks"; request: PaymentRequest } | null

/** Light examples only; the box starts empty so people say it their own way. */
const PLACEHOLDERS: Record<"not_now" | "remind" | "thanks", string> = {
    not_now: "e.g. I’ll send it on payday",
    remind: "e.g. Hi, just checking in about the school trip on Friday",
    thanks: "e.g. Thank you, this really helps!",
}

const buttonBase =
    "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg text-[13px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-green dark:focus-visible:ring-brand-gold"
const secondary = `${buttonBase} border border-gray-300 bg-white text-gray-900 hover:bg-gray-50 dark:border-darkBorder-medium dark:bg-darkBg-card dark:text-white dark:hover:bg-white/5`
const primary = `${buttonBase} bg-[#0A7A16] text-white hover:bg-[#086512] dark:bg-brand-gold dark:text-[#00313A] dark:hover:bg-brand-goldHover`

const errorMessage = (err: unknown, fallback: string) =>
    (axios.isAxiosError(err) && (err.response?.data as { message?: string } | undefined)?.message) || fallback

const tabFromQuery = (value: string | null): PaymentRequestTab =>
    value === "requested" || value === "history" ? value : "to_pay"

function RequestsPageInner() {
    const { isExpanded } = useSidebar()
    const { getUserId } = useAuthToken()
    const viewerId = getUserId()
    const router = useRouter()
    const searchParams = useSearchParams()
    const accent = useAccent()

    const [tab, setTab] = useState<PaymentRequestTab>(() => tabFromQuery(searchParams.get("tab")))
    const [page, setPage] = useState(1)
    const [requests, setRequests] = useState<PaymentRequest[]>([])
    const [counts, setCounts] = useState({ toPay: 0, requested: 0 })
    const [totals, setTotals] = useState({ toPay: 0, requested: 0 })
    const [totalPages, setTotalPages] = useState(1)
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)
    const [reloadToken, setReloadToken] = useState(0)
    const [busyId, setBusyId] = useState<string | null>(null)
    const [dialog, setDialog] = useState<Dialog>(null)
    const [dialogText, setDialogText] = useState("")
    const [qrRequestId, setQrRequestId] = useState<string | null>(null)
    const [detailsId, setDetailsId] = useState<string | null>(null)

    const reload = useCallback(() => setReloadToken((n) => n + 1), [])
    const details = requests.find((r) => r.id === detailsId) || null

    useEffect(() => {
        // The token loads after mount; useAuthToken redirects to login if there is none.
        if (!viewerId) return
        const controller = new AbortController()
        setLoading(true)
        setError(null)
        getPaymentRequestsTab(tab, page, PAGE_SIZE, { signal: controller.signal })
            .then((res) => {
                setRequests(res?.data || [])
                setCounts(res?.counts || { toPay: 0, requested: 0 })
                setTotals(res?.totals || { toPay: 0, requested: 0 })
                setTotalPages(Math.max(1, Number(res?.pagination?.totalPages) || 1))
            })
            .catch((err) => {
                if (axios.isCancel(err)) return
                console.error("Failed to load payment requests:", err)
                setError("We couldn’t load your asks.")
            })
            .finally(() => {
                if (!controller.signal.aborted) setLoading(false)
            })
        return () => controller.abort()
    }, [viewerId, tab, page, reloadToken])

    // An ask answered anywhere (chat, another device) refreshes the list.
    useEffect(() => {
        const handleUpdate = () => reload()
        socketService.onPaymentRequestUpdated(handleUpdate)
        return () => socketService.offPaymentRequestUpdated(handleUpdate)
    }, [reload])

    const switchTab = (next: PaymentRequestTab) => {
        setTab(next)
        setPage(1)
        setDetailsId(null)
    }

    const openDialog = (kind: NonNullable<Dialog>["kind"], request: PaymentRequest) => {
        setDialogText("")
        setDialog({ kind, request })
    }

    const runDialog = async () => {
        if (!dialog) return
        const { kind, request } = dialog
        const text = dialogText.trim()
        setDialog(null)
        if (kind === "remind") {
            await remind(request, text)
            return
        }
        setBusyId(request.id)
        try {
            const res: any =
                kind === "not_now"
                    ? await declinePaymentRequest(request.id, undefined, text || undefined)
                    : kind === "withdraw"
                      ? await cancelPaymentRequest(request.id)
                      : await thankPaymentRequest(request.id, text || undefined)
            const payload = res?.data ?? res
            if (!payload?.success) throw new Error(payload?.message)
            const name = otherParty(request, viewerId).name.split(" ")[0]
            toast({
                title: kind === "not_now" ? "You said not now" : kind === "withdraw" ? "Ask withdrawn" : "Thank-you sent",
                description:
                    kind === "thanks"
                        ? `${name} will see it in your chat.`
                        : kind === "not_now" && text
                          ? `Your reply was sent to ${name}.`
                          : undefined,
            })
            if (kind === "thanks") {
                const thankedAt = new Date().toISOString()
                setRequests((prev) => prev.map((r) => (r.id === request.id ? { ...r, thankedAt } : r)))
            } else {
                reload()
            }
        } catch (err) {
            toast({ title: "That didn’t work", description: errorMessage(err, "Please try again."), variant: "destructive" })
            reload()
        } finally {
            setBusyId(null)
        }
    }

    const remind = async (request: PaymentRequest, message: string) => {
        setBusyId(request.id)
        try {
            const res = await remindPaymentRequest(request.id, message || undefined)
            const lastRemindedAt = res.data?.data?.lastRemindedAt ?? new Date().toISOString()
            setRequests((prev) => prev.map((r) => (r.id === request.id ? { ...r, lastRemindedAt } : r)))
            toast({ title: "Reminder sent", description: `${otherParty(request, viewerId).name.split(" ")[0]} will see it in your chat.` })
        } catch (err) {
            toast({ title: "Couldn’t send the reminder", description: errorMessage(err, "Please try again."), variant: "destructive" })
        } finally {
            setBusyId(null)
        }
    }

    const sendMoney = (request: PaymentRequest) => router.push(`/home/transfer/amount?requestId=${request.id}`)

    /** The buttons for one ask, depending on whose ask it is and how it stands. */
    const actions = (request: PaymentRequest, size: "sm" | "lg") => {
        const h = size === "lg" ? "h-11 flex-1" : "h-8 px-3"
        const busy = busyId === request.id
        const stop = (fn: () => void) => (e: React.MouseEvent) => {
            e.stopPropagation()
            fn()
        }

        if (tab !== "history" && isOverdue(request)) {
            return (
                <span className={cn("inline-flex items-center rounded-md px-2 py-0.5 text-xs font-semibold", size === "lg" && "py-1", STATUS_BADGES.expired.className)}>
                    Closed · can no longer be answered
                </span>
            )
        }
        if (tab === "to_pay") {
            return (
                <>
                    <button type="button" className={cn(secondary, h)} disabled={busy} onClick={stop(() => openDialog("not_now", request))}>
                        Not now
                    </button>
                    <button type="button" className={cn(primary, h)} disabled={busy} onClick={stop(() => sendMoney(request))}>
                        Send money
                    </button>
                </>
            )
        }
        if (tab === "requested") {
            const next = nextReminderAt(request)
            const hours = next ? Math.ceil((next.getTime() - Date.now()) / 3_600_000) : 0
            return (
                <>
                    <button
                        type="button"
                        className={cn(secondary, size === "lg" ? "h-11 w-11 shrink-0" : "h-8 w-8")}
                        aria-label={`Share a QR code ${otherParty(request, viewerId).name} can scan`}
                        title="Share QR code"
                        onClick={stop(() => setQrRequestId(request.id))}
                    >
                        <QrCode className="h-4 w-4" />
                    </button>
                    <button type="button" className={cn(secondary, h)} disabled={busy} onClick={stop(() => openDialog("withdraw", request))}>
                        Withdraw
                    </button>
                    <button
                        type="button"
                        className={cn(secondary, h)}
                        disabled={busy || !!next}
                        title={next ? `You can remind them again in ${hours} hour${hours === 1 ? "" : "s"}` : "Send a gentle reminder"}
                        onClick={stop(() => openDialog("remind", request))}
                    >
                        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <BellRing className="h-4 w-4" />} Remind
                    </button>
                </>
            )
        }
        // History
        if (canSayThanks(request, viewerId)) {
            return (
                <button type="button" className={cn(primary, h)} disabled={busy} onClick={stop(() => openDialog("thanks", request))}>
                    <Heart className="h-4 w-4" /> Say thanks
                </button>
            )
        }
        if (request.senderId === viewerId && ["expired", "declined", "cancelled"].includes(request.status)) {
            return (
                <Link href={requestAgainHref(request, otherParty(request, viewerId).name)} onClick={(e) => e.stopPropagation()} className={cn(secondary, h)}>
                    Ask again
                </Link>
            )
        }
        return null
    }

    /** Small grey line under the name. */
    const personHint = (request: PaymentRequest) => {
        const ago = remindedAgo(request)
        if (tab === "to_pay" && ago) return `Sent you a reminder ${ago}`
        if (tab === "requested" && ago) return `Reminded ${ago}`
        if (tab === "history") {
            if (request.thankedAt) return request.senderId === viewerId ? "You said thanks" : "Said thanks"
            return request.senderId === viewerId ? "You asked" : "Asked you"
        }
        return null
    }

    const amountHints = (request: PaymentRequest) => (
        <>
            {tab === "to_pay" && request.allowEditAmount && (
                <div className="text-xs text-gray-500 dark:text-gray-400">Any amount helps</div>
            )}
            {expiryHint(request) && (
                <span className="mt-0.5 inline-block rounded bg-amber-100 px-1.5 py-px text-[11px] font-semibold text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
                    {expiryHint(request)}
                </span>
            )}
        </>
    )

    const waitingCount = tab === "to_pay" ? counts.toPay : counts.requested
    const waitingTotal = tab === "to_pay" ? totals.toPay : totals.requested
    const summary =
        tab === "history" || waitingCount === 0
            ? null
            : tab === "to_pay"
              ? `${waitingCount} ${waitingCount === 1 ? "person has" : "people have"} asked you for help`
              : `You’re waiting to hear from ${waitingCount} ${waitingCount === 1 ? "person" : "people"}`

    const th = "px-4 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400"
    const td = "px-4 py-3 align-middle"
    const dialogName = dialog ? otherParty(dialog.request, viewerId).name : ""
    const dialogAmount = dialog ? formatAmount(dialog.request.amount, dialog.request.currency) : ""

    return (
        <div className={`flex min-h-screen bg-gray-50 ${accent.darkBgPage}`}>
            <Navigation />

            <div className={cn("flex-1 min-w-0 transition-all duration-300", isExpanded ? "lg:ml-64" : "lg:ml-20")}>
                <div className="px-4 lg:px-6 pt-3 lg:pt-5">
                    <Header />
                </div>

                <div className="px-4 lg:px-6 pt-3 pb-24 lg:pb-8">
                    <div className="max-w-5xl mx-auto space-y-3">
                        {/* Title row */}
                        <div className="flex items-center justify-between gap-3">
                            <div className="flex min-w-0 items-center gap-2">
                                <BackButton label="" className="px-2" />
                                <h1 className="truncate text-xl lg:text-2xl font-bold text-gray-900 dark:text-white">Requests</h1>
                            </div>
                            <div className="flex items-center gap-3">
                                <Link href="/home/bills" className="hidden sm:inline text-[13px] font-medium text-[#0A7A16] hover:underline dark:text-brand-gold">
                                    Split payments
                                </Link>
                                <Link href="/home/request" className={cn(primary, "h-9 px-3")}>
                                    <Plus className="h-4 w-4" />
                                    Ask for money
                                </Link>
                            </div>
                        </div>

                        {/* Tabs */}
                        <div role="tablist" aria-label="Requests" className="flex sm:inline-flex gap-0.5 rounded-lg bg-gray-100 p-0.5 dark:bg-white/5">
                            {TABS.map((t) => {
                                const count = t.id === "to_pay" ? counts.toPay : t.id === "requested" ? counts.requested : 0
                                const on = tab === t.id
                                return (
                                    <button
                                        key={t.id}
                                        type="button"
                                        role="tab"
                                        aria-selected={on}
                                        onClick={() => switchTab(t.id)}
                                        className={cn(
                                            "flex flex-1 sm:flex-none items-center justify-center gap-1.5 rounded-md px-3 h-8 text-[13px] font-medium transition-colors whitespace-nowrap",
                                            on ? "bg-white text-gray-900 shadow-sm dark:bg-darkBg-card dark:text-white" : "text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white",
                                        )}
                                    >
                                        {t.label}
                                        {count > 0 && (
                                            <span
                                                className={cn(
                                                    "flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 text-[11px] font-semibold",
                                                    t.id === "to_pay" ? "bg-[#0A7A16] text-white dark:bg-brand-gold dark:text-[#00313A]" : "bg-gray-200 text-gray-700 dark:bg-white/10 dark:text-gray-300",
                                                )}
                                            >
                                                {count}
                                            </span>
                                        )}
                                    </button>
                                )
                            })}
                        </div>

                        {summary && (
                            <p className="text-xs md:text-[13px] text-gray-600 dark:text-gray-400" aria-live="polite">
                                {summary} · <b className="font-semibold text-gray-900 dark:text-white">{formatAmount(waitingTotal)}</b>
                                <span className="hidden sm:inline"> in total</span>
                            </p>
                        )}

                        <Card className="overflow-hidden border border-gray-200 bg-white p-0 dark:border-darkBorder-light dark:bg-darkBg-card">
                            {loading && requests.length === 0 ? (
                                <div aria-hidden="true">
                                    {[0, 1, 2].map((i) => (
                                        <div key={i} className="flex items-center gap-3 border-t border-gray-100 px-4 py-3 first:border-t-0 dark:border-darkBorder-light">
                                            <div className="h-9 w-9 animate-pulse rounded-full bg-gray-200 dark:bg-white/10" />
                                            <div className="flex-1 space-y-1.5">
                                                <div className="h-3.5 w-36 animate-pulse rounded bg-gray-200 dark:bg-white/10" />
                                                <div className="h-3 w-24 animate-pulse rounded bg-gray-100 dark:bg-white/5" />
                                            </div>
                                            <div className="h-4 w-20 animate-pulse rounded bg-gray-200 dark:bg-white/10" />
                                        </div>
                                    ))}
                                </div>
                            ) : error ? (
                                <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
                                    <AlertCircle className="h-6 w-6 text-gray-400" />
                                    <p className="text-sm font-semibold text-gray-900 dark:text-white">Something went wrong</p>
                                    <p className="text-sm text-gray-500 dark:text-gray-400">{error}</p>
                                    <button type="button" onClick={reload} className={cn(secondary, "mt-2 h-9 px-3")}>Try again</button>
                                </div>
                            ) : requests.length === 0 ? (
                                <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
                                    <HandCoins className="h-6 w-6 text-gray-400" />
                                    <p className="text-sm font-semibold text-gray-900 dark:text-white">{EMPTY_STATES[tab].title}</p>
                                    <p className="max-w-xs text-sm text-gray-500 dark:text-gray-400">{EMPTY_STATES[tab].body}</p>
                                    {tab === "requested" && (
                                        <Link href="/home/request" className={cn(secondary, "mt-2 h-9 px-3")}>Ask for money</Link>
                                    )}
                                </div>
                            ) : (
                                <div aria-busy={loading}>
                                    {/* Desktop: a real table; clicking a row opens its details */}
                                    <div className="hidden md:block overflow-x-auto">
                                        <table className="w-full min-w-[680px] text-sm">
                                            <thead className="border-b border-gray-200 bg-gray-50 dark:border-darkBorder-light dark:bg-white/[0.03]">
                                                <tr>
                                                    <th scope="col" className={cn(th, "w-36")}>Date</th>
                                                    <th scope="col" className={th}>{tab === "to_pay" ? "From" : tab === "requested" ? "To" : "Person"}</th>
                                                    <th scope="col" className={th}>For</th>
                                                    {tab === "history" && <th scope="col" className={cn(th, "w-28")}>Status</th>}
                                                    <th scope="col" className={cn(th, "w-36 text-right")}>Amount</th>
                                                    <th scope="col" className={cn(th, "w-52 text-right")}><span className="sr-only">Actions</span></th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {requests.map((request) => {
                                                    const party = otherParty(request, viewerId)
                                                    const hint = personHint(request)
                                                    const badge = statusBadge(request, viewerId)
                                                    return (
                                                        <tr
                                                            key={request.id}
                                                            onClick={() => setDetailsId(request.id)}
                                                            className={cn(
                                                                "cursor-pointer border-t border-gray-100 transition-colors first:border-t-0 hover:bg-gray-50 dark:border-darkBorder-light dark:hover:bg-white/[0.03]",
                                                                detailsId === request.id && "bg-green-50 dark:bg-brand-gold/10",
                                                            )}
                                                        >
                                                            <td className={cn(td, "whitespace-nowrap")}>
                                                                <div className="text-gray-900 dark:text-gray-100">{dateLabel(request.createdAt)}</div>
                                                                <div className="text-xs text-gray-500 dark:text-gray-400">{timeLabel(request.createdAt)}</div>
                                                            </td>
                                                            <td className={td}>
                                                                <div className="flex min-w-0 items-center gap-3">
                                                                    <UserAvatar profileImage={party.photo} firstName={party.person?.firstName} lastName={party.person?.lastName} disableClick className="h-9 w-9 shrink-0" />
                                                                    <div className="min-w-0">
                                                                        {/* The real control for keyboard users; the row click is a mouse shortcut. */}
                                                                        <button
                                                                            type="button"
                                                                            onClick={(e) => { e.stopPropagation(); setDetailsId(request.id) }}
                                                                            className="block max-w-full truncate rounded text-left font-medium text-gray-900 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-green dark:text-white dark:focus-visible:ring-brand-gold"
                                                                        >
                                                                            {party.name}
                                                                        </button>
                                                                        {hint && <div className="text-xs text-gray-500 dark:text-gray-400">{hint}</div>}
                                                                    </div>
                                                                </div>
                                                            </td>
                                                            <td className={cn(td, "max-w-[240px] truncate text-gray-600 dark:text-gray-300")}>{request.note || <span className="text-gray-400">—</span>}</td>
                                                            {tab === "history" && (
                                                                <td className={td}>
                                                                    <span className={cn("inline-block rounded-md px-2 py-0.5 text-xs font-semibold", badge.className)}>{badge.label}</span>
                                                                </td>
                                                            )}
                                                            <td className={cn(td, "text-right whitespace-nowrap")}>
                                                                <div className="font-semibold text-gray-900 dark:text-white">{formatAmount(request.amount, request.currency)}</div>
                                                                {amountHints(request)}
                                                            </td>
                                                            <td className={cn(td, "text-right")}>
                                                                <div className="inline-flex gap-1.5">{actions(request, "sm")}</div>
                                                            </td>
                                                        </tr>
                                                    )
                                                })}
                                            </tbody>
                                        </table>
                                    </div>

                                    {/* Phone: compact rows; tap the row for details */}
                                    <div className="md:hidden">
                                        {requests.map((request) => {
                                            const party = otherParty(request, viewerId)
                                            const hint = personHint(request)
                                            const badge = statusBadge(request, viewerId)
                                            const sub = [request.note, `${dateLabel(request.createdAt).replace(/, \d{4}$/, "")} ${timeLabel(request.createdAt)}`].filter(Boolean).join(" · ")
                                            const rowActions = actions(request, "lg")
                                            return (
                                                <div key={request.id} className="border-t border-gray-100 px-3.5 py-3 first:border-t-0 dark:border-darkBorder-light">
                                                    <button type="button" onClick={() => setDetailsId(request.id)} className="flex w-full items-center gap-3 text-left">
                                                        <UserAvatar profileImage={party.photo} firstName={party.person?.firstName} lastName={party.person?.lastName} disableClick className="h-9 w-9 shrink-0" />
                                                        <span className="min-w-0 flex-1">
                                                            <span className="block truncate text-sm font-medium text-gray-900 dark:text-white">{party.name}</span>
                                                            <span className="block truncate text-xs text-gray-500 dark:text-gray-400">{sub}</span>
                                                            {hint && <span className="block text-xs text-gray-500 dark:text-gray-400">{hint}</span>}
                                                        </span>
                                                        <span className="shrink-0 text-right">
                                                            <span className="block whitespace-nowrap text-sm font-semibold text-gray-900 dark:text-white">{formatAmount(request.amount, request.currency)}</span>
                                                            {tab === "history" && (
                                                                <span className={cn("mt-0.5 inline-block rounded px-1.5 py-px text-[11px] font-semibold", badge.className)}>{badge.label}</span>
                                                            )}
                                                            {amountHints(request)}
                                                        </span>
                                                    </button>
                                                    {rowActions && <div className="mt-2.5 flex gap-2">{rowActions}</div>}
                                                </div>
                                            )
                                        })}
                                    </div>

                                    {totalPages > 1 && (
                                        <div className="flex items-center justify-between gap-3 border-t border-gray-200 px-4 py-2.5 dark:border-darkBorder-light">
                                            <span className="text-[13px] text-gray-500 dark:text-gray-400">Page {page} of {totalPages}</span>
                                            <div className="flex gap-1.5">
                                                <button type="button" className={cn(secondary, "h-8 px-3")} disabled={page <= 1 || loading} onClick={() => setPage(page - 1)}>Previous</button>
                                                <button type="button" className={cn(secondary, "h-8 px-3")} disabled={page >= totalPages || loading} onClick={() => setPage(page + 1)}>Next</button>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}
                        </Card>

                        {tab === "requested" && requests.length > 0 && (
                            <p className="text-xs text-gray-500 dark:text-gray-400">
                                An ask closes after 30 days if there’s no answer. You can send one gentle reminder a day; it also appears in your chat.
                            </p>
                        )}
                    </div>
                </div>
            </div>

            <RequestDetails
                request={details}
                viewerId={viewerId}
                onClose={() => setDetailsId(null)}
                actions={details ? actions(details, "lg") : undefined}
            />

            {qrRequestId && (
                <RequestQRModal isOpen={!!qrRequestId} onClose={() => setQrRequestId(null)} requestId={qrRequestId} />
            )}

            <AlertDialog open={!!dialog} onOpenChange={(open) => !open && setDialog(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>
                            {dialog?.kind === "not_now"
                                ? "Not now?"
                                : dialog?.kind === "withdraw"
                                  ? "Withdraw this ask?"
                                  : dialog?.kind === "remind"
                                    ? `Remind ${dialogName.split(" ")[0]}`
                                    : `Say thanks to ${dialogName.split(" ")[0]}`}
                        </AlertDialogTitle>
                        <AlertDialogDescription>
                            {dialog?.kind === "not_now"
                                ? `${dialogName} asked you for ${dialogAmount}. You can add a reply in your own words so they know why.`
                                : dialog?.kind === "withdraw"
                                  ? `${dialogName} won’t be able to send the ${dialogAmount} anymore. They’ll be told you no longer need it.`
                                  : dialog?.kind === "remind"
                                    ? `Write a reminder in your own words. It goes to your chat with ${dialogName.split(" ")[0]} and as a notification. Leave it empty to send a short, friendly default.`
                                    : `Write it in your own words. It goes to your chat with ${dialogName.split(" ")[0]}. Leave it empty to send a simple thank-you.`}
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    {dialog && dialog.kind !== "withdraw" && (
                        <label className="block">
                            <span className="sr-only">
                                {dialog.kind === "thanks" ? "Your thank-you message" : dialog.kind === "remind" ? "Your reminder" : "Your reply"} (optional)
                            </span>
                            <textarea
                                value={dialogText}
                                onChange={(e) => setDialogText(e.target.value.slice(0, 280))}
                                rows={3}
                                autoFocus
                                placeholder={PLACEHOLDERS[dialog.kind]}
                                className="w-full rounded-lg border border-gray-300 bg-white p-3 text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-brand-green dark:border-darkBorder-medium dark:bg-darkBg-main dark:text-white dark:focus:ring-brand-gold"
                            />
                            <span className="mt-1 block text-right text-[11px] text-gray-500 dark:text-gray-400">{dialogText.length}/280</span>
                        </label>
                    )}
                    <AlertDialogFooter>
                        <AlertDialogCancel>{dialog?.kind === "withdraw" || dialog?.kind === "not_now" ? "Keep it" : "Cancel"}</AlertDialogCancel>
                        <AlertDialogAction
                            onClick={runDialog}
                            className={
                                dialog?.kind === "thanks" || dialog?.kind === "remind"
                                    ? "bg-[#0A7A16] text-white hover:bg-[#086512] dark:bg-brand-gold dark:text-[#00313A]"
                                    : "bg-gray-900 text-white hover:bg-gray-800 dark:bg-white dark:text-gray-900"
                            }
                        >
                            {dialog?.kind === "not_now"
                                ? "Say not now"
                                : dialog?.kind === "withdraw"
                                  ? "Withdraw ask"
                                  : dialog?.kind === "remind"
                                    ? "Send reminder"
                                    : "Send thanks"}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    )
}

export default function RequestsPage() {
    return (
        <Suspense>
            <RequestsPageInner />
        </Suspense>
    )
}
