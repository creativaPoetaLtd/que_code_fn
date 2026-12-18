"use client"

import React, { useState } from "react"
import { HandCoins, Loader2, Mail, UserPlus } from "lucide-react"
import { toast } from "@/hooks/use-toast"
import { cn } from "@/lib/utils"
import {
    useAnswerGroupInvitationMutation,
    useAnswerGroupJoinRequestMutation,
    type GroupContribution,
} from "@/states/groupOverviewSlice"
import type { GroupInvitation, GroupJoinRequest } from "@/types/group.types"
import { deadlineText, errorText, money, primaryButton, secondaryButton } from "./groupUi"

function Row({ icon, title, detail, children }: { icon: React.ReactNode; title: React.ReactNode; detail?: React.ReactNode; children: React.ReactNode }) {
    return (
        <li className="flex flex-col gap-2.5 px-4 py-3 sm:flex-row sm:items-center">
            <div className="flex min-w-0 flex-1 items-center gap-3">
                <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
                    {icon}
                </span>
                <div className="min-w-0">
                    <p className="text-sm text-gray-900 dark:text-white">{title}</p>
                    {detail && <p className="text-xs text-gray-500 dark:text-gray-400">{detail}</p>}
                </div>
            </div>
            <div className="flex gap-2 sm:shrink-0">{children}</div>
        </li>
    )
}

function TwoAnswers({ no, yes, onAnswer }: { no: string; yes: string; onAnswer: (yes: boolean) => Promise<void> }) {
    const [busy, setBusy] = useState<"yes" | "no" | null>(null)
    const answer = async (choice: "yes" | "no") => {
        setBusy(choice)
        try {
            await onAnswer(choice === "yes")
        } catch (err) {
            toast({ title: "That didn’t work", description: errorText(err), variant: "destructive" })
        } finally {
            setBusy(null)
        }
    }
    return (
        <>
            <button type="button" disabled={!!busy} onClick={() => answer("no")} className={cn(secondaryButton, "h-9 flex-1 px-3 sm:flex-none")}>
                {busy === "no" && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {no}
            </button>
            <button type="button" disabled={!!busy} onClick={() => answer("yes")} className={cn(primaryButton, "h-9 flex-1 px-3 sm:flex-none")}>
                {busy === "yes" && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {yes}
            </button>
        </>
    )
}

export function InvitationRow({ invitation }: { invitation: GroupInvitation }) {
    const [answer] = useAnswerGroupInvitationMutation()
    return (
        <Row
            icon={<Mail className="h-4 w-4" />}
            title={<><span className="font-semibold">{invitation.inviter.name}</span> invited you to <span className="font-semibold">{invitation.group.name}</span></>}
            detail={invitation.invitationMessage || invitation.group.description}
        >
            <TwoAnswers
                no="Not now"
                yes="Join"
                onAnswer={async (yes) => {
                    await answer({ membershipId: invitation.id, action: yes ? "accept" : "reject" }).unwrap()
                    toast({ title: yes ? `You joined ${invitation.group.name}` : "Invitation declined" })
                }}
            />
        </Row>
    )
}

export function JoinRequestRow({ request, showGroup = true }: { request: GroupJoinRequest; showGroup?: boolean }) {
    const [answer] = useAnswerGroupJoinRequestMutation()
    const name = request.user.name
    return (
        <Row
            icon={<UserPlus className="h-4 w-4" />}
            title={<><span className="font-semibold">{name}</span> wants to join{showGroup && <> <span className="font-semibold">{request.group.name}</span></>}</>}
            detail={request.additionalInfo ? `“${request.additionalInfo}”` : undefined}
        >
            <TwoAnswers
                no="Decline"
                yes="Approve"
                onAnswer={async (yes) => {
                    await answer({ requestId: request.id, action: yes ? "approve" : "deny" }).unwrap()
                    toast({ title: yes ? `${name} is now a member` : `You declined ${name}’s request` })
                }}
            />
        </Row>
    )
}

export function OwedRow({ contribution: c, onPay }: { contribution: GroupContribution; onPay: () => void }) {
    return (
        <Row
            icon={<HandCoins className="h-4 w-4" />}
            title={<>You haven’t paid <span className="font-semibold">{money(c.amountPerMember, c.currency)}</span> for <span className="font-semibold">{c.title}</span></>}
            detail={[c.groupName, deadlineText(c.deadline)].filter(Boolean).join(" · ")}
        >
            <button type="button" onClick={onPay} className={cn(primaryButton, "h-9 flex-1 px-4 sm:flex-none")}>Pay</button>
        </Row>
    )
}
