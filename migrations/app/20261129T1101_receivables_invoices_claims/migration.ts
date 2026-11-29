#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/350489b62460035b7492b6bf4733e93938abe38807f6430f54204d00dc88e8a4/contract';
import endContract from '../../snapshots/350489b62460035b7492b6bf4733e93938abe38807f6430f54204d00dc88e8a4/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/bc9d06f19fba864fbe021561dbee5f1265e2b06f9cb7f0910a6784c4556bbf68/contract';
import startContract from '../../snapshots/bc9d06f19fba864fbe021561dbee5f1265e2b06f9cb7f0910a6784c4556bbf68/contract.json' with { type: 'json' };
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
        table: 'FinanceAllocation',
        columns: [
          col('allocatedById', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('amount', 'numeric(18,2)', {
            notNull: true,
            codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 18, scale: 2 } },
          }),
          col('claimId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('reverseReason', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('reversedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('reversedById', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
          col('transactionId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression('finance_allocation_amount_2612d8b9', sql`amount > 0`),
          checkExpression(
            'finance_allocation_reversal_ead0315e',
            sql`("reversedAt" IS NULL) = ("reversedById" IS NULL) AND ("reversedAt" IS NULL) = ("reverseReason" IS NULL)`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'FinanceInvoice',
        columns: [
          col('businessName', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('contactName', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('currency', 'character(3)', {
            notNull: true,
            codecRef: { codecId: 'sql/char@1', typeParams: { length: 3 } },
          }),
          col('discountTotal', 'numeric(18,2)', {
            notNull: true,
            codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 18, scale: 2 } },
          }),
          col('dueDate', 'date', { notNull: true, codecRef: { codecId: 'pg/date-string@1' } }),
          col('email', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('issueDate', 'date', { notNull: true, codecRef: { codecId: 'pg/date-string@1' } }),
          col('issuedById', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('notes', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('orderId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('phone', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('status', 'text', {
            notNull: true,
            default: lit('issued'),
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
          col('voidReason', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('voidedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('voidedById', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'FinanceInvoice_status_check_daedaed3',
            sql`"status" IN ('issued', 'void')`,
          ),
          checkExpression('finance_invoice_currency_c6d8a335', sql`currency ~ '^[A-Z]{3}$'`),
          checkExpression('finance_invoice_due_006edd21', sql`"dueDate" >= "issueDate"`),
          checkExpression(
            'finance_invoice_total_f394c9e2',
            sql`total = subtotal - "discountTotal" AND subtotal >= 0 AND "discountTotal" >= 0 AND total > 0`,
          ),
          checkExpression(
            'finance_invoice_void_1f179054',
            sql`status <> 'void' OR ("voidReason" IS NOT NULL AND "voidedAt" IS NOT NULL AND "voidedById" IS NOT NULL)`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'FinanceInvoiceLine',
        columns: [
          col('description', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('discount', 'numeric(18,2)', {
            notNull: true,
            codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 18, scale: 2 } },
          }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('invoiceId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('kind', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('lineTotal', 'numeric(18,2)', {
            notNull: true,
            codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 18, scale: 2 } },
          }),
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
            'FinanceInvoiceLine_kind_check_dbdc0af8',
            sql`"kind" IN ('software', 'hardware', 'service', 'other')`,
          ),
          checkExpression(
            'finance_invoice_line_total_cd3b6153',
            sql`quantity > 0 AND "lineTotal" = quantity * "unitPrice" - discount`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'FinancePaymentClaim',
        columns: [
          col('amount', 'numeric(18,2)', {
            notNull: true,
            codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 18, scale: 2 } },
          }),
          col('claimedById', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('decidedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('decidedById', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
          col('decisionNote', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('invoiceId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('method', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('note', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('paidOn', 'date', { notNull: true, codecRef: { codecId: 'pg/date-string@1' } }),
          col('payerReference', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('status', 'text', {
            notNull: true,
            default: lit('submitted'),
            codecRef: { codecId: 'pg/text@1' },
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
            'FinancePaymentClaim_method_check_877218d0',
            sql`"method" IN ('bank_transfer', 'cash_deposit', 'cheque', 'card', 'other')`,
          ),
          checkExpression(
            'FinancePaymentClaim_status_check_71b4b99f',
            sql`"status" IN ('submitted', 'verified', 'rejected', 'withdrawn', 'reversed')`,
          ),
          checkExpression('finance_claim_amount_2612d8b9', sql`amount > 0`),
          checkExpression(
            'finance_claim_decision_bbda5fd1',
            sql`status = 'submitted' OR ("decidedById" IS NOT NULL AND "decidedAt" IS NOT NULL AND "decisionNote" IS NOT NULL)`,
          ),
          checkExpression(
            'finance_claim_independent_4da3c677',
            sql`status <> 'verified' OR "decidedById" <> "claimedById"`,
          ),
        ],
      }),
      this.addUnique({
        schema: 'public',
        table: 'FinanceAllocation',
        constraint: 'FinanceAllocation_claimId_key',
        columns: ['claimId'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'FinanceInvoiceLine',
        constraint: 'FinanceInvoiceLine_invoiceId_position_key',
        columns: ['invoiceId', 'position'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'FinanceAllocation',
        index: 'FinanceAllocation_allocatedById_idx_22f38a31',
        columns: ['allocatedById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'FinanceAllocation',
        index: 'FinanceAllocation_reversedById_idx_5a069f71',
        columns: ['reversedById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'FinanceAllocation',
        index: 'FinanceAllocation_transactionId_idx_d3180832',
        columns: ['transactionId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'FinanceInvoice',
        index: 'FinanceInvoice_issuedById_idx_c14f1329',
        columns: ['issuedById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'FinanceInvoice',
        index: 'FinanceInvoice_orderId_idx_d284871b',
        columns: ['orderId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'FinanceInvoice',
        index: 'FinanceInvoice_status_dueDate_idx_ec56e113',
        columns: ['status', 'dueDate'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'FinanceInvoice',
        index: 'FinanceInvoice_voidedById_idx_f2001ee2',
        columns: ['voidedById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'FinanceInvoice',
        index: 'finance_invoice_one_live_per_order_dee0cfc1',
        columns: ['orderId'],
        extras: { where: sql`status <> 'void'`, unique: true },
      }),
      this.createIndex({
        schema: 'public',
        table: 'FinanceInvoiceLine',
        index: 'FinanceInvoiceLine_invoiceId_idx_d5c4f70e',
        columns: ['invoiceId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'FinancePaymentClaim',
        index: 'FinancePaymentClaim_claimedById_idx_faa627e3',
        columns: ['claimedById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'FinancePaymentClaim',
        index: 'FinancePaymentClaim_decidedById_idx_8194d55f',
        columns: ['decidedById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'FinancePaymentClaim',
        index: 'FinancePaymentClaim_invoiceId_idx_d5c4f70e',
        columns: ['invoiceId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'FinancePaymentClaim',
        index: 'FinancePaymentClaim_invoiceId_status_idx_7d5bfaf7',
        columns: ['invoiceId', 'status'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'FinancePaymentClaim',
        index: 'FinancePaymentClaim_status_createdAt_idx_58610442',
        columns: ['status', 'createdAt'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'FinanceAllocation',
        foreignKey: {
          name: 'FinanceAllocation_claimId_fkey',
          columns: ['claimId'],
          references: { schema: 'public', table: 'FinancePaymentClaim', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'FinanceAllocation',
        foreignKey: {
          name: 'FinanceAllocation_transactionId_fkey',
          columns: ['transactionId'],
          references: { schema: 'public', table: 'FinanceBankTransaction', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'FinanceAllocation',
        foreignKey: {
          name: 'FinanceAllocation_allocatedById_fkey',
          columns: ['allocatedById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'FinanceAllocation',
        foreignKey: {
          name: 'FinanceAllocation_reversedById_fkey',
          columns: ['reversedById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'FinanceInvoice',
        foreignKey: {
          name: 'FinanceInvoice_orderId_fkey',
          columns: ['orderId'],
          references: { schema: 'public', table: 'SalesOrder', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'FinanceInvoice',
        foreignKey: {
          name: 'FinanceInvoice_issuedById_fkey',
          columns: ['issuedById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'FinanceInvoice',
        foreignKey: {
          name: 'FinanceInvoice_voidedById_fkey',
          columns: ['voidedById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'FinanceInvoiceLine',
        foreignKey: {
          name: 'FinanceInvoiceLine_invoiceId_fkey',
          columns: ['invoiceId'],
          references: { schema: 'public', table: 'FinanceInvoice', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'FinancePaymentClaim',
        foreignKey: {
          name: 'FinancePaymentClaim_invoiceId_fkey',
          columns: ['invoiceId'],
          references: { schema: 'public', table: 'FinanceInvoice', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'FinancePaymentClaim',
        foreignKey: {
          name: 'FinancePaymentClaim_claimedById_fkey',
          columns: ['claimedById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'FinancePaymentClaim',
        foreignKey: {
          name: 'FinancePaymentClaim_decidedById_fkey',
          columns: ['decidedById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
