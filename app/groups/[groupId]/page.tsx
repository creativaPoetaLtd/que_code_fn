"use client"

import { useParams } from "next/navigation"
import Navigation from "@/components/Navigation"
import { Header } from "@/components/Header"
import { useSidebar } from "@/context/SidebarContext"
import { useAccent } from "@/hooks/use-accent"
import { cn } from "@/lib/utils"
import GroupView from "@/components/groups/GroupView"

export default function GroupPage() {
    const groupId = useParams()?.groupId as string
    const { isExpanded } = useSidebar()
    const accent = useAccent()

    return (
        <div className={`flex min-h-screen bg-gray-50 ${accent.darkBgPage}`}>
            <Navigation />
            <div className={cn("flex-1 min-w-0 transition-all duration-300", isExpanded ? "lg:ml-64" : "lg:ml-20")}>
                <div className="px-4 lg:px-6 pt-3 lg:pt-5">
                    <Header />
                </div>
                {/* GroupView brings its own compact title row, like the Wallet page */}
                <div className="px-4 lg:px-6 pt-3 pb-24 lg:pb-8">
                    <div className="max-w-5xl mx-auto">
                        {groupId && <GroupView key={groupId} groupId={groupId} />}
                    </div>
                </div>
            </div>
        </div>
    )
}
