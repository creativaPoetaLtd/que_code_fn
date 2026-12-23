import { redirect } from "next/navigation"

/** Join-request notifications link here; the requests live on the group's Members tab. */
export default function GroupRequestsPage({ params }: { params: { groupId: string } }) {
    redirect(`/groups/${params.groupId}?tab=members`)
}
