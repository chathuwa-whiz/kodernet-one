#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/14c7879d5481dce9b611d3fc9ffe3e0caad99ae39148a341df9b45d37e3a7e14/contract';
import startContract from '../../snapshots/14c7879d5481dce9b611d3fc9ffe3e0caad99ae39148a341df9b45d37e3a7e14/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/a5e02b89b26896cdcfa089e7576346f4778570dafcfc742eb3e30389002c6955/contract';
import endContract from '../../snapshots/a5e02b89b26896cdcfa089e7576346f4778570dafcfc742eb3e30389002c6955/contract.json' with { type: 'json' };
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
        table: 'FinanceAccount',
        columns: [
          col('accountMask', 'character varying(4)', {
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 4 } },
          }),
          col('active', 'bool', {
            notNull: true,
            default: lit(true),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('code', 'character varying(32)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 32 } },
          }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('createdById', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
          col('currency', 'character(3)', {
            notNull: true,
            default: lit('LKR'),
            codecRef: { codecId: 'sql/char@1', typeParams: { length: 3 } },
          }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('institution', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('kind', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'FinanceAccount_kind_check_02bb31d5',
            sql`"kind" IN ('bank', 'payment_gateway', 'cash')`,
          ),
          checkExpression('finance_account_code_9b8d009b', sql`code ~ '^[A-Z0-9][A-Z0-9-]{1,31}$'`),
          checkExpression('finance_account_currency_c6d8a335', sql`currency ~ '^[A-Z]{3}$'`),
          checkExpression(
            'finance_account_mask_351f70a1',
            sql`"accountMask" IS NULL OR "accountMask" ~ '^[0-9]{4}$'`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'FinanceBankTransaction',
        columns: [
          col('accountId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('amount', 'numeric(18,2)', {
            notNull: true,
            codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 18, scale: 2 } },
          }),
          col('balanceAfter', 'numeric(18,2)', {
            codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 18, scale: 2 } },
          }),
          col('bookingDate', 'date', { notNull: true, codecRef: { codecId: 'pg/date-string@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('currency', 'character(3)', {
            notNull: true,
            codecRef: { codecId: 'sql/char@1', typeParams: { length: 3 } },
          }),
          col('description', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('direction', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('exceptionReason', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('fingerprint', 'character(64)', {
            notNull: true,
            codecRef: { codecId: 'sql/char@1', typeParams: { length: 64 } },
          }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('importId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('reference', 'character varying(128)', {
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 128 } },
          }),
          col('reviewStatus', 'text', {
            notNull: true,
            default: lit('pending'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('sourceLine', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('valueDate', 'date', { codecRef: { codecId: 'pg/date-string@1' } }),
          col('version', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'FinanceBankTransaction_direction_check_088e6591',
            sql`"direction" IN ('credit', 'debit')`,
          ),
          checkExpression(
            'FinanceBankTransaction_reviewStatus_check_28488cda',
            sql`"reviewStatus" IN ('pending', 'reviewed', 'exception')`,
          ),
          checkExpression('finance_txn_amount_positive_2612d8b9', sql`amount > 0`),
          checkExpression('finance_txn_currency_c6d8a335', sql`currency ~ '^[A-Z]{3}$'`),
          checkExpression(
            'finance_txn_exception_reason_9cc821c2',
            sql`"reviewStatus" <> 'exception' OR "exceptionReason" IS NOT NULL`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'FinanceStatementImport',
        columns: [
          col('accountId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('creditTotal', 'numeric(18,2)', {
            notNull: true,
            codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 18, scale: 2 } },
          }),
          col('currency', 'character(3)', {
            notNull: true,
            codecRef: { codecId: 'sql/char@1', typeParams: { length: 3 } },
          }),
          col('debitTotal', 'numeric(18,2)', {
            notNull: true,
            codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 18, scale: 2 } },
          }),
          col('duplicateCount', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('fileBytes', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('fileName', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('fileSha256', 'character(64)', {
            notNull: true,
            codecRef: { codecId: 'sql/char@1', typeParams: { length: 64 } },
          }),
          col('flaggedCount', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('format', 'character varying(32)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 32 } },
          }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('importedById', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('importedCount', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('periodEnd', 'date', { notNull: true, codecRef: { codecId: 'pg/date-string@1' } }),
          col('periodStart', 'date', { notNull: true, codecRef: { codecId: 'pg/date-string@1' } }),
          col('rowCount', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'finance_import_counts_c548c4a4',
            sql`"rowCount" > 0 AND "rowCount" = "importedCount" + "duplicateCount"`,
          ),
          checkExpression(
            'finance_import_flagged_9e899e0a',
            sql`"flaggedCount" >= 0 AND "flaggedCount" <= "importedCount"`,
          ),
          checkExpression('finance_import_period_3043af53', sql`"periodStart" <= "periodEnd"`),
          checkExpression('finance_import_sha256_11f34be2', sql`"fileSha256" ~ '^[0-9a-f]{64}$'`),
          checkExpression(
            'finance_import_totals_4a39321e',
            sql`"creditTotal" >= 0 AND "debitTotal" >= 0`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'FinanceStatementLine',
        columns: [
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('importId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('lineNumber', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('outcome', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('rawText', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('transactionId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'FinanceStatementLine_outcome_check_3f6af4eb',
            sql`"outcome" IN ('imported', 'duplicate')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'FinanceTransactionReview',
        columns: [
          col('actorId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('fromStatus', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('note', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('toStatus', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('transactionId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'FinanceTransactionReview_fromStatus_check_19a3b093',
            sql`"fromStatus" IN ('pending', 'reviewed', 'exception')`,
          ),
          checkExpression(
            'FinanceTransactionReview_toStatus_check_66e53908',
            sql`"toStatus" IN ('pending', 'reviewed', 'exception')`,
          ),
        ],
      }),
      this.addUnique({
        schema: 'public',
        table: 'FinanceAccount',
        constraint: 'FinanceAccount_code_key',
        columns: ['code'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'FinanceBankTransaction',
        constraint: 'FinanceBankTransaction_accountId_reference_key',
        columns: ['accountId', 'reference'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'FinanceStatementImport',
        constraint: 'FinanceStatementImport_accountId_fileSha256_key',
        columns: ['accountId', 'fileSha256'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'FinanceStatementLine',
        constraint: 'FinanceStatementLine_importId_lineNumber_key',
        columns: ['importId', 'lineNumber'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'FinanceAccount',
        index: 'FinanceAccount_createdById_idx_8bf640ed',
        columns: ['createdById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'FinanceBankTransaction',
        index: 'FinanceBankTransaction_accountId_bookingDate_idx_03866be3',
        columns: ['accountId', 'bookingDate'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'FinanceBankTransaction',
        index: 'FinanceBankTransaction_accountId_fingerprint_idx_cc474b25',
        columns: ['accountId', 'fingerprint'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'FinanceBankTransaction',
        index: 'FinanceBankTransaction_accountId_idx_cbfb3085',
        columns: ['accountId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'FinanceBankTransaction',
        index: 'FinanceBankTransaction_importId_idx_60e258d5',
        columns: ['importId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'FinanceBankTransaction',
        index: 'FinanceBankTransaction_reviewStatus_bookingDate_idx_e3899d5b',
        columns: ['reviewStatus', 'bookingDate'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'FinanceStatementImport',
        index: 'FinanceStatementImport_accountId_idx_cbfb3085',
        columns: ['accountId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'FinanceStatementImport',
        index: 'FinanceStatementImport_createdAt_idx_9575dbd7',
        columns: ['createdAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'FinanceStatementImport',
        index: 'FinanceStatementImport_importedById_idx_24dd5930',
        columns: ['importedById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'FinanceStatementLine',
        index: 'FinanceStatementLine_importId_idx_60e258d5',
        columns: ['importId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'FinanceStatementLine',
        index: 'FinanceStatementLine_transactionId_idx_d3180832',
        columns: ['transactionId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'FinanceTransactionReview',
        index: 'FinanceTransactionReview_actorId_idx_a58f6b4b',
        columns: ['actorId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'FinanceTransactionReview',
        index: 'FinanceTransactionReview_transactionId_createdAt_idx_2b3553d5',
        columns: ['transactionId', 'createdAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'FinanceTransactionReview',
        index: 'FinanceTransactionReview_transactionId_idx_d3180832',
        columns: ['transactionId'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'FinanceAccount',
        foreignKey: {
          name: 'FinanceAccount_createdById_fkey',
          columns: ['createdById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'FinanceBankTransaction',
        foreignKey: {
          name: 'FinanceBankTransaction_accountId_fkey',
          columns: ['accountId'],
          references: { schema: 'public', table: 'FinanceAccount', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'FinanceBankTransaction',
        foreignKey: {
          name: 'FinanceBankTransaction_importId_fkey',
          columns: ['importId'],
          references: { schema: 'public', table: 'FinanceStatementImport', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'FinanceStatementImport',
        foreignKey: {
          name: 'FinanceStatementImport_accountId_fkey',
          columns: ['accountId'],
          references: { schema: 'public', table: 'FinanceAccount', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'FinanceStatementImport',
        foreignKey: {
          name: 'FinanceStatementImport_importedById_fkey',
          columns: ['importedById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'FinanceStatementLine',
        foreignKey: {
          name: 'FinanceStatementLine_importId_fkey',
          columns: ['importId'],
          references: { schema: 'public', table: 'FinanceStatementImport', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'FinanceStatementLine',
        foreignKey: {
          name: 'FinanceStatementLine_transactionId_fkey',
          columns: ['transactionId'],
          references: { schema: 'public', table: 'FinanceBankTransaction', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'FinanceTransactionReview',
        foreignKey: {
          name: 'FinanceTransactionReview_transactionId_fkey',
          columns: ['transactionId'],
          references: { schema: 'public', table: 'FinanceBankTransaction', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'FinanceTransactionReview',
        foreignKey: {
          name: 'FinanceTransactionReview_actorId_fkey',
          columns: ['actorId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
