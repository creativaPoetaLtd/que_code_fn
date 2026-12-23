"use client"

import React, { useEffect, useState } from "react"
import { useDispatch } from "react-redux"
import { useRouter } from "next/navigation"
import { apiSlice } from "@/states/apiSlice"
import type { AppDispatch } from "@/lib/redux-store"
import { useJoinGroupChatMutation } from "@/states/chatSlice"
import type { GroupContribution } from "@/states/groupOverviewSlice"
import { useChat } from "@/context/ChatContext"
import { toast } from "@/hooks/use-toast"
import socketService from "@/services/socketService"
import { cn } from "@/lib/utils"

const buttonBase =
    "inline-flex items-center justify-center gap-1.5 rounded-lg text-[13px] transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-green"
export const primaryButton = `${buttonBase} font-semibold bg-[#0A7A16] text-white hover:bg-[#086512] dark:bg-brand-gold dark:text-[#00313A] dark:hover:bg-brand-goldHover`
export const secondaryButton = `${buttonBase} font-medium border border-gray-300 bg-white text-gray-900 hover:bg-gray-50 dark:border-darkBorder-medium dark:bg-darkBg-card dark:text-white dark:hover:bg-white/5`

/** Bootstrap's stylesheet gives every heading, paragraph and list a bottom margin; these pages space things themselves. */
export const noBootstrapGaps = "[&_h1]:mb-0 [&_h2]:mb-0 [&_h3]:mb-0 [&_p]:mb-0 [&_ul]:mb-0"

export const money = (amount: number | string | null | undefined, currency = "RWF") =>
    `${Number(amount || 0).toLocaleString()} ${currency}`

export const initials = (name?: string | null) =>
    (name || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("") || "?"

export const errorText = (err: any, fallback = "Something went wrong. Try again.") => err?.data?.message || fallback

export const isGroupAdmin = (role?: string) => role === "owner" || role === "admin"

/** The viewer is expected to pay this and hasn't yet. Flexible contributions are optional. */
export const isOwed = (c: GroupContribution) => c.status === "active" && c.type === "fixed" && !c.myPayment

export const deadlineText = (deadline?: string | null) => {
    if (!deadline) return null
    const ms = new Date(deadline).getTime() - Date.now()
    if (ms <= 0) return "Deadline passed"
    const days = Math.ceil(ms / 86_400_000)
    if (days === 1) return "Less than a day left"
    if (days <= 30) return `${days} days left`
    return `Until ${new Date(deadline).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}`
}

export function GroupAvatar({ name, src, className }: { name?: string | null; src?: string | null; className?: string }) {
    const [failed, setFailed] = useState(false)
    useEffect(() => setFailed(false), [src])
    return (
        <span
            aria-hidden="true"
            className={cn(
                "flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-gray-100 text-xs font-semibold text-gray-700 dark:bg-white/10 dark:text-gray-200",
                className,
            )}
        >
            {src && !failed ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={src} alt="" className="h-full w-full object-cover" onError={() => setFailed(true)} />
            ) : (
                initials(name)
            )}
        </span>
    )
}

/** "60,000 of 100,000 RWF" with a bar. Without a goal there is nothing to fill, so only the total shows. */
export function ContributionProgress({ contribution: c }: { contribution: GroupContribution }) {
    const goal = Number(c.goalAmount || 0)
    const collected = Number(c.collectedAmount || 0)
    const pct = goal > 0 ? Math.min(100, Math.round((collected / goal) * 100)) : 0
    return (
        <div className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-3 text-xs">
                <span className="text-gray-500 dark:text-gray-400">
                    <span className="font-semibold text-gray-900 dark:text-white">{collected.toLocaleString()}</span>
                    {goal > 0 ? ` of ${money(goal, c.currency)}` : ` ${c.currency} collected`}
                </span>
                {goal > 0 && <span className="font-semibold text-gray-700 dark:text-gray-300">{pct}%</span>}
            </div>
            {goal > 0 && (
                <div
                    className="h-1.5 overflow-hidden rounded-full bg-gray-100 dark:bg-white/10"
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={pct}
                    aria-label={`${c.title}: collected so far`}
                >
                    <div className="h-full rounded-full bg-[#0A7A16] transition-[width] duration-500 dark:bg-brand-gold" style={{ width: `${pct}%` }} />
                </div>
            )}
        </div>
    )
}

/** Refreshes group data when someone else pays, or a contribution opens or ends. */
export function useGroupLiveUpdates() {
    const dispatch = useDispatch<AppDispatch>()
    const { isConnected } = useChat()
    useEffect(() => {
        const refresh = () => { dispatch(apiSlice.util.invalidateTags(["Group"])) }
        socketService.onGroupContributionUpdated(refresh)
        socketService.onGroupContributionCreated(refresh)
        socketService.onGroupContributionCompleted(refresh)
        socketService.onGroupContributionClosed(refresh)
        return () => {
            socketService.offGroupContributionUpdated(refresh)
            socketService.offGroupContributionCreated(refresh)
            socketService.offGroupContributionCompleted(refresh)
            socketService.offGroupContributionClosed(refresh)
        }
    }, [dispatch, isConnected])
}

/** Finds the group's chat, creating it the first time it's needed. */
export function useGroupChat() {
    const router = useRouter()
    const { conversations } = useChat()
    const [joinChat] = useJoinGroupChatMutation()
    const [opening, setOpening] = useState<string | null>(null)

    const ensureChat = async (groupId: string): Promise<string | null> => {
        const existing = conversations.find((c) => c.isGroup && c.groupId === groupId)
        if (existing) return existing.id
        setOpening(groupId)
        try {
            const res: any = await joinChat({ groupId }).unwrap()
            return res?.data?.chatId ?? null
        } catch (err) {
            toast({ title: "Could not open the chat", description: errorText(err), variant: "destructive" })
            return null
        } finally {
            setOpening(null)
        }
    }

    const openChat = async (groupId: string) => {
        const chatId = await ensureChat(groupId)
        if (chatId) router.push(`/chat?chatId=${chatId}`)
    }

    return { ensureChat, openChat, opening }
}
