'use client';

import Link from 'next/link';
import { useActionState, useMemo, useState } from 'react';
import {
  ArrowRight,
  Cpu,
  KeyRound,
  MonitorCheck,
  Plus,
  Search,
  Send,
} from 'lucide-react';
import { cn } from 'cn';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  renameDeviceAction,
  type LicensingActionResult,
} from '@/modules/licensing/actions';
import type {
  DeviceSummaryRecord,
  LicenseRecord,
  LicensingWorkspaceView,
} from '@/modules/licensing/types';
import { BroadcastCommandDialog, CommandComposerForm } from './command-dialog';
import { GenerateKeysDialog } from './generate-keys-dialog';
import { LicenseInspectorPanel } from './license-inspector';
import {
  DeviceStatusPill,
  LicenseStatusPill,
  LogLevelBadge,
  PlanSummary,
  formatColomboCompact,
  formatColomboDateTime,
  formatGb,
  formatLkr,
  formatUptime,
} from './licensing-badges';

type MainTab = 'devices' | 'licenses' | 'logs' | 'audit';
type DeviceFilter = 'all' | 'online' | 'offline' | 'locked';
type LicenseFilter = 'all' | 'active' | 'unused' | 'attention' | 'inactive';
type LogFilter = 'all' | 'errors' | 'warn' | 'info';

function DeviceInspectorPanel({
  device,
  canManage,
  canCommand,
}: {
  device: DeviceSummaryRecord;
  canManage: boolean;
  canCommand: boolean;
}) {
  const [renameState, renameAction, renamePending] = useActionState<
    LicensingActionResult | null,
    FormData
  >(renameDeviceAction, null);

  return (
    <div className="space-y-5" data-ui="device-inspector">
      <div className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="truncate text-base font-medium text-foreground">
              {device.nickname ?? device.hostname ?? 'POS Terminal'}
            </h2>
            <p className="truncate text-xs tabular-nums text-muted-foreground">
              {device.machineId}
            </p>
          </div>
          <DeviceStatusPill status={device.connectionStatus} />
        </div>

        {device.isLocked && (
          <p className="rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            Remote lock active{device.lockReason ? `: ${device.lockReason}` : '.'}
          </p>
        )}

        <dl className="grid grid-cols-2 gap-x-3 gap-y-2.5 rounded-xl bg-background p-3 text-xs">
          <div>
            <dt className="text-muted-foreground">Host / OS</dt>
            <dd className="mt-0.5 truncate text-foreground">
              {device.hostname ?? '-'}
              {device.platform ? ` · ${device.platform}` : ''}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">App version</dt>
            <dd className="mt-0.5 tabular-nums text-foreground">
              {device.appVersion ?? '-'}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Disk free / RAM</dt>
            <dd className="mt-0.5 tabular-nums text-foreground">
              {formatGb(device.diskFreeGb)} / {formatGb(device.ramUsedGb)}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Uptime</dt>
            <dd className="mt-0.5 tabular-nums text-foreground">
              {formatUptime(device.uptimeSeconds)}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Last heartbeat (SLST)</dt>
            <dd className="mt-0.5 text-foreground">
              {formatColomboCompact(device.lastHeartbeatAt ?? device.lastSeenAt)}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">License entitlement</dt>
            <dd className="mt-0.5 truncate text-foreground">
              {device.licenseKeyMasked ?? 'Unlicensed'}
            </dd>
          </div>
        </dl>

        <div className="rounded-xl bg-background p-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium text-foreground">
              Customer POS telemetry
            </span>
            <span className="text-muted-foreground">Shop metrics only</span>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2 tabular-nums">
            <div>
              <p className="text-muted-foreground">Sales today</p>
              <p className="mt-0.5 font-medium text-foreground">
                {device.salesToday} ({formatLkr(device.revenueToday)})
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">Synced catalog / users</p>
              <p className="mt-0.5 font-medium text-foreground">
                {device.productCount} items · {device.posUserCount} staff
              </p>
            </div>
          </div>
        </div>

        <Link
          href={`/licensing/devices/${encodeURIComponent(device.machineId)}`}
          className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-xl bg-brand px-3.5 text-sm font-medium text-brand-foreground transition-opacity hover:opacity-90"
        >
          Open full device console
          <ArrowRight className="size-4" />
        </Link>
      </div>

      {canManage && (
        <form
          key={`rename-${device.machineId}-${device.nickname ?? ''}`}
          action={renameAction}
          className="space-y-2 rounded-xl bg-background p-3.5"
        >
          <input type="hidden" name="machineId" value={device.machineId} />
          <label className="block text-xs font-medium text-foreground">
            Terminal nickname
          </label>
          <div className="flex gap-2">
            <Input
              name="nickname"
              defaultValue={device.nickname ?? ''}
              maxLength={120}
              placeholder="e.g. Kandy Counter 1"
            />
            <Button
              type="submit"
              size="sm"
              variant="outline"
              disabled={renamePending}
            >
              {renamePending ? 'Saving…' : 'Save'}
            </Button>
          </div>
          {renameState && (
            <p
              role="status"
              className={
                renameState.ok
                  ? 'text-xs text-brand-ink'
                  : 'text-xs text-destructive'
              }
            >
              {renameState.message}
            </p>
          )}
        </form>
      )}

      {canCommand && (
        <div className="space-y-2 rounded-xl bg-background p-3.5">
          <p className="text-xs font-medium text-foreground">
            Remote device action
          </p>
          <CommandComposerForm
            key={`cmd-${device.machineId}-${device.isLocked ? 'locked' : 'unlocked'}`}
            machineIds={[device.machineId]}
            defaultType={device.isLocked ? 'unlock' : 'force_sync'}
            defaultIsLocked={device.isLocked}
          />
        </div>
      )}
    </div>
  );
}

