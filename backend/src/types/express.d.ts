import { Request } from 'express';
import { Hostel } from './hostel.js';
import type { SubscriptionSummary } from '../services/subscriptionService.js';

declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        email: string;
        name: string;
        global_role?: string;
      };
      hostel?: Hostel;
      subscriptionContext?: SubscriptionSummary;
    }
  }
}

export {};
