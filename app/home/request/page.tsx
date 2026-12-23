"use client";

import { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import axios from "axios";
import { Check, CheckCircle2, ChevronLeft, Loader2, QrCode, ReceiptText, Search, X } from "lucide-react";
import Navigation from "@/components/Navigation";
import { Header } from "@/components/Header";
import { BackButton } from "@/components/shared/BackButton";
import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { UserAvatar } from "@/components/UserAvatar";
import { useSidebar } from "@/context/SidebarContext";
import { useAuthToken } from "@/hooks/use-auth-token";
import { useGetContactsEnhancedQuery } from "@/states/contactSlice";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import RequestQRModal from "@/components/payments/RequestQRModal";
import { createPaymentRequestBatch } from "@/helpers/api";
import { REQUEST_TTL_DAYS } from "@/components/requests/requestHelpers";
import { useAccent } from "@/hooks/use-accent";

interface Person {
  id: string;
  name: string;
  avatar: string;
}

type Step = "compose" | "review" | "sent";

const QUICK_REASONS = ["School fees", "Transport", "Food", "Rent", "Medical", "Airtime"];

const buttonBase =
  "inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-green dark:focus-visible:ring-brand-gold";
const primary = `${buttonBase} bg-[#0A7A16] text-white hover:bg-[#086512] dark:bg-brand-gold dark:text-[#00313A] dark:hover:bg-brand-goldHover`;
const secondary = `${buttonBase} border border-gray-300 bg-white text-gray-900 hover:bg-gray-50 dark:border-darkBorder-medium dark:bg-darkBg-card dark:text-white dark:hover:bg-white/5`;
const fieldLabel = "block text-[13px] font-semibold text-gray-700 dark:text-gray-300 mb-1.5";
const inputClass =
  "w-full h-11 rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-900 placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-brand-green dark:border-darkBorder-medium dark:bg-darkBg-main dark:text-white dark:focus:ring-brand-gold";

const rwf = (n: number) => `RWF ${n.toLocaleString("en-US")}`;

const closesOn = () =>
  new Date(Date.now() + REQUEST_TTL_DAYS * 86_400_000).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

/**
 * Ask someone who supports you for money: a child asking a parent, someone asking a sponsor.
 * One person per ask. Cost-sharing between several people belongs to Split payments.
 */
function AskForMoneyPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { isExpanded } = useSidebar();
  const { getToken } = useAuthToken();
  const token = getToken();
  const accent = useAccent();

  // "Request again" links pre-fill the person, amount, reason and amount setting.
  const prefilled = useMemo<Person | null>(() => {
    const id = searchParams.get("recipientId");
    if (!id) return null;
    return { id, name: searchParams.get("recipientName") || "Selected person", avatar: searchParams.get("recipientAvatar") || "" };
  }, [searchParams]);

  const [person, setPerson] = useState<Person | null>(prefilled);
  const [reason, setReason] = useState(() => searchParams.get("note") || "");
  const [amount, setAmount] = useState(() => (searchParams.get("amount") || "").replace(/\D/g, ""));
  // A supporter usually decides how much they can give, so this starts on.
  const [letThemChoose, setLetThemChoose] = useState(() => searchParams.get("allowEdit") !== "0");
  const [search, setSearch] = useState("");
  const [step, setStep] = useState<Step>("compose");
  const [sending, setSending] = useState(false);
  const [sentRequestId, setSentRequestId] = useState<string | null>(null);
  const [showQR, setShowQR] = useState(false);

  const { data: contactsData, isLoading: loadingContacts } = useGetContactsEnhancedQuery(
    { token: token || "", status: "active" },
    { skip: !token },
  );
  const contacts = useMemo<Person[]>(
    () =>
      contactsData?.contacts?.map((c) => ({
        id: c.otherUser.id,
        name: `${c.otherUser.firstName} ${c.otherUser.lastName}`.trim(),
        avatar: c.otherUser.profile?.profileImage || "",
      })) || [],
    [contactsData],
  );
  const matches = contacts.filter((c) => c.name.toLowerCase().includes(search.trim().toLowerCase()));

  const amountValue = Number(amount) || 0;
  const ready = !!person && amountValue > 0;

  const send = async () => {
    if (!person || amountValue <= 0) return;
    setSending(true);
    try {
      const result = await createPaymentRequestBatch({
        recipients: [{ recipientId: person.id, amount: amountValue }],
        note: reason.trim(),
        allowEditAmount: letThemChoose,
        currency: "RWF",
      });
      setSentRequestId(result?.data?.requests?.[0]?.id ?? null);
      setStep("sent");
    } catch (error) {
      const message = axios.isAxiosError(error) ? (error.response?.data as { message?: string } | undefined)?.message : undefined;
      toast({ title: "Couldn’t send your ask", description: message || "Please try again.", variant: "destructive" });
    } finally {
      setSending(false);
    }
  };

  const startOver = () => {
    setPerson(null);
    setReason("");
    setAmount("");
    setLetThemChoose(true);
    setSentRequestId(null);
    setStep("compose");
  };

  const firstName = person?.name.split(" ")[0] || "them";

  /** Who / how much / closes on: shared by the desktop panel and the mobile review step. */
  const summary = person && (
    <>
      <div className="flex items-center gap-3">
        <UserAvatar profileImage={person.avatar} firstName={person.name.split(" ")[0]} lastName={person.name.split(" ")[1] || ""} disableClick className="h-10 w-10 shrink-0" />
        <div className="min-w-0">
          <div className="text-xs text-gray-500 dark:text-gray-400">You’re asking</div>
          <div className="truncate font-semibold text-gray-900 dark:text-white">{person.name}</div>
        </div>
      </div>
      <div>
        <div className="text-[28px] leading-tight font-bold text-gray-900 dark:text-white">{amountValue > 0 ? rwf(amountValue) : "RWF —"}</div>
        {reason.trim() && <div className="text-sm text-gray-600 dark:text-gray-300">for “{reason.trim()}”</div>}
      </div>
      <ul className="space-y-1.5 text-[13px] text-gray-600 dark:text-gray-400">
        <li>{letThemChoose ? `${firstName} can send a different amount` : `${firstName} sends exactly this amount`}</li>
        <li>They’ll get a notification, and it appears in your chat with {firstName}</li>
        <li>Closes on {closesOn()} if there’s no answer</li>
      </ul>
    </>
  );

  return (
    <div className={`flex min-h-screen bg-gray-50 ${accent.darkBgPage}`}>
      <Navigation />
      <main className={cn("flex-1 min-w-0 transition-all duration-300 pb-28 lg:pb-8", isExpanded ? "lg:ml-64" : "lg:ml-20")}>
        <div className="px-4 lg:px-6 pt-3 lg:pt-5">
          <Header />
        </div>

        <div className="px-4 lg:px-6 pt-3">
          <div className="mx-auto max-w-4xl">
            {step === "sent" && person ? (
              /* ── Sent ─────────────────────────────────────────── */
              <div className="mx-auto flex max-w-md flex-col items-center gap-3 pt-8 text-center">
                <span className="flex h-16 w-16 items-center justify-center rounded-full bg-green-100 text-green-700 dark:bg-green-500/15 dark:text-green-400">
                  <CheckCircle2 className="h-8 w-8" />
                </span>
                <h1 className="text-[22px] font-bold text-gray-900 dark:text-white">Ask sent</h1>
                <p className="text-[15px] text-gray-700 dark:text-gray-300">
                  You asked <b>{person.name}</b> for <b>{rwf(amountValue)}</b>
                  {reason.trim() && <> for “{reason.trim()}”</>}.
                </p>
                <p className="text-[13px] text-gray-500 dark:text-gray-400">
                  We’ll let you know when {firstName} answers. Unanswered asks close on {closesOn()}.
                </p>
                <div className="mt-4 flex w-full flex-col gap-2">
                  <Link href="/home/requests?tab=requested" className={cn(primary, "h-12")}>View your asks</Link>
                  <div className="flex gap-2">
                    {sentRequestId && (
                      <button type="button" className={cn(secondary, "h-12 flex-1")} onClick={() => setShowQR(true)}>
                        <QrCode className="h-4 w-4" /> Share QR
                      </button>
                    )}
                    <button type="button" className={cn(secondary, "h-12 flex-1")} onClick={startOver}>Ask someone else</button>
                  </div>
                  <button type="button" className="h-11 text-sm font-medium text-[#0A7A16] hover:underline dark:text-brand-gold" onClick={() => router.push("/home")}>
                    Done
                  </button>
                </div>
              </div>
            ) : step === "review" && person ? (
              /* ── Review (phones) ──────────────────────────────── */
              <div className="mx-auto max-w-md space-y-4">
                <div className="flex items-center gap-2">
                  <button type="button" aria-label="Back to edit" onClick={() => setStep("compose")} className={cn(secondary, "h-10 w-10 rounded-lg")}>
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <h1 className="text-lg font-bold text-gray-900 dark:text-white">Check your ask</h1>
                </div>
                <Card className="space-y-4 border border-gray-200 bg-white p-4 dark:border-darkBorder-light dark:bg-darkBg-card">{summary}</Card>
                <div className="fixed inset-x-0 bottom-0 z-40 space-y-2 border-t border-gray-200 bg-white p-4 dark:border-darkBorder-light dark:bg-darkBg-card lg:static lg:border-0 lg:bg-transparent lg:p-0">
                  <button type="button" className={cn(primary, "h-12 w-full")} disabled={sending} onClick={send}>
                    {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : `Send ask to ${firstName}`}
                  </button>
                  <button type="button" className="h-10 w-full text-sm font-medium text-gray-700 dark:text-gray-300" onClick={() => setStep("compose")}>Edit</button>
                </div>
              </div>
            ) : (
              /* ── Compose ──────────────────────────────────────── */
              <>
                <div className="mb-3 flex items-center gap-2">
                  <BackButton label="" className="px-2" />
                  <h1 className="text-xl lg:text-2xl font-bold text-gray-900 dark:text-white">Ask for money</h1>
                </div>

                <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
                  <Card className="flex-1 min-w-0 space-y-5 border border-gray-200 bg-white p-4 sm:p-5 dark:border-darkBorder-light dark:bg-darkBg-card">
                    {/* Who */}
                    <div>
                      <span className={fieldLabel}>Who are you asking?</span>
                      {person ? (
                        <div className="flex items-center gap-3 rounded-lg border border-gray-200 p-2.5 dark:border-darkBorder-light">
                          <UserAvatar profileImage={person.avatar} firstName={person.name.split(" ")[0]} lastName={person.name.split(" ")[1] || ""} disableClick className="h-9 w-9 shrink-0" />
                          <span className="flex-1 truncate text-sm font-medium text-gray-900 dark:text-white">{person.name}</span>
                          <button type="button" onClick={() => setPerson(null)} aria-label={`Choose someone other than ${person.name}`} className="rounded-md p-2 text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-white/10">
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                      ) : (
                        <>
                          <label className="relative flex items-center">
                            <span className="sr-only">Search your contacts</span>
                            <Search className="pointer-events-none absolute left-3 h-4 w-4 text-gray-500" />
                            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search your contacts" className={cn(inputClass, "pl-9")} />
                          </label>
                          <div className="mt-1.5 max-h-64 overflow-y-auto rounded-lg border border-gray-100 p-1 dark:border-darkBorder-light">
                            {loadingContacts ? (
                              <div className="flex justify-center py-4"><Loader2 className="h-5 w-5 animate-spin text-gray-400" /></div>
                            ) : matches.length === 0 ? (
                              <p className="py-4 text-center text-xs text-gray-500">{contacts.length === 0 ? "You have no contacts yet." : "No contacts match."}</p>
                            ) : (
                              matches.map((c) => (
                                <button
                                  key={c.id}
                                  type="button"
                                  onClick={() => { setPerson(c); setSearch(""); }}
                                  className="flex w-full items-center gap-3 rounded-md px-2.5 py-2 text-left hover:bg-gray-50 dark:hover:bg-white/5"
                                >
                                  <UserAvatar profileImage={c.avatar} firstName={c.name.split(" ")[0]} lastName={c.name.split(" ")[1] || ""} disableClick className="h-8 w-8 shrink-0" />
                                  <span className="text-sm font-medium text-gray-800 dark:text-gray-200">{c.name}</span>
                                </button>
                              ))
                            )}
                          </div>
                        </>
                      )}
                    </div>

                    {/* What for */}
                    <div>
                      <label htmlFor="ask-reason" className={fieldLabel}>What’s it for?</label>
                      <input
                        id="ask-reason"
                        value={reason}
                        maxLength={140}
                        onChange={(e) => setReason(e.target.value)}
                        placeholder="e.g. School trip on Friday"
                        className={inputClass}
                      />
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {QUICK_REASONS.map((r) => (
                          <button
                            key={r}
                            type="button"
                            onClick={() => setReason(r)}
                            aria-pressed={reason === r}
                            className={cn(
                              "h-8 rounded-full border px-3 text-xs transition-colors",
                              reason === r
                                ? "border-brand-green bg-green-50 font-medium text-[#065F10] dark:border-brand-gold dark:bg-brand-gold/10 dark:text-brand-gold"
                                : "border-gray-300 bg-white text-gray-700 hover:bg-gray-50 dark:border-darkBorder-medium dark:bg-darkBg-card dark:text-gray-300",
                            )}
                          >
                            {reason === r && <Check className="mr-1 inline h-3 w-3" />}
                            {r}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* How much */}
                    <div>
                      <label htmlFor="ask-amount" className={fieldLabel}>How much?</label>
                      <div className="relative flex items-center">
                        <span className="pointer-events-none absolute left-4 text-sm font-bold text-gray-500 dark:text-gray-400">RWF</span>
                        <input
                          id="ask-amount"
                          type="text"
                          inputMode="numeric"
                          placeholder="0"
                          value={amount ? Number(amount).toLocaleString("en-US") : ""}
                          onChange={(e) => setAmount(e.target.value.replace(/\D/g, "").replace(/^0+/, "").slice(0, 12))}
                          className={cn(inputClass, "h-14 pl-14 text-2xl font-bold")}
                        />
                      </div>
                    </div>

                    <label className="flex cursor-pointer items-start gap-3 border-t border-gray-100 pt-4 dark:border-darkBorder-light">
                      <Switch checked={letThemChoose} onCheckedChange={setLetThemChoose} className="mt-0.5 data-[state=checked]:bg-[#0A7A16] dark:data-[state=checked]:bg-brand-gold" />
                      <span>
                        <span className="block text-sm font-medium text-gray-900 dark:text-white">Let them send a different amount</span>
                        <span className="text-xs text-gray-500 dark:text-gray-400">
                          {letThemChoose ? "They can send more or less than you asked." : "They can only send exactly this amount."}
                        </span>
                      </span>
                    </label>

                    <div className="flex items-center gap-2 rounded-lg border border-gray-100 bg-gray-50 px-3 py-2.5 text-[13px] dark:border-darkBorder-light dark:bg-white/[0.03]">
                      <ReceiptText className="h-4 w-4 shrink-0 text-gray-500" />
                      <span className="flex-1 text-gray-700 dark:text-gray-300">Sharing a cost with several people?</span>
                      <Link href="/home/bills" className="font-semibold text-[#0A7A16] hover:underline dark:text-brand-gold">Use Split payments</Link>
                    </div>
                  </Card>

                  {/* Desktop: live summary and send */}
                  <Card className="hidden lg:flex w-[340px] shrink-0 flex-col gap-4 border border-gray-200 bg-white p-5 dark:border-darkBorder-light dark:bg-darkBg-card lg:sticky lg:top-4">
                    {person ? summary : <p className="text-sm text-gray-500 dark:text-gray-400">Choose who you’re asking to see a summary here.</p>}
                    <button type="button" className={cn(primary, "h-11")} disabled={!ready || sending} onClick={send}>
                      {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : `Send ask${person ? ` to ${firstName}` : ""}`}
                    </button>
                  </Card>
                </div>

                {/* Phones: continue to the review step */}
                <div className="fixed inset-x-0 bottom-0 z-40 border-t border-gray-200 bg-white p-4 dark:border-darkBorder-light dark:bg-darkBg-card lg:hidden">
                  <button type="button" className={cn(primary, "h-12 w-full")} disabled={!ready} onClick={() => setStep("review")}>
                    Review
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </main>

      {sentRequestId && <RequestQRModal isOpen={showQR} onClose={() => setShowQR(false)} requestId={sentRequestId} />}
    </div>
  );
}

export default function AskForMoneyPage() {
  return (
    <Suspense>
      <AskForMoneyPageInner />
    </Suspense>
  );
}
