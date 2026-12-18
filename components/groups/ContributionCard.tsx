"use client"

import React from "react"
import { Check } from "lucide-react"
import { useAccent } from "@/hooks/use-accent"
import { cn } from "@/lib/utils"
import type { GroupContribution } from "@/states/groupOverviewSlice"
import type { GroupMember } from "@/types/group.types"
import { ContributionProgress, deadlineText, money, primaryButton, secondaryButton } from "./groupUi"

const STATUS_LABEL: Record<GroupContribution["status"], string> = {
    active: "Open", completed: "Goal reached", closed: "Closed", expired: "Ended",
}

const shortDate = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" })

/** Who has paid, and for fixed amounts who hasn't. */
function WhoPaid({ contribution: c, members, admin }: { contribution: GroupContribution; members: GroupMember[]; admin: boolean }) {
    if (!c.payments) {
        return <p className="text-xs text-gray-500 dark:text-gray-400">Only admins can see who contributed.</p>
    }
    // Listing who hasn't paid would reveal an anonymous payer by elimination, so members
    // only get that list when nobody paid anonymously. Admins already see the names.
    const hasHiddenPayer = c.payments.some((p) => p.isAnonymous)
    const paidIds = new Set(c.payments.map((p) => p.payerId))
    const showUnpaid = c.status === "active" && c.type === "fixed" && (admin || !hasHiddenPayer)
    const unpaid = showUnpaid ? members.filter((m) => !paidIds.has(m.userId)) : []

    return (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="min-w-0">
                <h4 className="mb-1.5 text-xs font-semibold text-gray-700 dark:text-gray-300">Payments ({c.payments.length})</h4>
                {c.payments.length === 0 ? (
                    <p className="text-xs text-gray-500 dark:text-gray-400">Nobody yet</p>
                ) : (
                    <ul className="space-y-1.5">
                        {c.payments.map((p) => (
                            <li key={p.id} className="flex items-center gap-2 text-[13px]">
                                <Check className="h-3.5 w-3.5 shrink-0 text-[#0A7A16] dark:text-brand-gold" aria-hidden="true" />
                                <span className="min-w-0 flex-1 truncate text-gray-900 dark:text-white">
                                    {`${p.payer?.firstName ?? "A member"} ${p.payer?.lastName ?? ""}`.trim()}
                                    {p.isAnonymous && p.payerId && <span className="text-xs text-gray-500 dark:text-gray-400"> (hidden from members)</span>}
                                </span>
                                <span className="shrink-0 text-xs text-gray-500 dark:text-gray-400">
                                    {money(p.amount, c.currency)} · {shortDate(p.createdAt)}
                                </span>
                            </li>
                        ))}
                    </ul>
                )}
            </div>
            {unpaid.length > 0 && (
                <div className="min-w-0">
                    <h4 className="mb-1.5 text-xs font-semibold text-gray-700 dark:text-gray-300">Not yet ({unpaid.length})</h4>
                    <ul className="space-y-1.5">
                        {unpaid.map((m) => (
                            <li key={m.id} className="flex items-center gap-2 text-[13px] text-gray-600 dark:text-gray-400">
                                <span className="h-3.5 w-3.5 shrink-0 rounded-full border border-gray-300 dark:border-white/20" aria-hidden="true" />
                                <span className="truncate">{m.userName}</span>
                            </li>
                        ))}
                    </ul>
                </div>
            )}
        </div>
    )
}

export default function ContributionCard({
    contribution: c, members, admin, onPay, detailed = false,
}: {
    contribution: GroupContribution
    members: GroupMember[]
    admin: boolean
    onPay: (c: GroupContribution) => void
    /** Adds the list of who paid */
    detailed?: boolean
}) {
    const accent = useAccent()
    const open = c.status === "active"
    const canPay = open && (c.type === "flexible" || !c.myPayment)
    return (
        <article className={`bg-white ${accent.darkBgCard} space-y-3 rounded-2xl border border-gray-100 p-4 dark:border-white/[0.06]`}>
            <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-gray-900 dark:text-white">{c.title}</h3>
                    {c.note && <p className="mt-0.5 text-[13px] text-gray-500 dark:text-gray-400">{c.note}</p>}
                </div>
                <span
                    className={cn(
                        "shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold",
                        open
                            ? "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300"
                            : c.status === "completed"
                              ? "bg-green-100 text-green-800 dark:bg-green-500/15 dark:text-green-300"
                              : "bg-gray-100 text-gray-700 dark:bg-white/10 dark:text-gray-300",
                    )}
                >
                    {open ? deadlineText(c.deadline) ?? STATUS_LABEL.active : STATUS_LABEL[c.status]}
                </span>
            </div>

            <ContributionProgress contribution={c} />

            <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-gray-500 dark:text-gray-400">
                    {c.contributorCount} {c.contributorCount === 1 ? "person has" : "people have"} paid
                    {c.type === "fixed" && ` · ${money(c.amountPerMember, c.currency)} each`}
                </p>
                <div className="flex items-center gap-2">
                    {c.myPayment && (
                        <span className="inline-flex items-center gap-1 text-[13px] font-medium text-[#0A7A16] dark:text-brand-gold">
                            <Check className="h-4 w-4" aria-hidden="true" /> You paid
                        </span>
                    )}
                    {canPay && (
                        <button type="button" onClick={() => onPay(c)} className={cn(c.myPayment ? secondaryButton : primaryButton, "h-9 px-4")}>
                            {c.myPayment ? "Give more" : c.type === "fixed" ? `Pay ${money(c.amountPerMember, c.currency)}` : "Contribute"}
                        </button>
                    )}
                </div>
            </div>

            {detailed && (
                <div className="border-t border-gray-100 pt-3 dark:border-white/[0.06]">
                    <WhoPaid contribution={c} members={members} admin={admin} />
                </div>
            )}
        </article>
    )
}
