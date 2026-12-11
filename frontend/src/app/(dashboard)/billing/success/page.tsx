'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { billingKeys } from '@/features/billing/hooks/useBilling';

export default function BillingSuccessPage() {
  const queryClient = useQueryClient();

  useEffect(() => {
    queryClient.invalidateQueries({ queryKey: billingKeys.all });
  }, [queryClient]);

  return (
    <div className="mx-auto max-w-lg rounded-2xl border border-success-200 bg-white p-8 text-center shadow-xs">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-success-50 text-xl font-bold text-success-700">
        &#10003;
      </div>
      <h1 className="mt-4 text-xl font-bold text-neutral-900">
        Subscription Updated
      </h1>
      <p className="mt-2 text-sm text-neutral-600">
        Your Stripe checkout succeeded. Plan entitlements and invoices refresh automatically once webhook verification finishes.
      </p>
      <div className="mt-6 flex justify-center gap-3">
        <Link href="/billing">
          <Button type="button">View Billing &amp; Plan</Button>
        </Link>
        <Link href="/">
          <Button type="button" variant="secondary">
            Go to Dashboard
          </Button>
        </Link>
      </div>
    </div>
  );
}
