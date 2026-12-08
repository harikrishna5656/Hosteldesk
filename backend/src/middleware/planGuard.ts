import { Request, Response, NextFunction } from 'express';
import {
  getOwnerSubscriptionSummary,
  SubscriptionSummary,
} from '../services/subscriptionService.js';

const FEATURE_REQUIRED_PLAN: Record<string, string> = {
  email_reminders: 'starter',
  compliance_fields: 'starter',
  refund_calc: 'starter',
  staff_roles: 'growth',
  upi_links: 'growth',
  whatsapp: 'growth',
  complaints: 'growth',
  invoices: 'growth',
  multi_branch_dashboard: 'pro',
  priority_support: 'pro',
  audit_log: 'pro',
};

const NEXT_UPGRADE_PLAN: Record<string, string> = {
  free: 'starter',
  starter: 'growth',
  growth: 'pro',
  pro: 'extra_property',
};

async function resolveSubscriptionContext(req: Request): Promise<SubscriptionSummary | null> {
  if (req.subscriptionContext) {
    return req.subscriptionContext;
  }
  const userId = req.user?.id;
  if (!userId) return null;

  const summary = await getOwnerSubscriptionSummary(userId);
  req.subscriptionContext = summary;
  return summary;
}

export function requireFeature(featureKey: string) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const ctx = await resolveSubscriptionContext(req);
      if (!ctx) {
        res.status(401).json({ error: 'Unauthorized', code: 'UNAUTHORIZED' });
        return;
      }

      if (!ctx.features.includes(featureKey)) {
        res.status(402).json({
          error: `Feature "${featureKey}" requires upgrading your subscription plan.`,
          code: 'FEATURE_LOCKED',
          requiredPlan: FEATURE_REQUIRED_PLAN[featureKey] || 'starter',
          currentPlan: ctx.plan.code,
        });
        return;
      }
      next();
    } catch (err: any) {
      console.error('[planGuard.requireFeature error]:', err?.message || err);
      res.status(500).json({ error: 'Failed to verify subscription feature access', code: 'PLAN_CHECK_ERROR' });
    }
  };
}

export function enforceLimit(
  resource: 'beds' | 'hostels' | 'staff',
  getDelta: (req: Request) => number = () => 1
) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const ctx = await resolveSubscriptionContext(req);
      if (!ctx) {
        res.status(401).json({ error: 'Unauthorized', code: 'UNAUTHORIZED' });
        return;
      }

      const delta = Math.max(0, getDelta(req));
      const used = ctx.usage[resource];
      const limit = ctx.limits[resource];

      if (used + delta > limit) {
        res.status(402).json({
          error: `${resource.charAt(0).toUpperCase() + resource.slice(1)} limit reached (${used}/${limit} on ${ctx.plan.name} plan). Please upgrade to add more.`,
          code: 'LIMIT_REACHED',
          resource,
          limit,
          used,
          upgradeTo: NEXT_UPGRADE_PLAN[ctx.plan.code] || 'pro',
          currentPlan: ctx.plan.code,
        });
        return;
      }
      next();
    } catch (err: any) {
      console.error('[planGuard.enforceLimit error]:', err?.message || err);
      res.status(500).json({ error: 'Failed to verify subscription plan limit', code: 'PLAN_CHECK_ERROR' });
    }
  };
}
