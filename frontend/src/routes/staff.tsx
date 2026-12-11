import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import {
  UserPlus,
  Users,
  Shield,
  Mail,
  Phone,
  KeyRound,
  Trash2,
  Eye,
  EyeOff,
  Loader2,
  Building2,
  Info,
} from "lucide-react";
import { toast } from "sonner";
import { SectionHeader } from "@/components/ui-kit/SectionHeader";
import { RoutePendingSkeleton } from "@/components/ui-kit/PageSkeletons";
import { useAuth } from "@/lib/auth";
import { useHostel } from "@/lib/hostelContext";
import { emitPlanLimitIf402, usePlan } from "@/hooks/usePlan";
import { API_URL } from "@/lib/apiConfig";

export const Route = createFileRoute("/staff")({
  head: () => ({
    meta: [
      { title: "Staff Management — HostelDesk" },
      { name: "description", content: "Create and manage staff login credentials for room availability and resident access." },
    ],
  }),
  pendingComponent: RoutePendingSkeleton,
  component: StaffPage,
});

interface StaffMember {
  id: string;
  name: string;
  email: string;
  phone: string;
  branchRole: string;
  hostelIds: string[];
  hostelNames: string[];
  createdAt: string;
}

function StaffPage() {
  const { user } = useAuth();
  const { hostels } = useHostel();
  const { limits, usage, refreshSubscription } = usePlan();

  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [selectedHostelIds, setSelectedHostelIds] = useState<string[]>([]);

  const authHeaders = useCallback((): Record<string, string> => {
    const h: Record<string, string> = { "Content-Type": "application/json" };
    if (user?.token) h.Authorization = `Bearer ${user.token}`;
    return h;
  }, [user?.token]);

  useEffect(() => {
    if (hostels.length > 0 && selectedHostelIds.length === 0) {
      setSelectedHostelIds([hostels[0].id]);
    }
  }, [hostels, selectedHostelIds.length]);

  const loadStaff = useCallback(async () => {
    if (!API_URL || !user?.token) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/staff`, { headers: authHeaders() });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) setStaffList(data);
      }
    } catch {} finally {
      setLoading(false);
    }
  }, [authHeaders, user?.token]);

  useEffect(() => {
    void loadStaff();
  }, [loadStaff]);

  const toggleHostel = (id: string) => {
    setSelectedHostelIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creating) return;
    if (selectedHostelIds.length === 0) {
      toast.error("Please select at least one hostel branch");
      return;
    }
    if (password.length < 6) {
      toast.error("Password must be at least 6 characters");
      return;
    }

    setCreating(true);
    try {
      const res = await fetch(`${API_URL}/api/staff`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim().toLowerCase(),
          phone: phone.trim(),
          password,
          branchRole: "warden",
          hostelIds: selectedHostelIds,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        emitPlanLimitIf402(res.status, data);
        toast.error("Could not create staff login", { description: data.error });
        return;
      }

      setStaffList((prev) => [data, ...prev]);
      setName("");
      setEmail("");
      setPhone("");
      setPassword("");
      toast.success(`Staff account created for ${data.name}`, {
        description: `They can now log in at /login using ${data.email}`,
      });
      await refreshSubscription();
    } finally {
      setCreating(false);
    }
  };

  const handleResetPassword = async (member: StaffMember) => {
    const nextPass = window.prompt(`Enter a new password (min 6 characters) for ${member.name}:`);
    if (!nextPass) return;
    if (nextPass.length < 6) {
      toast.error("Password must be at least 6 characters");
      return;
    }
    const res = await fetch(`${API_URL}/api/staff/${member.id}/reset-password`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ password: nextPass }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error("Failed to reset password", { description: data.error });
      return;
    }
    toast.success(`Password updated for ${member.name}`);
  };

  const handleDelete = async (member: StaffMember) => {
    if (!window.confirm(`Remove staff access for ${member.name} (${member.email})?`)) return;
    const res = await fetch(`${API_URL}/api/staff/${member.id}`, {
      method: "DELETE",
      headers: authHeaders(),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      toast.error("Failed to remove staff", { description: data.error });
      return;
    }
    setStaffList((prev) => prev.filter((s) => s.id !== member.id));
    toast.success(`Removed ${member.name}`);
    await refreshSubscription();
  };

  if (loading) {
    return <RoutePendingSkeleton />;
  }

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <SectionHeader
        title="Staff Credentials & Access"
        subtitle="Create login accounts for hostel staff. Staff can only view Rooms (bed availability) and Tenants."
        action={
          <div className="px-3.5 py-2 rounded-xl border border-border bg-card text-xs font-semibold">
            Staff Quota: <span className="font-bold">{usage.staff} / {limits.staff}</span>
          </div>
        }
      />

      {/* Role Policy Notice */}
      <div className="rounded-2xl border border-border bg-muted/30 p-4 flex items-start gap-3 text-xs text-muted-foreground">
        <Info size={16} className="text-foreground shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p className="font-semibold text-foreground">How Staff Login &amp; Role Access Works</p>
          <p>
            Only the Hostel Owner can create staff credentials here. When a staff member signs in at the normal{" "}
            <strong className="text-foreground">Login</strong> screen with their email and password, they are automatically restricted to{" "}
            <strong className="text-foreground">Rooms (Availability)</strong> and <strong className="text-foreground">Tenants</strong> for their assigned branches—Billing, Payments, Expenses/Maintenance, and Owner settings are completely hidden and blocked.
          </p>
        </div>
      </div>

      {/* Add Staff Form */}
      <div className="rounded-2xl border border-border bg-card p-6 shadow-sm">
        <h3 className="text-sm font-bold text-foreground flex items-center gap-2 mb-4">
          <UserPlus size={16} /> Add Staff Login Credentials
        </h3>

        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-1">
                Staff Name *
              </label>
              <input
                required
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Ramesh Warden"
                className="w-full px-3 py-2.5 rounded-xl border border-border bg-background text-sm"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-1">
                Staff Login Email *
              </label>
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="staff@hostel.com"
                className="w-full px-3 py-2.5 rounded-xl border border-border bg-background text-sm"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-1">
                Phone Number
              </label>
              <input
                type="tel"
                inputMode="numeric"
                maxLength={10}
                value={phone}
                onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
                placeholder="9876543210"
                className="w-full px-3 py-2.5 rounded-xl border border-border bg-background text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-1">
                Password (min 6 chars) *
              </label>
              <div className="relative">
                <input
                  required
                  type={showPass ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Assign login password"
                  className="w-full px-3 py-2.5 rounded-xl border border-border bg-background text-sm pr-9"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
                >
                  {showPass ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>
          </div>

          {/* Assigned Hostel Branches */}
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-2 flex items-center gap-1.5">
              <Building2 size={13} /> Assign Hostel Branch(es) *
            </p>
            {hostels.length === 0 ? (
              <p className="text-xs text-amber-600">Register a hostel branch first before adding staff.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {hostels.map((h) => {
                  const checked = selectedHostelIds.includes(h.id);
                  return (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => toggleHostel(h.id)}
                      className={`px-3 py-1.5 rounded-xl border text-xs font-semibold transition ${
                        checked
                          ? "bg-[#0B0B0B] text-[#EEFF2E] border-[#0B0B0B] dark:bg-[#EEFF2E] dark:text-[#0B0B0B]"
                          : "bg-background text-muted-foreground border-border hover:text-foreground"
                      }`}
                    >
                      {h.name} ({h.code})
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={creating || hostels.length === 0}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#EEFF2E] text-[#0B0B0B] text-xs font-semibold hover:brightness-95 shadow-sm disabled:opacity-50"
            >
              {creating ? <Loader2 size={14} className="animate-spin" /> : <UserPlus size={14} />}
              Create Staff Credentials
            </button>
          </div>
        </form>
      </div>

      {/* Staff Directory */}
      <div className="rounded-2xl border border-border bg-card overflow-hidden">
        <div className="px-5 py-4 border-b border-border flex items-center justify-between">
          <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
            <Users size={16} /> Active Staff Logins ({staffList.length})
          </h3>
        </div>

        {staffList.length === 0 ? (
          <div className="p-10 text-center text-xs text-muted-foreground space-y-1">
            <Shield size={26} className="mx-auto text-muted-foreground/50 mb-2" />
            <p className="font-semibold text-foreground">No staff accounts created yet</p>
            <p>Add a staff member above and share their email &amp; password so they can view room availability and tenants.</p>
          </div>
        ) : (
          <div className="divide-y divide-border">
            {staffList.map((member) => (
              <div key={member.id} className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-sm text-foreground">{member.name}</span>
                    <span className="px-2 py-0.5 rounded-full bg-muted text-[10px] font-bold uppercase text-foreground">
                      Rooms &amp; Tenants View
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1">
                      <Mail size={12} /> {member.email}
                    </span>
                    {member.phone && (
                      <span className="inline-flex items-center gap-1">
                        <Phone size={12} /> {member.phone}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {member.hostelNames.map((bn) => (
                      <span key={bn} className="px-2 py-0.5 rounded-md bg-muted/60 border border-border text-[11px] font-medium">
                        {bn}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleResetPassword(member)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border text-xs font-semibold hover:bg-muted text-foreground"
                  >
                    <KeyRound size={13} /> Reset Password
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(member)}
                    className="p-2 rounded-lg border border-destructive/25 text-destructive hover:bg-destructive/10"
                    title="Remove staff"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
