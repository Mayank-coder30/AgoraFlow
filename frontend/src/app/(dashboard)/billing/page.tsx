'use client';

import {
  useBillingEntitlements,
  useBillingInvoices,
  useBillingPlans,
  useBillingSubscription,
  useCreateCheckoutSession,
  useCreatePortalSession,
  useReconcileUsage,
} from '@/features/billing/hooks/useBilling';
import { useCurrentOrgRole } from '@/features/organizations/hooks/useOrganizations';
import { useOrgWorkspaceContext } from '@/features/organizations/hooks/useOrgWorkspaceContext';
import { Button } from '@/components/ui/button';
import { PageSkeleton } from '@/components/ui/page-skeleton';
import { ErrorState } from '@/components/ui/error-state';
import { useToast } from '@/components/toast';
import { getErrorMessage } from '@/lib/utils/error-messages';
import { Role } from '@/types';

const STATUS_BADGES: Record<string, string> = {
  active: 'bg-success-50 text-success-700 ring-1 ring-success-200',
  trialing: 'bg-primary-50 text-primary-700 ring-1 ring-primary-200',
  past_due: 'bg-danger-50 text-danger-700 ring-1 ring-danger-200',
  canceled: 'bg-neutral-100 text-neutral-700 ring-1 ring-neutral-200',
  unpaid: 'bg-danger-50 text-danger-700 ring-1 ring-danger-200',
};

function formatCurrency(cents: number, currency = 'usd'): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: currency.toUpperCase(),
  }).format(cents / 100);
}

