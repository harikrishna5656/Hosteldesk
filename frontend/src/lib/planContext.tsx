import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth";
import { API_URL } from "@/lib/apiConfig";

export interface PlanDefinition {
  id: string;
  code: "free" | "starter" | "growth" | "pro" | string;
  name: string;
  priceMonthly: number;
  priceAnnual: number;
  maxBeds: number;
  maxHostels: number;
  maxStaff: number;
  features: string[];
}

export interface SubscriptionState {
  subscriptionId: string;
  ownerId: string;
  plan: PlanDefinition;
  status: "trialing" | "active" | "past_due" | "cancelled";
  billingCycle: "monthly" | "annual";
  trialEndsAt: string | null;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  cancelAtPeriodEnd: boolean;
  extraProperties: number;
  couponCode: string | null;
  daysLeft: number;
  usage: {
    beds: number;
    hostels: number;
    staff: number;
  };
  limits: {
    beds: number;
    hostels: number;
    staff: number;
  };
  features: string[];
}

export interface PlanLimitDetail {
  code: "LIMIT_REACHED" | "FEATURE_LOCKED" | string;
  error: string;
  resource?: string;
  limit?: number;
  used?: number;
  upgradeTo?: string;
  requiredPlan?: string;
  currentPlan?: string;
}

export const PLAN_LIMIT_EVENT = "hosteldesk:plan-limit";

export function emitPlanLimitIf402(status: number, data: any): void {
  if (status === 402 && typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent<PlanLimitDetail>(PLAN_LIMIT_EVENT, {
        detail: {
          code: data?.code || "LIMIT_REACHED",
          error: data?.error || "Please upgrade your subscription plan to continue.",
          resource: data?.resource,
          limit: data?.limit,
          used: data?.used,
          upgradeTo: data?.upgradeTo,
          requiredPlan: data?.requiredPlan,
          currentPlan: data?.currentPlan,
        },
      })
    );
  }
}

interface PlanContextValue {
  subscription: SubscriptionState | null;
  plans: PlanDefinition[];
  gstPercent: number;
  extraPropertyAddon: {
    priceMonthly: number;
    priceAnnual: number;
    bedsPerAddon: number;
  };
  isLoading: boolean;
  planError: string | null;
  hasFeature: (key: string) => boolean;
  limits: { beds: number; hostels: number; staff: number };
  usage: { beds: number; hostels: number; staff: number };
  upgradePrompt: PlanLimitDetail | null;
  triggerUpgradePrompt: (detail: PlanLimitDetail) => void;
  closeUpgradePrompt: () => void;
  refreshSubscription: () => Promise<void>;
}

export const DEFAULT_LIMITS = { beds: 10, hostels: 1, staff: 0 };
const DEFAULT_USAGE = { beds: 0, hostels: 0, staff: 0 };
const DEFAULT_ADDON = { priceMonthly: 1499, priceAnnual: 14990, bedsPerAddon: 150 };

export const DEFAULT_PLANS: PlanDefinition[] = [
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

const PlanContext = createContext<PlanContextValue | undefined>(undefined);

export function PlanProvider({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, user } = useAuth();
  const [subscription, setSubscription] = useState<SubscriptionState | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [planError, setPlanError] = useState<string | null>(null);
  const [upgradePrompt, setUpgradePrompt] = useState<PlanLimitDetail | null>(null);

  const plansQuery = useQuery({
    queryKey: ["plans", API_URL],
    enabled: Boolean(API_URL) && typeof window !== "undefined",
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const res = await fetch(`${API_URL}/api/plans`);
      if (!res.ok) {
        setPlanError(`Billing endpoints are not active on ${API_URL} (HTTP ${res.status}).`);
        return null;
      }
      const data = await res.json();
      setPlanError(null);
      return data as {
        plans?: PlanDefinition[];
        gstPercent?: number;
        extraPropertyAddon?: typeof DEFAULT_ADDON;
      };
    },
  });

  const plans = Array.isArray(plansQuery.data?.plans) && plansQuery.data.plans.length > 0
    ? plansQuery.data.plans
    : DEFAULT_PLANS;
  const gstPercent = typeof plansQuery.data?.gstPercent === "number" ? plansQuery.data.gstPercent : 18;
  const extraPropertyAddon = plansQuery.data?.extraPropertyAddon || DEFAULT_ADDON;

  const refreshSubscription = useCallback(async () => {
    if (!API_URL || !isAuthenticated || !user?.token || user.globalRole === "staff") {
      setSubscription(null);
      return;
    }
    setIsLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/subscription`, {
        headers: { Authorization: `Bearer ${user.token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setSubscription(data);
        setPlanError(null);
      } else if (res.status !== 403) {
        setPlanError(`Subscription API returned HTTP ${res.status} on ${API_URL}.`);
      }
    } catch {
      setPlanError(`Unable to reach subscription API at ${API_URL}.`);
    } finally {
      setIsLoading(false);
    }
  }, [isAuthenticated, user?.token, user?.globalRole]);

  useEffect(() => {
    void refreshSubscription();
  }, [refreshSubscription]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onLimit = (e: Event) => {
      const custom = e as CustomEvent<PlanLimitDetail>;
      if (custom?.detail) {
        setUpgradePrompt(custom.detail);
      }
    };
    const onUsageChanged = () => {
      void refreshSubscription();
    };
    window.addEventListener(PLAN_LIMIT_EVENT, onLimit);
    window.addEventListener("hosteldesk:usage-changed", onUsageChanged);
    return () => {
      window.removeEventListener(PLAN_LIMIT_EVENT, onLimit);
      window.removeEventListener("hosteldesk:usage-changed", onUsageChanged);
    };
  }, [refreshSubscription]);

  const hasFeature = useCallback(
    (key: string): boolean => {
      if (!subscription) return key === "core" || key === "basic_ledger" || key === "csv_export";
      return subscription.features.includes(key);
    },
    [subscription]
  );

  const triggerUpgradePrompt = useCallback((detail: PlanLimitDetail) => {
    setUpgradePrompt(detail);
  }, []);

  const closeUpgradePrompt = useCallback(() => {
    setUpgradePrompt(null);
  }, []);

  return (
    <PlanContext.Provider
      value={{
        subscription,
        plans,
        gstPercent,
        extraPropertyAddon,
        isLoading,
        planError,
        hasFeature,
        limits: subscription?.limits || DEFAULT_LIMITS,
        usage: subscription?.usage || DEFAULT_USAGE,
        upgradePrompt,
        triggerUpgradePrompt,
        closeUpgradePrompt,
        refreshSubscription,
      }}
    >
      {children}
    </PlanContext.Provider>
  );
}

export function usePlanContext() {
  const ctx = useContext(PlanContext);
  if (!ctx) {
    throw new Error("usePlan must be used within PlanProvider");
  }
  return ctx;
}
