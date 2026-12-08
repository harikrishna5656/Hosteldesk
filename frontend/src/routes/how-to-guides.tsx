import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import {
  BookOpen,
  Search,
  ChevronDown,
  Building2,
  BedDouble,
  Users,
  Wallet,
  Mail,
  ArrowRight,
} from "lucide-react";
import { SectionHeader } from "@/components/ui-kit/SectionHeader";
import { RoutePendingSkeleton } from "@/components/ui-kit/PageSkeletons";

export const Route = createFileRoute("/how-to-guides")({
  head: () => ({
    meta: [
      { title: "How-to Guides — HostelDesk" },
      { name: "description", content: "Detailed user guides for hostel branches, bulk rooms, resident check-in, rent cycles, and refunds." },
    ],
  }),
  pendingComponent: RoutePendingSkeleton,
  component: HowToGuidesPage,
});

interface GuideItem {
  id: string;
  category: "Branches" | "Rooms" | "Tenants & Email" | "Payments & Vacating";
  title: string;
  summary: string;
  steps: string[];
}

const GUIDES: GuideItem[] = [
  {
    id: "add-branch-compliance",
    category: "Branches",
    title: "How to Add a Hostel Branch with Registration & FSSAI Details",
    summary: "Set up a new hostel property and store statutory registration details in one place.",
    steps: [
      "Click the hostel switcher at the top header and select Add Hostel Branch (or click + Add Hostel on the Dashboard).",
      "Enter the Branch Name, short Branch Code, Hostel Type (Boys, Girls, or Co-ed), and full address.",
      "Enter the mandatory FSSAI Registration Number along with optional FSSAI Valid Upto date, Hostel Registration Number, GST Number, and Fire NOC Number.",
      "Save the branch. Switch between individual branches or All Hostels Portfolio anytime from the top dropdown.",
    ],
  },
  {
    id: "bulk-create-rooms",
    category: "Rooms",
    title: "How to Create Multiple Rooms at Once (1, 2, 3, 4, 5+ Sharing)",
    summary: "Generate batches of rooms per floor and edit individual room numbers or rents before saving.",
    steps: [
      "Open the Rooms page and click Bulk Add.",
      "Pick the target Hostel Branch and Floor (e.g., Ground Floor or Floor 1–4).",
      "Select the sharing size (1-Sharing through 6-Sharing, or enter a Custom bed count), then enter No. of Rooms, starting Room Numbers (e.g. 101 to auto-generate 101, 102, 103, 104), and Rent / Bed (₹).",
      "Need mixed room types on the same floor? Click + Add Another Sharing Group to add another sharing batch.",
      "Review or customize any Room No: or Rent / Bed (₹): in the Live Room Preview, keep Auto-skip existing room numbers checked if needed, and click Create Rooms.",
    ],
  },
  {
    id: "room-delete-guard",
    category: "Rooms",
    title: "Why Can't an Occupied Room Be Deleted?",
    summary: "Safety protection prevents deleting rooms with active residents assigned.",
    steps: [
      "Rooms with 1 or more active residents cannot be deleted directly so tenant room assignments stay consistent.",
      "First vacate or check out all active residents from that room on the Tenants page.",
      "Once occupancy reaches 0 beds, the trash icon on the room card will delete the room cleanly.",
    ],
  },
  {
    id: "tenant-checkin-email",
    category: "Tenants & Email",
    title: "Resident Check-in & Automatic Welcome Email",
    summary: "Validate resident ID proof, collect initial advance/rent, and deliver the welcome email pass.",
    steps: [
      "Open Tenants and click New check-in.",
      "Choose an available room. Monthly rent auto-fills from the room's configured Rent / Bed.",
      "Enter a valid 10-digit mobile number, the resident's active Email address, and their 12-digit Aadhaar number (automatically spaced as XXXX XXXX XXXX), then upload the Aadhaar photo or PDF.",
      "Optionally keep Record Security Advance collection today and/or Collect 1st month rent at check-in checked, along with the payment mode (UPI / Cash / Bank Transfer).",
      "Click Complete Check-in. HostelDesk sends the branded Check-in Welcome Email containing Room/Floor info, Billing Cycle & Due-Date rules, Payment Summary, and Branch Compliance info.",
      "To send another copy later, open the resident's profile drawer and click Resend Check-in Welcome Email.",
    ],
  },
  {
    id: "rent-cycle-reminders",
    category: "Tenants & Email",
    title: "How Monthly Rent Cycles & Email Reminders Work",
    summary: "Understand anniversary billing cycles and how due alerts are tracked.",
    steps: [
      "Each resident's billing cycle starts on their check-in date and renews monthly on the same day of the month.",
      "When a cycle approaches or passes its due date without being marked paid, the resident appears in Due status and updates the top Alerts badge.",
      "Click Remind on a resident card (or Send Email Reminder inside their drawer) to dispatch an automated Gmail rent notice.",
      "When paid, click Collect Rent, confirm the amount and method, and HostelDesk advances the cycle cleanly.",
    ],
  },
  {
    id: "checkout-advance-refund",
    category: "Payments & Vacating",
    title: "Vacating a Resident & Calculating Advance Refunds",
    summary: "Apply notice-period and maintenance deductions transparently at checkout.",
    steps: [
      "Open a resident's card or drawer on the Tenants page and click Check out / Vacate & Return Advance.",
      "Select the notice status (Proper Notice, Short Notice, or No Notice) and enter any Maintenance Deduction or Negligence Penalty.",
      "Review the automatically calculated Net Advance Refund, choose the refund payment method, and confirm.",
      "HostelDesk marks the resident as left, frees up their bed in the room, and logs any Advance Refund payout in Payments.",
    ],
  },
  {
    id: "payments-expenses-csv",
    category: "Payments & Vacating",
    title: "Filtering Payments, Logging Expenses & Exporting CSV",
    summary: "Audit monthly net cash flow and export accounting spreadsheets.",
    steps: [
      "Use the Payments page filters to inspect Rent, Security Advance, or Advance Refund records without duplicate entries.",
      "On Expenses, click + Add expense to log Electricity, Water, Maintenance, Staff Salary, Groceries/Mess, or Miscellaneous costs.",
      "Use the Export CSV button on Payments or Expenses to download filtered records for external bookkeeping.",
    ],
  },
  {
    id: "billing-plans-gst",
    category: "Payments & Vacating",
    title: "Managing Your Subscription, LAUNCH199 Coupon & GST Invoices",
    summary: "Upgrade plans, monitor bed/branch usage bars, and download PDF tax invoices.",
    steps: [
      "New accounts start with a 14-day Starter trial (up to 30 beds and automated rent reminders). If unpaid after 14 days, accounts move cleanly to Free (10 beds, 1 hostel) with zero data loss.",
      "Open Billing from the sidebar to monitor Beds, Hostels, and Staff usage bars or compare Monthly vs. Annual (2 months free) plans.",
      "Apply coupon LAUNCH199 on Starter Monthly for ₹199/mo (+ 18% GST) for the first 3 months, or add Extra Properties on Pro (+150 beds and +1 branch each).",
      "Download any GST invoice PDF directly from the Billing History section at the bottom of the Billing page.",
    ],
  },
];

