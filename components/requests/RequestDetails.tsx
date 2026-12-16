import React from "react"
import Link from "next/link"
import * as DialogPrimitive from "@radix-ui/react-dialog"
import { X } from "lucide-react"
import { UserAvatar } from "@/components/UserAvatar"
import { cn } from "@/lib/utils"
import type { PaymentRequest } from "@/types/dashboard"
import {
    activityFor,
    dateLabel,
    effectiveStatus,
    expiresAt,
    formatAmount,
    otherParty,
    statusBadge,
    timeLabel,
} from "./requestHelpers"

interface RequestDetailsProps {
    request: PaymentRequest | null
    viewerId: string | null
    onClose: () => void
    /** The same buttons the row offers (Send money / Not now, Remind / Withdraw, Say thanks). */
    actions?: React.ReactNode
}

const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
    <div className="flex justify-between gap-3 border-t border-gray-100 py-2.5 text-sm dark:border-darkBorder-light">
        <dt className="shrink-0 text-gray-500 dark:text-gray-400">{label}</dt>
        <dd className="min-w-0 break-words text-right font-medium text-gray-900 dark:text-gray-100">{children}</dd>
    </div>
)

const TONE_DOT = { done: "bg-[#0A7A16] dark:bg-brand-gold", info: "bg-amber-500", muted: "bg-gray-400" }

/** Bottom sheet on phones, right-hand panel from md up. */
export const RequestDetails = ({ request, viewerId, onClose, actions }: RequestDetailsProps) => {
    const open = !!request
    const party = request ? otherParty(request, viewerId) : null
    const iAsked = !!request && request.senderId === viewerId
    const status = request ? effectiveStatus(request) : "pending"
    const badge = request ? statusBadge(request, viewerId) : null

    return (
        <DialogPrimitive.Root open={open} onOpenChange={(isOpen) => !isOpen && onClose()}>
            <DialogPrimitive.Portal>
                <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/45 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
                <DialogPrimitive.Content
                    className={cn(
                        "fixed z-50 flex flex-col bg-white shadow-xl focus:outline-none dark:bg-darkBg-card",
                        "inset-x-0 bottom-0 max-h-[90vh] rounded-t-2xl px-5 pb-6 pt-2",
                        "md:inset-x-auto md:bottom-0 md:right-0 md:top-0 md:max-h-none md:w-[380px] md:rounded-none md:border-l md:border-gray-200 md:pt-5 md:dark:border-darkBorder-light",
                        "data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom md:data-[state=open]:slide-in-from-right",
                    )}
                >
                    {request && party && badge && (
                        <>
                            <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-gray-300 dark:bg-gray-600 md:hidden" aria-hidden="true" />
                            <div className="flex items-center justify-between">
                                <DialogPrimitive.Title className="text-[15px] font-semibold text-gray-900 dark:text-white">Ask details</DialogPrimitive.Title>
                                <DialogPrimitive.Close aria-label="Close details" className="-mr-2 flex h-11 w-11 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-white/10">
                                    <X className="h-5 w-5" />
                                </DialogPrimitive.Close>
                            </div>

                            <div className="-mx-5 overflow-y-auto px-5">
                                <div className="flex flex-col items-center gap-1.5 pb-4 pt-2 text-center">
                                    <UserAvatar profileImage={party.photo} firstName={party.person?.firstName} lastName={party.person?.lastName} disableClick className="h-12 w-12" />
                                    <DialogPrimitive.Description className="text-sm font-medium text-gray-900 dark:text-white">
                                        {iAsked ? `You asked ${party.name}` : `${party.name} asked you`}
                                    </DialogPrimitive.Description>
                                    <p className="text-[28px] font-bold leading-tight text-gray-900 dark:text-white">{formatAmount(request.amount, request.currency)}</p>
                                    <span className={cn("rounded-md px-2 py-0.5 text-xs font-semibold", badge.className)}>{badge.label}</span>
                                </div>

                                <dl>
                                    {request.note && <Row label="For">{request.note}</Row>}
                                    <Row label="Amount">{request.allowEditAmount ? "A different amount is fine" : "Exactly this amount"}</Row>
                                    <Row label="Asked on">{dateLabel(request.createdAt)} · {timeLabel(request.createdAt)}</Row>
                                    {status === "pending" && <Row label="Closes on">{dateLabel(new Date(expiresAt(request.createdAt)).toISOString())}</Row>}
                                    {status === "paid" && request.transactionId && (
                                        <Row label="Payment">
                                            <Link href={`/transactions?transactionId=${request.transactionId}`} className="text-[#0A7A16] hover:underline dark:text-brand-gold">View payment</Link>
                                        </Row>
                                    )}
                                </dl>

                                <h3 className="mb-1 mt-4 text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Activity</h3>
                                <ol>
                                    {activityFor(request, viewerId).map((item, i) => (
                                        <li key={i} className="flex gap-2.5 py-1.5 text-[13px]">
                                            <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", TONE_DOT[item.tone])} aria-hidden="true" />
                                            <span className="flex-1 text-gray-800 dark:text-gray-200">{item.label}</span>
                                            <span className="whitespace-nowrap text-gray-500 dark:text-gray-400">{dateLabel(item.at).replace(/, \d{4}$/, "")}</span>
                                        </li>
                                    ))}
                                </ol>
                            </div>

                            {actions && <div className="mt-4 flex gap-2 md:mt-auto md:pt-4">{actions}</div>}
                        </>
                    )}
                </DialogPrimitive.Content>
            </DialogPrimitive.Portal>
        </DialogPrimitive.Root>
    )
}
