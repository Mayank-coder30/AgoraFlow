import { apiClient } from './client';
import { normalizeError } from './errors';
import type {
  ApiResponse,
  BillingEntitlements,
  BillingInvoice,
  BillingPlan,
  BillingSubscription,
  PaginationParams,
} from '@/types';

export const billingApi = {
  listPlans() {
    return apiClient
      .get<ApiResponse<BillingPlan[]>>('/billing/plans')
      .catch(normalizeError);
  },

  getSubscription() {
    return apiClient
      .get<ApiResponse<BillingSubscription>>('/billing/subscription')
      .catch(normalizeError);
  },

  getEntitlements() {
    return apiClient
      .get<ApiResponse<BillingEntitlements>>('/billing/entitlements')
      .catch(normalizeError);
  },

  listInvoices(params?: PaginationParams) {
    return apiClient
      .get<ApiResponse<BillingInvoice[]>>('/billing/invoices', { params })
      .catch(normalizeError);
  },

  createCheckoutSession(planId: string) {
    return apiClient
      .post<ApiResponse<{ url: string }>>('/billing/checkout-session', { planId })
      .catch(normalizeError);
  },

  createPortalSession() {
    return apiClient
      .post<ApiResponse<{ url: string }>>('/billing/portal-session')
      .catch(normalizeError);
  },

  reconcileUsage() {
    return apiClient
      .post<ApiResponse<Record<string, unknown>>>('/billing/reconcile')
      .catch(normalizeError);
  },
};
