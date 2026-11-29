'use client';

import { useActionState, useId, useState } from 'react';
import { Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  sendCommandsAction,
  type LicensingActionResult,
} from '@/modules/licensing/actions';
import {
  COMMAND_DEFINITIONS,
  DEVICE_COMMAND_TYPES,
  type DeviceCommandType,
} from '@/modules/licensing/types';

export function CommandComposerForm({
  machineIds,
  defaultType = 'force_sync',
  defaultIsLocked = false,
  targetSummary,
}: {
  machineIds: string[];
  defaultType?: DeviceCommandType;
  defaultIsLocked?: boolean;
  targetSummary?: string;
}) {
  const initialCommand: DeviceCommandType =
    defaultIsLocked && defaultType === 'lock' ? 'unlock' : defaultType;
  const [type, setType] = useState<DeviceCommandType>(initialCommand);
  const [confirmDestructive, setConfirmDestructive] = useState(false);
  const [state, action, pending] = useActionState<
    LicensingActionResult | null,
    FormData
  >(sendCommandsAction, null);

  const selectId = useId();
  const reasonId = useId();
  const definition = COMMAND_DEFINITIONS[type];

  const availableCommands = DEVICE_COMMAND_TYPES;
  const disabledSubmit =
    pending ||
    machineIds.length === 0 ||
    (definition.destructive && !confirmDestructive);

  return (
    <form action={action} className="space-y-3">
      {machineIds.map((id) => (
        <input key={id} type="hidden" name="machineIds" value={id} />
      ))}

      {targetSummary && (
        <p className="rounded-xl bg-background px-3 py-2 text-xs text-muted-foreground">
          {targetSummary}
        </p>
      )}

      <div className="space-y-1.5">
        <label
          htmlFor={selectId}
          className="block text-xs font-medium text-foreground"
        >
          Command
        </label>
        <select
          id={selectId}
          name="type"
          value={type}
          onChange={(e) => {
            setType(e.target.value as DeviceCommandType);
            setConfirmDestructive(false);
          }}
          className="h-9 w-full min-w-0 rounded-xl border border-input bg-background px-3 text-sm text-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 focus-visible:outline-none"
        >
          {availableCommands.map((cmdType) => (
            <option key={cmdType} value={cmdType}>
              {COMMAND_DEFINITIONS[cmdType].label}
            </option>
          ))}
        </select>
        <p className="text-xs leading-relaxed text-muted-foreground">
          {definition.description}
        </p>
      </div>

      {type === 'message' && (
        <div className="space-y-2.5 rounded-xl border bg-background p-3">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className="grid gap-1 text-xs font-medium text-foreground">
              <span>Banner title</span>
              <Input
                name="messageTitle"
                placeholder="Notice from Kodernet"
                maxLength={120}
              />
            </label>
            <label className="grid gap-1 text-xs font-medium text-foreground">
              <span>Severity</span>
              <select
                name="messageSeverity"
                defaultValue="info"
                className="h-9 min-w-0 rounded-xl border border-input bg-background px-3 text-sm text-foreground"
              >
                <option value="info">Info</option>
                <option value="warning">Warning</option>
                <option value="critical">Critical</option>
              </select>
            </label>
          </div>
          <label className="grid gap-1 text-xs font-medium text-foreground">
            <span>Message body</span>
            <textarea
              name="messageBody"
              required
              maxLength={2000}
              rows={3}
              placeholder="Write instructions to show on the POS terminal..."
              className="w-full min-w-0 rounded-xl border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 focus-visible:outline-none"
            />
          </label>
        </div>
      )}

      {type === 'extend_trial' && (
        <label className="grid gap-1 text-xs font-medium text-foreground">
          <span>Trial days to add (1 - 365)</span>
          <Input
            name="trialDays"
            type="number"
            min={1}
            max={365}
            defaultValue={7}
            required
          />
        </label>
      )}

      {type === 'lock' && (
        <label className="grid gap-1 text-xs font-medium text-foreground">
          <span>POS lock banner reason</span>
          <Input
            name="lockReason"
            maxLength={400}
            placeholder="Shown on locked POS screen"
          />
        </label>
      )}

      <div className="space-y-1">
        <label
          htmlFor={reasonId}
          className="block text-xs font-medium text-foreground"
        >
          Audit reason {definition.requiresReason ? '(required)' : '(optional)'}
        </label>
        <Input
          id={reasonId}
          name="reason"
          required={definition.requiresReason}
          maxLength={400}
          placeholder="Ticket or support verification note"
        />
      </div>

      {definition.destructive && (
        <label className="flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">
          <input
            type="checkbox"
            checked={confirmDestructive}
            onChange={(e) => setConfirmDestructive(e.target.checked)}
            className="mt-0.5"
          />
          <span>
            Confirm queueing disruptive terminal action ({definition.label}).
          </span>
        </label>
      )}

      <Button
        type="submit"
        variant={definition.destructive ? 'destructive' : 'default'}
        disabled={disabledSubmit}
        className="w-full"
      >
        <Send className="size-3.5" />
        {pending
          ? 'Queueing command…'
          : `Queue ${definition.label.toLowerCase()} (${machineIds.length})`}
      </Button>

      {state && (
        <p
          role="status"
          className={
            state.ok ? 'text-xs text-brand-ink' : 'text-xs text-destructive'
          }
        >
          {state.message}
        </p>
      )}
    </form>
  );
}

export function BroadcastCommandDialog({
  open,
  onOpenChange,
  selectedIds,
  allIds,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedIds: string[];
  allIds: string[];
}) {
  const [scope, setScope] = useState<'selected' | 'all'>(
    selectedIds.length > 0 ? 'selected' : 'all',
  );
  const effectiveScope =
    scope === 'selected' && selectedIds.length === 0 ? 'all' : scope;
  const targets = effectiveScope === 'selected' ? selectedIds : allIds;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg" data-ui="broadcast-command-dialog">
        <DialogHeader>
          <DialogTitle>Queue terminal command</DialogTitle>
          <DialogDescription>
            Commands queue in PostgreSQL and deliver on each terminal’s next
            heartbeat poll.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant={effectiveScope === 'selected' ? 'default' : 'outline'}
              disabled={selectedIds.length === 0}
              onClick={() => setScope('selected')}
            >
              Selected terminals ({selectedIds.length})
            </Button>
            <Button
              type="button"
              size="sm"
              variant={effectiveScope === 'all' ? 'default' : 'outline'}
              disabled={allIds.length === 0}
              onClick={() => setScope('all')}
            >
              All registered terminals ({allIds.length})
            </Button>
          </div>

          <CommandComposerForm
            machineIds={targets}
            defaultType="message"
            targetSummary={
              targets.length === 0
                ? 'No registered devices match yet.'
                : `Targeting ${targets.length} POS installation${targets.length === 1 ? '' : 's'}.`
            }
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}
