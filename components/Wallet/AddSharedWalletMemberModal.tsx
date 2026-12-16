"use client"

import { useState, useEffect } from "react"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Input } from "@/components/ui/input"
import { Loader2, Search, Users } from "lucide-react"
import { toast } from "@/hooks/use-toast"
import { useAddSharedWalletMemberMutation } from "@/states/sharedWalletSlice"
import { useGetAcceptedContactsQuery } from "@/states/contactSlice"
import { useAuthToken } from "@/hooks/use-auth-token"

interface Contact {
    id: string
    otherUser: {
        id: string
        firstName: string
        lastName: string
        email: string
        avatar?: string
    }
}

interface AddSharedWalletMemberModalProps {
    isOpen: boolean
    onClose: () => void
    sharedWalletId: string
    existingMemberIds: string[]
}

export default function AddSharedWalletMemberModal({
    isOpen,
    onClose,
    sharedWalletId,
    existingMemberIds,
}: AddSharedWalletMemberModalProps) {
    const { getToken } = useAuthToken()
    const token = getToken()

    const [selected, setSelected] = useState<string[]>([])
    const [addMember, { isLoading: isAdding }] = useAddSharedWalletMemberMutation()
    const { data: contactsData, isLoading: isLoadingContacts } = useGetAcceptedContactsQuery(token!, {
        skip: !token || !isOpen,
    })

    const [query, setQuery] = useState("")

    const available: Contact[] = (contactsData?.contacts || []).filter(
        (c: Contact) => !existingMemberIds.includes(c.otherUser.id)
    )
    const q = query.trim().toLowerCase()
    const contacts = q
        ? available.filter((c) =>
              `${c.otherUser.firstName} ${c.otherUser.lastName} ${c.otherUser.email || ""}`.toLowerCase().includes(q)
          )
        : available

    useEffect(() => {
        if (isOpen) {
            setSelected([])
            setQuery("")
        }
    }, [isOpen])

    const toggle = (userId: string) => {
        setSelected((prev) => (prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]))
    }

    const nameOf = (userId: string) => {
        const c = available.find((x) => x.otherUser.id === userId)
        return c ? `${c.otherUser.firstName} ${c.otherUser.lastName}` : "someone"
    }

    const handleSubmit = async () => {
        // Invite one by one so a single failure doesn't hide the invitations that did go out.
        const sent: string[] = []
        const failed: { userId: string; message: string }[] = []
        for (const userId of selected) {
            try {
                await addMember({ sharedWalletId, userId }).unwrap()
                sent.push(userId)
            } catch (error: any) {
                failed.push({ userId, message: error?.data?.message || "Something went wrong" })
            }
        }
        if (sent.length > 0) {
            toast({
                title: sent.length === 1 ? `Invitation sent to ${nameOf(sent[0])}` : `${sent.length} invitations sent`,
                description: "They'll join once they accept.",
            })
        }
        if (failed.length > 0) {
            toast({
                title: failed.length === 1 ? `Couldn't invite ${nameOf(failed[0].userId)}` : `${failed.length} invitations failed`,
                description: failed[0].message,
                variant: "destructive",
            })
            setSelected(failed.map((f) => f.userId))
            return
        }
        onClose()
    }

    return (
        <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
            <DialogContent className="sm:max-w-md max-h-[80vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>Invite members</DialogTitle>
                    <DialogDescription className="text-gray-600 dark:text-gray-400 text-sm">
                        Pick from your contacts who aren&apos;t already in this wallet. They&apos;ll need to accept before joining.
                    </DialogDescription>
                </DialogHeader>

                <div className="py-2">
                    {isLoadingContacts ? (
                        <div className="flex items-center justify-center py-6">
                            <Loader2 className="h-4 w-4 animate-spin mr-2" /> Loading contacts...
                        </div>
                    ) : available.length === 0 ? (
                        <div className="text-center py-6 text-sm text-gray-500 flex flex-col items-center gap-2">
                            <Users className="w-5 h-5 text-gray-400" />
                            Everyone in your contacts is already in this wallet or invited.
                        </div>
                    ) : (
                        <div className="space-y-2">
                        <div className="relative">
                            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" aria-hidden="true" />
                            <Input
                                value={query}
                                onChange={(e) => setQuery(e.target.value)}
                                placeholder="Search contacts"
                                aria-label="Search contacts"
                                className="pl-9"
                            />
                        </div>
                        {contacts.length === 0 && (
                            <p className="py-4 text-center text-sm text-gray-500">No contacts match &ldquo;{query}&rdquo;.</p>
                        )}
                        <div className="max-h-64 overflow-y-auto border rounded-md p-2" hidden={contacts.length === 0}>
                            {contacts.map((contact) => (
                                <div key={contact.id} className="flex items-center py-2">
                                    <Checkbox
                                        id={`add-member-contact-${contact.id}`}
                                        checked={selected.includes(contact.otherUser.id)}
                                        onCheckedChange={() => toggle(contact.otherUser.id)}
                                        className="mr-2"
                                    />
                                    {/* htmlFor already forwards the click to the checkbox; a second onClick here
                                        toggled twice, so clicking a name did nothing. */}
                                    <label
                                        htmlFor={`add-member-contact-${contact.id}`}
                                        className="flex items-center cursor-pointer flex-1"
                                    >
                                        <Avatar className="h-8 w-8 mr-2">
                                            <AvatarImage
                                                src={contact.otherUser.avatar || "/placeholder.svg"}
                                                alt={`${contact.otherUser.firstName} ${contact.otherUser.lastName}`}
                                            />
                                            <AvatarFallback>
                                                {(contact.otherUser.firstName || '').charAt(0).toUpperCase()}
                                                {(contact.otherUser.lastName || '').charAt(0).toUpperCase()}
                                            </AvatarFallback>
                                        </Avatar>
                                        <span className="font-medium text-sm">
                                            {contact.otherUser.firstName} {contact.otherUser.lastName}
                                        </span>
                                    </label>
                                </div>
                            ))}
                        </div>
                        </div>
                    )}
                </div>

                <DialogFooter>
                    <Button variant="outline" onClick={onClose}>Cancel</Button>
                    <Button
                        onClick={handleSubmit}
                        disabled={isAdding || selected.length === 0}
                        className="bg-brand-green dark:bg-brand-gold text-white dark:text-darkBg-main hover:bg-brand-green/90 dark:hover:bg-brand-gold/90"
                    >
                        {isAdding && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
                        Invite {selected.length > 0 ? `(${selected.length})` : ""}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}
