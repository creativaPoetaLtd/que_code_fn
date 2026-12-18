import { apiSlice } from "./apiSlice";
import type { Group, GroupInvitation, GroupJoinRequest, GroupMembersResponse } from "@/types/group.types";

/*
 * Reads and actions behind the Groups pages. The endpoint names are deliberately
 * different from groupSlice/contactSlice: both of those define `getPendingInvitations`,
 * and only the first one injected wins.
 */

export interface ContributionPayment {
    id: string;
    payerId: string | null;
    amount: number | string;
    isAnonymous: boolean;
    createdAt: string;
    payer?: { id: string | null; firstName: string; lastName: string } | null;
}

export interface GroupContribution {
    id: string;
    groupId: string;
    title: string;
    note?: string | null;
    goalAmount?: number | string | null;
    type: "fixed" | "flexible";
    amountPerMember?: number | string | null;
    minimumAmount?: number | string | null;
    deadline?: string | null;
    status: "active" | "completed" | "closed" | "expired";
    visibilityMode: "all" | "admin_only";
    currency: string;
    collectedAmount: number | string;
    contributorCount: number;
    createdAt: string;
    /** Missing when the viewer isn't allowed to see who paid */
    payments?: ContributionPayment[];
    myPayment: ContributionPayment | null;
    /** Only on the "all my groups" list */
    groupName?: string;
}

const groupOverviewSlice = apiSlice.injectEndpoints({
    endpoints: (builder) => ({
        listMyGroups: builder.query<Group[], void>({
            query: () => "/groups?limit=200",
            transformResponse: (res: { data: { groups: Group[] } }) => res.data?.groups ?? [],
            providesTags: ["Group"],
        }),
        listMyGroupContributions: builder.query<GroupContribution[], void>({
            query: () => "/contributions/mine",
            transformResponse: (res: { data: GroupContribution[] }) => res.data ?? [],
            providesTags: ["Group"],
        }),
        listMyGroupInvitations: builder.query<GroupInvitation[], void>({
            query: () => "/groups/invitations/pending",
            transformResponse: (res: { data: { invitations: GroupInvitation[] } }) => res.data?.invitations ?? [],
            providesTags: ["GroupInvitation"],
        }),
        listGroupJoinRequests: builder.query<GroupJoinRequest[], void>({
            query: () => "/groups/requests/pending",
            transformResponse: (res: { data: { requests: GroupJoinRequest[] } }) => res.data?.requests ?? [],
            providesTags: ["GroupJoinRequest"],
        }),
        groupOverview: builder.query<Group, string>({
            query: (groupId) => `/groups/${groupId}`,
            transformResponse: (res: { data: Group }) => res.data,
            providesTags: (_r, _e, groupId) => [{ type: "Group", id: groupId }],
        }),
        groupContributions: builder.query<GroupContribution[], string>({
            query: (groupId) => `/groups/${groupId}/contributions`,
            transformResponse: (res: { data: GroupContribution[] }) => res.data ?? [],
            providesTags: (_r, _e, groupId) => [{ type: "Group", id: groupId }],
        }),
        allGroupMembers: builder.query<GroupMembersResponse, string>({
            query: (groupId) => `/groups/${groupId}/members?limit=500`,
            transformResponse: (res: { data: GroupMembersResponse }) => res.data,
            providesTags: (_r, _e, groupId) => [{ type: "GroupMember", id: groupId }],
        }),
        payGroupContribution: builder.mutation<
            unknown,
            { groupId: string; contributionId: string; amount: number; pin: string; isAnonymous?: boolean }
        >({
            query: ({ groupId, contributionId, ...body }) => ({
                url: `/groups/${groupId}/contributions/${contributionId}/pay`,
                method: "POST",
                body,
            }),
            invalidatesTags: (_r, error) => (error ? [] : ["Group", "Wallet"]),
        }),
        answerGroupInvitation: builder.mutation<unknown, { membershipId: string; action: "accept" | "reject" }>({
            query: ({ membershipId, action }) => ({
                url: `/groups/respond/${membershipId}`,
                method: "POST",
                body: { action },
            }),
            invalidatesTags: ["Group", "GroupMember", "GroupInvitation"],
        }),
        answerGroupJoinRequest: builder.mutation<unknown, { requestId: string; action: "approve" | "deny" }>({
            query: ({ requestId, action }) => ({
                url: `/groups/requests/${requestId}/respond`,
                method: "POST",
                body: { action },
            }),
            invalidatesTags: ["Group", "GroupMember", "GroupJoinRequest"],
        }),
    }),
});

export const {
    useListMyGroupsQuery,
    useListMyGroupContributionsQuery,
    useListMyGroupInvitationsQuery,
    useListGroupJoinRequestsQuery,
    useGroupOverviewQuery,
    useGroupContributionsQuery,
    useAllGroupMembersQuery,
    usePayGroupContributionMutation,
    useAnswerGroupInvitationMutation,
    useAnswerGroupJoinRequestMutation,
} = groupOverviewSlice;
