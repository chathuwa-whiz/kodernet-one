'use client';

import Link from 'next/link';
import { useActionState, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  HardDrive,
  History,
  KeyRound,
  Send,
  Users,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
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
import type { DeviceDetailView } from '@/modules/licensing/types';
import { SupportSummaryPanel } from '@/components/support/support-summary-panel';
import { CommandComposerForm } from './command-dialog';
import { LicenseInspectorPanel } from './license-inspector';
import {
  CommandStatusBadge,
  DeviceStatusPill,
  LogLevelBadge,
  formatColomboDateTime,
  formatGb,
  formatLkr,
  formatUptime,
} from './licensing-badges';

type DetailTab = 'commands' | 'telemetry' | 'org' | 'logs' | 'license';

export function DeviceDetailConsole({ view }: { view: DeviceDetailView }) {
  const { device, license } = view;
  const canManage = view.actorPermissions.includes('licensing.manage');
  const canCommand = view.actorPermissions.includes('devices.command');

  const [tab, setTab] = useState<DetailTab>('commands');
  const [renameState, renameAction, renamePending] = useActionState<
    LicensingActionResult | null,
    FormData
  >(renameDeviceAction, null);

  const maxDailyRevenue = useMemo(() => {
    const nums = view.dailyTelemetry.map((d) => Number(d.revenue) || 0);
    return Math.max(1, ...nums);
  }, [view.dailyTelemetry]);

  return (
    <div className="space-y-6">
      {/* Navigation bar & terminal title */}
      <div className="flex flex-col gap-4 rounded-2xl bg-muted/45 p-5 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-2">
          <Link
            href="/licensing"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" />
            Back to Licensing & Devices
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-xl font-medium tracking-tight text-foreground">
              {device.nickname ?? device.hostname ?? 'POS Terminal'}
            </h2>
            <DeviceStatusPill status={device.connectionStatus} />
          </div>
          <p className="break-all text-xs tabular-nums text-muted-foreground">
            Machine ID: {device.machineId}
          </p>
        </div>

        {canManage && (
          <form
            action={renameAction}
            className="flex w-full flex-col gap-2 sm:w-auto sm:min-w-[260px]"
          >
            <input type="hidden" name="machineId" value={device.machineId} />
            <label className="text-xs font-medium text-foreground">
              Terminal nickname
            </label>
            <div className="flex gap-2">
              <Input
                name="nickname"
                defaultValue={device.nickname ?? ''}
                maxLength={120}
                placeholder="Assign branch/counter label"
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
      </div>

      {device.isLocked && (
        <div
          role="alert"
          className="rounded-2xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive"
        >
          Remote lock is currently enforced on this terminal
          {device.lockReason ? `: ${device.lockReason}` : '.'}
        </div>
      )}

      {/* 4 Hardware & Telemetry Cards */}
      <section
        aria-label="Hardware health and customer POS telemetry"
        data-ui="device-telemetry-cards"
        className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
      >
        <div className="rounded-2xl bg-muted/45 p-4 text-xs">
          <div className="flex items-center justify-between text-muted-foreground">
            <span>Host environment</span>
            <HardDrive className="size-4" />
          </div>
          <p className="mt-2 truncate text-sm font-medium text-foreground">
            {device.hostname ?? 'Unknown host'}
          </p>
          <p className="mt-1 text-muted-foreground">
            {[device.platform, device.arch, device.appVersion ? `POS v${device.appVersion}` : null]
              .filter(Boolean)
              .join(' · ') || '-'}
          </p>
          <p className="mt-1 truncate text-muted-foreground">
            IP: {device.ipAddress ?? '-'}
          </p>
        </div>

        <div className="rounded-2xl bg-muted/45 p-4 text-xs">
          <div className="flex items-center justify-between text-muted-foreground">
            <span>System health</span>
            <History className="size-4" />
          </div>
          <p className="mt-2 text-sm font-medium tabular-nums text-foreground">
            Disk {formatGb(device.diskFreeGb)} / {formatGb(device.diskTotalGb)}
          </p>
          <p className="mt-1 tabular-nums text-muted-foreground">
            RAM used {formatGb(device.ramUsedGb)} · DB{' '}
            {device.dbSizeMb ? `${device.dbSizeMb} MB` : '-'}
          </p>
          <p className="mt-1 text-muted-foreground">
            Uptime {formatUptime(device.uptimeSeconds)} · Backup{' '}
            {formatColomboDateTime(device.lastBackupAt)}
          </p>
        </div>

        <div className="rounded-2xl bg-muted/45 p-4 text-xs">
          <div className="flex items-center justify-between text-muted-foreground">
            <span>Customer POS telemetry</span>
            <Users className="size-4 text-brand-ink" />
          </div>
          <p className="mt-2 text-sm font-medium tabular-nums text-foreground">
            {device.salesToday} today · {formatLkr(device.revenueToday)}
          </p>
          <p className="mt-1 tabular-nums text-muted-foreground">
            Lifetime shop total: {device.salesTotal} sales (
            {formatLkr(device.revenueTotal)})
          </p>
          <p className="mt-1 text-muted-foreground">
            Customer shop figures, not Kodernet revenue
          </p>
        </div>

        <div className="rounded-2xl bg-muted/45 p-4 text-xs">
          <div className="flex items-center justify-between text-muted-foreground">
            <span>Synced POS state</span>
            <Building2 className="size-4" />
          </div>
          <p className="mt-2 text-sm font-medium tabular-nums text-foreground">
            {device.posUserCount} users · {device.branchCount} branches
          </p>
          <p className="mt-1 tabular-nums text-muted-foreground">
            {device.productCount} products · {device.customerCount} customers
          </p>
          <p className="mt-1 text-muted-foreground">
            Last seen {formatColomboDateTime(device.lastHeartbeatAt ?? device.lastSeenAt)}
          </p>
        </div>
      </section>

      <Tabs
        value={tab}
        onValueChange={(next) => setTab(String(next) as DetailTab)}
      >
        <TabsList className="group-data-horizontal/tabs:h-auto min-h-9 w-full flex-wrap justify-start gap-1 rounded-2xl p-1 sm:w-fit sm:rounded-full">
          <TabsTrigger value="commands">
            <Send className="mr-1.5 size-3.5" />
            Commands ({view.commands.length})
          </TabsTrigger>
          <TabsTrigger value="telemetry">
            Daily telemetry ({view.dailyTelemetry.length}d)
          </TabsTrigger>
          <TabsTrigger value="org">
            POS users & branches ({view.posUsers.length}/{view.posBranches.length})
          </TabsTrigger>
          <TabsTrigger value="logs">
            Logs & audit ({view.logs.length})
          </TabsTrigger>
          <TabsTrigger value="license">
            <KeyRound className="mr-1.5 size-3.5" />
            License
          </TabsTrigger>
        </TabsList>
      </Tabs>

      {/* Commands & queue history */}
      {tab === 'commands' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[360px_minmax(0,1fr)]">
          <div className="rounded-2xl bg-muted/45 p-5">
            <h3 className="mb-3 text-sm font-medium text-foreground">
              Send remote command
            </h3>
            {canCommand ? (
              <CommandComposerForm
                key={`detail-cmd-${device.isLocked ? 'locked' : 'unlocked'}`}
                machineIds={[device.machineId]}
                defaultType={device.isLocked ? 'unlock' : 'force_sync'}
                defaultIsLocked={device.isLocked}
              />
            ) : (
              <p className="text-xs text-muted-foreground">
                Grant devices.command in Role Matrix to dispatch remote terminal
                commands.
              </p>
            )}
          </div>

          <div
            className="min-w-0 rounded-2xl bg-muted/35 p-3"
            data-ui="device-commands-table"
          >
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Command</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="hidden sm:table-cell">Issued by</TableHead>
                  <TableHead>Timestamps (SLST)</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {view.commands.map((cmd) => (
                  <TableRow key={cmd.id}>
                    <TableCell>
                      <p className="text-xs font-medium text-foreground">
                        {cmd.type}
                      </p>
                      {cmd.payload && cmd.payload !== '{}' && (
                        <code className="mt-0.5 block max-w-[220px] truncate text-xs text-muted-foreground">
                          {cmd.payload}
                        </code>
                      )}
                      {cmd.result && (
                        <p className="mt-0.5 max-w-[220px] truncate text-xs text-muted-foreground">
                          Result: {cmd.result}
                        </p>
                      )}
                    </TableCell>
                    <TableCell>
                      <CommandStatusBadge status={cmd.status} />
                    </TableCell>
                    <TableCell className="hidden text-xs text-foreground sm:table-cell">
                      {cmd.createdByName ?? 'System'}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      <p>Queued: {formatColomboDateTime(cmd.createdAt)}</p>
                      {cmd.ackedAt && (
                        <p>Acked: {formatColomboDateTime(cmd.ackedAt)}</p>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {view.commands.length === 0 && (
              <p className="px-4 py-8 text-center text-sm text-muted-foreground">
                No remote commands have been queued for this terminal.
              </p>
            )}
          </div>
        </div>
      )}

      {/* Daily POS telemetry */}
      {tab === 'telemetry' && (
        <div
          className="rounded-2xl bg-muted/35 p-4"
          data-ui="device-daily-telemetry"
        >
          <p className="mb-3 text-xs text-muted-foreground">
            Daily sales activity reported by this customer POS terminal (read-only
            telemetry).
          </p>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Business date</TableHead>
                <TableHead>Sales count</TableHead>
                <TableHead>Reported POS revenue</TableHead>
                <TableHead className="hidden w-48 sm:table-cell">
                  Relative volume
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {view.dailyTelemetry.map((day) => {
                const ratio = Math.min(
                  100,
                  Math.round(
                    ((Number(day.revenue) || 0) / maxDailyRevenue) * 100,
                  ),
                );
                return (
                  <TableRow key={day.date}>
                    <TableCell className="text-xs font-medium tabular-nums text-foreground">
                      {day.date}
                    </TableCell>
                    <TableCell className="text-xs tabular-nums text-foreground">
                      {day.salesCount}
                    </TableCell>
                    <TableCell className="text-xs tabular-nums text-foreground">
                      {formatLkr(day.revenue)}
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      <div className="h-2 w-full overflow-hidden rounded-full bg-background">
                        <div
                          className="h-full rounded-full bg-brand"
                          style={{ width: `${ratio}%` }}
                        />
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          {view.dailyTelemetry.length === 0 && (
            <p className="px-4 py-8 text-center text-sm text-muted-foreground">
              No daily POS telemetry rows synced yet.
            </p>
          )}
        </div>
      )}

      {/* POS users & branches */}
      {tab === 'org' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="rounded-2xl bg-muted/35 p-4">
            <h3 className="mb-3 text-sm font-medium text-foreground">
              Terminal POS users ({view.posUsers.length})
            </h3>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Username / name</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Last login</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {view.posUsers.map((u) => (
                  <TableRow key={u.id}>
                    <TableCell className="text-xs">
                      <p className="font-medium text-foreground">
                        {u.name ?? u.username}
                      </p>
                      <p className="text-muted-foreground">{u.username}</p>
                    </TableCell>
                    <TableCell className="text-xs text-foreground">
                      {u.role ?? '-'} · {u.active ? 'Active' : 'Inactive'}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {formatColomboDateTime(u.lastLoginAt)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {view.posUsers.length === 0 && (
              <p className="py-6 text-center text-xs text-muted-foreground">
                No synced POS users reported yet.
              </p>
            )}
          </div>

          <div className="rounded-2xl bg-muted/35 p-4">
            <h3 className="mb-3 text-sm font-medium text-foreground">
              Terminal POS branches ({view.posBranches.length})
            </h3>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Branch</TableHead>
                  <TableHead>Contact</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {view.posBranches.map((b) => (
                  <TableRow key={b.id}>
                    <TableCell className="text-xs">
                      <p className="font-medium text-foreground">
                        {b.name ?? b.posBranchId}
                        {b.isDefault ? ' (Default)' : ''}
                      </p>
                      {b.address && (
                        <p className="text-muted-foreground">{b.address}</p>
                      )}
                    </TableCell>
                    <TableCell className="text-xs text-foreground">
                      {b.phone ?? '-'}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {b.active ? 'Active' : 'Inactive'}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {view.posBranches.length === 0 && (
              <p className="py-6 text-center text-xs text-muted-foreground">
                No synced POS branches reported yet.
              </p>
            )}
          </div>
        </div>
      )}

      {/* Device logs + audit */}
      {tab === 'logs' && (
        <div className="space-y-6">
          <div className="rounded-2xl bg-muted/35 p-4">
            <h3 className="mb-3 text-sm font-medium text-foreground">
              Recent diagnostic logs ({view.logs.length})
            </h3>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Level</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead>Message</TableHead>
                  <TableHead>Time (SLST)</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {view.logs.map((entry) => (
                  <TableRow key={entry.id}>
                    <TableCell>
                      <LogLevelBadge level={entry.level} />
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {entry.category}
                    </TableCell>
                    <TableCell className="max-w-[380px] text-xs text-foreground">
                      <p className="break-words">{entry.message}</p>
                      {entry.meta && (
                        <code className="mt-1 block break-all text-xs text-muted-foreground">
                          {entry.meta}
                        </code>
                      )}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {formatColomboDateTime(
                        entry.posCreatedAt ?? entry.createdAt,
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {view.logs.length === 0 && (
              <p className="py-6 text-center text-xs text-muted-foreground">
                No logs received from this device.
              </p>
            )}
          </div>

          <div className="rounded-2xl bg-muted/35 p-4">
            <h3 className="mb-3 text-sm font-medium text-foreground">
              Device & license audit log
            </h3>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Action</TableHead>
                  <TableHead>Actor</TableHead>
                  <TableHead>Reason</TableHead>
                  <TableHead>Time (SLST)</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {view.audit.map((a) => (
                  <TableRow key={a.id}>
                    <TableCell className="text-xs font-medium text-foreground">
                      {a.action}
                    </TableCell>
                    <TableCell className="text-xs text-foreground">
                      {a.actorName ?? 'POS client endpoint'}
                    </TableCell>
                    <TableCell className="text-xs text-foreground">
                      {a.reason}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {formatColomboDateTime(a.createdAt)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {view.audit.length === 0 && (
              <p className="py-6 text-center text-xs text-muted-foreground">
                No audit entries recorded for this device yet.
              </p>
            )}
          </div>
        </div>
      )}

      {/* Bound license tab */}
      {tab === 'license' && (
        <div className="max-w-lg rounded-2xl bg-muted/45 p-5">
          {license ? (
            <LicenseInspectorPanel
              key={`detail-lic-${license.id}-${license.installmentsPaid}-${license.isActive}`}
              license={license}
              canManage={canManage}
            />
          ) : (
            <p className="text-sm text-muted-foreground">
              No license key is currently bound to this terminal. If this store
              is running in trial mode, activate a generated key on the POS
              terminal.
            </p>
          )}
        </div>
      )}

      {view.support && (
        <SupportSummaryPanel
          support={view.support}
          headingId="device-support-heading"
          dataUi="device-support-summary"
          title="Support tickets, installations & warranties"
        />
      )}
    </div>
  );
}
