'use client';

import Link from 'next/link';
import { Button } from '@/components/ui/button';

export default function BillingCancelPage() {
  return (
    <div className="mx-auto max-w-lg rounded-2xl border border-neutral-200 bg-white p-8 text-center shadow-xs">
      <h1 className="text-xl font-bold text-neutral-900">Checkout Canceled</h1>
      <p className="mt-2 text-sm text-neutral-600">
        No charges were made. Your workspace remains on its existing plan.
      </p>
      <div className="mt-6 flex justify-center gap-3">
        <Link href="/billing">
          <Button type="button">Return to Billing</Button>
        </Link>
      </div>
    </div>
  );
}
