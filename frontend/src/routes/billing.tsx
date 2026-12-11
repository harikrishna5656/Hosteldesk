import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import {
  CreditCard,
  Check,
  Sparkles,
  FileText,
  Download,
  Loader2,
  Tag,
  AlertCircle,
  CheckCircle2,
  Building2,
  BedDouble,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { SectionHeader } from "@/components/ui-kit/SectionHeader";
import { RoutePendingSkeleton } from "@/components/ui-kit/PageSkeletons";
import { usePlan, type PlanDefinition } from "@/hooks/usePlan";
import { useAuth } from "@/lib/auth";
import { useHostel } from "@/lib/hostelContext";
import { API_URL } from "@/lib/apiConfig";
import { formatINR } from "@/lib/mockData";

export const Route = createFileRoute("/billing")({
  head: () => ({
    meta: [
      { title: "Billing & Plans — HostelDesk" },
      { name: "description", content: "Manage your HostelDesk subscription plan, usage limits, GST invoices, and Razorpay billing." },
    ],
  }),
  pendingComponent: RoutePendingSkeleton,
  component: BillingPage,
});

interface BillingInvoice {
  id: string;
  amount: number;
  gstAmount: number;
  total: number;
  status: string;
  gatewayOrderId?: string;
  gatewayPaymentId?: string;
  periodStart?: string;
  periodEnd?: string;
  paidAt?: string;
  createdAt: string;
}

const FEATURE_LABELS: Record<string, string> = {
  core: "Core rooms & resident management",
  basic_ledger: "Rent, advance & expense ledger",
  csv_export: "CSV data exports",
  email_reminders: "Automated Gmail rent reminders (up to 1,000/day free)",
  compliance_fields: "FSSAI, Hostel Reg, GST & Fire NOC tracking",
  refund_calc: "Advance refund & deduction calculator",
  multi_branch_dashboard: "Multi-branch portfolio analytics",
  priority_support: "Priority WhatsApp & email support",
};

function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof window === "undefined") return resolve(false);
    if ((window as any).Razorpay) return resolve(true);
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

