import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import {
  Headset,
  Mail,
  Clock,
  ShieldCheck,
  Send,
  Loader2,
  CheckCircle2,
  AlertCircle,
  MessageSquare,
} from "lucide-react";
import { toast } from "sonner";
import { SectionHeader } from "@/components/ui-kit/SectionHeader";
import { RoutePendingSkeleton } from "@/components/ui-kit/PageSkeletons";
import { useAuth } from "@/lib/auth";
import { useHostel } from "@/lib/hostelContext";
import { API_URL } from "@/lib/apiConfig";

export const Route = createFileRoute("/contact-us")({
  head: () => ({
    meta: [
      { title: "Contact Us — HostelDesk" },
      { name: "description", content: "Reach HostelDesk support for setup assistance, billing questions, or technical help." },
    ],
  }),
  pendingComponent: RoutePendingSkeleton,
  component: ContactUsPage,
});

const TOPICS = [
  "Setup & Onboarding",
  "Rooms & Bulk Creation",
  "Tenants & Check-in Email",
  "Payments, Rent Cycles & Refunds",
  "Bug Report",
  "Feature Request",
] as const;

function ContactUsPage() {
  const { user } = useAuth();
  const { hostels, activeHostel } = useHostel();

  const [topic, setTopic] = useState<string>(TOPICS[0]);
  const [branchName, setBranchName] = useState<string>(activeHostel?.name || hostels[0]?.name || "");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sending) return;

    const cleanSubject = subject.trim();
    const cleanMessage = message.trim();
    if (cleanSubject.length < 3) {
      toast.error("Please enter a subject (at least 3 characters)");
      return;
    }
    if (cleanMessage.length < 10) {
      toast.error("Please describe your request (at least 10 characters)");
      return;
    }

    setSending(true);
    setErrorMsg(null);
    setSubmitted(false);

    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (user?.token) {
        headers.Authorization = `Bearer ${user.token}`;
      }

      const res = await fetch(`${API_URL}/api/email/support`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          senderName: user?.name || "HostelDesk Owner",
          senderEmail: user?.email || "",
          topic,
          branchName: branchName || "All Hostels",
          subject: cleanSubject,
          message: cleanMessage,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || "Could not send support message.");
      }

      setSubmitted(true);
      setSubject("");
      setMessage("");
      toast.success("Support request sent!", {
        description: "Our team has received your message and will reply to your registered email.",
      });
    } catch (err: any) {
      const msg = err?.message || "Failed to send support message.";
      setErrorMsg(msg);
      toast.error("Could not send support message", { description: msg });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <SectionHeader
        title="Contact Us"
        subtitle="Get help from the HostelDesk support team or send us feedback directly."
      />

      <div className="grid md:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-border bg-card p-5 space-y-2">
          <div className="w-10 h-10 rounded-xl bg-[#0B0B0B] text-[#EEFF2E] flex items-center justify-center">
            <Headset size={18} />
          </div>
          <h3 className="text-sm font-bold text-foreground">Owner Support Desk</h3>
          <p className="text-xs text-muted-foreground leading-relaxed">
            Direct assistance for hostel onboarding, room configuration, and rent cycle questions.
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-5 space-y-2">
          <div className="w-10 h-10 rounded-xl bg-muted text-foreground flex items-center justify-center">
            <Clock size={18} />
          </div>
          <h3 className="text-sm font-bold text-foreground">Support Hours</h3>
          <p className="text-xs text-muted-foreground leading-relaxed">
            Monday – Saturday, 9:00 AM to 7:00 PM IST. Priority response for active check-in & billing issues.
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-5 space-y-2">
          <div className="w-10 h-10 rounded-xl bg-muted text-foreground flex items-center justify-center">
            <ShieldCheck size={18} />
          </div>
          <h3 className="text-sm font-bold text-foreground">Account Context Included</h3>
          <p className="text-xs text-muted-foreground leading-relaxed">
            Messages automatically include your registered name and email ({user?.email || "Account Email"}) for faster follow-up.
          </p>
        </div>
      </div>

      {/* Contact Form */}
      <div className="rounded-2xl border border-border bg-card p-6 shadow-sm">
        <div className="flex items-center gap-2.5 pb-4 border-b border-border mb-5">
          <MessageSquare size={18} className="text-foreground" />
          <div>
            <h3 className="text-base font-bold text-foreground">Send a Message to Support</h3>
            <p className="text-xs text-muted-foreground">
              Replies will be sent to <span className="font-medium text-foreground">{user?.email || "your registered email"}</span>
            </p>
          </div>
        </div>

        {submitted && (
          <div className="mb-5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 flex items-start gap-3 text-xs text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 size={16} className="shrink-0 mt-0.5 text-emerald-600" />
            <div>
              <p className="font-semibold">Message delivered to HostelDesk Support</p>
              <p className="mt-0.5">We have logged your request and will respond to {user?.email || "your email"} shortly.</p>
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="mb-5 rounded-xl border border-red-500/30 bg-red-500/10 p-4 flex items-start gap-3 text-xs text-red-700 dark:text-red-300">
            <AlertCircle size={16} className="shrink-0 mt-0.5 text-red-600" />
            <div>
              <p className="font-semibold">Unable to deliver message</p>
              <p className="mt-0.5">{errorMsg}</p>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-1.5">
                Topic *
              </label>
              <select
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-[#0B0B0B] dark:focus:ring-[#EEFF2E]"
              >
                {TOPICS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-1.5">
                Related Hostel Branch
              </label>
              {hostels.length > 0 ? (
                <select
                  value={branchName}
                  onChange={(e) => setBranchName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-[#0B0B0B] dark:focus:ring-[#EEFF2E]"
                >
                  <option value="All Hostels">All Hostels / General Account</option>
                  {hostels.map((h) => (
                    <option key={h.id} value={h.name}>
                      {h.name} ({h.code})
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  value={branchName}
                  onChange={(e) => setBranchName(e.target.value)}
                  placeholder="Optional branch name"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-[#0B0B0B] dark:focus:ring-[#EEFF2E]"
                />
              )}
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-1.5">
              Subject *
            </label>
            <input
              required
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Brief summary of your question or issue"
              className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-[#0B0B0B] dark:focus:ring-[#EEFF2E]"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-1.5">
              Message *
            </label>
            <textarea
              required
              rows={5}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Share details such as branch name, room number, or what you were trying to do..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-[#0B0B0B] dark:focus:ring-[#EEFF2E] resize-y"
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
            <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
              <Mail size={14} /> Sending as {user?.name || "Owner"} ({user?.email || "Signed-in account"})
            </span>
            <button
              type="submit"
              disabled={sending}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#EEFF2E] text-[#0B0B0B] text-sm font-semibold hover:brightness-95 active:scale-[0.98] transition shadow-sm disabled:opacity-50"
            >
              {sending ? (
                <>
                  <Loader2 size={15} className="animate-spin" /> Sending…
                </>
              ) : (
                <>
                  <Send size={15} /> Send Support Request
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