function UsageBar({
  label,
  used,
  limit,
}: {
  label: string;
  used: number;
  limit: number;
}) {
  const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  return (
    <div className="rounded-xl border border-neutral-100 bg-neutral-50/70 p-4">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-neutral-600">{label}</span>
        <span className="font-semibold tabular-nums text-neutral-900">
          {used} / {limit}
        </span>
      </div>
      <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-neutral-200/80">
        <div
          className={`h-full rounded-full transition-all ${
            pct >= 90 ? 'bg-danger-500' : pct >= 70 ? 'bg-warning-500' : 'bg-primary-600'
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export default function BillingPage() {
  const toast = useToast();
  const { hasValidOrgContext } = useOrgWorkspaceContext();
  const currentRole = useCurrentOrgRole();
  const isAdmin = currentRole === Role.ADMIN;

  const plansQuery = useBillingPlans();
  const subQuery = useBillingSubscription();
  const entitlementsQuery = useBillingEntitlements();
  const invoicesQuery = useBillingInvoices();

  const checkoutMutation = useCreateCheckoutSession();
  const portalMutation = useCreatePortalSession();
  const reconcileMutation = useReconcileUsage();

  if (!hasValidOrgContext) {
    return (
      <div className="rounded-2xl border border-neutral-200 bg-white p-8 text-center text-sm text-neutral-600">
        Select an active organization workspace to manage billing and plans.
      </div>
    );
  }

  if (plansQuery.isLoading || subQuery.isLoading || entitlementsQuery.isLoading) {
    return <PageSkeleton variant="dashboard" />;
  }

  if (plansQuery.isError || subQuery.isError || entitlementsQuery.isError) {
    const loadError =
      plansQuery.error || subQuery.error || entitlementsQuery.error;
    return (
      <ErrorState
        message={getErrorMessage(loadError as Error)}
        onRetry={() => {
          plansQuery.refetch();
          subQuery.refetch();
          entitlementsQuery.refetch();
        }}
      />
    );
  }

  const plans = plansQuery.data ?? [];
  const sub = subQuery.data;
  const ent = entitlementsQuery.data;
  const invoices = invoicesQuery.data?.data ?? [];
  const stripeConfigured = Boolean(sub?.stripeConfigured);

  async function handleUpgrade(planId: string) {
    try {
      const res = await checkoutMutation.mutateAsync(planId);
      const url = res.data.data?.url;
      if (url) {
        window.location.href = url;
      }
    } catch (err) {
      toast.error({ title: getErrorMessage(err as Error) });
    }
  }

  async function handlePortal() {
    try {
      const res = await portalMutation.mutateAsync();
      const url = res.data.data?.url;
      if (url) {
        window.location.href = url;
      }
    } catch (err) {
      toast.error({ title: getErrorMessage(err as Error) });
    }
  }

  async function handleReconcile() {
    try {
      await reconcileMutation.mutateAsync();
      toast.success({ title: 'Usage counters reconciled with live database totals' });
    } catch (err) {
      toast.error({ title: getErrorMessage(err as Error) });
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header className="flex flex-col gap-4 rounded-2xl border border-neutral-200/80 bg-white px-6 py-6 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div>
          <span className="inline-flex items-center rounded-full bg-primary-50 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-primary-700 ring-1 ring-primary-200">
            Subscription &amp; Quotas
          </span>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-neutral-900">
            Billing &amp; Plan
          </h1>
          <p className="mt-1 text-sm text-neutral-500">
            Manage workspace plan entitlements, Stripe billing portal, AI usage quotas, and invoices.
          </p>
        </div>

        {isAdmin && (
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              loading={reconcileMutation.isPending}
              onClick={handleReconcile}
            >
              Sync Usage
            </Button>
            {sub?.stripeSubscriptionId && (
              <Button
                type="button"
                size="sm"
                loading={portalMutation.isPending}
                disabled={!stripeConfigured}
                onClick={handlePortal}
              >
                Manage Subscription
              </Button>
            )}
          </div>
        )}
      </header>

      {!stripeConfigured && (
        <div className="rounded-xl border border-warning-200 bg-warning-50 px-4 py-3 text-xs text-warning-900">
          Stripe checkout is disabled in this environment (`STRIPE_SECRET_KEY` is not set). Organizations remain active on the local Free plan quota.
        </div>
      )}

      {sub?.status === 'past_due' && (
        <div className="rounded-xl border border-danger-200 bg-danger-50 px-4 py-3 text-xs text-danger-800">
          <strong>Payment past due:</strong> Please update your payment method
          {sub.gracePeriodEndsAt
            ? ` before ${new Date(sub.gracePeriodEndsAt).toLocaleDateString()}`
            : ''}{' '}
          to keep paid plan entitlements.
        </div>
      )}

      {/* Current Usage & AI Quota */}
      {ent && sub && (
        <section className="rounded-2xl border border-neutral-200 bg-white p-6 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-100 pb-4">
            <div className="flex items-center gap-3">
              <h2 className="text-base font-semibold text-neutral-900 capitalize">
                Current Plan: {ent.planId}
              </h2>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase ${
                  STATUS_BADGES[sub.status] ?? STATUS_BADGES.active
                }`}
              >
                {sub.status.replace('_', ' ')}
              </span>
            </div>
            {sub.currentPeriodEnd && (
              <p className="text-xs text-neutral-500">
                {sub.cancelAtPeriodEnd ? 'Cancels on ' : 'Renews on '}
                {new Date(sub.currentPeriodEnd).toLocaleDateString()}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <UsageBar
              label="Projects"
              used={ent.usage.projects}
              limit={ent.maxProjects}
            />
            <UsageBar
              label="Team Members"
              used={ent.usage.members}
              limit={ent.maxMembers}
            />
            <UsageBar
              label="Monthly AI Jobs"
              used={ent.usage.aiJobsMonthly}
              limit={ent.maxAiJobsMonthly}
            />
            <div className="rounded-xl border border-neutral-100 bg-neutral-50/70 p-4">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-neutral-600">Active Tasks</span>
                <span className="font-semibold tabular-nums text-neutral-900">
                  {ent.usage.tasks}
                </span>
              </div>
              <p className="mt-2 text-[11px] text-neutral-500">
                Unlimited active tasks across all workspace projects
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Plan Comparison */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {plans.map((plan) => {
          const isCurrent = ent?.planId === plan.id;
          return (
            <div
              key={plan.id}
              className={`flex flex-col justify-between rounded-2xl border p-6 shadow-xs ${
                isCurrent
                  ? 'border-primary-400 bg-primary-50/20 ring-1 ring-primary-200'
                  : 'border-neutral-200 bg-white'
              }`}
            >
              <div>
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-bold text-neutral-900">{plan.name}</h3>
                  {isCurrent && (
                    <span className="rounded-full bg-primary-100 px-2.5 py-0.5 text-[11px] font-semibold text-primary-800">
                      Current
                    </span>
                  )}
                </div>
                <p className="mt-2 text-2xl font-bold text-neutral-900">
                  {plan.priceMonthly === 0 ? 'Free' : formatCurrency(plan.priceMonthly)}
                  {plan.priceMonthly > 0 && (
                    <span className="text-xs font-normal text-neutral-500"> /month</span>
                  )}
                </p>

                <ul className="mt-4 space-y-2 text-xs text-neutral-700">
                  <li>Up to {plan.maxMembers} team members</li>
                  <li>Up to {plan.maxProjects} active projects</li>
                  <li>{plan.maxAiJobsMonthly} AI analyses per month</li>
                  <li>
                    {plan.features?.ai_analysis ? 'Gemini AI summaries & planning' : 'Manual workflow'}
                  </li>
                  <li>
                    {plan.features?.advanced_reports ? 'Advanced reporting' : 'Standard reporting'}
                  </li>
                </ul>
              </div>

              <div className="mt-6">
                {isCurrent ? (
                  <Button type="button" variant="secondary" className="w-full" disabled>
                    Active Plan
                  </Button>
                ) : plan.priceMonthly > 0 && isAdmin ? (
                  <Button
                    type="button"
                    className="w-full"
                    loading={checkoutMutation.isPending}
                    disabled={!stripeConfigured || checkoutMutation.isPending}
                    onClick={() => handleUpgrade(plan.id)}
                  >
                    Upgrade to {plan.name}
                  </Button>
                ) : (
                  <Button type="button" variant="secondary" className="w-full" disabled>
                    {isAdmin ? 'Manage via Portal' : 'Admin Required'}
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </section>

      {/* Billing History */}
      <section className="rounded-2xl border border-neutral-200 bg-white p-6 shadow-xs space-y-4">
        <div>
          <h2 className="text-base font-semibold text-neutral-900">
            Billing History
          </h2>
          <p className="text-xs text-neutral-500">
            Stripe invoices recorded from subscription payments and renewals
          </p>
        </div>

        {invoicesQuery.isLoading && (
          <div className="h-24 animate-pulse rounded-xl bg-neutral-100" />
        )}

        {!invoicesQuery.isLoading && invoicesQuery.isError && (
          <ErrorState onRetry={invoicesQuery.refetch} />
        )}

        {!invoicesQuery.isLoading && !invoicesQuery.isError && invoices.length === 0 && (
          <p className="text-sm text-neutral-500">
            No invoices recorded yet. Paid subscription invoices will appear here automatically.
          </p>
        )}

        {!invoicesQuery.isLoading && !invoicesQuery.isError && invoices.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-neutral-200 text-xs font-semibold uppercase tracking-wider text-neutral-500">
                  <th className="py-2.5 pr-4">Date</th>
                  <th className="py-2.5 px-3">Invoice</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Amount</th>
                  <th className="py-2.5 pl-3 text-right">Receipt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {invoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-neutral-50/70">
                    <td className="py-3 pr-4 text-xs text-neutral-700">
                      {new Date(inv.paidAt || inv.createdAt).toLocaleDateString()}
                    </td>
                    <td className="py-3 px-3 font-mono text-xs text-neutral-600">
                      {inv.stripeInvoiceId}
                    </td>
                    <td className="py-3 px-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase ${
                          inv.status === 'paid'
                            ? 'bg-success-50 text-success-700'
                            : 'bg-warning-50 text-warning-800'
                        }`}
                      >
                        {inv.status}
                      </span>
                    </td>
                    <td className="py-3 px-3 font-semibold tabular-nums text-neutral-900">
                      {formatCurrency(inv.amountPaid || inv.amountDue, inv.currency)}
                    </td>
                    <td className="py-3 pl-3 text-right text-xs">
                      {inv.hostedInvoiceUrl || inv.invoicePdf ? (
                        <a
                          href={inv.hostedInvoiceUrl || inv.invoicePdf || '#'}
                          target="_blank"
                          rel="noreferrer"
                          className="font-medium text-primary-600 hover:underline"
                        >
                          View Invoice
                        </a>
                      ) : (
                        <span className="text-neutral-400">&mdash;</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
