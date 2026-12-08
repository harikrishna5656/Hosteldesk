import { useNavigate } from "@tanstack/react-router";
import { createPortal } from "react-dom";
import { Sparkles, X, ArrowRight, Lock, AlertTriangle } from "lucide-react";
import { usePlan } from "@/hooks/usePlan";

export function UpgradeModal() {
  const { upgradePrompt, closeUpgradePrompt, subscription } = usePlan();
  const navigate = useNavigate();

  if (!upgradePrompt || typeof document === "undefined") return null;

  const isLimit = upgradePrompt.code === "LIMIT_REACHED";
  const targetLabel = (upgradePrompt.upgradeTo || upgradePrompt.requiredPlan || "Starter").replace(/_/g, " ");

  const goToBilling = () => {
    closeUpgradePrompt();
    navigate({ to: "/billing" });
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[10000] bg-black/70 backdrop-blur-sm p-4 flex items-center justify-center animate-in fade-in duration-150"
      onClick={closeUpgradePrompt}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl border border-border bg-card shadow-2xl overflow-hidden"
      >
        <div className="bg-[#0B0B0B] text-white px-6 py-5 flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#EEFF2E] text-[#0B0B0B] flex items-center justify-center shrink-0">
              {isLimit ? <AlertTriangle size={18} /> : <Lock size={18} />}
            </div>
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#EEFF2E]">
                {isLimit ? "Plan Limit Reached" : "Upgrade Required"}
              </span>
              <h3 className="text-base font-bold mt-0.5">
                {isLimit ? `Unlock More ${upgradePrompt.resource || "Capacity"}` : "Feature Locked on Current Plan"}
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={closeUpgradePrompt}
            className="p-1.5 rounded-lg hover:bg-white/10 text-gray-300"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <p className="text-sm text-foreground leading-relaxed">{upgradePrompt.error}</p>

          {isLimit && typeof upgradePrompt.limit === "number" && (
            <div className="rounded-xl border border-border bg-muted/40 p-3.5 text-xs space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Current Plan:</span>
                <span className="font-semibold text-foreground">{subscription?.plan.name || "Free"}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Usage / Limit:</span>
                <span className="font-bold text-red-600">
                  {upgradePrompt.used ?? upgradePrompt.limit} / {upgradePrompt.limit}
                </span>
              </div>
            </div>
          )}

          <div className="rounded-xl border border-[#EEFF2E]/40 bg-[#EEFF2E]/10 p-3.5 flex items-center gap-2.5 text-xs text-foreground">
            <Sparkles size={16} className="shrink-0 text-[#0B0B0B] dark:text-[#EEFF2E]" />
            <span>
              Upgrade to <strong className="capitalize">{targetLabel}</strong> to continue expanding without losing any existing data.
            </span>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={closeUpgradePrompt}
              className="px-4 py-2 rounded-xl border border-border text-xs font-semibold text-foreground hover:bg-muted transition"
            >
              Not now
            </button>
            <button
              type="button"
              onClick={goToBilling}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#EEFF2E] text-[#0B0B0B] text-xs font-semibold hover:brightness-95 transition shadow-sm"
            >
              View Plans &amp; Upgrade <ArrowRight size={14} />
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
