#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/14c7879d5481dce9b611d3fc9ffe3e0caad99ae39148a341df9b45d37e3a7e14/contract';
import endContract from '../../snapshots/14c7879d5481dce9b611d3fc9ffe3e0caad99ae39148a341df9b45d37e3a7e14/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/3cc5b66fd8356b7e0464a375b36bfb7c0b189404eb97e9fa798b618b7c50b665/contract';
import startContract from '../../snapshots/3cc5b66fd8356b7e0464a375b36bfb7c0b189404eb97e9fa798b618b7c50b665/contract.json' with { type: 'json' };
import {
  Migration,
  MigrationCLI,
  col,
  fn,
  lit,
  primaryKey,
  sql,
} from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'PosDailyStat',
        columns: [
          col('date', 'date', { notNull: true, codecRef: { codecId: 'pg/date-string@1' } }),
          col('machineId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('revenue', 'numeric(14,2)', {
            notNull: true,
            default: lit('0.00'),
            codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 14, scale: 2 } },
          }),
          col('salesCount', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
        ],
        constraints: [primaryKey(['machineId', 'date'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'PosDeviceBranch',
        columns: [
          col('active', 'bool', {
            notNull: true,
            default: lit(true),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('address', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('isDefault', 'bool', {
            notNull: true,
            default: lit(false),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('machineId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('name', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('phone', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('posBranchId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('syncedAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'PosDeviceCommand',
        columns: [
          col('ackedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('createdById', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
          col('deliveredAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('machineId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('payload', 'jsonb', { codecRef: { codecId: 'pg/jsonb@1' } }),
          col('result', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('status', 'text', {
            notNull: true,
            default: lit('pending'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('type', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'PosDeviceUser',
        columns: [
          col('active', 'bool', {
            notNull: true,
            default: lit(true),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('lastLoginAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('machineId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('name', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('posUserId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('role', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('syncedAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('username', 'text', { codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'PosInstallation',
        columns: [
          col('appVersion', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('arch', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('city', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('country', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('cpuModel', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('hostname', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('ipAddress', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('isLocked', 'bool', {
            notNull: true,
            default: lit(false),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('lastHeartbeatAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('lastSeenAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('licenseKey', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('lockReason', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('machineId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('nickname', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('osVersion', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('platform', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('totalRamGb', 'numeric(6,1)', {
            codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 6, scale: 1 } },
          }),
          col('trialStartedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'PosInstallationStats',
        columns: [
          col('appVersion', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('branchCount', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('customerCount', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('dbSizeMb', 'numeric(12,2)', {
            codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 12, scale: 2 } },
          }),
          col('diskFreeGb', 'numeric(10,2)', {
            codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 10, scale: 2 } },
          }),
          col('diskTotalGb', 'numeric(10,2)', {
            codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 10, scale: 2 } },
          }),
          col('lastBackupAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('machineId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('posUserCount', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('productCount', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('ramUsedGb', 'numeric(10,2)', {
            codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 10, scale: 2 } },
          }),
          col('revenueToday', 'numeric(14,2)', {
            notNull: true,
            default: lit('0.00'),
            codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 14, scale: 2 } },
          }),
          col('revenueTotal', 'numeric(14,2)', {
            notNull: true,
            default: lit('0.00'),
            codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 14, scale: 2 } },
          }),
          col('salesToday', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('salesTotal', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('uptimeSeconds', 'int8', { codecRef: { codecId: 'pg/int8number@1' } }),
        ],
        constraints: [primaryKey(['machineId'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'PosLicense',
        columns: [
          col('activatedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('createdById', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
          col('customerName', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('expiresAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('installmentsPaid', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('isActive', 'bool', {
            notNull: true,
            default: lit(true),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('key', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('machineId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('notes', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('type', 'text', {
            notNull: true,
            default: lit('lifetime'),
            codecRef: { codecId: 'pg/text@1' },
          }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'PosRemoteLog',
        columns: [
          col('category', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('level', 'text', {
            notNull: true,
            default: lit('info'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('machineId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('message', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('meta', 'jsonb', { codecRef: { codecId: 'pg/jsonb@1' } }),
          col('posCreatedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.addUnique({
        schema: 'public',
        table: 'PosDeviceBranch',
        constraint: 'PosDeviceBranch_machineId_posBranchId_key',
        columns: ['machineId', 'posBranchId'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'PosDeviceUser',
        constraint: 'PosDeviceUser_machineId_posUserId_key',
        columns: ['machineId', 'posUserId'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'PosInstallation',
        constraint: 'PosInstallation_machineId_key',
        columns: ['machineId'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'PosLicense',
        constraint: 'PosLicense_key_key',
        columns: ['key'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'PosDailyStat',
        index: 'PosDailyStat_machineId_idx_285fc70b',
        columns: ['machineId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'PosDeviceBranch',
        index: 'PosDeviceBranch_machineId_idx_285fc70b',
        columns: ['machineId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'PosDeviceCommand',
        index: 'PosDeviceCommand_createdAt_idx_9575dbd7',
        columns: ['createdAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'PosDeviceCommand',
        index: 'PosDeviceCommand_createdById_idx_8bf640ed',
        columns: ['createdById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'PosDeviceCommand',
        index: 'PosDeviceCommand_machineId_idx_285fc70b',
        columns: ['machineId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'PosDeviceCommand',
        index: 'PosDeviceCommand_machineId_status_idx_5a57f76b',
        columns: ['machineId', 'status'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'PosDeviceUser',
        index: 'PosDeviceUser_machineId_idx_285fc70b',
        columns: ['machineId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'PosInstallation',
        index: 'PosInstallation_lastSeenAt_idx_b69845da',
        columns: ['lastSeenAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'PosInstallation',
        index: 'PosInstallation_licenseKey_idx_e7e2f8a0',
        columns: ['licenseKey'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'PosLicense',
        index: 'PosLicense_createdById_idx_8bf640ed',
        columns: ['createdById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'PosLicense',
        index: 'PosLicense_expiresAt_idx_6b6b8c10',
        columns: ['expiresAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'PosLicense',
        index: 'PosLicense_isActive_idx_77fe3ba1',
        columns: ['isActive'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'PosLicense',
        index: 'PosLicense_machineId_idx_285fc70b',
        columns: ['machineId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'PosRemoteLog',
        index: 'PosRemoteLog_level_createdAt_idx_85b9ef83',
        columns: ['level', 'createdAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'PosRemoteLog',
        index: 'PosRemoteLog_machineId_createdAt_idx_2b757ba6',
        columns: ['machineId', 'createdAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'PosRemoteLog',
        index: 'PosRemoteLog_machineId_idx_285fc70b',
        columns: ['machineId'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'PosDailyStat',
        foreignKey: {
          name: 'PosDailyStat_machineId_fkey',
          columns: ['machineId'],
          references: { schema: 'public', table: 'PosInstallation', columns: ['machineId'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'PosDeviceBranch',
        foreignKey: {
          name: 'PosDeviceBranch_machineId_fkey',
          columns: ['machineId'],
          references: { schema: 'public', table: 'PosInstallation', columns: ['machineId'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'PosDeviceCommand',
        foreignKey: {
          name: 'PosDeviceCommand_machineId_fkey',
          columns: ['machineId'],
          references: { schema: 'public', table: 'PosInstallation', columns: ['machineId'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'PosDeviceCommand',
        foreignKey: {
          name: 'PosDeviceCommand_createdById_fkey',
          columns: ['createdById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'PosDeviceUser',
        foreignKey: {
          name: 'PosDeviceUser_machineId_fkey',
          columns: ['machineId'],
          references: { schema: 'public', table: 'PosInstallation', columns: ['machineId'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'PosInstallationStats',
        foreignKey: {
          name: 'PosInstallationStats_machineId_fkey',
          columns: ['machineId'],
          references: { schema: 'public', table: 'PosInstallation', columns: ['machineId'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'PosLicense',
        foreignKey: {
          name: 'PosLicense_createdById_fkey',
          columns: ['createdById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'PosRemoteLog',
        foreignKey: {
          name: 'PosRemoteLog_machineId_fkey',
          columns: ['machineId'],
          references: { schema: 'public', table: 'PosInstallation', columns: ['machineId'] },
          onDelete: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