const CATEGORIES: Array<"All" | GuideItem["category"]> = [
  "All",
  "Branches",
  "Rooms",
  "Tenants & Email",
  "Payments & Vacating",
];

const CATEGORY_ICON: Record<GuideItem["category"], typeof Building2> = {
  Branches: Building2,
  Rooms: BedDouble,
  "Tenants & Email": Users,
  "Payments & Vacating": Wallet,
};

function HowToGuidesPage() {
  const [query, setQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<"All" | GuideItem["category"]>("All");
  const [openIds, setOpenIds] = useState<string[]>([GUIDES[0].id, GUIDES[1].id]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return GUIDES.filter((g) => {
      const matchesCat = selectedCategory === "All" || g.category === selectedCategory;
      const matchesQuery =
        !q ||
        g.title.toLowerCase().includes(q) ||
        g.summary.toLowerCase().includes(q) ||
        g.steps.some((s) => s.toLowerCase().includes(q));
      return matchesCat && matchesQuery;
    });
  }, [query, selectedCategory]);

  const toggleGuide = (id: string) => {
    setOpenIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  return (
    <div className="space-y-5 max-w-4xl mx-auto">
      <SectionHeader
        title="How-to Guides"
        subtitle="Clear step-by-step instructions for every HostelDesk feature."
        action={
          <Link
            to="/contact-us"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#EEFF2E] text-[#0B0B0B] text-xs font-semibold hover:brightness-95 transition shadow-sm"
          >
            <Mail size={14} /> Ask Support
          </Link>
        }
      />

      {/* Search & Category Filter */}
      <div className="rounded-2xl border border-border bg-card p-4 space-y-3">
        <div className="relative">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search guides (e.g. bulk room, Aadhaar, FSSAI, advance refund, welcome email)..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-border bg-background text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-[#0B0B0B] dark:focus:ring-[#EEFF2E]"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          {CATEGORIES.map((cat) => {
            const active = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                  active
                    ? "bg-[#0B0B0B] text-[#EEFF2E] dark:bg-[#EEFF2E] dark:text-[#0B0B0B]"
                    : "bg-muted text-muted-foreground hover:text-foreground"
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>
      </div>

      {/* Guide List */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card p-10 text-center space-y-2">
          <BookOpen size={28} className="mx-auto text-muted-foreground/50" />
          <p className="text-sm font-semibold text-foreground">No matching guides found</p>
          <p className="text-xs text-muted-foreground">Try clearing your search or selecting All categories.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((guide) => {
            const isOpen = openIds.includes(guide.id);
            const Icon = CATEGORY_ICON[guide.category];
            return (
              <div key={guide.id} className="rounded-2xl border border-border bg-card overflow-hidden transition-all">
                <button
                  type="button"
                  onClick={() => toggleGuide(guide.id)}
                  className="w-full p-4 sm:p-5 flex items-start justify-between gap-4 text-left hover:bg-muted/30 transition-colors"
                >
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-xl bg-muted flex items-center justify-center text-foreground shrink-0 mt-0.5">
                      <Icon size={17} />
                    </div>
                    <div>
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        {guide.category}
                      </span>
                      <h3 className="text-sm sm:text-base font-bold text-foreground mt-0.5">{guide.title}</h3>
                      <p className="text-xs text-muted-foreground mt-1">{guide.summary}</p>
                    </div>
                  </div>
                  <ChevronDown
                    size={18}
                    className={`text-muted-foreground shrink-0 mt-1 transition-transform duration-200 ${
                      isOpen ? "rotate-180" : ""
                    }`}
                  />
                </button>

                {isOpen && (
                  <div className="px-4 sm:px-5 pb-5 pt-1 border-t border-border/60 bg-muted/15">
                    <ol className="space-y-2.5 mt-3">
                      {guide.steps.map((step, idx) => (
                        <li key={idx} className="flex items-start gap-3 text-xs sm:text-sm text-foreground/90 leading-relaxed">
                          <span className="w-5 h-5 rounded-full bg-[#0B0B0B] text-[#EEFF2E] dark:bg-[#EEFF2E] dark:text-[#0B0B0B] text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                            {idx + 1}
                          </span>
                          <span>{step}</span>
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Link back to Getting Started */}
      <div className="flex justify-end pt-1">
        <Link
          to="/getting-started"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
        >
          Back to Getting Started Checklist <ArrowRight size={13} />
        </Link>
      </div>
    </div>
  );
}
