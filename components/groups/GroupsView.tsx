"use client"

import React, { useMemo, useState } from "react"
import Link from "next/link"
import { ChevronRight, Loader2, MessageCircle, Plus, Search, UsersRound } from "lucide-react"
import { BackButton } from "@/components/shared/BackButton"
import { Input } from "@/components/ui/input"
import { useChat } from "@/context/ChatContext"
import { useAccent } from "@/hooks/use-accent"
import { useAuthToken } from "@/hooks/use-auth-token"
import { cn } from "@/lib/utils"
import CreateGroupModal from "@/components/chat/create-group-modal"
import ContributeDialog from "@/components/groups/ContributeDialog"
import { InvitationRow, JoinRequestRow, OwedRow } from "@/components/groups/AttentionRows"
import {
    ContributionProgress, GroupAvatar, deadlineText, errorText, isOwed, money, primaryButton, secondaryButton,
    noBootstrapGaps, useGroupChat, useGroupLiveUpdates,
} from "@/components/groups/groupUi"
import {
    useListGroupJoinRequestsQuery,
    useListMyGroupContributionsQuery,
    useListMyGroupInvitationsQuery,
    useListMyGroupsQuery,
    type GroupContribution,
} from "@/states/groupOverviewSlice"

const fresh = { refetchOnMountOrArgChange: true }

