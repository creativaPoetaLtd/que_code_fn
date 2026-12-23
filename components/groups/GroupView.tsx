"use client"

import React, { useState } from "react"
import Link from "next/link"
import { useDispatch } from "react-redux"
import { usePathname, useSearchParams } from "next/navigation"
import { ChevronRight, HandCoins, Loader2, MessageCircle, Plus, Settings2, UserPlus, UsersRound, WalletCards } from "lucide-react"
import { BackButton } from "@/components/shared/BackButton"
import GroupSettingsModal from "@/components/chat/group-settings-modal"
import AddMemberModal from "@/components/chat/add-member-modal"
import CreateContributionModal from "@/components/chat/create-contribution-modal"
import ContributeDialog from "@/components/groups/ContributeDialog"
import ContributionCard from "@/components/groups/ContributionCard"
import { InvitationRow, JoinRequestRow } from "@/components/groups/AttentionRows"
import {
    GroupAvatar, errorText, isGroupAdmin, isOwed, money, primaryButton, secondaryButton, noBootstrapGaps, useGroupChat, useGroupLiveUpdates,
} from "@/components/groups/groupUi"
import { useAccent } from "@/hooks/use-accent"
import { useAuthToken } from "@/hooks/use-auth-token"
import { cn } from "@/lib/utils"
import { apiSlice } from "@/states/apiSlice"
import {
    useAllGroupMembersQuery,
    useGroupContributionsQuery,
    useGroupOverviewQuery,
    useListGroupJoinRequestsQuery,
    useListMyGroupInvitationsQuery,
    useListMyGroupsQuery,
    type GroupContribution,
} from "@/states/groupOverviewSlice"
import type { Conversation } from "@/types/chat.types"
import { getViewerUserId } from "@/utils/tokenUtils"

const TABS = [
    { id: "overview", label: "Overview" },
    { id: "contributions", label: "Contributions" },
    { id: "members", label: "Members" },
] as const
type TabId = (typeof TABS)[number]["id"]

const ROLE_LABEL: Record<string, string> = { owner: "Owner", admin: "Admin", member: "Member" }
const ROLE_ORDER: Record<string, number> = { owner: 0, admin: 1, member: 2 }

const fresh = { refetchOnMountOrArgChange: true }

