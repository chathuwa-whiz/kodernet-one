'use client';

import Link from 'next/link';
import { useActionState, useState } from 'react';
import { ArrowRight, Unlink, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  deleteLicenseAction,
  extendLicenseAction,
  toggleLicenseActiveAction,
  unbindLicenseAction,
  updateLicenseAction,
  type LicensingActionResult,
} from '@/modules/licensing/actions';
import type { LicenseRecord } from '@/modules/licensing/types';
import {
  LicenseStatusPill,
  MaskedKeyControl,
  PlanSummary,
  formatColomboDateTime,
} from './licensing-badges';

export function LicenseInspectorPanel({
  license,
  canManage,
}: {
  license: LicenseRecord;
  canManage: boolean;
}) {
  const [updateState, updateAction, updatePending] = useActionState<
    LicensingActionResult | null,
    FormData
  >(updateLicenseAction, null);
  const [extendState, extendAction, extendPending] = useActionState<
    LicensingActionResult | null,
    FormData
  >(extendLicenseAction, null);
  const [toggleState, toggleAction, togglePending] = useActionState<
    LicensingActionResult | null,
    FormData
  >(toggleLicenseActiveAction, null);
  const [unbindState, unbindAction, unbindPending] = useActionState<
    LicensingActionResult | null,
    FormData
  >(unbindLicenseAction, null);
  const [deleteState, deleteAction, deletePending] = useActionState<
    LicensingActionResult | null,
    FormData
  >(deleteLicenseAction, null);

  const [confirmExtend, setConfirmExtend] = useState(false);

  const isInstallmentPlan = license.type !== 'lifetime';
  const isUnused = !license.machineId && !license.activatedAt;

  return (
    <div className="space-y-5" data-ui="license-inspector">
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <PlanSummary
            type={license.type}
            installmentsPaid={license.installmentsPaid}
            totalInstallments={license.totalInstallments}
          />
          <LicenseStatusPill license={license} />
        </div>

        <MaskedKeyControl
          licenseId={license.id}
          keyMasked={license.keyMasked}
          canReveal={canManage}
        />

        <dl className="grid grid-cols-2 gap-x-3 gap-y-2 rounded-xl bg-background p-3 text-xs">
          <div>
            <dt className="text-muted-foreground">Customer</dt>
            <dd className="mt-0.5 truncate font-medium text-foreground">
              {license.customerName ?? 'Unassigned'}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Bound terminal</dt>
            <dd className="mt-0.5 truncate font-medium text-foreground">
              {license.machineId ? (
                <Link
                  href={`/licensing/devices/${encodeURIComponent(license.machineId)}`}
                  className="inline-flex items-center gap-1 text-brand-ink underline underline-offset-4"
                >
                  {license.deviceNickname ?? license.deviceHostname ?? 'View'}
                  <ArrowRight className="size-3" />
                </Link>
              ) : (
                'Not bound'
              )}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Activated (SLST)</dt>
            <dd className="mt-0.5 text-foreground">
              {formatColomboDateTime(license.activatedAt)}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Expires (SLST)</dt>
            <dd className="mt-0.5 text-foreground">
              {license.type === 'lifetime'
                ? 'Never (lifetime)'
                : formatColomboDateTime(license.expiresAt)}
            </dd>
          </div>
        </dl>
      </div>

      {canManage ? (
        <div className="space-y-3.5">
          <form
            action={updateAction}
            className="space-y-2.5 rounded-xl bg-background p-3.5"
          >
            <input type="hidden" name="licenseId" value={license.id} />
            <input
              type="hidden"
              name="machineId"
              value={license.machineId ?? ''}
            />
            <p className="text-xs font-medium text-foreground">
              Customer & notes
            </p>
            <Input
              name="customerName"
              defaultValue={license.customerName ?? ''}
              maxLength={160}
              placeholder="Customer / store name"
            />
            <Input
              name="notes"
              defaultValue={license.notes ?? ''}
              maxLength={500}
              placeholder="Internal notes"
            />
            <Button
              type="submit"
              size="sm"
              variant="outline"
              disabled={updatePending}
            >
              {updatePending ? 'Saving…' : 'Save details'}
            </Button>
            {updateState && (
              <p
                role="status"
                className={
                  updateState.ok
                    ? 'text-xs text-brand-ink'
                    : 'text-xs text-destructive'
                }
              >
                {updateState.message}
              </p>
            )}
          </form>

          {isInstallmentPlan && license.isActive && (
            <form
              action={extendAction}
              className="space-y-2.5 rounded-xl bg-background p-3.5"
            >
              <input type="hidden" name="licenseId" value={license.id} />
              <input
                type="hidden"
                name="machineId"
                value={license.machineId ?? ''}
              />
              <input
                type="hidden"
                name="expectedInstallmentsPaid"
                value={license.installmentsPaid}
              />
              <div className="space-y-0.5">
                <p className="text-xs font-medium text-foreground">
                  Extend installment entitlement
                </p>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Updates license expiry & installment progress only. Verified
                  cash/bank collections must be recorded separately in Finance.
                </p>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <label className="grid gap-1 text-xs font-medium text-foreground">
                  <span>Cycles</span>
                  <Input
                    name="count"
                    type="number"
                    min={1}
                    max={12}
                    defaultValue={1}
                    required
                  />
                </label>
                <label className="col-span-2 grid gap-1 text-xs font-medium text-foreground">
                  <span>Verification note</span>
                  <Input
                    name="reason"
                    maxLength={400}
                    required
                    placeholder="Bank slip or finance approval ref"
                  />
                </label>
              </div>
              <label className="flex items-start gap-2 rounded-xl bg-background px-3 py-2 text-xs text-foreground">
                <input
                  type="checkbox"
                  checked={confirmExtend}
                  onChange={(e) => setConfirmExtend(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  Confirm extending operational entitlement (non-ledger action).
                </span>
              </label>
              <Button
                type="submit"
                size="sm"
                disabled={extendPending || !confirmExtend}
              >
                {extendPending
                  ? 'Extending…'
                  : `Extend (${license.installmentsPaid}/${license.totalInstallments})`}
              </Button>
              {extendState && (
                <p
                  role="status"
                  className={
                    extendState.ok
                      ? 'text-xs text-brand-ink'
                      : 'text-xs text-destructive'
                  }
                >
                  {extendState.message}
                </p>
              )}
            </form>
          )}

          <div className="space-y-3 rounded-xl bg-background p-3.5">
            <p className="text-xs font-medium text-foreground">
              Key lifecycle
            </p>

            <form action={toggleAction} className="space-y-2">
              <input type="hidden" name="licenseId" value={license.id} />
              <input
                type="hidden"
                name="machineId"
                value={license.machineId ?? ''}
              />
              <input
                type="hidden"
                name="nextActive"
                value={license.isActive ? 'false' : 'true'}
              />
              <Input
                name="reason"
                required
                maxLength={400}
                placeholder={
                  license.isActive
                    ? 'Reason to deactivate key'
                    : 'Reason to reactivate key'
                }
              />
              <Button
                type="submit"
                size="sm"
                variant={license.isActive ? 'destructive' : 'outline'}
                disabled={togglePending}
              >
                {togglePending
                  ? 'Updating…'
                  : license.isActive
                    ? 'Deactivate license'
                    : 'Reactivate license'}
              </Button>
              {toggleState && (
                <p
                  role="status"
                  className={
                    toggleState.ok
                      ? 'text-xs text-brand-ink'
                      : 'text-xs text-destructive'
                  }
                >
                  {toggleState.message}
                </p>
              )}
            </form>

            {license.machineId && (
              <form action={unbindAction} className="space-y-2 pt-1">
                <input type="hidden" name="licenseId" value={license.id} />
                <input
                  type="hidden"
                  name="machineId"
                  value={license.machineId}
                />
                <Input
                  name="reason"
                  required
                  maxLength={400}
                  placeholder="Hardware swap / rebind reason"
                />
                <Button
                  type="submit"
                  size="sm"
                  variant="outline"
                  disabled={unbindPending}
                >
                  <Unlink className="size-3.5" />
                  {unbindPending ? 'Unbinding…' : 'Unbind from hardware'}
                </Button>
                {unbindState && (
                  <p
                    role="status"
                    className={
                      unbindState.ok
                        ? 'text-xs text-brand-ink'
                        : 'text-xs text-destructive'
                    }
                  >
                    {unbindState.message}
                  </p>
                )}
              </form>
            )}

            {isUnused && (
              <form action={deleteAction} className="space-y-2 pt-1">
                <input type="hidden" name="licenseId" value={license.id} />
                <Input
                  name="reason"
                  required
                  maxLength={400}
                  placeholder="Reason to remove unused key"
                />
                <Button
                  type="submit"
                  size="sm"
                  variant="destructive"
                  disabled={deletePending}
                >
                  <Trash2 className="size-3.5" />
                  {deletePending ? 'Deleting…' : 'Delete unused key'}
                </Button>
                {deleteState && (
                  <p
                    role="status"
                    className={
                      deleteState.ok
                        ? 'text-xs text-brand-ink'
                        : 'text-xs text-destructive'
                    }
                  >
                    {deleteState.message}
                  </p>
                )}
              </form>
            )}
          </div>
        </div>
      ) : (
        <p className="rounded-xl bg-background p-3 text-xs text-muted-foreground">
          Read-only access. Grant licensing.manage in Roles to reveal keys or
          modify entitlements.
        </p>
      )}
    </div>
  );
}
