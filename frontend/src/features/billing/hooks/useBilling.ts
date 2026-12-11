'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { billingApi } from '@/lib/api/billing.api';
import { useOrgWorkspaceContext } from '@/features/organizations/hooks/useOrgWorkspaceContext';

export const billingKeys = {
  all: ['billing'] as const,
  plans: () => ['billing', 'plans'] as const,
  subscription: () => ['billing', 'subscription'] as const,
  entitlements: () => ['billing', 'entitlements'] as const,
  invoices: () => ['billing', 'invoices'] as const,
};

export function useBillingPlans() {
  const { hasValidOrgContext } = useOrgWorkspaceContext();

  return useQuery({
    queryKey: billingKeys.plans(),
    queryFn: () => billingApi.listPlans().then((r) => r.data.data!),
    enabled: hasValidOrgContext,
  });
}

export function useBillingSubscription() {
  const { hasValidOrgContext } = useOrgWorkspaceContext();

  return useQuery({
    queryKey: billingKeys.subscription(),
    queryFn: () => billingApi.getSubscription().then((r) => r.data.data!),
    enabled: hasValidOrgContext,
  });
}

export function useBillingEntitlements() {
  const { hasValidOrgContext } = useOrgWorkspaceContext();

  return useQuery({
    queryKey: billingKeys.entitlements(),
    queryFn: () => billingApi.getEntitlements().then((r) => r.data.data!),
    enabled: hasValidOrgContext,
  });
}

export function useBillingInvoices() {
  const { hasValidOrgContext } = useOrgWorkspaceContext();

  return useQuery({
    queryKey: billingKeys.invoices(),
    queryFn: () => billingApi.listInvoices().then((r) => r.data),
    enabled: hasValidOrgContext,
  });
}

export function useCreateCheckoutSession() {
  return useMutation({
    mutationFn: (planId: string) => billingApi.createCheckoutSession(planId),
  });
}

export function useCreatePortalSession() {
  return useMutation({
    mutationFn: () => billingApi.createPortalSession(),
  });
}

export function useReconcileUsage() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => billingApi.reconcileUsage(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: billingKeys.all });
      queryClient.invalidateQueries({ queryKey: ['analytics'] });
    },
  });
}
