#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/95bb5d9eadd47447e3d7f2a18dba99e7d2c8eeeb6093c062e7bbfd9cb4f28695/contract';
import endContract from '../../snapshots/95bb5d9eadd47447e3d7f2a18dba99e7d2c8eeeb6093c062e7bbfd9cb4f28695/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/d6900e28ce4fb17169b69ee30457b64e45a379a8dbd963e557c26652fc65d005/contract';
import startContract from '../../snapshots/d6900e28ce4fb17169b69ee30457b64e45a379a8dbd963e557c26652fc65d005/contract.json' with { type: 'json' };
import {
  Migration,
  MigrationCLI,
  checkExpression,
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
        table: 'SupportInstallationJob',
        columns: [
          col('assignedToId', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
          col('cancelReason', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('cancelledAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('cancelledById', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
          col('completedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('completedById', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
          col('contactName', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('contactPhone', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('createdById', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('customerId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('handoverNote', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('machineId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('notes', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('orderId', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
          col('scheduledDate', 'date', {
            notNull: true,
            codecRef: { codecId: 'pg/date-string@1' },
          }),
          col('siteAddress', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('startedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('status', 'text', {
            notNull: true,
            default: lit('scheduled'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('version', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'SupportInstallationJob_status_check_ec511b8b',
            sql`"status" IN ('scheduled', 'in_progress', 'completed', 'cancelled')`,
          ),
          checkExpression(
            'support_install_cancelled_fefe30aa',
            sql`status <> 'cancelled' OR ("cancelledAt" IS NOT NULL AND "cancelledById" IS NOT NULL AND "cancelReason" IS NOT NULL)`,
          ),
          checkExpression(
            'support_install_completed_41e9b8d0',
            sql`status <> 'completed' OR ("machineId" IS NOT NULL AND "completedAt" IS NOT NULL AND "completedById" IS NOT NULL AND "handoverNote" IS NOT NULL)`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'SupportTicket',
        columns: [
          col('assignedToId', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
          col('category', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('closedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('createdById', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('customerId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('description', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('installationJobId', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
          col('machineId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('priority', 'text', {
            notNull: true,
            default: lit('normal'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('resolutionNote', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('resolvedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('slaDueAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('status', 'text', {
            notNull: true,
            default: lit('open'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('subject', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('version', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('warrantyId', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'SupportTicket_category_check_87fb6647',
            sql`"category" IN ('pos_software', 'hardware_fault', 'license_sync', 'installation_setup', 'billing_account', 'other')`,
          ),
          checkExpression(
            'SupportTicket_priority_check_f8340615',
            sql`"priority" IN ('low', 'normal', 'high', 'urgent')`,
          ),
          checkExpression(
            'SupportTicket_status_check_8e008169',
            sql`"status" IN ('open', 'in_progress', 'waiting_customer', 'resolved', 'closed')`,
          ),
          checkExpression(
            'support_ticket_closed_49cc92f5',
            sql`status <> 'closed' OR "closedAt" IS NOT NULL`,
          ),
          checkExpression(
            'support_ticket_resolved_e978053d',
            sql`status NOT IN ('resolved', 'closed') OR ("resolvedAt" IS NOT NULL AND "resolutionNote" IS NOT NULL)`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'SupportTicketEvent',
        columns: [
          col('actorId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('fromStatus', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('kind', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('note', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('ticketId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('toStatus', 'text', { codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'SupportTicketEvent_fromStatus_check_d4cdc10d',
            sql`"fromStatus" IN ('open', 'in_progress', 'waiting_customer', 'resolved', 'closed')`,
          ),
          checkExpression(
            'SupportTicketEvent_kind_check_0e3c9e28',
            sql`"kind" IN ('created', 'status_changed', 'assigned', 'priority_changed', 'note', 'installation_linked', 'warranty_linked')`,
          ),
          checkExpression(
            'SupportTicketEvent_toStatus_check_ea700bfb',
            sql`"toStatus" IN ('open', 'in_progress', 'waiting_customer', 'resolved', 'closed')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'SupportWarranty',
        columns: [
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('createdById', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('customerId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('endDate', 'date', { notNull: true, codecRef: { codecId: 'pg/date-string@1' } }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('itemName', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('machineId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('notes', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('orderId', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
          col('productId', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
          col('serialNumber', 'character varying(80)', {
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 80 } },
          }),
          col('startDate', 'date', { notNull: true, codecRef: { codecId: 'pg/date-string@1' } }),
          col('status', 'text', {
            notNull: true,
            default: lit('active'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('version', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('voidReason', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('voidedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('voidedById', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
          col('warrantyMonths', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'SupportWarranty_status_check_f8daa8db',
            sql`"status" IN ('active', 'void')`,
          ),
          checkExpression(
            'support_warranty_terms_0783aa3d',
            sql`"endDate" >= "startDate" AND "warrantyMonths" >= 1 AND "warrantyMonths" <= 120`,
          ),
          checkExpression(
            'support_warranty_void_756a175b',
            sql`status <> 'void' OR ("voidedById" IS NOT NULL AND "voidedAt" IS NOT NULL AND "voidReason" IS NOT NULL)`,
          ),
        ],
      }),
      this.createIndex({
        schema: 'public',
        table: 'SupportInstallationJob',
        index: 'SupportInstallationJob_assignedToId_idx_45a131c2',
        columns: ['assignedToId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'SupportInstallationJob',
        index: 'SupportInstallationJob_assignedToId_status_idx_06a25d86',
        columns: ['assignedToId', 'status'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'SupportInstallationJob',
        index: 'SupportInstallationJob_cancelledById_idx_03ce7bea',
        columns: ['cancelledById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'SupportInstallationJob',
        index: 'SupportInstallationJob_completedById_idx_47fde12d',
        columns: ['completedById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'SupportInstallationJob',
        index: 'SupportInstallationJob_createdById_idx_8bf640ed',
        columns: ['createdById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'SupportInstallationJob',
        index: 'SupportInstallationJob_customerId_createdAt_idx_f10a1fb1',
        columns: ['customerId', 'createdAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'SupportInstallationJob',
        index: 'SupportInstallationJob_customerId_idx_b2a8a46c',
        columns: ['customerId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'SupportInstallationJob',
        index: 'SupportInstallationJob_machineId_idx_285fc70b',
        columns: ['machineId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'SupportInstallationJob',
        index: 'SupportInstallationJob_orderId_idx_d284871b',
        columns: ['orderId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'SupportInstallationJob',
        index: 'SupportInstallationJob_status_scheduledDate_idx_b684f30b',
        columns: ['status', 'scheduledDate'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'SupportTicket',
        index: 'SupportTicket_assignedToId_idx_45a131c2',
        columns: ['assignedToId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'SupportTicket',
        index: 'SupportTicket_assignedToId_status_idx_06a25d86',
        columns: ['assignedToId', 'status'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'SupportTicket',
        index: 'SupportTicket_createdById_idx_8bf640ed',
        columns: ['createdById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'SupportTicket',
        index: 'SupportTicket_customerId_createdAt_idx_f10a1fb1',
        columns: ['customerId', 'createdAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'SupportTicket',
        index: 'SupportTicket_customerId_idx_b2a8a46c',
        columns: ['customerId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'SupportTicket',
        index: 'SupportTicket_installationJobId_idx_6a238caf',
        columns: ['installationJobId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'SupportTicket',
        index: 'SupportTicket_machineId_idx_285fc70b',
        columns: ['machineId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'SupportTicket',
        index: 'SupportTicket_machineId_status_idx_5a57f76b',
        columns: ['machineId', 'status'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'SupportTicket',
        index: 'SupportTicket_status_slaDueAt_idx_e9ec80d1',
        columns: ['status', 'slaDueAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'SupportTicket',
        index: 'SupportTicket_warrantyId_idx_a02c4d25',
        columns: ['warrantyId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'SupportTicketEvent',
        index: 'SupportTicketEvent_actorId_idx_a58f6b4b',
        columns: ['actorId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'SupportTicketEvent',
        index: 'SupportTicketEvent_ticketId_createdAt_idx_bc482a25',
        columns: ['ticketId', 'createdAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'SupportTicketEvent',
        index: 'SupportTicketEvent_ticketId_idx_2fe526c3',
        columns: ['ticketId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'SupportWarranty',
        index: 'SupportWarranty_createdById_idx_8bf640ed',
        columns: ['createdById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'SupportWarranty',
        index: 'SupportWarranty_customerId_idx_b2a8a46c',
        columns: ['customerId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'SupportWarranty',
        index: 'SupportWarranty_customerId_status_idx_2986b558',
        columns: ['customerId', 'status'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'SupportWarranty',
        index: 'SupportWarranty_endDate_status_idx_bd1d714b',
        columns: ['endDate', 'status'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'SupportWarranty',
        index: 'SupportWarranty_machineId_idx_285fc70b',
        columns: ['machineId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'SupportWarranty',
        index: 'SupportWarranty_orderId_idx_d284871b',
        columns: ['orderId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'SupportWarranty',
        index: 'SupportWarranty_productId_idx_5858600a',
        columns: ['productId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'SupportWarranty',
        index: 'SupportWarranty_voidedById_idx_f2001ee2',
        columns: ['voidedById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'SupportWarranty',
        index: 'support_warranty_active_serial_a69dac35',
        columns: ['serialNumber'],
        extras: { where: sql`status = 'active' AND "serialNumber" IS NOT NULL`, unique: true },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'SupportInstallationJob',
        foreignKey: {
          name: 'SupportInstallationJob_customerId_fkey',
          columns: ['customerId'],
          references: { schema: 'public', table: 'Customer', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'SupportInstallationJob',
        foreignKey: {
          name: 'SupportInstallationJob_orderId_fkey',
          columns: ['orderId'],
          references: { schema: 'public', table: 'SalesOrder', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'SupportInstallationJob',
        foreignKey: {
          name: 'SupportInstallationJob_machineId_fkey',
          columns: ['machineId'],
          references: { schema: 'public', table: 'PosInstallation', columns: ['machineId'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'SupportInstallationJob',
        foreignKey: {
          name: 'SupportInstallationJob_assignedToId_fkey',
          columns: ['assignedToId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'SupportInstallationJob',
        foreignKey: {
          name: 'SupportInstallationJob_completedById_fkey',
          columns: ['completedById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'SupportInstallationJob',
        foreignKey: {
          name: 'SupportInstallationJob_cancelledById_fkey',
          columns: ['cancelledById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'SupportInstallationJob',
        foreignKey: {
          name: 'SupportInstallationJob_createdById_fkey',
          columns: ['createdById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'SupportTicket',
        foreignKey: {
          name: 'SupportTicket_customerId_fkey',
          columns: ['customerId'],
          references: { schema: 'public', table: 'Customer', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'SupportTicket',
        foreignKey: {
          name: 'SupportTicket_machineId_fkey',
          columns: ['machineId'],
          references: { schema: 'public', table: 'PosInstallation', columns: ['machineId'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'SupportTicket',
        foreignKey: {
          name: 'SupportTicket_installationJobId_fkey',
          columns: ['installationJobId'],
          references: { schema: 'public', table: 'SupportInstallationJob', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'SupportTicket',
        foreignKey: {
          name: 'SupportTicket_warrantyId_fkey',
          columns: ['warrantyId'],
          references: { schema: 'public', table: 'SupportWarranty', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'SupportTicket',
        foreignKey: {
          name: 'SupportTicket_assignedToId_fkey',
          columns: ['assignedToId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'SupportTicket',
        foreignKey: {
          name: 'SupportTicket_createdById_fkey',
          columns: ['createdById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'SupportTicketEvent',
        foreignKey: {
          name: 'SupportTicketEvent_ticketId_fkey',
          columns: ['ticketId'],
          references: { schema: 'public', table: 'SupportTicket', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'SupportTicketEvent',
        foreignKey: {
          name: 'SupportTicketEvent_actorId_fkey',
          columns: ['actorId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'SupportWarranty',
        foreignKey: {
          name: 'SupportWarranty_customerId_fkey',
          columns: ['customerId'],
          references: { schema: 'public', table: 'Customer', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'SupportWarranty',
        foreignKey: {
          name: 'SupportWarranty_machineId_fkey',
          columns: ['machineId'],
          references: { schema: 'public', table: 'PosInstallation', columns: ['machineId'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'SupportWarranty',
        foreignKey: {
          name: 'SupportWarranty_productId_fkey',
          columns: ['productId'],
          references: { schema: 'public', table: 'Product', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'SupportWarranty',
        foreignKey: {
          name: 'SupportWarranty_orderId_fkey',
          columns: ['orderId'],
          references: { schema: 'public', table: 'SalesOrder', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'SupportWarranty',
        foreignKey: {
          name: 'SupportWarranty_createdById_fkey',
          columns: ['createdById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'SupportWarranty',
        foreignKey: {
          name: 'SupportWarranty_voidedById_fkey',
          columns: ['voidedById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
