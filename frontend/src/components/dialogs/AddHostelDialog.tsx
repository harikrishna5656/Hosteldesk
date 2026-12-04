import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { Building2, X, Plus, Loader2, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { useHostel } from "@/lib/hostelContext";

interface AddHostelDialogProps {
  open: boolean;
  onClose: () => void;
}




export function AddHostelDialog({ open, onClose }: AddHostelDialogProps) {
  const { addHostel } = useHostel();
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [type, setType] = useState<"Boys" | "Girls" | "Co-ed">("Boys");
  const [city, setCity] = useState("");
  const [address, setAddress] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [hostelRegistrationNumber, setHostelRegistrationNumber] = useState("");
  const [fssaiRegistrationNumber, setFssaiRegistrationNumber] = useState("");
  const [fssaiValidUpto, setFssaiValidUpto] = useState("");
  const [gstNumber, setGstNumber] = useState("");
  const [fireNocNumber, setFireNocNumber] = useState("");
  const [mounted, setMounted] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!open || !mounted) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !code.trim() || !city.trim()) {
      toast.error("Please fill in Hostel Name, Code, and City");
      return;
    }
    if (!fssaiRegistrationNumber.trim()) {
      toast.error("FSSAI Registration Number is required");
      return;
    }
    if (contactPhone && !/^\d{10}$/.test(contactPhone)) {
      toast.error("Contact phone must be a 10-digit number");
      return;
    }

    setSubmitting(true);
    try {
      await addHostel({
        name: name.trim(),
        code: code.trim().toUpperCase(),
        type,
        city: city.trim(),
        address: address.trim() || `${city.trim()} Main Road`,
        contactPhone: contactPhone.trim() || undefined,
        hostelRegistrationNumber: hostelRegistrationNumber.trim() || undefined,
        fssaiRegistrationNumber: fssaiRegistrationNumber.trim(),
        fssaiValidUpto: fssaiValidUpto || undefined,
        gstNumber: gstNumber.trim().toUpperCase() || undefined,
        fireNocNumber: fireNocNumber.trim().toUpperCase() || undefined,
      });

      toast.success(`Branch "${name}" created and set as active`);
      setName("");
      setCode("");
      setCity("");
      setAddress("");
      setContactPhone("");
      setHostelRegistrationNumber("");
      setFssaiRegistrationNumber("");
      setFssaiValidUpto("");
      setGstNumber("");
      setFireNocNumber("");
      onClose();
    } catch (err: any) {
      toast.error(err?.message || "Failed to create hostel branch");
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] bg-black/70 backdrop-blur-sm overflow-y-auto p-4 sm:p-6 flex items-center justify-center animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-lg bg-card border border-border rounded-2xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header - Fixed at top */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-border shrink-0 bg-card">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#0B0B0B] text-[#EEFF2E] dark:bg-[#EEFF2E] dark:text-[#0B0B0B] flex items-center justify-center font-semibold shrink-0">
              <Building2 size={18} />
            </div>
            <div>
              <h2 className="text-base font-semibold leading-none text-foreground">Add New Hostel Branch</h2>
              <p className="text-xs text-muted-foreground mt-1">Register a new property under your account</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground transition-colors"
            aria-label="Close dialog"
          >
            <X size={18} />
          </button>
        </div>

        {/* Form Body - Scrollable if screen height is constrained */}
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0 overflow-hidden">
          <div className="p-6 overflow-y-auto space-y-4 flex-1">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">
                Hostel / Property Name *
              </label>
              <input
                type="text"
                required
                autoFocus
                placeholder="e.g. Royal Palms Luxury PG"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-[#0B0B0B] focus:border-[#0B0B0B] dark:focus:ring-[#EEFF2E]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">
                  Branch Code *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. RPP-04"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-[#0B0B0B] focus:border-[#0B0B0B] dark:focus:ring-[#EEFF2E]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">
                  Property Type
                </label>
                <select
                  value={type}
                  onChange={(e) => setType(e.target.value as "Boys" | "Girls" | "Co-ed")}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-[#0B0B0B] focus:border-[#0B0B0B] dark:focus:ring-[#EEFF2E]"
                >
                  <option value="Boys">Boys PG</option>
                  <option value="Girls">Girls PG</option>
                  <option value="Co-ed">Co-ed Residency</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">
                  City *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Pune"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-[#0B0B0B] focus:border-[#0B0B0B] dark:focus:ring-[#EEFF2E]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">
                  Contact Phone (10 digits)
                </label>
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  placeholder="9876543210"
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-sm text-foreground font-mono placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-[#0B0B0B] focus:border-[#0B0B0B] dark:focus:ring-[#EEFF2E]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">
                Address / Locality
              </label>
              <input
                type="text"
                placeholder="e.g. Lane 7, Koregaon Park"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-[#0B0B0B] focus:border-[#0B0B0B] dark:focus:ring-[#EEFF2E]"
              />
            </div>

            {/* Compliance & Registration Numbers */}
            <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-3.5">
              <div className="flex items-center gap-2">
                <ShieldCheck size={15} className="text-[#0B0B0B] dark:text-[#EEFF2E]" />
                <h4 className="font-semibold text-xs text-foreground uppercase tracking-wider">
                  Registrations & Compliance
                </h4>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">
                  Hostel Registration Number
                </label>
                <input
                  type="text"
                  placeholder="e.g. REG/TS/HYD/2026/001"
                  value={hostelRegistrationNumber}
                  onChange={(e) => setHostelRegistrationNumber(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-[#0B0B0B] focus:border-[#0B0B0B] dark:focus:ring-[#EEFF2E]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">
                    FSSAI Registration Number *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. 13626011000123"
                    value={fssaiRegistrationNumber}
                    onChange={(e) => setFssaiRegistrationNumber(e.target.value.replace(/\s+/g, ""))}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-sm text-foreground font-mono placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-[#0B0B0B] focus:border-[#0B0B0B] dark:focus:ring-[#EEFF2E]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">
                    FSSAI Valid Upto
                  </label>
                  <input
                    type="date"
                    value={fssaiValidUpto}
                    onChange={(e) => setFssaiValidUpto(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-[#0B0B0B] focus:border-[#0B0B0B] dark:focus:ring-[#EEFF2E]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">
                    GST Number
                  </label>
                  <input
                    type="text"
                    maxLength={15}
                    placeholder="e.g. 36AABCU9603R1ZM"
                    value={gstNumber}
                    onChange={(e) => setGstNumber(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-sm text-foreground font-mono uppercase placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-[#0B0B0B] focus:border-[#0B0B0B] dark:focus:ring-[#EEFF2E]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">
                    Fire NOC Number
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. NOC/FIRE/2026/45"
                    value={fireNocNumber}
                    onChange={(e) => setFireNocNumber(e.target.value.toUpperCase())}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-sm text-foreground font-mono uppercase placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-[#0B0B0B] focus:border-[#0B0B0B] dark:focus:ring-[#EEFF2E]"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Action Buttons - Fixed at bottom */}
          <div className="px-6 py-4 border-t border-border shrink-0 bg-card flex items-center justify-end gap-2.5">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl text-sm font-medium border border-border bg-card hover:bg-muted text-foreground transition-colors disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-sm font-semibold bg-[#EEFF2E] text-[#0B0B0B] hover:brightness-95 active:scale-[0.98] shadow-sm transition-all disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {submitting ? (
                <>
                  <Loader2 size={16} className="animate-spin" /> Creating Branch…
                </>
              ) : (
                <>
                  <Plus size={16} /> Create Branch
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