function UsageBar({
  label,
  used,
  limit,
  icon: Icon,
}: {
  label: string;
  used: number;
  limit: number;
  icon: typeof BedDouble;
}) {
  const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  const over = used >= limit;

  return (
    <div className="rounded-xl border border-border bg-muted/25 p-3.5 space-y-2">
      <div className="flex items-center justify-between text-xs">
        <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
          <Icon size={14} className="text-muted-foreground" /> {label}
        </span>
        <span className={`font-bold ${over ? "text-amber-600" : "text-foreground"}`}>
          {used} / {limit}
        </span>
      </div>
      <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-300 ${
            over ? "bg-amber-500" : "bg-[#0B0B0B] dark:bg-[#EEFF2E]"
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

const FALLBACK_PLANS: PlanDefinition[] = [
  {
    id: "free",
    code: "free",
    name: "Free",
    priceMonthly: 0,
    priceAnnual: 0,
    maxBeds: 10,
    maxHostels: 1,
    maxStaff: 0,
    features: ["core", "basic_ledger", "csv_export", "email_reminders"],
  },
  {
    id: "starter",
    code: "starter",
    name: "Starter",
    priceMonthly: 299,
    priceAnnual: 2990,
    maxBeds: 30,
    maxHostels: 1,
    maxStaff: 1,
    features: ["core", "basic_ledger", "csv_export", "email_reminders", "compliance_fields", "refund_calc"],
  },
  {
    id: "growth",
    code: "growth",
    name: "Growth",
    priceMonthly: 599,
    priceAnnual: 5990,
    maxBeds: 75,
    maxHostels: 2,
    maxStaff: 3,
    features: ["core", "basic_ledger", "csv_export", "email_reminders", "compliance_fields", "refund_calc"],
  },
  {
    id: "pro",
    code: "pro",
    name: "Pro",
    priceMonthly: 999,
    priceAnnual: 9990,
    maxBeds: 150,
    maxHostels: 5,
    maxStaff: 10,
    features: ["core", "basic_ledger", "csv_export", "email_reminders", "compliance_fields", "refund_calc", "multi_branch_dashboard", "priority_support"],
  },
];

function BillingPage() {
  const { user } = useAuth();
  const { hostels, allRooms } = useHostel();
  const { subscription, plans, gstPercent, extraPropertyAddon, isLoading, planError, refreshSubscription } = usePlan();
  const displayPlans = plans.length > 0 ? plans : FALLBACK_PLANS;
  const fallbackBedsUsed = allRooms.reduce((sum, r) => sum + (Number(r.capacity) || 0), 0);

  const [cycle, setCycle] = useState<"monthly" | "annual">("monthly");
  const [couponCode, setCouponCode] = useState("");
  const [extraProperties, setExtraProperties] = useState(0);
  const [invoices, setInvoices] = useState<BillingInvoice[]>([]);
  const [busyPlan, setBusyPlan] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const authHeaders = useCallback((): Record<string, string> => {
    const h: Record<string, string> = { "Content-Type": "application/json" };
    if (user?.token) h.Authorization = `Bearer ${user.token}`;
    return h;
  }, [user?.token]);

  const loadInvoices = useCallback(async () => {
    if (!API_URL || !user?.token) return;
    try {
      const res = await fetch(`${API_URL}/api/subscription/invoices`, { headers: authHeaders() });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) setInvoices(data);
      }
    } catch {}
  }, [authHeaders, user?.token]);

  useEffect(() => {
    void loadInvoices();
  }, [loadInvoices]);

  const handleCheckout = async (planCode: string) => {
    if (planCode === "free") {
      try {
        setBusyPlan("free");
        const res = await fetch(`${API_URL}/api/subscription/change-plan`, {
          method: "POST",
          headers: authHeaders(),
          body: JSON.stringify({ planCode: "free" }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          toast.error("Cannot switch to Free", { description: data.error });
          return;
        }
        toast.success("Downgrade scheduled", { description: data.message });
        await refreshSubscription();
      } finally {
        setBusyPlan(null);
      }
      return;
    }

    setBusyPlan(planCode);
    try {
      const res = await fetch(`${API_URL}/api/subscription/checkout`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          planCode,
          cycle,
          couponCode: couponCode.trim() || undefined,
          extraProperties: planCode === "pro" ? extraProperties : 0,
        }),
      });
      const checkout = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error("Checkout failed", { description: checkout.error || "Unable to start checkout" });
        return;
      }

      if (checkout.testMode && checkout.keyId === "rzp_test_hosteldesk_demo") {
        toast.info("Razorpay keys not configured yet — Test Mode preview active", {
          description: `Order ${checkout.orderId} created (${formatINR(checkout.pricing.total)} incl. ${gstPercent}% GST). Add RAZORPAY_KEY_ID & RAZORPAY_KEY_SECRET in backend/.env to launch live Razorpay checkout.`,
        });
        await loadInvoices();
        return;
      }

      const loaded = await loadRazorpayScript();
      if (!loaded || !(window as any).Razorpay) {
        toast.error("Failed to load Razorpay Checkout script");
        return;
      }

      const rzp = new (window as any).Razorpay({
        key: checkout.keyId,
        amount: checkout.amountPaise,
        currency: checkout.currency,
        name: "HostelDesk",
        description: `${checkout.planName} (${cycle}) incl. ${gstPercent}% GST`,
        order_id: checkout.orderId,
        prefill: { name: user?.name || "", email: user?.email || "" },
        theme: { color: "#0B0B0B" },
        handler: async (response: any) => {
          const vRes = await fetch(`${API_URL}/api/subscription/verify`, {
            method: "POST",
            headers: authHeaders(),
            body: JSON.stringify({
              orderId: response.razorpay_order_id,
              paymentId: response.razorpay_payment_id,
              signature: response.razorpay_signature,
              planCode,
              cycle,
              extraProperties: planCode === "pro" ? extraProperties : 0,
              couponCode: couponCode.trim() || undefined,
            }),
          });
          const vData = await vRes.json().catch(() => ({}));
          if (!vRes.ok) {
            toast.error("Payment verification failed", { description: vData.error });
            return;
          }
          toast.success(`${checkout.planName} plan activated!`);
          await Promise.all([refreshSubscription(), loadInvoices()]);
        },
      });
      rzp.open();
    } catch (err: any) {
      toast.error("Checkout error", { description: err?.message });
    } finally {
      setBusyPlan(null);
    }
  };

  const handleCancel = async () => {
    if (!window.confirm("Cancel renewal at the end of your current billing period? Your data remains safe.")) return;
    setCancelling(true);
    try {
      const res = await fetch(`${API_URL}/api/subscription/cancel`, {
        method: "POST",
        headers: authHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error("Unable to cancel", { description: data.error });
        return;
      }
      toast.success("Subscription cancellation scheduled for period end");
      await refreshSubscription();
    } finally {
      setCancelling(false);
    }
  };

  const handleDownloadPdf = async (invoiceId: string) => {
    try {
      const res = await fetch(`${API_URL}/api/subscription/invoices/${invoiceId}/pdf`, {
        headers: user?.token ? { Authorization: `Bearer ${user.token}` } : {},
      });
      if (!res.ok) {
        toast.error("Could not download invoice PDF");
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `HostelDesk-Invoice-${invoiceId.slice(0, 8)}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error("Failed to download PDF");
    }
  };

  if (isLoading && !subscription) {
    return <RoutePendingSkeleton />;
  }

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <SectionHeader
        title="Billing & Subscription"
        subtitle="Manage your plan limits, GST invoices, and add extra hostel capacity anytime."
      />

      {/* Billing API Warning Banner if connected backend doesn't serve /api/plans yet */}
      {planError && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-700 dark:text-amber-300">
          <div className="flex items-start gap-2.5">
            <AlertCircle size={16} className="shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Live Subscription API Offline or Not Deployed Yet</p>
              <p className="mt-0.5">
                {planError} Showing standard plan tiers and local property usage in preview mode until the updated backend is connected.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void refreshSubscription()}
            className="px-3 py-1.5 rounded-lg bg-card border border-border text-foreground font-semibold shrink-0 hover:bg-muted"
          >
            Retry Sync
          </button>
        </div>
      )}

      {/* Current Plan & Usage Summary */}
      <div className="rounded-2xl border border-border bg-card p-6 shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-[#0B0B0B] text-[#EEFF2E] flex items-center justify-center shrink-0">
              <CreditCard size={20} />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-lg font-bold text-foreground">
                  {subscription?.plan.name || "Free"} Plan
                </h3>
                <span className="text-[11px] font-bold uppercase px-2.5 py-0.5 rounded-full bg-[#EEFF2E] text-[#0B0B0B]">
                  {subscription?.status === "trialing"
                    ? `Trial • ${subscription.daysLeft}d left`
                    : subscription?.status || (planError ? "Preview" : "Active")}
                </span>
                {subscription?.cancelAtPeriodEnd && (
                  <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-600">
                    Cancels at period end
                  </span>
                )}
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                {!subscription
                  ? "Connecting to subscription server for live billing cycle…"
                  : subscription.plan.code === "free"
                  ? "Free forever up to 10 beds and 1 hostel branch."
                  : `Billing cycle: ${subscription.billingCycle} • Renews / ends on ${
                      subscription.currentPeriodEnd
                        ? new Date(subscription.currentPeriodEnd).toLocaleDateString("en-IN")
                        : "—"
                    }`}
              </p>
            </div>
          </div>

          {subscription && subscription.plan.code !== "free" && !subscription.cancelAtPeriodEnd && (
            <button
              type="button"
              onClick={handleCancel}
              disabled={cancelling}
              className="px-4 py-2 rounded-xl border border-border text-xs font-semibold text-foreground hover:bg-muted transition disabled:opacity-50"
            >
              {cancelling ? "Cancelling…" : "Cancel at Period End"}
            </button>
          )}
        </div>

        <div className="grid sm:grid-cols-3 gap-3.5">
          <UsageBar
            label="Beds Capacity"
            used={subscription?.usage.beds ?? fallbackBedsUsed}
            limit={subscription?.limits.beds ?? 10}
            icon={BedDouble}
          />
          <UsageBar
            label="Hostel Branches"
            used={subscription?.usage.hostels ?? hostels.length}
            limit={subscription?.limits.hostels ?? 1}
            icon={Building2}
          />
          <UsageBar
            label="Staff Accounts"
            used={subscription?.usage.staff ?? 0}
            limit={subscription?.limits.staff ?? 0}
            icon={Users}
          />
        </div>
      </div>

      {/* Billing Cycle Toggle & Coupon Controls */}
      <div className="rounded-2xl border border-border bg-card p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="inline-flex items-center p-1 rounded-xl bg-muted border border-border self-start">
          <button
            type="button"
            onClick={() => setCycle("monthly")}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition ${
              cycle === "monthly" ? "bg-[#0B0B0B] text-[#EEFF2E]" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Monthly
          </button>
          <button
            type="button"
            onClick={() => setCycle("annual")}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition inline-flex items-center gap-1.5 ${
              cycle === "annual" ? "bg-[#0B0B0B] text-[#EEFF2E]" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Annual
            <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-[10px]">
              2 months free
            </span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <Tag size={14} className="text-muted-foreground" />
            <input
              type="text"
              value={couponCode}
              onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
              placeholder="Coupon (e.g. LAUNCH199)"
              className="px-3 py-1.5 rounded-lg border border-border bg-background text-xs font-mono uppercase w-44"
            />
            <button
              type="button"
              onClick={() => setCouponCode("LAUNCH199")}
              className="px-2.5 py-1.5 rounded-lg bg-[#EEFF2E]/20 text-foreground text-[11px] font-semibold hover:bg-[#EEFF2E]/35"
            >
              Use LAUNCH199
            </button>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className="text-muted-foreground">Extra properties (+150 beds ea):</span>
            <input
              type="number"
              min={0}
              max={10}
              value={extraProperties}
              onChange={(e) => setExtraProperties(Math.max(0, Number(e.target.value) || 0))}
              className="w-16 px-2.5 py-1.5 rounded-lg border border-border bg-background text-xs font-semibold text-center"
            />
          </div>
        </div>
      </div>

      {/* Plan Comparison Cards */}
      <div className="grid md:grid-cols-2 xl:grid-cols-4 gap-4">
        {displayPlans.map((p) => {
          const isCurrent = subscription?.plan.code === p.code && subscription?.status !== "trialing";
          const price = cycle === "annual" ? p.priceAnnual : p.priceMonthly;
          const isLaunchStarter = p.code === "starter" && cycle === "monthly" && couponCode === "LAUNCH199";
          const displayPrice = isLaunchStarter ? 199 : price;
          const gstNote = displayPrice > 0 ? `+ ${gstPercent}% GST` : "No card required";

          return (
            <div
              key={p.code}
              className={`rounded-2xl border p-5 flex flex-col justify-between bg-card transition-all ${
                p.code === "growth" ? "border-[#0B0B0B] dark:border-[#EEFF2E] shadow-md" : "border-border"
              }`}
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h4 className="text-base font-bold text-foreground">{p.name}</h4>
                  {p.code === "growth" && (
                    <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-[#EEFF2E] text-[#0B0B0B]">
                      Popular
                    </span>
                  )}
                </div>

                <div>
                  <div className="flex items-baseline gap-1">
                    <span className="text-2xl font-bold font-display text-foreground">
                      {formatINR(displayPrice)}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      /{cycle === "annual" ? "year" : "mo"}
                    </span>
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    {isLaunchStarter && <span className="line-through mr-1">{formatINR(price)}</span>}
                    {gstNote}
                  </p>
                </div>

                <div className="rounded-xl bg-muted/40 border border-border p-3 text-xs space-y-1">
                  <p className="font-semibold text-foreground">Up to {p.maxBeds} Beds</p>
                  <p className="text-muted-foreground">
                    {p.maxHostels} Hostel Branch{p.maxHostels > 1 ? "es" : ""} • {p.maxStaff} Staff
                  </p>
                </div>

                <ul className="space-y-2">
                  {p.features.map((f) => (
                    <li key={f} className="flex items-start gap-2 text-xs text-foreground/90">
                      <Check size={14} className="text-emerald-600 shrink-0 mt-0.5" />
                      <span>{FEATURE_LABELS[f] || f}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                disabled={isCurrent || busyPlan === p.code}
                onClick={() => void handleCheckout(p.code)}
                className={`mt-6 w-full py-2.5 rounded-xl text-xs font-semibold transition inline-flex items-center justify-center gap-1.5 ${
                  isCurrent
                    ? "bg-muted text-muted-foreground cursor-default"
                    : "bg-[#EEFF2E] text-[#0B0B0B] hover:brightness-95 shadow-sm"
                }`}
              >
                {busyPlan === p.code ? (
                  <>
                    <Loader2 size={14} className="animate-spin" /> Processing…
                  </>
                ) : isCurrent ? (
                  "Current Plan"
                ) : p.code === "free" ? (
                  "Switch to Free"
                ) : (
                  <>
                    <Sparkles size={13} /> Choose {p.name}
                  </>
                )}
              </button>
            </div>
          );
        })}
      </div>

      {/* Extra Property Add-on Banner */}
      <div className="rounded-2xl border border-border bg-muted/30 p-4 text-xs text-muted-foreground flex flex-wrap items-center justify-between gap-2">
        <span>
          Need more than 150 beds? Add extra properties on Pro for{" "}
          <strong className="text-foreground">
            {formatINR(cycle === "annual" ? extraPropertyAddon.priceAnnual : extraPropertyAddon.priceMonthly)}/
            {cycle === "annual" ? "year" : "month"}
          </strong>{" "}
          ({extraPropertyAddon.bedsPerAddon} beds &amp; +1 branch each, + {gstPercent}% GST).
        </span>
      </div>

      {/* Invoices History */}
      <div className="rounded-2xl border border-border bg-card overflow-hidden">
        <div className="px-5 py-4 border-b border-border flex items-center gap-2">
          <FileText size={16} className="text-foreground" />
          <h3 className="text-sm font-bold text-foreground">GST Invoices &amp; Billing History</h3>
        </div>

        {invoices.length === 0 ? (
          <div className="p-8 text-center text-xs text-muted-foreground">
            No subscription invoices generated yet.
          </div>
        ) : (
          <div className="divide-y divide-border">
            {invoices.map((inv) => (
              <div key={inv.id} className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="space-y-0.5">
                  <p className="font-semibold text-foreground flex items-center gap-2">
                    <span>{formatINR(inv.total)}</span>
                    <span className="text-muted-foreground font-normal">
                      (Base {formatINR(inv.amount)} + GST {formatINR(inv.gstAmount)})
                    </span>
                    {inv.status === "paid" ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 font-semibold">
                        <CheckCircle2 size={11} /> Paid
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-600 font-semibold">
                        <AlertCircle size={11} /> {inv.status}
                      </span>
                    )}
                  </p>
                  <p className="text-muted-foreground">
                    {new Date(inv.paidAt || inv.createdAt).toLocaleDateString("en-IN", {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                    })}
                    {inv.gatewayOrderId ? ` • Order ${inv.gatewayOrderId}` : ""}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => void handleDownloadPdf(inv.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border hover:bg-muted font-semibold text-foreground"
                >
                  <Download size={13} /> PDF
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
