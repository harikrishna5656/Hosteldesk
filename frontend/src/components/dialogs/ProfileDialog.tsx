import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "@tanstack/react-router";
import {
  X,
  User,
  Mail,
  Shield,
  Building2,
  CreditCard,
  KeyRound,
  LogOut,
  Loader2,
  CheckCircle2,
  Eye,
  EyeOff,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth";
import { useHostel } from "@/lib/hostelContext";
import { usePlan } from "@/hooks/usePlan";

export function ProfileDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { user, logout, changePassword } = useAuth();
  const { hostels } = useHostel();
  const { subscription } = usePlan();
  const navigate = useNavigate();

  const [mounted, setMounted] = useState(false);
  const [showPassForm, setShowPassForm] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [savingPass, setSavingPass] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!open || !mounted || typeof document === "undefined") return null;

  const isStaff = user?.globalRole === "staff";
  const initials =
    user?.name
      ?.split(" ")
      .map((n) => n[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() || "HD";

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 6) {
      toast.error("New password must be at least 6 characters");
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error("New password and confirmation do not match");
      return;
    }
    setSavingPass(true);
    const res = await changePassword(currentPassword, newPassword);
    setSavingPass(false);
    if (res.success) {
      toast.success("Password updated successfully");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setShowPassForm(false);
    } else {
      toast.error("Could not update password", { description: res.error });
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[10000] bg-black/70 backdrop-blur-sm p-4 flex items-center justify-center animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl border border-border bg-card shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
      >
        {/* Header */}
        <div className="bg-[#0B0B0B] text-white px-6 py-5 flex items-center justify-between">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-2xl bg-[#EEFF2E] text-[#0B0B0B] font-bold text-base flex items-center justify-center shrink-0">
              {initials}
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold truncate">{user?.name || "HostelDesk User"}</h3>
              <p className="text-xs text-gray-300 truncate">{user?.email || "—"}</p>
              <span className="inline-block mt-1 px-2 py-0.5 rounded-full bg-white/10 text-[#EEFF2E] text-[10px] font-bold uppercase tracking-wider">
                {isStaff ? "Staff • Rooms & Tenants" : "Property Owner"}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/10 text-gray-300 shrink-0"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-4 overflow-y-auto">
          <div className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between p-3 rounded-xl bg-muted/40 border border-border">
              <span className="inline-flex items-center gap-2 text-muted-foreground">
                <User size={14} /> Full Name
              </span>
              <span className="font-semibold text-foreground">{user?.name || "—"}</span>
            </div>
            <div className="flex items-center justify-between p-3 rounded-xl bg-muted/40 border border-border">
              <span className="inline-flex items-center gap-2 text-muted-foreground">
                <Mail size={14} /> Login Email
              </span>
              <span className="font-semibold text-foreground truncate max-w-[200px]">{user?.email || "—"}</span>
            </div>
            <div className="flex items-center justify-between p-3 rounded-xl bg-muted/40 border border-border">
              <span className="inline-flex items-center gap-2 text-muted-foreground">
                <Shield size={14} /> Account Role
              </span>
              <span className="font-semibold text-foreground">
                {isStaff ? "Hostel Staff (View Rooms & Tenants)" : "Property Owner (Full Access)"}
              </span>
            </div>
          </div>

          {/* Assigned / Owned Hostels */}
          <div className="rounded-xl border border-border bg-muted/20 p-3.5 space-y-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <Building2 size={13} /> {isStaff ? "Assigned Hostel Branches" : "Your Hostel Branches"} ({hostels.length})
            </p>
            {hostels.length === 0 ? (
              <p className="text-xs text-muted-foreground">No hostel branches linked yet.</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {hostels.map((h) => (
                  <span
                    key={h.id}
                    className="px-2.5 py-1 rounded-lg bg-card border border-border text-xs font-medium text-foreground"
                  >
                    {h.name} ({h.code})
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Subscription Snapshot (Owners Only) */}
          {!isStaff && (
            <div className="rounded-xl border border-border bg-muted/20 p-3.5 flex items-center justify-between gap-3">
              <div className="space-y-0.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <CreditCard size={13} /> Subscription Plan
                </p>
                <p className="text-xs font-semibold text-foreground">
                  {subscription?.plan.name || "Free"} •{" "}
                  {subscription
                    ? `${subscription.usage.beds}/${subscription.limits.beds} beds`
                    : "Tap Billing to view"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  navigate({ to: "/billing" });
                }}
                className="px-3 py-1.5 rounded-lg bg-[#EEFF2E] text-[#0B0B0B] text-xs font-semibold hover:brightness-95"
              >
                Manage Billing
              </button>
            </div>
          )}

          {/* Change Password Toggle / Form */}
          <div className="rounded-xl border border-border p-3.5 space-y-3">
            <button
              type="button"
              onClick={() => setShowPassForm((v) => !v)}
              className="w-full flex items-center justify-between text-xs font-semibold text-foreground"
            >
              <span className="inline-flex items-center gap-2">
                <KeyRound size={14} /> Change Account Password
              </span>
              <span className="text-muted-foreground">{showPassForm ? "Hide" : "Update"}</span>
            </button>

            {showPassForm && (
              <form onSubmit={handlePasswordSubmit} className="space-y-2.5 pt-2 border-t border-border">
                <div className="relative">
                  <input
                    required
                    type={showPass ? "text" : "password"}
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Current password"
                    className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs pr-9"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
                  >
                    {showPass ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                </div>
                <input
                  required
                  type={showPass ? "text" : "password"}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="New password (min 6 chars)"
                  className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs"
                />
                <input
                  required
                  type={showPass ? "text" : "password"}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Confirm new password"
                  className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs"
                />
                <button
                  type="submit"
                  disabled={savingPass}
                  className="w-full py-2 rounded-lg bg-[#0B0B0B] text-[#EEFF2E] dark:bg-[#EEFF2E] dark:text-[#0B0B0B] text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                >
                  {savingPass ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle2 size={13} />}
                  Save New Password
                </button>
              </form>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="border-t border-border px-6 py-3.5 bg-muted/20 flex items-center justify-between">
          <button
            type="button"
            onClick={() => {
              onClose();
              logout();
              navigate({ to: "/login" });
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-destructive/25 text-destructive hover:bg-destructive/10 text-xs font-semibold"
          >
            <LogOut size={14} /> Log Out
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-border text-xs font-semibold hover:bg-muted text-foreground"
          >
            Close
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
