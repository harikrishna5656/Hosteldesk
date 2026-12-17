import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { Check, ArrowRight, HelpCircle } from "lucide-react";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { usePlan } from "@/hooks/usePlan";
import { useAuth } from "@/lib/auth";
import { formatINR } from "@/lib/mockData";
import { buildSeoHead, SITE_URL } from "@/lib/seo";

const FAQS = [
  {
    q: "Are there any per-bed or per-tenant charges?",
    a: "Never. Every plan is flat monthly or annual pricing up to your bed tier—check in and check out as many residents as you need.",
  },
  {
    q: "What happens after the 14-day Starter trial ends?",
    a: "If you do not upgrade, your account safely moves to the Free tier (up to 10 beds and 1 hostel). Zero resident, room, or payment data is ever deleted.",
  },
  {
    q: "How does the LAUNCH199 offer work?",
    a: "Apply coupon code LAUNCH199 on the Starter monthly plan to get your first 3 months at Rs 199/month (+ 18% GST).",
  },
  {
    q: "Can I add more than 150 beds or 5 hostel branches?",
    a: "Yes. On Pro you can add extra properties at Rs 1,499/month (or Rs 14,990/year) for +150 beds and +1 branch each.",
  },
];

export const Route = createFileRoute("/pricing")({
  head: () =>
    buildSeoHead({
      title: "Hostel & PG Management Pricing — HostelDesk",
      description:
        "Flat PG & hostel management software pricing from ₹0/mo. Manage beds, residents, rent cycles, GST billing & reminders with zero per-bed fees.",
      path: "/pricing",
      jsonLd: [
        {
          "@type": "Organization",
          name: "HostelDesk",
          url: SITE_URL,
          logo: `${SITE_URL}/logo-icon.png`,
        },
        {
          "@type": "WebSite",
          name: "HostelDesk",
          url: SITE_URL,
        },
        {
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "HostelDesk", item: SITE_URL },
            { "@type": "ListItem", position: 2, name: "Pricing", item: `${SITE_URL}/pricing` },
          ],
        },
        {
          "@type": "SoftwareApplication",
          name: "HostelDesk",
          applicationCategory: "BusinessApplication",
          operatingSystem: "Web",
          url: `${SITE_URL}/pricing`,
          offers: {
            "@type": "AggregateOffer",
            priceCurrency: "INR",
            lowPrice: "0",
            highPrice: "999",
            offerCount: "4",
          },
        },
        {
          "@type": "FAQPage",
          mainEntity: FAQS.map((f) => ({
            "@type": "Question",
            name: f.q,
            acceptedAnswer: { "@type": "Answer", text: f.a },
          })),
        },
      ],
    }),
  component: PricingPage,
});

