"use client"

import { useState, useEffect } from "react"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Separator } from "@/components/ui/separator"
import { Input } from "@/components/ui/input"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Label } from "@/components/ui/label"
import { WalletCards, Users, Loader2, Search, Lock, Unlock } from "lucide-react"
import { useRouter } from "next/navigation"
import { cn } from "@/lib/utils"
import { toast } from "@/hooks/use-toast"
import { useCreateSharedWalletMutation } from "@/states/sharedWalletSlice"
import { useGetAcceptedContactsQuery } from "@/states/contactSlice"
import { useAuthToken } from "@/hooks/use-auth-token"
import PinEntry from "@/components/transfer/PinEntry"
import { PinSetupModal } from "@/components/PinSetupModal"

interface CreateSharedWalletModalProps {
    isOpen: boolean
    onClose: () => void
}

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

type WithdrawalPolicy = "free" | "approval"

/**
 * Standalone creation flow - no group/chat required. This is the Wallet page's
 * entry point; components/chat/create-shared-wallet-modal.tsx is the separate
 * chat-triggered flow that creates a group with a shared wallet attached.
 */
export default function CreateSharedWalletModal({ isOpen, onClose }: CreateSharedWalletModalProps) {
    const router = useRouter()
    const { getToken } = useAuthToken()
    const [query, setQuery] = useState("")
    const token = getToken()

    const [step, setStep] = useState<1 | 2>(1)
    const [walletName, setWalletName] = useState<string>("")
    const [selectedContacts, setSelectedContacts] = useState<string[]>([])
    const [withdrawalPolicy, setWithdrawalPolicy] = useState<WithdrawalPolicy>("approval")
    const [pin, setPin] = useState("")
    const [showPin, setShowPin] = useState(false)
    const [pinError, setPinError] = useState<string>("")
    const [showPinSetup, setShowPinSetup] = useState(false)

    const [createSharedWallet, { isLoading: isCreating }] = useCreateSharedWalletMutation()
    const { data: contactsData, isLoading: isLoadingContacts } = useGetAcceptedContactsQuery(token!, {
        skip: !token || !isOpen,
    })

    const allContacts: Contact[] = contactsData?.contacts || []
    const q = query.trim().toLowerCase()
    const contacts = q
        ? allContacts.filter((c) =>
              `${c.otherUser.firstName} ${c.otherUser.lastName} ${c.otherUser.email || ""}`.toLowerCase().includes(q)
          )
        : allContacts

    useEffect(() => {
        if (isOpen) {
            setQuery("")
            setStep(1)
            setWalletName("")
            setSelectedContacts([])
            setWithdrawalPolicy("approval")
            setPin("")
            setPinError("")
        }
    }, [isOpen])

    const toggleContact = (userId: string) => {
        setSelectedContacts((prev) =>
            prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
        )
    }

    const canProceedToPin = walletName.trim().length >= 2 && selectedContacts.length >= 1

    const handleSubmit = async () => {
        if (pin.length !== 4) {
            setPinError("Enter your 4-digit PIN")
            return
        }
        setPinError("")

        try {
            const res: any = await createSharedWallet({
                name: walletName.trim(),
                withdrawalPolicy,
                memberIds: selectedContacts,
                pin,
            }).unwrap()

            toast({
                title: `${walletName.trim()} is ready`,
                description: `${selectedContacts.length === 1 ? "Your invitation was" : `${selectedContacts.length} invitations were`} sent. People join once they accept.`,
            })
            onClose()
            if (res?.data?.id) router.push(`/wallets/shared/${res.data.id}`)
        } catch (error: any) {
            const errorData = error?.data || {}
            if (errorData.requiresPinSetup) {
                setShowPinSetup(true)
                toast({
                    title: "PIN Setup Required",
                    description: errorData.message || "Please set up your transaction PIN first",
                    variant: "destructive",
                })
            } else {
                setPinError(errorData.message || "Failed to create shared wallet")
            }
            setPin("")
        }
    }

    const handlePinSetupSuccess = () => {
        toast({ title: "PIN Setup Complete", description: "You can now create a shared wallet." })
        setShowPinSetup(false)
    }

    return (
        <>
            <PinSetupModal open={showPinSetup} onOpenChange={setShowPinSetup} onSuccess={handlePinSetupSuccess} />

            <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
                <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
                    <DialogHeader>
                        <div className="flex items-center">
                            <div className="bg-emerald-100 dark:bg-emerald-900/30 p-2 rounded-full mr-3">
                                <WalletCards size={20} className="text-emerald-600 dark:text-emerald-400" />
                            </div>
                            <DialogTitle>{step === 1 ? "New shared wallet" : "Confirm with your PIN"}</DialogTitle>
                        </div>
                        <DialogDescription className="text-gray-600 dark:text-gray-400 text-sm">
                            {step === 1
                                ? "Pool money with people you trust. Everyone can add money; you choose how it comes out."
                                : `Creating "${walletName.trim()}" and inviting ${selectedContacts.length} ${selectedContacts.length === 1 ? "person" : "people"}.`}
                        </DialogDescription>
                    </DialogHeader>

                    {step === 1 ? (
                        <div className="py-4 space-y-6">
                            <div>
                                <label htmlFor="shared-wallet-name" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                                    Name
                                </label>
                                <Input
                                    id="shared-wallet-name"
                                    placeholder="e.g. Rent, Trip fund, Family"
                                    value={walletName}
                                    onChange={(e) => setWalletName(e.target.value)}
                                    maxLength={60}
                                />
                            </div>

                            <div className="space-y-2">
                                <p id="policy-label" className="text-sm font-medium text-gray-700 dark:text-gray-300">
                                    How can money come out?
                                </p>
                                <RadioGroup
                                    aria-labelledby="policy-label"
                                    value={withdrawalPolicy}
                                    onValueChange={(value: WithdrawalPolicy) => setWithdrawalPolicy(value)}
                                    className="gap-2"
                                >
                                    {([
                                        {
                                            value: "approval" as const,
                                            icon: <Lock className="h-4 w-4" />,
                                            title: "Others approve first",
                                            body: "When someone wants to take money out, more than half of the other members must say yes. Best for rent, savings and family money.",
                                        },
                                        {
                                            value: "free" as const,
                                            icon: <Unlock className="h-4 w-4" />,
                                            title: "Anyone can withdraw",
                                            body: "Any member can move money to their own wallet straight away. Best for small groups who trust each other fully.",
                                        },
                                    ]).map((o) => (
                                        <Label
                                            key={o.value}
                                            htmlFor={`standalone-policy-${o.value}`}
                                            className={cn(
                                                "flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm transition-colors",
                                                withdrawalPolicy === o.value
                                                    ? "border-[#0A7A16] bg-green-50/60 dark:border-brand-gold dark:bg-white/[0.04]"
                                                    : "border-gray-200 hover:bg-gray-50 dark:border-white/10 dark:hover:bg-white/[0.03]"
                                            )}
                                        >
                                            <RadioGroupItem value={o.value} id={`standalone-policy-${o.value}`} className="mt-0.5" />
                                            <span className="min-w-0">
                                                <span className="flex items-center gap-1.5 font-medium text-gray-900 dark:text-white">{o.icon}{o.title}</span>
                                                <span className="mt-0.5 block text-xs font-normal leading-relaxed text-gray-500 dark:text-gray-400">{o.body}</span>
                                            </span>
                                        </Label>
                                    ))}
                                </RadioGroup>
                                <p className="text-xs text-gray-500 dark:text-gray-400">
                                    You can turn approvals on later at any time. Turning them off later needs the members to vote.
                                </p>
                            </div>

                            <div>
                                <Separator className="my-4" />
                                <div className="flex items-center mb-2">
                                    <Users size={16} className="mr-2" />
                                    <span className="font-medium text-sm">Invite people</span>
                                    {selectedContacts.length > 0 && (
                                        <span className="ml-2 text-xs text-gray-500 dark:text-gray-400">{selectedContacts.length} selected</span>
                                    )}
                                </div>
                                <p className="mb-2 text-xs text-gray-500 dark:text-gray-400">Pick at least one contact. They join once they accept.</p>

                                {isLoadingContacts ? (
                                    <div className="flex items-center justify-center py-4">
                                        <Loader2 className="h-4 w-4 animate-spin mr-2" />
                                        Loading contacts...
                                    </div>
                                ) : allContacts.length === 0 ? (
                                    <div className="text-center py-4 text-sm text-gray-500">You have no contacts yet. Add a contact first, then create the wallet.</div>
                                ) : (
                                    <>
                                    {allContacts.length > 5 && (
                                        <div className="relative mb-2">
                                            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" aria-hidden="true" />
                                            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search contacts" aria-label="Search contacts" className="pl-9" />
                                        </div>
                                    )}
                                    {contacts.length === 0 && <p className="py-3 text-center text-sm text-gray-500">No contacts match &ldquo;{query}&rdquo;.</p>}
                                    <div className="max-h-48 overflow-y-auto border rounded-md p-2" hidden={contacts.length === 0}>
                                        {contacts.map((contact) => (
                                            <div key={contact.id} className="flex items-center py-2">
                                                <Checkbox
                                                    id={`standalone-shared-wallet-contact-${contact.id}`}
                                                    checked={selectedContacts.includes(contact.otherUser.id)}
                                                    onCheckedChange={() => toggleContact(contact.otherUser.id)}
                                                    className="mr-2"
                                                />
                                                <label
                                                    htmlFor={`standalone-shared-wallet-contact-${contact.id}`}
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
                                                    <div>
                                                        <span className="font-medium text-sm">
                                                            {contact.otherUser.firstName} {contact.otherUser.lastName}
                                                        </span>
                                                        <div className="text-xs text-gray-500">{contact.otherUser.email}</div>
                                                    </div>
                                                </label>
                                            </div>
                                        ))}
                                    </div>
                                    </>
                                )}
                            </div>
                        </div>
                    ) : (
                        <div className="py-2">
                            <PinEntry pin={pin} setPin={setPin} showPin={showPin} setShowPin={setShowPin} error={pinError} />
                        </div>
                    )}

                    <DialogFooter className="flex justify-between">
                        {step === 1 ? (
                            <>
                                <Button variant="outline" onClick={onClose}>Cancel</Button>
                                <Button
                                    onClick={() => setStep(2)}
                                    disabled={!canProceedToPin}
                                    className="bg-brand-green dark:bg-brand-gold text-white dark:text-darkBg-main hover:bg-brand-green/90 dark:hover:bg-brand-gold/90"
                                >
                                    Next
                                </Button>
                            </>
                        ) : (
                            <>
                                <Button variant="ghost" onClick={() => setStep(1)} disabled={isCreating}>Back</Button>
                                <Button
                                    onClick={handleSubmit}
                                    disabled={isCreating || pin.length !== 4}
                                    className="bg-brand-green dark:bg-brand-gold text-white dark:text-darkBg-main hover:bg-brand-green/90 dark:hover:bg-brand-gold/90"
                                >
                                    {isCreating && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
                                    Create wallet
                                </Button>
                            </>
                        )}
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    )
}
