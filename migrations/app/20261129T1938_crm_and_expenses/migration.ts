#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/af28739ab5cf681ebefb6fd400e2a0bbac22ccb7c6508ed2d38f849ab5092bda/contract';
import startContract from '../../snapshots/af28739ab5cf681ebefb6fd400e2a0bbac22ccb7c6508ed2d38f849ab5092bda/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/d6900e28ce4fb17169b69ee30457b64e45a379a8dbd963e557c26652fc65d005/contract';
import endContract from '../../snapshots/d6900e28ce4fb17169b69ee30457b64e45a379a8dbd963e557c26652fc65d005/contract.json' with { type: 'json' };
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
      this.dropCheckConstraint({
        schema: 'public',
        table: 'SalesLeadEvent',
        constraint: 'SalesLeadEvent_kind_check_0f2fb400',
      }),
      this.createTable({
        schema: 'public',
        table: 'Customer',
        columns: [
          col('address', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('businessName', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('city', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('createdById', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('notes', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('registrationNo', 'character varying(64)', {
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 64 } },
          }),
          col('status', 'text', {
            notNull: true,
            default: lit('active'),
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
            'Customer_status_check_11063666',
            sql`"status" IN ('active', 'inactive')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'CustomerContact',
        columns: [
          col('active', 'bool', {
            notNull: true,
            default: lit(true),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('customerId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('email', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('isPrimary', 'bool', {
            notNull: true,
            default: lit(false),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('phone', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('roleTitle', 'text', { codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'customer_contact_reach_be27ac48',
            sql`phone IS NOT NULL OR email IS NOT NULL`,
          ),
          checkExpression('customer_inactive_not_primary_0af02de6', sql`active OR NOT "isPrimary"`),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'FinanceExpense',
        columns: [
          col('amount', 'numeric(18,2)', {
            notNull: true,
            codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 18, scale: 2 } },
          }),
          col('category', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('currency', 'character(3)', {
            notNull: true,
            default: lit('LKR'),
            codecRef: { codecId: 'sql/char@1', typeParams: { length: 3 } },
          }),
          col('decidedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('decidedById', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
          col('decisionNote', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('description', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('expenseDate', 'date', { notNull: true, codecRef: { codecId: 'pg/date-string@1' } }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('notes', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('reference', 'character varying(128)', {
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 128 } },
          }),
          col('status', 'text', {
            notNull: true,
            default: lit('submitted'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('submittedById', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('vendorName', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('version', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'FinanceExpense_category_check_ad61fad8',
            sql`"category" IN ('software_cloud', 'hardware_stock', 'marketing', 'payroll_benefits', 'office_utilities', 'travel_field', 'bank_fees', 'taxes_statutory', 'other')`,
          ),
          checkExpression(
            'FinanceExpense_status_check_8df73dea',
            sql`"status" IN ('submitted', 'approved', 'rejected', 'withdrawn', 'cancelled')`,
          ),
          checkExpression('finance_expense_amount_2612d8b9', sql`amount > 0`),
          checkExpression('finance_expense_currency_c6d8a335', sql`currency ~ '^[A-Z]{3}$'`),
          checkExpression(
            'finance_expense_decision_bbda5fd1',
            sql`status = 'submitted' OR ("decidedById" IS NOT NULL AND "decidedAt" IS NOT NULL AND "decisionNote" IS NOT NULL)`,
          ),
          checkExpression(
            'finance_expense_independent_bb155012',
            sql`status <> 'approved' OR "decidedById" <> "submittedById"`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'FinanceExpenseAllocation',
        columns: [
          col('allocatedById', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('amount', 'numeric(18,2)', {
            notNull: true,
            codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 18, scale: 2 } },
          }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('expenseId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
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
          checkExpression('finance_expense_allocation_amount_2612d8b9', sql`amount > 0`),
          checkExpression(
            'finance_expense_allocation_reversal_ead0315e',
            sql`("reversedAt" IS NULL) = ("reversedById" IS NULL) AND ("reversedAt" IS NULL) = ("reverseReason" IS NULL)`,
          ),
        ],
      }),
      this.addColumn({
        schema: 'public',
        table: 'PosLicense',
        column: col('customerId', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'SalesLead',
        column: col('customerId', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'SalesLeadEvent',
        constraint: 'SalesLeadEvent_kind_check_60726b95',
        expression: sql`"kind" IN ('created', 'stage_changed', 'note', 'follow_up_set', 'assigned', 'quotation_created', 'order_created', 'customer_linked')`,
      }),
      this.createIndex({
        schema: 'public',
        table: 'Customer',
        index: 'Customer_businessName_idx_462b1b9d',
        columns: ['businessName'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Customer',
        index: 'Customer_createdById_idx_8bf640ed',
        columns: ['createdById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Customer',
        index: 'Customer_status_businessName_idx_d8deac78',
        columns: ['status', 'businessName'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'CustomerContact',
        index: 'CustomerContact_customerId_idx_b2a8a46c',
        columns: ['customerId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'CustomerContact',
        index: 'customer_one_primary_contact_926aa32b',
        columns: ['customerId'],
        extras: { where: sql`"isPrimary" = true AND active = true`, unique: true },
      }),
      this.createIndex({
        schema: 'public',
        table: 'FinanceExpense',
        index: 'FinanceExpense_category_expenseDate_idx_4ada0e62',
        columns: ['category', 'expenseDate'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'FinanceExpense',
        index: 'FinanceExpense_decidedById_idx_8194d55f',
        columns: ['decidedById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'FinanceExpense',
        index: 'FinanceExpense_status_expenseDate_idx_e088b1ba',
        columns: ['status', 'expenseDate'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'FinanceExpense',
        index: 'FinanceExpense_submittedById_idx_89341c73',
        columns: ['submittedById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'FinanceExpenseAllocation',
        index: 'FinanceExpenseAllocation_allocatedById_idx_22f38a31',
        columns: ['allocatedById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'FinanceExpenseAllocation',
        index: 'FinanceExpenseAllocation_expenseId_idx_69d413fa',
        columns: ['expenseId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'FinanceExpenseAllocation',
        index: 'FinanceExpenseAllocation_reversedById_idx_5a069f71',
        columns: ['reversedById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'FinanceExpenseAllocation',
        index: 'FinanceExpenseAllocation_transactionId_idx_d3180832',
        columns: ['transactionId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'PosLicense',
        index: 'PosLicense_customerId_idx_b2a8a46c',
        columns: ['customerId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'SalesLead',
        index: 'SalesLead_customerId_idx_b2a8a46c',
        columns: ['customerId'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Customer',
        foreignKey: {
          name: 'Customer_createdById_fkey',
          columns: ['createdById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'CustomerContact',
        foreignKey: {
          name: 'CustomerContact_customerId_fkey',
          columns: ['customerId'],
          references: { schema: 'public', table: 'Customer', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'FinanceExpense',
        foreignKey: {
          name: 'FinanceExpense_submittedById_fkey',
          columns: ['submittedById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'FinanceExpense',
        foreignKey: {
          name: 'FinanceExpense_decidedById_fkey',
          columns: ['decidedById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'FinanceExpenseAllocation',
        foreignKey: {
          name: 'FinanceExpenseAllocation_expenseId_fkey',
          columns: ['expenseId'],
          references: { schema: 'public', table: 'FinanceExpense', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'FinanceExpenseAllocation',
        foreignKey: {
          name: 'FinanceExpenseAllocation_transactionId_fkey',
          columns: ['transactionId'],
          references: { schema: 'public', table: 'FinanceBankTransaction', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'FinanceExpenseAllocation',
        foreignKey: {
          name: 'FinanceExpenseAllocation_allocatedById_fkey',
          columns: ['allocatedById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'FinanceExpenseAllocation',
        foreignKey: {
          name: 'FinanceExpenseAllocation_reversedById_fkey',
          columns: ['reversedById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'PosLicense',
        foreignKey: {
          name: 'PosLicense_customerId_fkey',
          columns: ['customerId'],
          references: { schema: 'public', table: 'Customer', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'SalesLead',
        foreignKey: {
          name: 'SalesLead_customerId_fkey',
          columns: ['customerId'],
          references: { schema: 'public', table: 'Customer', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