function PricingPage() {
  const { plans, gstPercent } = usePlan();
  const { isAuthenticated } = useAuth();
  const [cycle, setCycle] = useState<"monthly" | "annual">("monthly");

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border bg-card/80 backdrop-blur sticky top-0 z-20">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link to="/">
            <BrandLogo size="sm" textColor="adaptive" subtitle="PG Manager" />
          </Link>
          <div className="flex items-center gap-2.5">
            {isAuthenticated ? (
              <Link
                to="/billing"
                className="px-4 py-2 rounded-xl bg-[#EEFF2E] text-[#0B0B0B] text-xs font-semibold hover:brightness-95"
              >
                Open Billing
              </Link>
            ) : (
              <>
                <Link to="/login" className="px-3.5 py-2 rounded-xl text-xs font-semibold hover:bg-muted">
                  Sign in
                </Link>
                <Link
                  to="/signup"
                  className="px-4 py-2 rounded-xl bg-[#EEFF2E] text-[#0B0B0B] text-xs font-semibold hover:brightness-95"
                >
                  Start 14-day Trial
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-12 space-y-12">
        <div className="text-center max-w-2xl mx-auto space-y-3">
          <span className="inline-block px-3 py-1 rounded-full bg-[#EEFF2E] text-[#0B0B0B] text-xs font-bold">
            Launch Offer: Starter at ₹199/mo with LAUNCH199
          </span>
          <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-tight">
            Simple, Transparent Hostel Pricing
          </h1>
          <p className="text-sm sm:text-base text-muted-foreground">
            Flat pricing. No per-bed charges. No hidden fees. Starts at Rs 299/month.
          </p>

          <div className="pt-2 inline-flex items-center p-1 rounded-xl bg-muted border border-border">
            <button
              type="button"
              onClick={() => setCycle("monthly")}
              className={`px-4 py-2 rounded-lg text-xs font-semibold transition ${
                cycle === "monthly" ? "bg-[#0B0B0B] text-[#EEFF2E]" : "text-muted-foreground"
              }`}
            >
              Monthly
            </button>
            <button
              type="button"
              onClick={() => setCycle("annual")}
              className={`px-4 py-2 rounded-lg text-xs font-semibold transition inline-flex items-center gap-1.5 ${
                cycle === "annual" ? "bg-[#0B0B0B] text-[#EEFF2E]" : "text-muted-foreground"
              }`}
            >
              Annual <span className="text-[10px] text-emerald-600 dark:text-emerald-400">2 months free</span>
            </button>
          </div>
        </div>

        <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-5">
          {plans.map((p) => {
            const price = cycle === "annual" ? p.priceAnnual : p.priceMonthly;
            return (
              <div
                key={p.code}
                className={`rounded-2xl border p-6 flex flex-col justify-between bg-card ${
                  p.code === "growth" ? "border-[#0B0B0B] dark:border-[#EEFF2E] shadow-lg" : "border-border"
                }`}
              >
                <div className="space-y-4">
                  <h2 className="text-lg font-bold">{p.name}</h2>
                  <div>
                    <span className="text-3xl font-bold font-display">{formatINR(price)}</span>
                    <span className="text-xs text-muted-foreground">/{cycle === "annual" ? "yr" : "mo"}</span>
                    <p className="text-[11px] text-muted-foreground mt-1">
                      {price > 0 ? `+ ${gstPercent}% GST` : "Free forever"}
                    </p>
                  </div>
                  <p className="text-xs font-semibold text-foreground">
                    Up to {p.maxBeds} beds • {p.maxHostels} branch{p.maxHostels > 1 ? "es" : ""}
                  </p>
                  <ul className="space-y-2 text-xs text-muted-foreground">
                    {p.features.map((f) => (
                      <li key={f} className="flex items-start gap-2">
                        <Check size={14} className="text-emerald-600 shrink-0 mt-0.5" />
                        <span className="capitalize">{f.replace(/_/g, " ")}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <Link
                  to={isAuthenticated ? "/billing" : "/signup"}
                  className="mt-6 w-full py-2.5 rounded-xl bg-[#EEFF2E] text-[#0B0B0B] text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:brightness-95"
                >
                  Get Started <ArrowRight size={14} />
                </Link>
              </div>
            );
          })}
        </div>

        <section className="max-w-3xl mx-auto space-y-4">
          <h2 className="font-display text-xl font-bold flex items-center gap-2">
            <HelpCircle size={18} /> Frequently Asked Questions
          </h2>
          <div className="grid sm:grid-cols-2 gap-4">
            {FAQS.map((item) => (
              <div key={item.q} className="rounded-2xl border border-border bg-card p-5 space-y-1.5">
                <h3 className="text-sm font-bold text-foreground">{item.q}</h3>
                <p className="text-xs text-muted-foreground leading-relaxed">{item.a}</p>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-border bg-card/60 mt-12">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-muted-foreground">
          <p>© {new Date().getUTCFullYear()} HostelDesk. Hostel &amp; PG Property Management.</p>
          <nav aria-label="Footer navigation" className="flex items-center gap-4">
            <Link to="/pricing" className="hover:text-foreground">Pricing</Link>
            <Link to="/login" className="hover:text-foreground">Sign in</Link>
            <Link to="/signup" className="hover:text-foreground">Start Free Trial</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
