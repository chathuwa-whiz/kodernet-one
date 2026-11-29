#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/a5e02b89b26896cdcfa089e7576346f4778570dafcfc742eb3e30389002c6955/contract';
import startContract from '../../snapshots/a5e02b89b26896cdcfa089e7576346f4778570dafcfc742eb3e30389002c6955/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/bc9d06f19fba864fbe021561dbee5f1265e2b06f9cb7f0910a6784c4556bbf68/contract';
import endContract from '../../snapshots/bc9d06f19fba864fbe021561dbee5f1265e2b06f9cb7f0910a6784c4556bbf68/contract.json' with { type: 'json' };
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
        table: 'SalesLead',
        columns: [
          col('businessName', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('contactName', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('createdById', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('currency', 'character(3)', {
            notNull: true,
            default: lit('LKR'),
            codecRef: { codecId: 'sql/char@1', typeParams: { length: 3 } },
          }),
          col('email', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('estimatedValue', 'numeric(18,2)', {
            codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 18, scale: 2 } },
          }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('lostReason', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('nextFollowUpOn', 'date', { codecRef: { codecId: 'pg/date-string@1' } }),
          col('notes', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('ownerId', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
          col('phone', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('source', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('sourceDetail', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('stage', 'text', {
            notNull: true,
            default: lit('new'),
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
            'SalesLead_source_check_530c41ac',
            sql`"source" IN ('referral', 'walk_in', 'website', 'campaign', 'phone', 'other')`,
          ),
          checkExpression(
            'SalesLead_stage_check_14d16b77',
            sql`"stage" IN ('new', 'contacted', 'qualified', 'quotation', 'won', 'lost')`,
          ),
          checkExpression('sales_lead_currency_c6d8a335', sql`currency ~ '^[A-Z]{3}$'`),
          checkExpression(
            'sales_lead_estimate_43df6c00',
            sql`"estimatedValue" IS NULL OR "estimatedValue" >= 0`,
          ),
          checkExpression(
            'sales_lead_lost_reason_62561523',
            sql`stage <> 'lost' OR "lostReason" IS NOT NULL`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'SalesLeadEvent',
        columns: [
          col('actorId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('fromStage', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('kind', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('leadId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('note', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('toStage', 'text', { codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'SalesLeadEvent_fromStage_check_5538141c',
            sql`"fromStage" IN ('new', 'contacted', 'qualified', 'quotation', 'won', 'lost')`,
          ),
          checkExpression(
            'SalesLeadEvent_kind_check_0f2fb400',
            sql`"kind" IN ('created', 'stage_changed', 'note', 'follow_up_set', 'assigned', 'quotation_created', 'order_created')`,
          ),
          checkExpression(
            'SalesLeadEvent_toStage_check_c5cb50b7',
            sql`"toStage" IN ('new', 'contacted', 'qualified', 'quotation', 'won', 'lost')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'SalesOrder',
        columns: [
          col('businessName', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('cancelReason', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('cancelledAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('cancelledById', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
          col('contactName', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('createdById', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('currency', 'character(3)', {
            notNull: true,
            codecRef: { codecId: 'sql/char@1', typeParams: { length: 3 } },
          }),
          col('discountTotal', 'numeric(18,2)', {
            notNull: true,
            codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 18, scale: 2 } },
          }),
          col('email', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('leadId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('phone', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('quotationId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('status', 'text', {
            notNull: true,
            default: lit('confirmed'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('subtotal', 'numeric(18,2)', {
            notNull: true,
            codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 18, scale: 2 } },
          }),
          col('terms', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('total', 'numeric(18,2)', {
            notNull: true,
            codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 18, scale: 2 } },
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
            'SalesOrder_status_check_e2d7653d',
            sql`"status" IN ('confirmed', 'cancelled')`,
          ),
          checkExpression(
            'sales_order_cancel_058018d6',
            sql`status <> 'cancelled' OR ("cancelReason" IS NOT NULL AND "cancelledAt" IS NOT NULL AND "cancelledById" IS NOT NULL)`,
          ),
          checkExpression('sales_order_currency_c6d8a335', sql`currency ~ '^[A-Z]{3}$'`),
          checkExpression(
            'sales_order_total_f0289f74',
            sql`total = subtotal - "discountTotal" AND subtotal >= 0 AND "discountTotal" >= 0`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'SalesOrderLine',
        columns: [
          col('description', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('discount', 'numeric(18,2)', {
            notNull: true,
            codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 18, scale: 2 } },
          }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('kind', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('lineTotal', 'numeric(18,2)', {
            notNull: true,
            codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 18, scale: 2 } },
          }),
          col('orderId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('position', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('quantity', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('unitPrice', 'numeric(18,2)', {
            notNull: true,
            codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 18, scale: 2 } },
          }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'SalesOrderLine_kind_check_dbdc0af8',
            sql`"kind" IN ('software', 'hardware', 'service', 'other')`,
          ),
          checkExpression(
            'sales_order_line_total_cd3b6153',
            sql`quantity > 0 AND "lineTotal" = quantity * "unitPrice" - discount`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'SalesQuotation',
        columns: [
          col('approvedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('approvedById', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('createdById', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('currency', 'character(3)', {
            notNull: true,
            default: lit('LKR'),
            codecRef: { codecId: 'sql/char@1', typeParams: { length: 3 } },
          }),
          col('decidedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('discountBps', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('discountTotal', 'numeric(18,2)', {
            notNull: true,
            default: lit('0.00'),
            codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 18, scale: 2 } },
          }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('leadId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('requiresApproval', 'bool', {
            notNull: true,
            default: lit(false),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('sentAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('status', 'text', {
            notNull: true,
            default: lit('draft'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('subtotal', 'numeric(18,2)', {
            notNull: true,
            default: lit('0.00'),
            codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 18, scale: 2 } },
          }),
          col('terms', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('total', 'numeric(18,2)', {
            notNull: true,
            default: lit('0.00'),
            codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 18, scale: 2 } },
          }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('validUntil', 'date', { notNull: true, codecRef: { codecId: 'pg/date-string@1' } }),
          col('version', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'SalesQuotation_status_check_f81c4354',
            sql`"status" IN ('draft', 'pending_approval', 'sent', 'accepted', 'rejected', 'expired', 'cancelled')`,
          ),
          checkExpression(
            'sales_quote_amounts_8ef5f61f',
            sql`subtotal >= 0 AND "discountTotal" >= 0 AND "discountTotal" <= subtotal`,
          ),
          checkExpression(
            'sales_quote_approver_independent_27df3fde',
            sql`"approvedById" IS NULL OR "approvedById" <> "createdById"`,
          ),
          checkExpression('sales_quote_currency_c6d8a335', sql`currency ~ '^[A-Z]{3}$'`),
          checkExpression(
            'sales_quote_discount_bps_909406af',
            sql`"discountBps" >= 0 AND "discountBps" <= 10000`,
          ),
          checkExpression('sales_quote_total_b2fdef16', sql`total = subtotal - "discountTotal"`),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'SalesQuotationEvent',
        columns: [
          col('actorId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('fromStatus', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('note', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('quotationId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('toStatus', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'SalesQuotationEvent_fromStatus_check_28e51a10',
            sql`"fromStatus" IN ('draft', 'pending_approval', 'sent', 'accepted', 'rejected', 'expired', 'cancelled')`,
          ),
          checkExpression(
            'SalesQuotationEvent_toStatus_check_212d692f',
            sql`"toStatus" IN ('draft', 'pending_approval', 'sent', 'accepted', 'rejected', 'expired', 'cancelled')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'SalesQuotationLine',
        columns: [
          col('description', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('discount', 'numeric(18,2)', {
            notNull: true,
            default: lit('0.00'),
            codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 18, scale: 2 } },
          }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('kind', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('lineTotal', 'numeric(18,2)', {
            notNull: true,
            codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 18, scale: 2 } },
          }),
          col('position', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('quantity', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('quotationId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('unitPrice', 'numeric(18,2)', {
            notNull: true,
            codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 18, scale: 2 } },
          }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'SalesQuotationLine_kind_check_dbdc0af8',
            sql`"kind" IN ('software', 'hardware', 'service', 'other')`,
          ),
          checkExpression(
            'sales_quote_line_amounts_61b8d28c',
            sql`"unitPrice" >= 0 AND discount >= 0 AND discount <= quantity * "unitPrice"`,
          ),
          checkExpression(
            'sales_quote_line_quantity_885a5d9c',
            sql`quantity > 0 AND quantity <= 100000`,
          ),
          checkExpression(
            'sales_quote_line_total_573fdef9',
            sql`"lineTotal" = quantity * "unitPrice" - discount`,
          ),
        ],
      }),
      this.addUnique({
        schema: 'public',
        table: 'SalesOrder',
        constraint: 'SalesOrder_quotationId_key',
        columns: ['quotationId'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'SalesOrderLine',
        constraint: 'SalesOrderLine_orderId_position_key',
        columns: ['orderId', 'position'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'SalesQuotationLine',
        constraint: 'SalesQuotationLine_quotationId_position_key',
        columns: ['quotationId', 'position'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'SalesLead',
        index: 'SalesLead_createdById_idx_8bf640ed',
        columns: ['createdById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'SalesLead',
        index: 'SalesLead_nextFollowUpOn_idx_bcc63abd',
        columns: ['nextFollowUpOn'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'SalesLead',
        index: 'SalesLead_ownerId_idx_e2d0c1ef',
        columns: ['ownerId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'SalesLead',
        index: 'SalesLead_stage_updatedAt_idx_3feb6f7f',
        columns: ['stage', 'updatedAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'SalesLeadEvent',
        index: 'SalesLeadEvent_actorId_idx_a58f6b4b',
        columns: ['actorId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'SalesLeadEvent',
        index: 'SalesLeadEvent_leadId_createdAt_idx_634711b6',
        columns: ['leadId', 'createdAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'SalesLeadEvent',
        index: 'SalesLeadEvent_leadId_idx_9113844c',
        columns: ['leadId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'SalesOrder',
        index: 'SalesOrder_cancelledById_idx_03ce7bea',
        columns: ['cancelledById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'SalesOrder',
        index: 'SalesOrder_createdById_idx_8bf640ed',
        columns: ['createdById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'SalesOrder',
        index: 'SalesOrder_leadId_idx_9113844c',
        columns: ['leadId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'SalesOrder',
        index: 'SalesOrder_status_createdAt_idx_58610442',
        columns: ['status', 'createdAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'SalesOrderLine',
        index: 'SalesOrderLine_orderId_idx_d284871b',
        columns: ['orderId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'SalesQuotation',
        index: 'SalesQuotation_approvedById_idx_01ef8410',
        columns: ['approvedById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'SalesQuotation',
        index: 'SalesQuotation_createdById_idx_8bf640ed',
        columns: ['createdById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'SalesQuotation',
        index: 'SalesQuotation_leadId_idx_9113844c',
        columns: ['leadId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'SalesQuotation',
        index: 'SalesQuotation_status_updatedAt_idx_29f913bb',
        columns: ['status', 'updatedAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'SalesQuotationEvent',
        index: 'SalesQuotationEvent_actorId_idx_a58f6b4b',
        columns: ['actorId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'SalesQuotationEvent',
        index: 'SalesQuotationEvent_quotationId_createdAt_idx_e2b459a1',
        columns: ['quotationId', 'createdAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'SalesQuotationEvent',
        index: 'SalesQuotationEvent_quotationId_idx_951eb9ae',
        columns: ['quotationId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'SalesQuotationLine',
        index: 'SalesQuotationLine_quotationId_idx_951eb9ae',
        columns: ['quotationId'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'SalesLead',
        foreignKey: {
          name: 'SalesLead_ownerId_fkey',
          columns: ['ownerId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'SalesLead',
        foreignKey: {
          name: 'SalesLead_createdById_fkey',
          columns: ['createdById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'SalesLeadEvent',
        foreignKey: {
          name: 'SalesLeadEvent_leadId_fkey',
          columns: ['leadId'],
          references: { schema: 'public', table: 'SalesLead', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'SalesLeadEvent',
        foreignKey: {
          name: 'SalesLeadEvent_actorId_fkey',
          columns: ['actorId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'SalesOrder',
        foreignKey: {
          name: 'SalesOrder_quotationId_fkey',
          columns: ['quotationId'],
          references: { schema: 'public', table: 'SalesQuotation', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'SalesOrder',
        foreignKey: {
          name: 'SalesOrder_leadId_fkey',
          columns: ['leadId'],
          references: { schema: 'public', table: 'SalesLead', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'SalesOrder',
        foreignKey: {
          name: 'SalesOrder_createdById_fkey',
          columns: ['createdById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'SalesOrder',
        foreignKey: {
          name: 'SalesOrder_cancelledById_fkey',
          columns: ['cancelledById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'SalesOrderLine',
        foreignKey: {
          name: 'SalesOrderLine_orderId_fkey',
          columns: ['orderId'],
          references: { schema: 'public', table: 'SalesOrder', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'SalesQuotation',
        foreignKey: {
          name: 'SalesQuotation_leadId_fkey',
          columns: ['leadId'],
          references: { schema: 'public', table: 'SalesLead', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'SalesQuotation',
        foreignKey: {
          name: 'SalesQuotation_createdById_fkey',
          columns: ['createdById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'SalesQuotation',
        foreignKey: {
          name: 'SalesQuotation_approvedById_fkey',
          columns: ['approvedById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'SalesQuotationEvent',
        foreignKey: {
          name: 'SalesQuotationEvent_quotationId_fkey',
          columns: ['quotationId'],
          references: { schema: 'public', table: 'SalesQuotation', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'SalesQuotationEvent',
        foreignKey: {
          name: 'SalesQuotationEvent_actorId_fkey',
          columns: ['actorId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'SalesQuotationLine',
        foreignKey: {
          name: 'SalesQuotationLine_quotationId_fkey',
          columns: ['quotationId'],
          references: { schema: 'public', table: 'SalesQuotation', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
