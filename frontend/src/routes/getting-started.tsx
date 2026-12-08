import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Play,
  Building2,
  BedDouble,
  Users,
  Wallet,
  CheckCircle2,
  Circle,
  ArrowRight,
  Sparkles,
  Mail,
} from "lucide-react";
import { SectionHeader } from "@/components/ui-kit/SectionHeader";
import { RoutePendingSkeleton } from "@/components/ui-kit/PageSkeletons";
import { useHostel } from "@/lib/hostelContext";

export const Route = createFileRoute("/getting-started")({
  head: () => ({
    meta: [
      { title: "Getting Started — HostelDesk" },
      { name: "description", content: "Step-by-step onboarding guide to set up your hostel property, rooms, and tenants." },
    ],
  }),
  pendingComponent: RoutePendingSkeleton,
  component: GettingStartedPage,
});

function GettingStartedPage() {
  const { hostels, allRooms, allTenants, allPayments, allExpenses, isInitialLoading } = useHostel();

  if (isInitialLoading) {
    return <RoutePendingSkeleton />;
  }

  const steps = [
    {
      id: "branch",
      stepNumber: 1,
      title: "Create Your Hostel Branch & Compliance Profile",
      description:
        "Register your hostel property with branch name, type (Boys / Girls / Co-ed), address, FSSAI Registration Number (required), and optional Hostel Reg., GST, and Fire NOC details.",
      completed: hostels.length > 0,
      statusText:
        hostels.length > 0
          ? `${hostels.length} branch${hostels.length > 1 ? "es" : ""} registered`
          : "No hostel branch added yet",
      actionLabel: "Open Dashboard",
      actionTo: "/" as const,
      icon: Building2,
      tips: [
        "Switch between individual branches or All Hostels using the top switcher.",
        "Keep FSSAI Registration Number ready before adding a new branch.",
      ],
    },
    {
      id: "rooms",
      stepNumber: 2,
      title: "Add Rooms (Single or Multi-Room Bulk Setup)",
      description:
        "Configure floors and beds using + Add Room or Bulk Add. Create multiple 1-Sharing to 6+ Sharing rooms in one batch using Room Numbers (e.g. 101, 102, 103, 104) with Live Room Preview.",
      completed: allRooms.length > 0,
      statusText:
        allRooms.length > 0
          ? `${allRooms.length} room${allRooms.length > 1 ? "s" : ""} configured`
          : "No rooms configured yet",
      actionLabel: "Go to Rooms",
      actionTo: "/rooms" as const,
      icon: BedDouble,
      tips: [
        "Use Bulk Add to create an entire floor of rooms in seconds.",
        "Enable Auto-skip existing room numbers to prevent duplicate conflicts.",
      ],
    },
    {
      id: "tenants",
      stepNumber: 3,
      title: "Check In Your First Resident",
      description:
        "Assign an available bed, enter validated 10-digit phone and 12-digit Aadhaar ID, choose upfront Security Advance / 1st month rent collection, and automatically send the Check-in Welcome Email.",
      completed: allTenants.length > 0,
      statusText:
        allTenants.length > 0
          ? `${allTenants.length} resident${allTenants.length > 1 ? "s" : ""} recorded`
          : "No residents checked in yet",
      actionLabel: "Go to Tenants",
      actionTo: "/tenants" as const,
      icon: Users,
      tips: [
        "Make sure the resident's email address is accurate—a welcome pass is sent automatically on check-in.",
        "You can resend the welcome email anytime from the Resident Profile drawer.",
      ],
    },
    {
      id: "ledger",
      stepNumber: 4,
      title: "Manage Monthly Rent, Reminders & Expenses",
      description:
        "Monitor monthly billing cycles, collect due rents, send Gmail rent reminders, log property expenses, and process Vacate & Return Advance deductions cleanly.",
      completed: allPayments.length > 0 || allExpenses.length > 0,
      statusText:
        allPayments.length > 0 || allExpenses.length > 0
          ? `${allPayments.length} payments • ${allExpenses.length} expenses logged`
          : "No transactions logged yet",
      actionLabel: "Open Payments",
      actionTo: "/payments" as const,
      icon: Wallet,
      tips: [
        "Export clean CSV statements from the Payments and Expenses pages.",
        "Check Alerts or the top bell icon to spot residents with upcoming or overdue rent cycles.",
      ],
    },
  ];

  const completedCount = steps.filter((s) => s.completed).length;
  const progressPct = Math.round((completedCount / steps.length) * 100);

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <SectionHeader
        title="Getting Started"
        subtitle="Follow this quick checklist to launch your hostel operations smoothly in HostelDesk."
        action={
          <Link
            to="/how-to-guides"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-border bg-card hover:bg-muted text-xs font-semibold text-foreground transition-colors"
          >
            Browse How-to Guides <ArrowRight size={14} />
          </Link>
        }
      />

      {/* Setup Progress Banner */}
      <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#0B0B0B] text-[#EEFF2E] flex items-center justify-center shrink-0">
              <Play size={18} />
            </div>
            <div>
              <h3 className="text-sm font-bold text-foreground flex items-center gap-1.5">
                Property Setup Progress
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#EEFF2E]/20 text-foreground border border-[#EEFF2E]/40">
                  <Sparkles size={11} /> {completedCount}/{steps.length} Done
                </span>
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                {completedCount === steps.length
                  ? "Your hostel setup is complete! All core workflows are active."
                  : "Complete the remaining steps below to unlock full rent, occupancy, and financial tracking."}
              </p>
            </div>
          </div>
          <span className="text-lg font-bold font-display text-foreground">{progressPct}%</span>
        </div>
        <div className="mt-4 h-2.5 w-full rounded-full bg-muted overflow-hidden">
          <div
            className="h-full rounded-full bg-[#0B0B0B] dark:bg-[#EEFF2E] transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      {/* Onboarding Steps */}
      <div className="space-y-4">
        {steps.map((step) => {
          const Icon = step.icon;
          return (
            <div
              key={step.id}
              className={`rounded-2xl border bg-card p-5 transition-all ${
                step.completed ? "border-emerald-500/30" : "border-border"
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="flex items-start gap-3.5">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                      step.completed
                        ? "bg-emerald-500/10 text-emerald-600 border-emerald-500/20"
                        : "bg-muted text-foreground border-border"
                    }`}
                  >
                    <Icon size={18} />
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                        Step {step.stepNumber}
                      </span>
                      {step.completed ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 bg-emerald-500/10 px-2 py-0.5 rounded-full">
                          <CheckCircle2 size={12} /> {step.statusText}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground bg-muted px-2 py-0.5 rounded-full">
                          <Circle size={11} /> {step.statusText}
                        </span>
                      )}
                    </div>
                    <h4 className="text-base font-bold text-foreground">{step.title}</h4>
                    <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                      {step.description}
                    </p>
                    <ul className="pt-1 space-y-1">
                      {step.tips.map((tip) => (
                        <li key={tip} className="text-xs text-muted-foreground flex items-start gap-2">
                          <span className="text-[#0B0B0B] dark:text-[#EEFF2E] font-bold">•</span>
                          <span>{tip}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                <Link
                  to={step.actionTo}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#EEFF2E] text-[#0B0B0B] text-xs font-semibold hover:brightness-95 transition shrink-0 shadow-sm"
                >
                  {step.actionLabel} <ArrowRight size={14} />
                </Link>
              </div>
            </div>
          );
        })}
      </div>

      {/* Footer Help Callout */}
      <div className="rounded-2xl border border-border bg-muted/30 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <Mail size={18} className="text-foreground shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-semibold text-foreground">Need personalized onboarding help?</p>
            <p className="text-xs text-muted-foreground mt-0.5">
              Reach out to our team anytime if you need assistance migrating rooms, residents, or setting up email reminders.
            </p>
          </div>
        </div>
        <Link
          to="/contact-us"
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl border border-border bg-card hover:bg-muted text-xs font-semibold text-foreground transition shrink-0"
        >
          Contact Us <ArrowRight size={14} />
        </Link>
      </div>
    </div>
  );
}
