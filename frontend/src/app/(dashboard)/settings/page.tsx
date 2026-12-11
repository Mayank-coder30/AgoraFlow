'use client';

import Link from 'next/link';
import { useAuthStore } from '@/store/auth.store';
import { useCurrentOrganization, useCurrentOrgRole } from '@/features/organizations/hooks/useOrganizations';
import { useBillingEntitlements } from '@/features/billing/hooks/useBilling';
import { ErrorState } from '@/components/ui/error-state';
import { PageSkeleton } from '@/components/ui/page-skeleton';
import { Button } from '@/components/ui/button';
import { ProfileSettingsForm } from '@/features/settings/components/profile-settings-form';
import { WorkspaceSettingsCard } from '@/features/settings/components/workspace-settings-card';
import { SecuritySettingsCard } from '@/features/settings/components/security-settings-card';

export default function SettingsPage() {
  const user = useAuthStore((s) => s.user);
  const { data: org, isLoading, isError, refetch } = useCurrentOrganization();
  const { data: entitlements } = useBillingEntitlements();
  const currentRole = useCurrentOrgRole();

  if (isLoading) return <PageSkeleton variant="detail" />;
  if (isError) return <ErrorState onRetry={refetch} />;

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <header>
        <h1 className="text-2xl font-bold tracking-tight text-neutral-900">Settings</h1>
        <p className="mt-1 text-sm text-neutral-500">
          Manage your profile, workspace context, and security preferences.
        </p>
      </header>

      {user && <ProfileSettingsForm />}

      {org && (
        <WorkspaceSettingsCard
          organization={org}
          currentRole={currentRole}
          isActiveWorkspace
        />
      )}

      {org && (
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-neutral-200 bg-white p-6 shadow-xs">
          <div>
            <h2 className="text-base font-semibold text-neutral-900">
              Subscription &amp; Usage Quotas
            </h2>
            <p className="mt-0.5 text-xs text-neutral-500">
              Plan:{' '}
              <strong className="capitalize text-neutral-800">
                {entitlements?.planId ?? 'free'}
              </strong>
              {entitlements
                ? ` \u00B7 Projects ${entitlements.usage.projects}/${entitlements.maxProjects} \u00B7 Members ${entitlements.usage.members}/${entitlements.maxMembers} \u00B7 AI Jobs ${entitlements.usage.aiJobsMonthly}/${entitlements.maxAiJobsMonthly}`
                : ''}
            </p>
          </div>
          <Link href="/billing">
            <Button type="button" size="sm" variant="secondary">
              Manage Billing
            </Button>
          </Link>
        </section>
      )}

      {user && <SecuritySettingsCard user={user} />}
    </div>
  );
}
