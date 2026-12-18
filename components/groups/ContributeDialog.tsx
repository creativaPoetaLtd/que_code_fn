"use client"

import React, { useState } from "react"
import { Loader2 } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Checkbox } from "@/components/ui/checkbox"
import PinEntry from "@/components/transfer/PinEntry"
import { PinSetupModal } from "@/components/PinSetupModal"
import { toast } from "@/hooks/use-toast"
import { cn } from "@/lib/utils"
import { usePayGroupContributionMutation, type GroupContribution } from "@/states/groupOverviewSlice"
import { errorText, money, primaryButton, secondaryButton } from "./groupUi"

/** Amount (flexible contributions only), then PIN. Mount it only while open so each use starts clean. */
export default function ContributeDialog({ contribution: c, onClose }: { contribution: GroupContribution; onClose: () => void }) {
    const fixed = c.type === "fixed"
    const minimum = Number(c.minimumAmount || 0)
    const [step, setStep] = useState<"amount" | "pin">("amount")
    const [amountText, setAmountText] = useState("")
    const [amountError, setAmountError] = useState("")
    const [anonymous, setAnonymous] = useState(false)
    const [pin, setPin] = useState("")
    const [showPin, setShowPin] = useState(false)
    const [pinError, setPinError] = useState("")
    const [showPinSetup, setShowPinSetup] = useState(false)
    const [pay, { isLoading }] = usePayGroupContributionMutation()

    const amount = fixed ? Number(c.amountPerMember) : Number(amountText)

    const next = (e: React.FormEvent) => {
        e.preventDefault()
        if (!amount || amount <= 0) { setAmountError("Enter an amount"); return }
        if (!fixed && minimum && amount < minimum) { setAmountError(`The minimum is ${money(minimum, c.currency)}`); return }
        setAmountError("")
        setStep("pin")
    }

    const submit = async () => {
        if (isLoading || pin.length !== 4) return
        setPinError("")
        try {
            await pay({ groupId: c.groupId, contributionId: c.id, amount, pin, isAnonymous: anonymous }).unwrap()
            toast({ title: "Contribution sent", description: `You gave ${money(amount, c.currency)} to “${c.title}”.` })
            onClose()
        } catch (err) {
            const message = errorText(err)
            setPin("")
            if (/not set up a transaction PIN/i.test(message)) setShowPinSetup(true)
            else setPinError(message)
        }
    }

    return (
        <>
            <Dialog open={!showPinSetup} onOpenChange={(open) => !open && !isLoading && onClose()}>
                <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto dark:bg-darkBg-card dark:border-darkBorder-light">
                    <DialogHeader>
                        <DialogTitle className="text-gray-900 dark:text-white">Contribute to “{c.title}”</DialogTitle>
                        <DialogDescription>
                            {step === "pin" ? `${money(amount, c.currency)} from your wallet to the group` : "The money goes to the group’s wallet."}
                        </DialogDescription>
                    </DialogHeader>

                    {step === "amount" ? (
                        <form onSubmit={next} className="space-y-4">
                            {fixed ? (
                                <div className="rounded-xl bg-gray-50 px-4 py-3 dark:bg-white/5">
                                    <p className="text-xs text-gray-500 dark:text-gray-400">Each member gives</p>
                                    <p className="text-2xl font-bold text-gray-900 dark:text-white">{money(amount, c.currency)}</p>
                                </div>
                            ) : (
                                <div>
                                    <label htmlFor="contribution-amount" className="mb-1.5 block text-sm font-medium text-gray-900 dark:text-white">
                                        Amount ({c.currency})
                                    </label>
                                    <Input
                                        id="contribution-amount"
                                        autoFocus
                                        inputMode="numeric"
                                        value={amountText}
                                        onChange={(e) => setAmountText(e.target.value.replace(/\D/g, ""))}
                                        aria-invalid={!!amountError}
                                        aria-describedby="contribution-amount-hint"
                                    />
                                    <p id="contribution-amount-hint" className={cn("mt-1 text-xs", amountError ? "text-red-600 dark:text-red-400" : "text-gray-500 dark:text-gray-400")}>
                                        {amountError || (minimum ? `At least ${money(minimum, c.currency)}` : "Give whatever you can")}
                                    </p>
                                </div>
                            )}
                            <label className="flex cursor-pointer items-start gap-2.5 text-sm text-gray-700 dark:text-gray-300">
                                <Checkbox checked={anonymous} onCheckedChange={(v) => setAnonymous(v === true)} className="mt-0.5" />
                                <span>
                                    Hide my name
                                    <span className="block text-xs text-gray-500 dark:text-gray-400">Only the group’s admins will see it was you.</span>
                                </span>
                            </label>
                            <DialogFooter className="gap-2">
                                <button type="button" onClick={onClose} className={cn(secondaryButton, "h-10 px-4")}>Cancel</button>
                                <button type="submit" className={cn(primaryButton, "h-10 px-4")}>Continue</button>
                            </DialogFooter>
                        </form>
                    ) : (
                        <div>
                            <PinEntry pin={pin} setPin={setPin} showPin={showPin} setShowPin={setShowPin} error={pinError} />
                            <DialogFooter className="gap-2">
                                <button type="button" disabled={isLoading} onClick={() => { setPin(""); setPinError(""); setStep("amount") }} className={cn(secondaryButton, "h-10 px-4")}>
                                    Back
                                </button>
                                <button type="button" disabled={isLoading || pin.length !== 4} onClick={submit} className={cn(primaryButton, "h-10 px-4")}>
                                    {isLoading && <Loader2 className="h-4 w-4 animate-spin" />}
                                    Pay {money(amount, c.currency)}
                                </button>
                            </DialogFooter>
                        </div>
                    )}
                </DialogContent>
            </Dialog>
            <PinSetupModal open={showPinSetup} onOpenChange={setShowPinSetup} onSuccess={() => setShowPinSetup(false)} />
        </>
    )
}