export default function GroupView({ groupId }: { groupId: string }) {
    const accent = useAccent()
    const pathname = usePathname()
    const requestedTab = useSearchParams()?.get("tab")
    const dispatch = useDispatch()
    const { getToken } = useAuthToken()
    const { ensureChat, openChat, opening } = useGroupChat()
    useGroupLiveUpdates()

    const [tab, setTab] = useState<TabId>(TABS.find((t) => t.id === requestedTab)?.id ?? "overview")
    const [paying, setPaying] = useState<GroupContribution | null>(null)
    const [showSettings, setShowSettings] = useState(false)
    const [showInvite, setShowInvite] = useState(false)
    const [contributionChat, setContributionChat] = useState<Conversation | null>(null)
    const viewerId = getViewerUserId()

    const { data: group, isLoading, error, refetch } = useGroupOverviewQuery(groupId, fresh)
    const isMember = group?.userStatus === "active"
    const admin = isMember && isGroupAdmin(group?.userRole)

    const { data: contributions = [], isLoading: loadingContributions, error: contributionsError } = useGroupContributionsQuery(groupId, { ...fresh, skip: !isMember })
    const { data: membersData, isLoading: loadingMembers, error: membersError } = useAllGroupMembersQuery(groupId, { ...fresh, skip: !isMember })
    const { data: allRequests = [] } = useListGroupJoinRequestsQuery(undefined, { ...fresh, skip: !admin })
    const { data: invitations = [] } = useListMyGroupInvitationsQuery(undefined, { ...fresh, skip: !group || isMember })
    // The balance comes from the list endpoint because that one decides who may see it
    const { data: myGroups } = useListMyGroupsQuery(undefined, { ...fresh, skip: !isMember })

    const cardBase = `bg-white ${accent.darkBgCard} border border-gray-100 dark:border-white/[0.06]`
    const tileClass = `${cardBase} flex min-w-0 items-center gap-3 rounded-2xl p-4 text-left transition-colors hover:border-gray-300 dark:hover:border-white/20`
    const tileIcon = `flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${accent.lightIconBg} ${accent.lightIconColor}`

    const titleRow = (actions?: React.ReactNode) => (
        <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2">
                <BackButton label="" className="px-2" />
                <h1 className="truncate text-xl lg:text-2xl font-bold text-gray-900 dark:text-white">{group?.name ?? "Group"}</h1>
            </div>
            {actions}
        </div>
    )

    if (isLoading) {
        return (
            <div className="space-y-3" aria-busy="true" aria-label="Loading group">
                <div className="h-9 w-48 animate-pulse rounded-lg bg-gray-200 dark:bg-white/[0.04]" />
                <div className="h-24 animate-pulse rounded-2xl bg-gray-200 dark:bg-white/[0.04]" />
                <div className="h-48 animate-pulse rounded-2xl bg-gray-200 dark:bg-white/[0.04]" />
            </div>
        )
    }

    if (!group) {
        const missing = (error as { status?: number } | undefined)?.status === 404
        return (
            <div className="space-y-3">
                {titleRow()}
                <div className={`${cardBase} rounded-2xl px-4 py-12 text-center`}>
                    <p className="text-sm font-medium text-gray-900 dark:text-white">{missing ? "This group no longer exists" : "This group couldn’t be loaded"}</p>
                    {missing ? (
                        <Link href="/groups" className={cn(secondaryButton, "mt-4 h-9 px-4")}>Go to your groups</Link>
                    ) : (
                        <button type="button" onClick={() => refetch()} className={cn(secondaryButton, "mt-4 h-9 px-4")}>Try again</button>
                    )}
                </div>
            </div>
        )
    }

    if (!isMember) {
        const invitation = invitations.find((i) => i.groupId === groupId)
        return (
            <div className="space-y-3">
                {titleRow()}
                <section className={`${cardBase} overflow-hidden rounded-2xl`}>
                    {invitation ? (
                        <ul><InvitationRow invitation={invitation} /></ul>
                    ) : (
                        <div className="px-4 py-12 text-center">
                            <p className="text-sm font-medium text-gray-900 dark:text-white">
                                {group.userStatus === "pending" ? "Your request to join is waiting for an admin" : "You’re not a member of this group"}
                            </p>
                            <Link href="/groups" className={cn(secondaryButton, "mt-4 h-9 px-4")}>Go to your groups</Link>
                        </div>
                    )}
                </section>
            </div>
        )
    }

    const members = [...(membersData?.members ?? [])].sort(
        (a, b) => (ROLE_ORDER[a.role] ?? 3) - (ROLE_ORDER[b.role] ?? 3) || a.userName.localeCompare(b.userName),
    )
    const requests = allRequests.filter((r) => r.groupId === groupId)
    const active = contributions.filter((c) => c.status === "active")
    const past = contributions.filter((c) => c.status !== "active")
    const owedCount = active.filter(isOwed).length
    const balance = myGroups?.find((g) => g.id === groupId)?.walletBalance
    const viewerName = members.find((m) => m.userId === viewerId)?.userName

    const switchTab = (id: TabId) => {
        setTab(id)
        window.history.replaceState(null, "", id === "overview" ? pathname : `${pathname}?tab=${id}`)
    }

    const startContribution = async () => {
        // The existing form posts the new contribution into the group chat, so it needs one
        const chatId = await ensureChat(groupId)
        if (chatId) {
            setContributionChat({ id: chatId, groupId, name: group.name, isGroup: true, unreadCount: 0, isOnline: false, participants: [] })
        }
    }

    const contributionList = (detailed: boolean) => {
        if (contributionsError) {
            return (
                <div className={`${cardBase} rounded-2xl px-4 py-8 text-center text-sm text-gray-600 dark:text-gray-400`}>
                    {errorText(contributionsError, "Contributions couldn’t be loaded")}
                </div>
            )
        }
        if (loadingContributions) return <div className="h-36 animate-pulse rounded-2xl bg-gray-200 dark:bg-white/[0.04]" aria-busy="true" />
        if (active.length === 0) {
            return (
                <div className={`${cardBase} rounded-2xl px-4 py-8 text-center`}>
                    <span className={`${tileIcon} mx-auto`} aria-hidden="true"><HandCoins className="h-4 w-4" /></span>
                    <p className="mt-3 text-sm font-medium text-gray-900 dark:text-white">Nothing to collect right now</p>
                    <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                        {admin ? "Start a contribution and everyone in the group will be told." : "When an admin starts a contribution, it shows up here."}
                    </p>
                </div>
            )
        }
        return active.map((c) => <ContributionCard key={c.id} contribution={c} members={members} admin={admin} onPay={setPaying} detailed={detailed} />)
    }

    const contributionsHeading = (
        <div className="flex min-h-9 items-center justify-between gap-3">
            <h2 className="text-[15px] font-semibold text-gray-900 dark:text-white">Open contributions</h2>
            {admin && (
                <button type="button" onClick={startContribution} disabled={opening === groupId} className={cn(active.length === 0 ? primaryButton : secondaryButton, "h-9 px-3")}>
                    <Plus className="h-4 w-4" /> New contribution
                </button>
            )}
        </div>
    )

    return (
        <div className={`space-y-3 ${noBootstrapGaps}`}>
            {titleRow(
                <div className="flex shrink-0 items-center gap-2">
                    <button type="button" onClick={() => openChat(groupId)} disabled={opening === groupId} aria-label="Open chat" className={cn(secondaryButton, "h-9 px-3")}>
                        {opening === groupId ? <Loader2 className="h-4 w-4 animate-spin" /> : <MessageCircle className="h-4 w-4" />}
                        <span className="hidden sm:inline">Open chat</span>
                    </button>
                    {admin && (
                        <button type="button" onClick={() => setShowSettings(true)} aria-label="Group settings" className={cn(secondaryButton, "h-9 w-9")}>
                            <Settings2 className="h-4 w-4" />
                        </button>
                    )}
                </div>,
            )}

            <section className={`${cardBase} rounded-2xl p-4`}>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
                    <GroupAvatar name={group.name} src={group.profilePictureUrl || group.picture} className="h-14 w-14 text-base" />
                    <div className="min-w-0 flex-1 basis-48">
                        {group.description && <p className="text-sm text-gray-700 dark:text-gray-300">{group.description}</p>}
                        <p className="text-xs text-gray-500 dark:text-gray-400">
                            {group.memberCount} {group.memberCount === 1 ? "member" : "members"} ·{" "}
                            {group.userRole === "owner" ? "You own this group" : group.userRole === "admin" ? "You’re an admin" : "You’re a member"}
                        </p>
                    </div>
                    {balance !== undefined && (
                        <div className="sm:text-right">
                            <p className="text-xs text-gray-500 dark:text-gray-400">Group balance</p>
                            <p className="text-2xl font-bold text-gray-900 dark:text-white">{money(balance)}</p>
                        </div>
                    )}
                </div>
            </section>

            <div role="tablist" aria-label="Group" className="flex gap-0.5 rounded-lg bg-gray-100 p-0.5 dark:bg-white/5 sm:inline-flex">
                {TABS.map((t) => {
                    const on = tab === t.id
                    const count = t.id === "contributions" ? owedCount : t.id === "members" ? requests.length : 0
                    return (
                        <button
                            key={t.id}
                            type="button"
                            role="tab"
                            id={`group-tab-${t.id}`}
                            aria-selected={on}
                            aria-controls="group-panel"
                            onClick={() => switchTab(t.id)}
                            className={cn(
                                "flex h-8 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-3 text-[13px] font-medium transition-colors sm:flex-none",
                                on ? "bg-white text-gray-900 shadow-sm dark:bg-darkBg-card dark:text-white" : "text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white",
                            )}
                        >
                            {t.label}
                            {count > 0 && (
                                <span className="flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#0A7A16] px-1 text-[11px] font-semibold text-white dark:bg-brand-gold dark:text-[#00313A]">
                                    {count}
                                </span>
                            )}
                        </button>
                    )
                })}
            </div>

            <div role="tabpanel" id="group-panel" aria-labelledby={`group-tab-${tab}`} className="space-y-3">
                {tab !== "contributions" && requests.length > 0 && (
                    <section className={`${cardBase} overflow-hidden rounded-2xl`}>
                        <h2 className="px-4 pt-3.5 pb-2 text-[15px] font-semibold text-gray-900 dark:text-white">Asking to join</h2>
                        <ul className="divide-y divide-gray-100 border-t border-gray-100 dark:divide-white/[0.06] dark:border-white/[0.06]">
                            {requests.map((r) => <JoinRequestRow key={r.id} request={r} showGroup={false} />)}
                        </ul>
                    </section>
                )}

                {tab === "overview" && (
                    <>
                        {contributionsHeading}
                        {contributionList(false)}
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <button type="button" onClick={() => switchTab("members")} className={tileClass}>
                                <span className={tileIcon} aria-hidden="true"><UsersRound className="h-4 w-4" /></span>
                                <span className="min-w-0 flex-1">
                                    <span className="block text-sm font-medium text-gray-900 dark:text-white">Members</span>
                                    <span className="block truncate text-xs text-gray-500 dark:text-gray-400">
                                        {members.slice(0, 3).map((m) => m.userName).join(", ") || `${group.memberCount} people`}
                                        {members.length > 3 && ` and ${members.length - 3} more`}
                                    </span>
                                </span>
                                <ChevronRight className="h-4 w-4 shrink-0 text-gray-400" aria-hidden="true" />
                            </button>
                            {past.length > 0 && (
                                <button type="button" onClick={() => switchTab("contributions")} className={tileClass}>
                                    <span className={tileIcon} aria-hidden="true"><HandCoins className="h-4 w-4" /></span>
                                    <span className="min-w-0 flex-1">
                                        <span className="block text-sm font-medium text-gray-900 dark:text-white">Past contributions</span>
                                        <span className="block text-xs text-gray-500 dark:text-gray-400">{past.length} finished</span>
                                    </span>
                                    <ChevronRight className="h-4 w-4 shrink-0 text-gray-400" aria-hidden="true" />
                                </button>
                            )}
                            {group.sharedWalletId && (
                                <Link href={`/wallets/shared/${group.sharedWalletId}`} className={tileClass}>
                                    <span className={tileIcon} aria-hidden="true"><WalletCards className="h-4 w-4" /></span>
                                    <span className="min-w-0 flex-1">
                                        <span className="block text-sm font-medium text-gray-900 dark:text-white">Shared wallet</span>
                                        <span className="block text-xs text-gray-500 dark:text-gray-400">Add or withdraw money together</span>
                                    </span>
                                    <ChevronRight className="h-4 w-4 shrink-0 text-gray-400" aria-hidden="true" />
                                </Link>
                            )}
                        </div>
                    </>
                )}

                {tab === "contributions" && (
                    <>
                        {contributionsHeading}
                        {contributionList(true)}
                        {past.length > 0 && <h2 className="pt-2 text-[15px] font-semibold text-gray-900 dark:text-white">Past contributions</h2>}
                        {past.map((c) => <ContributionCard key={c.id} contribution={c} members={members} admin={admin} onPay={setPaying} detailed />)}
                    </>
                )}

                {tab === "members" && (
                    <section className={`${cardBase} overflow-hidden rounded-2xl`}>
                        <div className="flex items-center justify-between gap-3 px-4 pt-3 pb-2">
                            <h2 className="text-[15px] font-semibold text-gray-900 dark:text-white">Members{membersData ? ` (${membersData.total})` : ""}</h2>
                            {admin && (
                                <button type="button" onClick={() => setShowInvite(true)} className={cn(secondaryButton, "h-8 px-2.5")}>
                                    <UserPlus className="h-3.5 w-3.5" /> Invite
                                </button>
                            )}
                        </div>
                        {membersError ? (
                            <p className="border-t border-gray-100 px-4 py-8 text-center text-sm text-gray-600 dark:border-white/[0.06] dark:text-gray-400">
                                {errorText(membersError, "Members couldn’t be loaded")}
                            </p>
                        ) : loadingMembers ? (
                            <div className="m-4 h-32 animate-pulse rounded-xl bg-gray-200 dark:bg-white/[0.04]" aria-busy="true" />
                        ) : (
                            <ul className="divide-y divide-gray-100 border-t border-gray-100 dark:divide-white/[0.06] dark:border-white/[0.06]">
                                {members.map((m) => (
                                    <li key={m.id} className="flex items-center gap-3 px-4 py-2.5">
                                        <GroupAvatar name={m.userName} className="h-9 w-9 rounded-full" />
                                        <div className="min-w-0 flex-1">
                                            <p className="truncate text-sm font-medium text-gray-900 dark:text-white">{m.userName}{m.userId === viewerId && " (you)"}</p>
                                            {m.joinedAt && (
                                                <p className="text-xs text-gray-500 dark:text-gray-400">
                                                    Joined {new Date(m.joinedAt).toLocaleDateString("en-US", { month: "short", year: "numeric" })}
                                                </p>
                                            )}
                                        </div>
                                        <span className={cn("shrink-0 text-xs", m.role === "member" ? "text-gray-500 dark:text-gray-400" : `rounded-full px-2 py-0.5 font-semibold ${accent.lightIconBg} ${accent.lightIconColor}`)}>
                                            {ROLE_LABEL[m.role] ?? m.role}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>
                )}
            </div>

            {paying && <ContributeDialog contribution={paying} onClose={() => setPaying(null)} />}
            {admin && (
                <>
                    <GroupSettingsModal isOpen={showSettings} onClose={() => setShowSettings(false)} groupId={showSettings ? groupId : null} />
                    <AddMemberModal isOpen={showInvite} onClose={() => setShowInvite(false)} groupId={showInvite ? groupId : null} groupName={group.name} token={getToken()} />
                    <CreateContributionModal
                        isOpen={!!contributionChat}
                        onClose={() => {
                            setContributionChat(null)
                            dispatch(apiSlice.util.invalidateTags(["Group"]))
                        }}
                        conversation={contributionChat}
                        creatorName={viewerName}
                    />
                </>
            )}
        </div>
    )
}