export default function GroupsView() {
    const accent = useAccent()
    const { getToken } = useAuthToken()
    const { conversations } = useChat()
    const { openChat, opening } = useGroupChat()
    useGroupLiveUpdates()

    const { data: groups = [], isLoading, error, refetch } = useListMyGroupsQuery(undefined, fresh)
    const { data: contributions } = useListMyGroupContributionsQuery(undefined, fresh)
    const { data: invitations = [] } = useListMyGroupInvitationsQuery(undefined, fresh)
    const { data: joinRequests = [] } = useListGroupJoinRequestsQuery(undefined, fresh)

    const [search, setSearch] = useState("")
    const [showCreate, setShowCreate] = useState(false)
    const [paying, setPaying] = useState<GroupContribution | null>(null)

    const owed = useMemo(() => (contributions ?? []).filter(isOwed), [contributions])
    const attentionCount = invitations.length + joinRequests.length + owed.length

    const activeByGroup = useMemo(() => {
        const map = new Map<string, GroupContribution[]>()
        for (const c of contributions ?? []) {
            if (c.status === "active") map.set(c.groupId, [...(map.get(c.groupId) ?? []), c])
        }
        return map
    }, [contributions])

    const unreadByGroup = useMemo(
        () => new Map(conversations.filter((c) => c.isGroup && c.groupId).map((c) => [c.groupId!, c.unreadCount || 0])),
        [conversations],
    )

    const visible = groups.filter((g) => g.name.toLowerCase().includes(search.trim().toLowerCase()))
    const cardBase = `bg-white ${accent.darkBgCard} border border-gray-100 dark:border-white/[0.06]`

    return (
        <div className={`space-y-3 ${noBootstrapGaps}`}>
            <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2">
                    <BackButton label="" className="px-2" />
                    <h1 className="truncate text-xl lg:text-2xl font-bold text-gray-900 dark:text-white">Groups</h1>
                </div>
                <button type="button" onClick={() => setShowCreate(true)} className={cn(primaryButton, "h-9 px-3")}>
                    <Plus className="h-4 w-4" />
                    New group
                </button>
            </div>

            {attentionCount > 0 && (
                <section aria-labelledby="groups-attention" className={`${cardBase} overflow-hidden rounded-2xl`}>
                    <div className="flex items-center gap-2 px-4 pt-3.5 pb-2">
                        <h2 id="groups-attention" className="text-[15px] font-semibold text-gray-900 dark:text-white">Needs your attention</h2>
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
                            {attentionCount}
                        </span>
                    </div>
                    <ul className="divide-y divide-gray-100 border-t border-gray-100 dark:divide-white/[0.06] dark:border-white/[0.06]">
                        {owed.map((c) => <OwedRow key={c.id} contribution={c} onPay={() => setPaying(c)} />)}
                        {invitations.map((i) => <InvitationRow key={i.id} invitation={i} />)}
                        {joinRequests.map((r) => <JoinRequestRow key={r.id} request={r} />)}
                    </ul>
                </section>
            )}

            {groups.length > 5 && (
                <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                    <Input
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Search your groups"
                        aria-label="Search your groups"
                        className={`h-10 rounded-xl pl-9 ${cardBase}`}
                    />
                </div>
            )}

            {isLoading ? (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2" aria-busy="true" aria-label="Loading your groups">
                    {[0, 1, 2, 3].map((i) => <div key={i} className="h-36 animate-pulse rounded-2xl bg-gray-200 dark:bg-white/[0.04]" />)}
                </div>
            ) : error ? (
                <div className={`${cardBase} rounded-2xl px-4 py-12 text-center`}>
                    <p className="text-sm font-medium text-gray-900 dark:text-white">{errorText(error, "Your groups couldn’t be loaded")}</p>
                    <button type="button" onClick={() => refetch()} className={cn(secondaryButton, "mt-4 h-9 px-4")}>Try again</button>
                </div>
            ) : visible.length === 0 ? (
                <div className={`${cardBase} rounded-2xl px-4 py-12 text-center`}>
                    <span className={`mx-auto flex h-12 w-12 items-center justify-center rounded-2xl ${accent.lightIconBg} ${accent.lightIconColor}`} aria-hidden="true">
                        <UsersRound className="h-5 w-5" />
                    </span>
                    <p className="mt-3 text-sm font-medium text-gray-900 dark:text-white">{search ? `No group matches “${search}”` : "You’re not in a group yet"}</p>
                    {!search && (
                        <>
                            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Bring people together to chat and collect money for something you share.</p>
                            <button type="button" onClick={() => setShowCreate(true)} className={cn(primaryButton, "mt-4 h-9 px-4")}>
                                <Plus className="h-4 w-4" /> New group
                            </button>
                        </>
                    )}
                </div>
            ) : (
                <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {visible.map((g) => {
                        const active = activeByGroup.get(g.id) ?? []
                        const c = active[0]
                        const unread = unreadByGroup.get(g.id) ?? 0
                        return (
                            <li key={g.id} className={`${cardBase} relative flex min-w-0 flex-col rounded-2xl p-4 transition-colors hover:border-gray-300 dark:hover:border-white/20`}>
                                <div className="flex items-center gap-3">
                                    <GroupAvatar name={g.name} src={g.profilePictureUrl || g.picture} />
                                    <div className="min-w-0 flex-1">
                                        {/* The link covers the whole card; the Chat button sits above it */}
                                        <Link
                                            href={`/groups/${g.id}`}
                                            className="block truncate text-sm font-semibold text-gray-900 after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-brand-green dark:text-white"
                                        >
                                            {g.name}
                                        </Link>
                                        <p className="truncate text-xs text-gray-500 dark:text-gray-400">
                                            {g.memberCount} {g.memberCount === 1 ? "member" : "members"}
                                            {g.userRole === "owner" ? " · You own this" : g.userRole === "admin" ? " · You’re an admin" : ""}
                                        </p>
                                    </div>
                                    {g.walletBalance !== undefined && (
                                        <div className="shrink-0 text-right">
                                            <p className="text-sm font-semibold text-gray-900 dark:text-white">{money(g.walletBalance)}</p>
                                            <p className="text-xs text-gray-500 dark:text-gray-400">Balance</p>
                                        </div>
                                    )}
                                </div>

                                <div className="mt-3 flex-1">
                                    {c ? (
                                        <>
                                            <div className="mb-1 flex items-center justify-between gap-3">
                                                <p className="truncate text-[13px] font-medium text-gray-900 dark:text-white">{c.title}</p>
                                                <span className="shrink-0 text-xs text-gray-500 dark:text-gray-400">{deadlineText(c.deadline)}</span>
                                            </div>
                                            <ContributionProgress contribution={c} />
                                        </>
                                    ) : (
                                        <p className="line-clamp-2 text-[13px] text-gray-500 dark:text-gray-400">{g.description || "No open contribution"}</p>
                                    )}
                                </div>

                                <div className="mt-3 flex items-center justify-between">
                                    <button
                                        type="button"
                                        onClick={() => openChat(g.id)}
                                        disabled={opening === g.id}
                                        className={cn(secondaryButton, "relative z-10 h-8 px-2.5")}
                                    >
                                        {opening === g.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <MessageCircle className="h-3.5 w-3.5" />}
                                        Chat
                                        {unread > 0 && (
                                            <span className="flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#0A7A16] px-1 text-[11px] font-semibold text-white dark:bg-brand-gold dark:text-[#00313A]">
                                                {unread > 99 ? "99+" : unread}
                                                <span className="sr-only"> unread</span>
                                            </span>
                                        )}
                                    </button>
                                    <span className="flex items-center gap-1 text-xs text-gray-500 dark:text-gray-400">
                                        {active.length > 1 && `+${active.length - 1} more open`}
                                        <ChevronRight className="h-4 w-4 text-gray-400" aria-hidden="true" />
                                    </span>
                                </div>
                            </li>
                        )
                    })}
                </ul>
            )}

            {paying && <ContributeDialog contribution={paying} onClose={() => setPaying(null)} />}
            <CreateGroupModal isOpen={showCreate} onClose={() => setShowCreate(false)} token={getToken()} />
        </div>
    )
}