export function LicensingControlCenter({
  view,
}: {
  view: LicensingWorkspaceView;
}) {
  const canManage = view.actorPermissions.includes('licensing.manage');
  const canCommand = view.actorPermissions.includes('devices.command');

  const [tab, setTab] = useState<MainTab>('devices');
  const [deviceQuery, setDeviceQuery] = useState('');
  const [deviceFilter, setDeviceFilter] = useState<DeviceFilter>('all');
  const [licenseQuery, setLicenseQuery] = useState('');
  const [licenseFilter, setLicenseFilter] = useState<LicenseFilter>('all');
  const [logQuery, setLogQuery] = useState('');
  const [logFilter, setLogFilter] = useState<LogFilter>('all');

  const [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(
    view.devices[0]?.machineId ?? null,
  );
  const [selectedLicenseId, setSelectedLicenseId] = useState<number | null>(
    view.licenses[0]?.id ?? null,
  );
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);

  const [checkedMachineIds, setCheckedMachineIds] = useState<string[]>([]);
  const [generateOpen, setGenerateOpen] = useState(false);
  const [broadcastOpen, setBroadcastOpen] = useState(false);

  const filteredDevices = useMemo(() => {
    const q = deviceQuery.trim().toLowerCase();
    return view.devices.filter((d) => {
      if (deviceFilter !== 'all' && d.connectionStatus !== deviceFilter) {
        return false;
      }
      if (!q) return true;
      return (
        d.machineId.toLowerCase().includes(q) ||
        (d.nickname ?? '').toLowerCase().includes(q) ||
        (d.hostname ?? '').toLowerCase().includes(q) ||
        (d.licenseCustomerName ?? '').toLowerCase().includes(q) ||
        (d.licenseKeyLast4 ?? '').toLowerCase().includes(q) ||
        (d.ipAddress ?? '').toLowerCase().includes(q)
      );
    });
  }, [view.devices, deviceQuery, deviceFilter]);

  const filteredLicenses = useMemo(() => {
    const q = licenseQuery.trim().toLowerCase();
    return view.licenses.filter((l) => {
      if (licenseFilter === 'active') {
        if (!l.isActive || !l.machineId || l.expired) return false;
      } else if (licenseFilter === 'unused') {
        if (!l.isActive || l.machineId || l.activatedAt) return false;
      } else if (licenseFilter === 'attention') {
        if (!l.isActive || (!l.expired && !l.expiringSoon)) return false;
      } else if (licenseFilter === 'inactive') {
        if (l.isActive) return false;
      }
      if (!q) return true;
      return (
        l.keyLast4.toLowerCase().includes(q) ||
        l.keyMasked.toLowerCase().includes(q) ||
        (l.customerName ?? '').toLowerCase().includes(q) ||
        (l.deviceNickname ?? '').toLowerCase().includes(q) ||
        (l.deviceHostname ?? '').toLowerCase().includes(q) ||
        (l.machineId ?? '').toLowerCase().includes(q) ||
        (l.notes ?? '').toLowerCase().includes(q)
      );
    });
  }, [view.licenses, licenseQuery, licenseFilter]);

  const filteredLogs = useMemo(() => {
    const q = logQuery.trim().toLowerCase();
    return view.logs.filter((entry) => {
      if (logFilter === 'errors') {
        if (entry.level !== 'error' && entry.level !== 'critical') return false;
      } else if (logFilter === 'warn') {
        if (entry.level !== 'warn') return false;
      } else if (logFilter === 'info') {
        if (entry.level !== 'info' && entry.level !== 'debug') return false;
      }
      if (!q) return true;
      return (
        entry.message.toLowerCase().includes(q) ||
        entry.category.toLowerCase().includes(q) ||
        entry.machineId.toLowerCase().includes(q) ||
        (entry.deviceLabel ?? '').toLowerCase().includes(q)
      );
    });
  }, [view.logs, logQuery, logFilter]);

  const selectedDevice: DeviceSummaryRecord | null =
    filteredDevices.find((d) => d.machineId === selectedDeviceId) ??
    view.devices.find((d) => d.machineId === selectedDeviceId) ??
    filteredDevices[0] ??
    null;

  const selectedLicense: LicenseRecord | null =
    filteredLicenses.find((l) => l.id === selectedLicenseId) ??
    view.licenses.find((l) => l.id === selectedLicenseId) ??
    filteredLicenses[0] ??
    null;

  const allDeviceIds = useMemo(
    () => view.devices.map((d) => d.machineId),
    [view.devices],
  );

  function toggleCheckedDevice(machineId: string) {
    setCheckedMachineIds((prev) =>
      prev.includes(machineId)
        ? prev.filter((id) => id !== machineId)
        : [...prev, machineId],
    );
  }

  function handleInspectDevice(machineId: string) {
    setSelectedDeviceId(machineId);
    if (typeof window !== 'undefined' && window.innerWidth < 1280) {
      setMobileSheetOpen(true);
    }
  }

  function handleInspectLicense(licenseId: number) {
    setSelectedLicenseId(licenseId);
    if (typeof window !== 'undefined' && window.innerWidth < 1280) {
      setMobileSheetOpen(true);
    }
  }

  return (
    <div className="space-y-6">
      {/* Live fleet & license readiness strip */}
      <section
        aria-label="Licensing readiness summary"
        data-ui="licensing-summary"
        className="grid grid-cols-2 gap-3 lg:grid-cols-4"
      >
        <div className="rounded-2xl bg-muted/45 p-4">
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>Connected terminals</span>
            <MonitorCheck className="size-4 text-brand-ink" />
          </div>
          <p className="mt-2 text-2xl font-medium tabular-nums text-foreground">
            {view.summary.onlineDevices}
            <span className="text-sm font-normal text-muted-foreground">
              {' '}
              / {view.summary.totalDevices} online
            </span>
          </p>
          <p className="mt-1 text-xs tabular-nums text-muted-foreground">
            {view.summary.lockedDevices} locked remotely
          </p>
        </div>

        <div className="rounded-2xl bg-muted/45 p-4">
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>License pool</span>
            <KeyRound className="size-4 text-brand-ink" />
          </div>
          <p className="mt-2 text-2xl font-medium tabular-nums text-foreground">
            {view.summary.activeLicenses}
            <span className="text-sm font-normal text-muted-foreground">
              {' '}
              active of {view.summary.totalLicenses}
            </span>
          </p>
          <p className="mt-1 text-xs tabular-nums text-muted-foreground">
            {view.summary.unusedLicenses} unassigned stock
          </p>
        </div>

        <div className="rounded-2xl bg-muted/45 p-4">
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>Installment renewals</span>
            <Cpu className="size-4 text-muted-foreground" />
          </div>
          <p className="mt-2 text-2xl font-medium tabular-nums text-foreground">
            {view.summary.expiringSoonLicenses}
            <span className="text-sm font-normal text-muted-foreground">
              {' '}
              due within 7d
            </span>
          </p>
          <p className="mt-1 text-xs tabular-nums text-muted-foreground">
            {view.summary.expiredLicenses} currently expired
          </p>
        </div>

        <div className="rounded-2xl bg-muted/45 p-4">
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>Telemetry & queue</span>
            <Send className="size-4 text-muted-foreground" />
          </div>
          <p className="mt-2 text-2xl font-medium tabular-nums text-foreground">
            {view.summary.pendingCommands}
            <span className="text-sm font-normal text-muted-foreground">
              {' '}
              queued cmds
            </span>
          </p>
          <p className="mt-1 text-xs tabular-nums text-muted-foreground">
            {view.summary.errorLogs24h} error logs (24h)
          </p>
        </div>
      </section>

      {/* Primary tabs + operator quick actions */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Tabs
          value={tab}
          onValueChange={(next) => {
            setTab(String(next) as MainTab);
            setMobileSheetOpen(false);
          }}
        >
          <TabsList className="group-data-horizontal/tabs:h-auto min-h-9 w-full flex-wrap justify-start gap-1 rounded-2xl p-1 sm:w-fit sm:rounded-full">
            <TabsTrigger value="devices">
              Devices ({view.summary.totalDevices})
            </TabsTrigger>
            <TabsTrigger value="licenses">
              License keys ({view.summary.totalLicenses})
            </TabsTrigger>
            <TabsTrigger value="logs">
              Logs ({view.logs.length})
            </TabsTrigger>
            <TabsTrigger value="audit">Audit trail</TabsTrigger>
          </TabsList>
        </Tabs>

        <div className="flex flex-wrap items-center gap-2">
          {canCommand && view.devices.length > 0 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setBroadcastOpen(true)}
            >
              <Send className="size-3.5" />
              {checkedMachineIds.length > 0
                ? `Command (${checkedMachineIds.length} selected)`
                : 'Broadcast command'}
            </Button>
          )}
          {canManage && (
            <Button
              type="button"
              size="sm"
              onClick={() => setGenerateOpen(true)}
            >
              <Plus className="size-4" />
              Generate keys
            </Button>
          )}
        </div>
      </div>

      {/* Devices tab */}
      {tab === 'devices' && (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_356px]">
          <div className="min-w-0 space-y-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="relative min-w-0 flex-1 sm:max-w-sm">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={deviceQuery}
                  onChange={(e) => setDeviceQuery(e.target.value)}
                  placeholder="Search hostname, customer, machine ID, last 4..."
                  aria-label="Search registered POS devices"
                  className="pl-9"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(['all', 'online', 'offline', 'locked'] as DeviceFilter[]).map(
                  (filter) => (
                    <Button
                      key={filter}
                      type="button"
                      size="xs"
                      variant={deviceFilter === filter ? 'default' : 'outline'}
                      onClick={() => setDeviceFilter(filter)}
                      className="capitalize"
                    >
                      {filter}
                    </Button>
                  ),
                )}
              </div>
            </div>

            <div
              className="rounded-2xl bg-muted/35 p-2 sm:p-3"
              data-ui="devices-table"
            >
              <Table>
                <TableHeader>
                  <TableRow>
                    {canCommand && (
                      <TableHead className="hidden w-8 sm:table-cell">
                        <span className="sr-only">Select device</span>
                      </TableHead>
                    )}
                    <TableHead>Terminal</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="hidden md:table-cell">
                      Customer & key
                    </TableHead>
                    <TableHead className="hidden sm:table-cell">
                      Activity & telemetry
                    </TableHead>
                    <TableHead className="text-right">Console</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredDevices.map((device) => {
                    const isSelected =
                      selectedDevice?.machineId === device.machineId;
                    const label =
                      device.nickname ?? device.hostname ?? 'POS Terminal';
                    return (
                      <TableRow
                        key={device.machineId}
                        className={cn(isSelected && 'bg-muted/80')}
                      >
                        {canCommand && (
                          <TableCell className="hidden w-8 align-middle sm:table-cell">
                            <input
                              type="checkbox"
                              aria-label={`Select ${label}`}
                              checked={checkedMachineIds.includes(
                                device.machineId,
                              )}
                              onChange={() =>
                                toggleCheckedDevice(device.machineId)
                              }
                            />
                          </TableCell>
                        )}
                        <TableCell className="min-w-0">
                          <button
                            type="button"
                            onClick={() => handleInspectDevice(device.machineId)}
                            className="block max-w-[148px] text-left sm:max-w-[190px]"
                          >
                            <span className="block truncate font-medium text-foreground underline-offset-4 hover:underline">
                              {label}
                            </span>
                            <span className="block truncate text-xs tabular-nums text-muted-foreground">
                              {device.machineId}
                            </span>
                            <span className="mt-0.5 block truncate text-xs text-muted-foreground md:hidden">
                              {device.licenseCustomerName ??
                                device.licenseKeyMasked ??
                                'Unlicensed'}
                            </span>
                          </button>
                        </TableCell>
                        <TableCell>
                          <DeviceStatusPill status={device.connectionStatus} />
                        </TableCell>
                        <TableCell className="hidden md:table-cell">
                          <div className="max-w-[155px] min-w-0">
                            <p className="truncate text-xs font-medium text-foreground">
                              {device.licenseCustomerName ?? 'Unassigned'}
                            </p>
                            <p className="truncate text-xs tabular-nums text-muted-foreground">
                              {device.licenseKeyMasked ?? 'No key'}
                            </p>
                          </div>
                        </TableCell>
                        <TableCell className="hidden sm:table-cell">
                          <div className="text-xs tabular-nums">
                            <p className="whitespace-nowrap text-foreground">
                              {device.salesToday} today ·{' '}
                              {formatLkr(device.revenueToday)}
                            </p>
                            <p className="whitespace-nowrap text-muted-foreground">
                              {formatColomboCompact(
                                device.lastHeartbeatAt ?? device.lastSeenAt,
                              )}{' '}
                              · v{device.appVersion ?? '-'}
                            </p>
                          </div>
                        </TableCell>
                        <TableCell className="text-right">
                          <Link
                            href={`/licensing/devices/${encodeURIComponent(device.machineId)}`}
                            className="inline-flex items-center gap-1 text-xs font-medium text-brand-ink underline-offset-4 hover:underline"
                          >
                            Inspect
                            <ArrowRight className="size-3" />
                          </Link>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>

              {filteredDevices.length === 0 && (
                <p className="px-4 py-8 text-center text-sm text-muted-foreground">
                  {view.devices.length === 0
                    ? 'No POS terminals have registered with Kodernet One yet.'
                    : 'No devices match your current search or filter.'}
                </p>
              )}
            </div>
          </div>

          <aside
            aria-label="Selected terminal inspector"
            className="hidden xl:block"
          >
            <div className="sticky top-20 rounded-2xl bg-muted/45 p-5">
              {selectedDevice ? (
                <DeviceInspectorPanel
                  device={selectedDevice}
                  canManage={canManage}
                  canCommand={canCommand}
                />
              ) : (
                <p className="text-sm text-muted-foreground">
                  Select a registered POS device to inspect hardware health,
                  telemetry, or send commands.
                </p>
              )}
            </div>
          </aside>
        </div>
      )}

      {/* License keys tab */}
      {tab === 'licenses' && (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_390px]">
          <div className="min-w-0 space-y-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="relative min-w-0 flex-1 sm:max-w-sm">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={licenseQuery}
                  onChange={(e) => setLicenseQuery(e.target.value)}
                  placeholder="Search last 4 digits, customer, notes, device..."
                  aria-label="Search license keys"
                  className="pl-9"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'active', label: 'Active' },
                    { id: 'unused', label: 'Unused' },
                    { id: 'attention', label: 'Expiring / expired' },
                    { id: 'inactive', label: 'Deactivated' },
                  ] as { id: LicenseFilter; label: string }[]
                ).map((item) => (
                  <Button
                    key={item.id}
                    type="button"
                    size="xs"
                    variant={licenseFilter === item.id ? 'default' : 'outline'}
                    onClick={() => setLicenseFilter(item.id)}
                  >
                    {item.label}
                  </Button>
                ))}
              </div>
            </div>

            <div
              className="rounded-2xl bg-muted/35 p-2 sm:p-3"
              data-ui="licenses-table"
            >
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>License key</TableHead>
                    <TableHead>Plan</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="hidden md:table-cell">
                      Customer
                    </TableHead>
                    <TableHead className="hidden lg:table-cell">
                      Expires (SLST)
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredLicenses.map((license) => {
                    const isSelected = selectedLicense?.id === license.id;
                    return (
                      <TableRow
                        key={license.id}
                        className={cn(isSelected && 'bg-muted/80')}
                      >
                        <TableCell>
                          <button
                            type="button"
                            onClick={() => handleInspectLicense(license.id)}
                            className="block text-left"
                          >
                            <span className="block text-xs font-medium tabular-nums text-foreground underline-offset-4 hover:underline">
                              {license.keyMasked}
                            </span>
                            <span className="mt-0.5 block truncate text-xs text-muted-foreground md:hidden">
                              {license.customerName ?? 'Unassigned'}
                            </span>
                          </button>
                        </TableCell>
                        <TableCell>
                          <PlanSummary
                            type={license.type}
                            installmentsPaid={license.installmentsPaid}
                            totalInstallments={license.totalInstallments}
                          />
                        </TableCell>
                        <TableCell>
                          <LicenseStatusPill license={license} />
                        </TableCell>
                        <TableCell className="hidden md:table-cell">
                          <div className="max-w-[180px] min-w-0">
                            <p className="truncate text-xs font-medium text-foreground">
                              {license.customerName ?? 'Unassigned'}
                            </p>
                            <p className="truncate text-xs text-muted-foreground">
                              {license.deviceNickname ??
                                license.deviceHostname ??
                                (license.machineId ? 'Bound' : 'Not bound')}
                            </p>
                          </div>
                        </TableCell>
                        <TableCell className="hidden text-xs text-muted-foreground lg:table-cell">
                          {license.type === 'lifetime'
                            ? 'Lifetime'
                            : formatColomboCompact(license.expiresAt)}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>

              {filteredLicenses.length === 0 && (
                <p className="px-4 py-8 text-center text-sm text-muted-foreground">
                  {view.licenses.length === 0
                    ? 'No POS license keys generated yet.'
                    : 'No license keys match your filter.'}
                </p>
              )}
            </div>
          </div>

          <aside
            aria-label="Selected license inspector"
            className="hidden xl:block"
          >
            <div className="sticky top-20 rounded-2xl bg-muted/45 p-5">
              {selectedLicense ? (
                <LicenseInspectorPanel
                  key={`desktop-lic-${selectedLicense.id}-${selectedLicense.installmentsPaid}-${selectedLicense.isActive}`}
                  license={selectedLicense}
                  canManage={canManage}
                />
              ) : (
                <p className="text-sm text-muted-foreground">
                  Select a license key to inspect activation binding, reveal
                  credentials, or extend installment cycles.
                </p>
              )}
            </div>
          </aside>
        </div>
      )}

      {/* Diagnostic logs tab */}
      {tab === 'logs' && (
        <div className="space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative min-w-0 flex-1 sm:max-w-sm">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={logQuery}
                onChange={(e) => setLogQuery(e.target.value)}
                placeholder="Search message, category, or terminal..."
                aria-label="Search POS remote logs"
                className="pl-9"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'all', label: 'All levels' },
                  { id: 'errors', label: 'Errors & critical' },
                  { id: 'warn', label: 'Warnings' },
                  { id: 'info', label: 'Info / debug' },
                ] as { id: LogFilter; label: string }[]
              ).map((item) => (
                <Button
                  key={item.id}
                  type="button"
                  size="xs"
                  variant={logFilter === item.id ? 'default' : 'outline'}
                  onClick={() => setLogFilter(item.id)}
                >
                  {item.label}
                </Button>
              ))}
            </div>
          </div>

          <div
            className="rounded-2xl bg-muted/35 p-2 sm:p-3"
            data-ui="logs-table"
          >
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Level</TableHead>
                  <TableHead>Terminal</TableHead>
                  <TableHead className="hidden md:table-cell">
                    Category
                  </TableHead>
                  <TableHead>Message</TableHead>
                  <TableHead className="hidden sm:table-cell">
                    Recorded (SLST)
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredLogs.map((entry) => (
                  <TableRow key={entry.id}>
                    <TableCell>
                      <LogLevelBadge level={entry.level} />
                    </TableCell>
                    <TableCell>
                      <Link
                        href={`/licensing/devices/${encodeURIComponent(entry.machineId)}`}
                        className="block max-w-[140px] truncate text-xs font-medium text-brand-ink underline-offset-4 hover:underline"
                      >
                        {entry.deviceLabel ?? entry.machineId}
                      </Link>
                    </TableCell>
                    <TableCell className="hidden text-xs text-muted-foreground md:table-cell">
                      {entry.category}
                    </TableCell>
                    <TableCell className="max-w-[360px]">
                      <p className="truncate text-xs text-foreground">
                        {entry.message}
                      </p>
                      {entry.meta && (
                        <code className="mt-0.5 block truncate text-xs text-muted-foreground">
                          {entry.meta}
                        </code>
                      )}
                    </TableCell>
                    <TableCell className="hidden text-xs text-muted-foreground sm:table-cell">
                      {formatColomboCompact(
                        entry.posCreatedAt ?? entry.createdAt,
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {filteredLogs.length === 0 && (
              <p className="px-4 py-8 text-center text-sm text-muted-foreground">
                No remote terminal logs match your filter.
              </p>
            )}
          </div>
        </div>
      )}

      {/* Audit log tab */}
      {tab === 'audit' && (
        <div
          className="rounded-2xl bg-muted/35 p-2 sm:p-3"
          data-ui="licensing-audit-table"
        >
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Action</TableHead>
                <TableHead className="hidden sm:table-cell">Actor</TableHead>
                <TableHead className="hidden md:table-cell">Target</TableHead>
                <TableHead>Reason</TableHead>
                <TableHead>Time (SLST)</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {view.audit.map((entry) => (
                <TableRow key={entry.id}>
                  <TableCell className="text-xs font-medium text-foreground">
                    {entry.action}
                  </TableCell>
                  <TableCell className="hidden text-xs text-foreground sm:table-cell">
                    {entry.actorName ?? 'POS client endpoint'}
                  </TableCell>
                  <TableCell className="hidden max-w-[180px] truncate text-xs tabular-nums text-muted-foreground md:table-cell">
                    {entry.target}
                  </TableCell>
                  <TableCell className="max-w-[300px] truncate text-xs text-foreground">
                    {entry.reason}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {formatColomboDateTime(entry.createdAt)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {view.audit.length === 0 && (
            <p className="px-4 py-8 text-center text-sm text-muted-foreground">
              No licensing or device events audited yet.
            </p>
          )}
        </div>
      )}

      {/* Responsive mobile/tablet inspector sheet */}
      <Sheet open={mobileSheetOpen} onOpenChange={setMobileSheetOpen}>
        <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-md">
          <SheetHeader>
            <SheetTitle>
              {tab === 'licenses' ? 'License inspector' : 'Terminal inspector'}
            </SheetTitle>
            <SheetDescription>
              {tab === 'licenses'
                ? 'Inspect key binding, reveal secret on demand, or adjust installments.'
                : 'Inspect device health, rename terminal, or send a command.'}
            </SheetDescription>
          </SheetHeader>
          <div className="px-4 pb-6">
            {tab === 'licenses' && selectedLicense ? (
              <LicenseInspectorPanel
                key={`sheet-lic-${selectedLicense.id}-${selectedLicense.installmentsPaid}-${selectedLicense.isActive}`}
                license={selectedLicense}
                canManage={canManage}
              />
            ) : selectedDevice ? (
              <DeviceInspectorPanel
                device={selectedDevice}
                canManage={canManage}
                canCommand={canCommand}
              />
            ) : null}
          </div>
        </SheetContent>
      </Sheet>

      {canManage && (
        <GenerateKeysDialog open={generateOpen} onOpenChange={setGenerateOpen} />
      )}
      {canCommand && (
        <BroadcastCommandDialog
          open={broadcastOpen}
          onOpenChange={setBroadcastOpen}
          selectedIds={checkedMachineIds}
          allIds={allDeviceIds}
        />
      )}
    </div>
  );
}
