"use client";

import React, { Suspense, useState, useEffect } from "react";
import { describeTierError, getTierError, notifyTierError } from "@/utils/tierErrors";
import { useRouter, useSearchParams } from "next/navigation";
import { useSidebar } from "@/context/SidebarContext";
import { useAuthToken } from "@/hooks/use-auth-token";
import {
    checkUserPinStatus,
    getEntityBalance,
    getTransactionCategories,
    getUserWallet,
    getWalletRestrictions,
    transferMoney,
    scheduleTransfer,
    getPaymentRequestById,
} from "@/helpers/api";
import { cn } from "@/lib/utils";
import Navigation from "@/components/Navigation";
import { Header } from "@/components/Header";
import RecipientHeader from "@/components/transfer/RecipientHeader";
import AmountInput from "@/components/transfer/AmountInput";
import CategorySelector from "@/components/transfer/CategorySelector";
import SchedulePicker, { ScheduleState, defaultScheduleState } from "@/components/transfer/SchedulePicker";
import PinEntry from "@/components/transfer/PinEntry";
import RequestContextBanner from "@/components/transfer/RequestContextBanner";
import TransferSummaryCard from "@/components/transfer/TransferSummaryCard";
import StepIndicator from "@/components/transfer/StepIndicator";
import RequestLoadingSkeleton from "@/components/transfer/RequestLoadingSkeleton";
import { PinSetupModal } from "@/components/PinSetupModal";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import SplitBillComposer from "@/components/bills/SplitBillComposer";
import { Loader2, AlertCircle, ScanLine, CalendarClock, Split } from "lucide-react";
import { isTokenExpired, getUserIdFromToken } from "@/utils/jwtUtils";
import { useAccent } from "@/hooks/use-accent";
import { isOverdue } from "@/components/requests/requestHelpers";

interface Recipient {
    id: string;
    name: string;
    phone: string;
    avatar: string;
    type?: 'user' | 'organization' | 'wallet';
    walletId?: string;
}

interface SelectedSender {
    id: string;
    type: 'user' | 'organization' | 'subAction';
}

const getSelectedSenderFromSession = (): SelectedSender | null => {
    const raw = sessionStorage.getItem('selectedTransferSender');
    if (!raw) return null;

    try {
        const parsed = JSON.parse(raw) as SelectedSender;
        if (!parsed?.id || !parsed?.type) return null;
        if (!['user', 'organization', 'subAction'].includes(parsed.type)) return null;
        return parsed;
    } catch {
        return null;
    }
};

const getApiErrorMessage = (err: any): string => {
    return (
        err?.response?.data?.message ||
        err?.message ||
        "An error occurred during transfer"
    );
};

interface RequestMeta {
    note: string | null;
    allowEditAmount: boolean;
    amount: number;
    currency: string;
}

