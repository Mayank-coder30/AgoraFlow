export interface BillingPlan {
  id: string;
  name: string;
  priceMonthly: number;
  maxMembers: number;
  maxProjects: number;
  maxAiJobsMonthly: number;
  features: Record<string, boolean>;
}

export interface BillingSubscription {
  id: string;
  organizationId: string;
  planId: string;
  status: string;
  stripeCustomerId: string;
  stripeSubscriptionId: string | null;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  gracePeriodEndsAt: string | null;
  cancelAtPeriodEnd: boolean;
  stripeConfigured?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface BillingEntitlements {
  planId: string;
  maxMembers: number;
  maxProjects: number;
  maxAiJobsMonthly: number;
  features: Record<string, boolean>;
  usage: {
    projects: number;
    members: number;
    tasks: number;
    aiJobsMonthly: number;
  };
  isActive: boolean;
}

export interface BillingInvoice {
  id: string;
  organizationId: string;
  stripeInvoiceId: string;
  stripeSubscriptionId: string | null;
  amountDue: number;
  amountPaid: number;
  currency: string;
  status: string;
  hostedInvoiceUrl: string | null;
  invoicePdf: string | null;
  periodStart: string | null;
  periodEnd: string | null;
  paidAt: string | null;
  createdAt: string;
}
