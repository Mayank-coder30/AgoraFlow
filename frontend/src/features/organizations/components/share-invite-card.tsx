'use client';

import { useState } from 'react';
import { Link2, RefreshCw } from 'lucide-react';
import { useCreateShareLink } from '@/features/organizations/hooks/useOrganizations';
import { Role, type ShareInviteLink } from '@/types';
import { getErrorMessage } from '@/lib/utils/error-messages';
import { formatDate } from '@/lib/utils';
import { useToast } from '@/components/toast';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/select';
import { IconCopy, IconCheck } from '@/components/icons';

export function ShareInviteCard() {
  const createShareLink = useCreateShareLink();
  const toast = useToast();

  const [role, setRole] = useState<Role>(Role.MEMBER);
  const [maxUses, setMaxUses] = useState<number>(25);
  const [generated, setGenerated] = useState<ShareInviteLink | null>(null);
  const [copied, setCopied] = useState(false);

  const shareUrl =
    generated && typeof window !== 'undefined'
      ? `${window.location.origin}/invite/${generated.token}`
      : generated
        ? `/invite/${generated.token}`
        : '';

  async function handleGenerate() {
    try {
      const res = await createShareLink.mutateAsync({
        role,
        maxUses,
        expiresInDays: 7,
      });
      const data = res.data.data;
      if (data) {
        setGenerated(data);
        toast.success({
          title: 'Shareable invite link ready',
          description: `Valid for 7 days (up to ${data.maxUses} uses). Previous share links were replaced.`,
        });
      }
    } catch (err) {
      toast.error({
        title: 'Could not generate invite link',
        description: err instanceof Error ? getErrorMessage(err) : 'Please try again.',
      });
    }
  }

  function handleCopy() {
    if (!shareUrl) return;
    void navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  return (
    <Card className="mt-6 rounded-2xl border-neutral-200/80 p-5 shadow-xs">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-50 text-primary-600">
            <Link2 className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-neutral-900">Shareable invite link</h3>
            <p className="mt-0.5 text-xs text-neutral-500">
              Generate a multi-use onboarding link for teammates. Generating a new link revokes older share links.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="w-28">
            <Select
              value={role}
              onChange={(v) => setRole(v as Role)}
              options={[
                { value: Role.MEMBER, label: 'Member' },
                { value: Role.ADMIN, label: 'Admin' },
              ]}
            />
          </div>
          <div className="w-28">
            <Select
              value={String(maxUses)}
              onChange={(v) => setMaxUses(Number(v))}
              options={[
                { value: '10', label: '10 uses' },
                { value: '25', label: '25 uses' },
                { value: '100', label: '100 uses' },
              ]}
            />
          </div>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            loading={createShareLink.isPending}
            onClick={handleGenerate}
            leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
          >
            {generated ? 'Rotate link' : 'Generate link'}
          </Button>
        </div>
      </div>

      {generated && (
        <div className="mt-4 flex flex-col gap-2 rounded-xl border border-neutral-200 bg-neutral-50/80 p-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 flex-1">
            <p className="truncate font-mono text-xs text-neutral-800">{shareUrl}</p>
            <p className="mt-0.5 text-[11px] text-neutral-500">
              Role: <span className="capitalize">{generated.role}</span> · Max uses: {generated.maxUses} · Expires{' '}
              {formatDate(generated.expiresAt)}
            </p>
          </div>
          <Button
            type="button"
            size="xs"
            variant="primary"
            onClick={handleCopy}
            leftIcon={copied ? <IconCheck className="h-3.5 w-3.5" /> : <IconCopy className="h-3.5 w-3.5" />}
          >
            {copied ? 'Copied' : 'Copy link'}
          </Button>
        </div>
      )}
    </Card>
  );
}