const AmountPageInner = () => {
    const router = useRouter();
    const { isExpanded } = useSidebar();
    const { getToken } = useAuthToken();
    const accent = useAccent();
    const searchParams = useSearchParams();
    const requestId = searchParams.get("requestId");

    const [step, setStep] = useState(1);
    const [recipient, setRecipient] = useState<Recipient | null>(null);
    const [requestMeta, setRequestMeta] = useState<RequestMeta | null>(null);
    const [amount, setAmount] = useState("");
    const [pin, setPin] = useState("");
    const [showPin, setShowPin] = useState(false);

    const [currentBalance, setCurrentBalance] = useState<number | null>(null);
    const [balanceLoading, setBalanceLoading] = useState(true);

    const [categories, setCategories] = useState<any[]>([]);
    const [selectedCategory, setSelectedCategory] = useState<any>(null);
    const [applyConstraints, setApplyConstraints] = useState(false);
    const [schedule, setSchedule] = useState<ScheduleState>(defaultScheduleState);
    const [splitEnabled, setSplitEnabled] = useState(false);

    const [isOrganization, setIsOrganization] = useState(false);
    const [organizationCategory, setOrganizationCategory] = useState<any>(null);
    const [userRestrictions, setUserRestrictions] = useState<any[]>([]);

    const [loading, setLoading] = useState(false);
    const [fetchingRequest, setFetchingRequest] = useState(false);
    const [error, setError] = useState("");
    const [showPinSetup, setShowPinSetup] = useState(false);
    const [hasPinSet, setHasPinSet] = useState<boolean | null>(null);

    // ── Data loading ──────────────────────────────────────────────
    useEffect(() => {
        const storedRecipient = sessionStorage.getItem("selectedRecipient");
        if (storedRecipient) {
            const data = JSON.parse(storedRecipient);
            setRecipient(data);
            setIsOrganization(data.type === "organization");
        } else if (!requestId) {
            router.push("/home/transfer");
        }

        const checkPin = async () => {
            const token = getToken();
            if (token) {
                try {
                    const response: any = await checkUserPinStatus();
                    const pinStatus = response?.data?.data?.hasPinSet || false;
                    setHasPinSet(pinStatus);
                    if (!pinStatus) setShowPinSetup(true);
                } catch {
                    // PIN check failed silently
                }
            }
        };
        checkPin();

        const initialAmount = sessionStorage.getItem("initialAmount");
        if (initialAmount) {
            setAmount(initialAmount);
            sessionStorage.removeItem("initialAmount");
        }

        if (requestId) {
            const fetchRequestData = async () => {
                setFetchingRequest(true);
                try {
                    const res: any = await getPaymentRequestById(requestId);
                    const payload = res?.data ?? res;

                    if (payload?.success) {
                        const request = payload.data;

                        // An old link or the back button can land here after the request was
                        // settled; the server refuses it too, but say so before any input.
                        const status = isOverdue(request) ? "expired" : request.status;
                        if (status !== "pending") {
                            const how: Record<string, string> = {
                                paid: "already been paid",
                                declined: "been declined",
                                cancelled: "been cancelled",
                                expired: "expired",
                            };
                            setError(`This request has ${how[status] || status}.`);
                            return;
                        }

                        const recipientData: Recipient = {
                            id: request.sender.id,
                            name: `${request.sender.firstName} ${request.sender.lastName}`,
                            phone: request.sender.phone || "",
                            avatar: request.sender.profile?.profileImage || "",
                            type: "user",
                        };
                        setRecipient(recipientData);
                        setAmount(request.amount?.toString() || "");
                        setRequestMeta({
                            note: request.note || null,
                            allowEditAmount: request.allowEditAmount,
                            amount: request.amount,
                            currency: request.currency || "RWF",
                        });
                    } else {
                        setError(payload?.message || "Failed to load payment request details");
                    }
                } catch {
                    setError("Failed to load payment request details");
                } finally {
                    setFetchingRequest(false);
                }
            };
            fetchRequestData();
        }
    }, [router, getToken, requestId]);

    useEffect(() => {
        const fetchData = async () => {
            const token = getToken();
            if (!token || isTokenExpired(token)) return;
            const userId = getUserIdFromToken(token);
            if (!userId) return;

            setBalanceLoading(true);
            try {
                const balRes = await getEntityBalance(userId, "user").catch(() =>
                    getEntityBalance(userId, "organization")
                );
                if (balRes.success) setCurrentBalance(Number(balRes.data.availableBalance));

                const catRes: any = await getTransactionCategories();
                if (catRes.data?.success) setCategories(catRes.data.data);

                if (isOrganization && recipient) {
                    const orgRes = await fetch(
                        `${process.env.NEXT_PUBLIC_API_URL}/organizations/${recipient.id}/category`,
                        { headers: { Authorization: `Bearer ${token}` } }
                    ).then((r) => r.json());
                    if (orgRes.success) setOrganizationCategory(orgRes.data);

                    const restrictionRes: any = await getWalletRestrictions(userId);
                    if (restrictionRes.data?.success)
                        setUserRestrictions(restrictionRes.data.data || []);
                }
            } catch {
                // Balance/category load failed silently
            } finally {
                setBalanceLoading(false);
            }
        };
        fetchData();
    }, [getToken, isOrganization, recipient]);

    // ── Handlers ──────────────────────────────────────────────────
    const handleContinue = () => {
        const numAmount = parseFloat(amount);
        if (!amount || isNaN(numAmount) || numAmount < 100) {
            setError("Minimum amount is RWF 100");
            return;
        }
        // A split doesn't move money yet, and each person pays only their own share,
        // so the full amount needn't fit in the organizer's balance.
        if (!splitEnabled && currentBalance !== null && numAmount > currentBalance) {
            setError("Insufficient balance");
            return;
        }

        if (schedule.enabled && !requestId) {
            if (!schedule.date || !schedule.time) {
                setError("Please choose a date and time for this transfer");
                return;
            }
            const scheduledDateTime = new Date(`${schedule.date}T${schedule.time}`);
            const minAllowed = new Date(Date.now() + 5 * 60000);
            if (isNaN(scheduledDateTime.getTime()) || scheduledDateTime < minAllowed) {
                setError("Scheduled time must be at least 5 minutes from now");
                return;
            }
            if (
                schedule.recurrence.frequency !== "none" &&
                schedule.recurrence.endMode === "date" &&
                !schedule.recurrence.endDate
            ) {
                setError("Please choose an end date for the recurring transfer");
                return;
            }
        }

        setError("");
        setStep(2);
    };

    const handleConfirm = async () => {
        if (pin.length < 4) {
            setError("Please enter your 4-digit PIN");
            return;
        }

        setLoading(true);
        setError("");

        try {
            const token = getToken();
            const senderId = getUserIdFromToken(token || "");
            const selectedSender = getSelectedSenderFromSession();

            let senderUserId: string | undefined;
            let senderOrganizationId: string | undefined;
            let senderSubActionId: string | undefined;

            if (selectedSender?.type === 'subAction') {
                senderSubActionId = selectedSender.id;
            } else if (selectedSender?.type === 'organization') {
                senderOrganizationId = selectedSender.id;
            } else if (selectedSender?.type === 'user') {
                senderUserId = selectedSender.id;
            } else {
                if (!senderId) {
                    throw new Error("Unable to identify sender");
                }

                try {
                    await getUserWallet(senderId);
                    senderUserId = senderId;
                } catch {
                    senderOrganizationId = senderId;
                }
            }

            const params: any = {
                amount: parseFloat(amount),
                pin,
                description: "Payment",
                categoryId: applyConstraints
                    ? selectedCategory?.id
                    : isOrganization
                    ? organizationCategory?.id
                    : undefined,
                applyConstraints: isOrganization ? false : applyConstraints,
                senderUserId,
                senderOrganizationId,
                senderSubActionId,
                paymentRequestId: requestId || undefined,
            };

            if (recipient?.type === 'wallet' || recipient?.walletId) {
                params.receiverWalletId = recipient?.walletId || recipient?.id;
            } else if (isOrganization) {
                params.receiverOrganizationId = recipient?.id;
            } else {
                params.receiverUserId = recipient?.id;
            }

            if (schedule.enabled && !requestId) {
                const scheduledDateTime = new Date(`${schedule.date}T${schedule.time}`);
                delete params.paymentRequestId;

                let recurrence: any = undefined;
                if (schedule.recurrence.frequency !== "none") {
                    recurrence = {
                        frequency: schedule.recurrence.frequency,
                        interval: schedule.recurrence.interval || 1,
                    };
                    if (schedule.recurrence.endMode === "date" && schedule.recurrence.endDate) {
                        recurrence.endDate = new Date(schedule.recurrence.endDate).toISOString();
                    } else if (schedule.recurrence.endMode === "count") {
                        recurrence.maxOccurrences = schedule.recurrence.maxOccurrences;
                    }
                }

                const result = await scheduleTransfer({
                    ...params,
                    scheduledFor: scheduledDateTime.toISOString(),
                    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
                    recurrence,
                });

                if (result.success) {
                    router.push("/home/scheduled-transfers?created=1");
                } else {
                    setError(result.message || "Failed to schedule transfer");
                }
                return;
            }

            const result = await transferMoney(params);

            if (result.success) {
                sessionStorage.setItem("transferResult", JSON.stringify(result));
                // The success page names who was paid (a payment request never
                // goes through the recipient picker that stores selectedRecipient).
                if (recipient) sessionStorage.setItem("transferRecipient", JSON.stringify(recipient));
                router.push("/home/transfer/success");
            } else {
                setError(result.message || "Transfer failed");
            }
        } catch (err: any) {
            // Account type limits get a friendlier line plus a "See plans" toast.
            const tierError = getTierError(err);
            setError(tierError ? describeTierError(tierError) : getApiErrorMessage(err));
            notifyTierError(err, router.push);
        } finally {
            setLoading(false);
        }
    };

    // ── Loading state ─────────────────────────────────────────────
    if (fetchingRequest && !recipient) {
        return (
            <div className={`flex flex-col min-h-screen bg-gray-50 ${accent.darkBgPage}`}>
                <Navigation />
                <main
                    className={cn(
                        "flex-1 flex flex-col p-4 sm:p-6 lg:p-8 transition-all duration-300",
                        isExpanded ? "lg:ml-64" : "lg:ml-20"
                    )}
                >
                    <div className="flex-1 overflow-y-auto pb-28 sm:pb-24 lg:pb-8">
                        <Header />
                        <div className="max-w-2xl mx-auto mt-4 mb-4 flex items-center gap-2 text-brand-green dark:text-brand-gold">
                            <ScanLine size={16} />
                            <span className="text-sm font-medium">Loading payment request from QR...</span>
                        </div>
                        <RequestLoadingSkeleton />
                    </div>
                </main>
            </div>
        );
    }

    // ── Error / no-recipient state ────────────────────────────────
    if (!recipient) {
        return (
            <div className={`flex flex-col min-h-screen bg-gray-50 ${accent.darkBgPage}`}>
                <Navigation />
                <main
                    className={cn(
                        "flex-1 flex flex-col p-4 sm:p-6 lg:p-8 transition-all duration-300",
                        isExpanded ? "lg:ml-64" : "lg:ml-20"
                    )}
                >
                    <div className="flex-1 overflow-y-auto pb-28 sm:pb-24 lg:pb-8">
                        <Header />
                        <div className="max-w-2xl mx-auto mt-8 rounded-3xl border border-red-200 dark:border-red-900/30 bg-white dark:bg-darkBg-card p-8 text-center">
                            <div className="w-14 h-14 rounded-full bg-red-50 dark:bg-red-900/20 flex items-center justify-center mx-auto mb-4">
                                <AlertCircle className="text-red-500" size={26} />
                            </div>
                            <h3 className="font-semibold text-gray-900 dark:text-white mb-2">
                                Couldn&apos;t load request
                            </h3>
                            <p className="text-sm text-red-600 dark:text-red-400 mb-6">
                                {error || "No request details found. The link may be invalid or expired."}
                            </p>
                            <div className="flex flex-col sm:flex-row gap-2 justify-center">
                                {requestId && (
                                    <button
                                        onClick={() => router.push("/home/scan")}
                                        className="px-4 py-2.5 rounded-xl border border-gray-200 dark:border-darkBorder-light text-sm font-semibold text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-darkBg-interactive transition"
                                    >
                                        Back to Scanner
                                    </button>
                                )}
                                <button
                                    onClick={() => router.push("/home/requests")}
                                    className="px-4 py-2.5 rounded-xl bg-brand-green dark:bg-brand-gold text-white dark:text-darkBg-main text-sm font-semibold hover:opacity-90 transition"
                                >
                                    View Requests
                                </button>
                            </div>
                        </div>
                    </div>
                </main>
            </div>
        );
    }

    // ── Main render ───────────────────────────────────────────────
    const isQRFlow = !!requestId && !!requestMeta;
    const allowEditAmount = requestMeta ? requestMeta.allowEditAmount : true;

    // Splitting is a person-to-person/business feature: not for payment requests, scheduled
    // transfers, raw wallet ids, or when sending from an organization/sub-action wallet.
    const selectedSender = getSelectedSenderFromSession();
    const canSplit =
        !isQRFlow &&
        !schedule.enabled &&
        recipient.type !== "wallet" &&
        !recipient.walletId &&
        (!selectedSender || selectedSender.type === "user");
    const splitActive = splitEnabled && canSplit;

    return (
        <div className={`flex flex-col min-h-screen bg-gray-50 ${accent.darkBgPage}`}>
            <Navigation hideBottomNav />
            <main className={cn(
                "flex-1 flex flex-col p-4 sm:p-6 lg:p-8 transition-all duration-300",
                isExpanded ? "lg:ml-64" : "lg:ml-20"
            )}>
                <div className="flex-1 overflow-y-auto pb-4 sm:pb-6 lg:pb-8">
                    <Header showBackButton />

                    <div className="max-w-2xl mx-auto mt-6">
                        {/* Step indicator */}
                        <StepIndicator currentStep={step} />

                        {/* QR context: full banner for fixed amount, compact row for editable */}
                        {isQRFlow && step === 1 && (
                            requestMeta.allowEditAmount ? (
                                <div className="flex items-center gap-3 mb-5 px-1">
                                    <Avatar className="w-9 h-9 border-2 border-white dark:border-darkBg-card shadow-sm flex-shrink-0">
                                        <AvatarImage src={recipient.avatar} alt={recipient.name} />
                                        <AvatarFallback className="bg-brand-green dark:bg-brand-gold text-white dark:text-darkBg-main text-xs font-bold">
                                            {recipient.name.split(" ").map((n: string) => n[0]).join("").toUpperCase().slice(0, 2)}
                                        </AvatarFallback>
                                    </Avatar>
                                    <div className="min-w-0">
                                        <p className="text-sm text-gray-700 dark:text-gray-300">
                                            <span className="font-semibold text-gray-900 dark:text-white">{recipient.name}</span>
                                            {" "}is requesting payment
                                        </p>
                                        {requestMeta.note && (
                                            <p className="text-xs text-gray-400 dark:text-gray-500 truncate italic">&ldquo;{requestMeta.note}&rdquo;</p>
                                        )}
                                    </div>
                                </div>
                            ) : (
                                <RequestContextBanner
                                    requesterName={recipient.name}
                                    requesterAvatar={recipient.avatar}
                                    amount={requestMeta.amount}
                                    currency={requestMeta.currency}
                                    note={requestMeta.note}
                                    allowEditAmount={false}
                                />
                            )
                        )}

                        {/* Standard recipient header (non-QR flow, or step 2) */}
                        {!isQRFlow && (
                            <RecipientHeader
                                recipient={recipient}
                                onBack={() =>
                                    step === 1
                                        ? router.push("/home/transfer")
                                        : setStep(1)
                                }
                            />
                        )}

                        {step === 1 ? (
                            <div className="animate-fadeIn">
                                {/* Fixed-amount request: banner already shows the amount — just show balance */}
                                {isQRFlow && !allowEditAmount ? (
                                    <div className="bg-white dark:bg-darkBg-card rounded-2xl border border-gray-100 dark:border-darkBorder-light px-6 py-4 mb-6 flex items-center justify-between">
                                        <span className="text-sm text-gray-500 dark:text-gray-400">Your balance</span>
                                        <span className={cn(
                                            "font-bold text-sm",
                                            currentBalance !== null && parseFloat(amount) > currentBalance
                                                ? "text-red-500 dark:text-red-400"
                                                : "text-gray-900 dark:text-white"
                                        )}>
                                            {balanceLoading ? "—" : `RWF ${currentBalance?.toLocaleString() ?? "—"}`}
                                        </span>
                                    </div>
                                ) : (
                                    <AmountInput
                                        amount={amount}
                                        setAmount={setAmount}
                                        balance={currentBalance}
                                        readOnly={false}
                                    />
                                )}

                                {canSplit && (
                                    <button
                                        type="button"
                                        onClick={() => setSplitEnabled((v) => !v)}
                                        className={cn(
                                            "w-full flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 mb-6 text-left transition",
                                            splitEnabled
                                                ? "border-brand-green dark:border-brand-gold bg-brand-green/5 dark:bg-brand-gold/5"
                                                : "border-gray-100 dark:border-darkBorder-light bg-white dark:bg-darkBg-card"
                                        )}
                                    >
                                        <span className="flex items-center gap-3">
                                            <span className="w-9 h-9 rounded-xl bg-brand-green/10 dark:bg-brand-gold/10 flex items-center justify-center">
                                                <Split className="w-4 h-4 text-brand-green dark:text-brand-gold" />
                                            </span>
                                            <span>
                                                <span className="block text-sm font-semibold text-gray-900 dark:text-white">Split this payment</span>
                                                <span className="block text-xs text-gray-500 dark:text-gray-400">
                                                    Everyone pays their own share directly to {recipient.name}
                                                </span>
                                            </span>
                                        </span>
                                        <span
                                            className={cn(
                                                "w-10 h-6 rounded-full transition relative shrink-0",
                                                splitEnabled ? "bg-brand-green dark:bg-brand-gold" : "bg-gray-200 dark:bg-gray-700"
                                            )}
                                        >
                                            <span
                                                className={cn(
                                                    "absolute top-0.5 w-5 h-5 rounded-full bg-white transition-all",
                                                    splitEnabled ? "left-[18px]" : "left-0.5"
                                                )}
                                            />
                                        </span>
                                    </button>
                                )}

                                {/* Scheduling — hidden for request flows, which need immediate fulfillment */}
                                {!isQRFlow && !splitActive && (
                                    <SchedulePicker
                                        schedule={schedule}
                                        onChange={setSchedule}
                                        minDate={new Date().toISOString().slice(0, 10)}
                                    />
                                )}

                                {/* Category selector — hidden for request flows and splits */}
                                {!isQRFlow && !splitActive && (
                                    <CategorySelector
                                        categories={categories}
                                        selectedCategoryId={selectedCategory?.id}
                                        onSelect={setSelectedCategory}
                                        applyConstraints={applyConstraints}
                                        setApplyConstraints={setApplyConstraints}
                                        isOrganization={isOrganization}
                                        organizationCategory={organizationCategory}
                                        userRestrictions={userRestrictions}
                                    />
                                )}

                                {error && (
                                    <div className="p-4 bg-red-50 dark:bg-red-900/10 border border-red-100 dark:border-red-900/20 rounded-2xl mb-6 text-red-600 text-sm text-center">
                                        {error}
                                    </div>
                                )}

                                <button
                                    onClick={handleContinue}
                                    className="w-full bg-brand-green dark:bg-brand-gold text-white dark:text-darkBg-main font-bold py-4 rounded-2xl shadow-lg hover:opacity-90 transition-all flex items-center justify-center gap-2"
                                >
                                    {splitActive ? "Continue to split" : "Continue to PIN"}
                                </button>

                                {isQRFlow && (
                                    <button
                                        onClick={() => router.push("/home/requests")}
                                        className="w-full mt-3 text-sm font-medium text-gray-400 dark:text-gray-500 hover:text-gray-600 dark:hover:text-gray-300 transition-colors text-center"
                                    >
                                        Cancel
                                    </button>
                                )}
                            </div>
                        ) : splitActive ? (
                            <SplitBillComposer
                                recipient={{ id: recipient.id, name: recipient.name, type: recipient.type }}
                                total={parseFloat(amount)}
                                onBack={() => setStep(1)}
                            />
                        ) : (
                            <div className="animate-fadeIn">
                                {/* Summary card above PIN */}
                                <TransferSummaryCard
                                    recipientName={recipient.name}
                                    recipientAvatar={recipient.avatar}
                                    amount={amount}
                                    currency={requestMeta?.currency || "RWF"}
                                />

                                {schedule.enabled && !requestId && schedule.date && schedule.time && (
                                    <div className="flex items-start gap-2.5 mb-6 p-4 bg-brand-green/5 dark:bg-brand-gold/5 border border-brand-green/20 dark:border-brand-gold/20 rounded-2xl">
                                        <CalendarClock className="w-4 h-4 text-brand-green dark:text-brand-gold flex-shrink-0 mt-0.5" />
                                        <p className="text-xs text-gray-700 dark:text-gray-300">
                                            <span className="font-semibold text-brand-green dark:text-brand-gold">
                                                Scheduled
                                            </span>{" "}
                                            for {new Date(`${schedule.date}T${schedule.time}`).toLocaleString()}
                                            {schedule.recurrence.frequency !== "none" &&
                                                `, repeating ${schedule.recurrence.frequency}`}
                                            . Funds will be reserved from your balance now.
                                        </p>
                                    </div>
                                )}

                                <PinEntry
                                    pin={pin}
                                    setPin={setPin}
                                    showPin={showPin}
                                    setShowPin={setShowPin}
                                    error={error}
                                />

                                <button
                                    disabled={loading || pin.length < 4}
                                    onClick={handleConfirm}
                                    className="w-full bg-brand-green dark:bg-brand-gold text-white dark:text-darkBg-main font-bold py-4 rounded-2xl shadow-lg hover:opacity-90 transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:grayscale"
                                >
                                    {loading ? (
                                        <Loader2 className="animate-spin" size={20} />
                                    ) : schedule.enabled && !requestId ? (
                                        "Confirm Schedule"
                                    ) : (
                                        "Confirm Transfer"
                                    )}
                                </button>

                                <button
                                    onClick={() => { setStep(1); setPin(""); setError(""); }}
                                    className="w-full mt-4 text-sm font-semibold text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 transition-colors"
                                >
                                    Go Back
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            </main>

            <PinSetupModal
                open={showPinSetup}
                onOpenChange={setShowPinSetup}
                onSuccess={() => setHasPinSet(true)}
            />
        </div>
    );
};

export default function AmountPage() {
    return <Suspense><AmountPageInner /></Suspense>;
}
