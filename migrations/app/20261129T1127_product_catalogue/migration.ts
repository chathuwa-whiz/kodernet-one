#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/350489b62460035b7492b6bf4733e93938abe38807f6430f54204d00dc88e8a4/contract';
import startContract from '../../snapshots/350489b62460035b7492b6bf4733e93938abe38807f6430f54204d00dc88e8a4/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/af28739ab5cf681ebefb6fd400e2a0bbac22ccb7c6508ed2d38f849ab5092bda/contract';
import endContract from '../../snapshots/af28739ab5cf681ebefb6fd400e2a0bbac22ccb7c6508ed2d38f849ab5092bda/contract.json' with { type: 'json' };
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
        table: 'Product',
        columns: [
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
          col('description', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('isBundle', 'bool', {
            notNull: true,
            default: lit(false),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('kind', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('sku', 'character varying(40)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 40 } },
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
          col('warrantyMonths', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'Product_kind_check_dbdc0af8',
            sql`"kind" IN ('software', 'hardware', 'service', 'other')`,
          ),
          checkExpression(
            'Product_status_check_483055b6',
            sql`"status" IN ('active', 'discontinued')`,
          ),
          checkExpression('product_currency_c6d8a335', sql`currency ~ '^[A-Z]{3}$'`),
          checkExpression('product_sku_97418936', sql`sku ~ '^[A-Z0-9][A-Z0-9._-]{1,39}$'`),
          checkExpression(
            'product_warranty_cce7392c',
            sql`"warrantyMonths" IS NULL OR ("warrantyMonths" >= 0 AND "warrantyMonths" <= 120)`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'ProductBundleItem',
        columns: [
          col('bundleId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('componentId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('quantity', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'product_bundle_item_4fc133d1',
            sql`quantity >= 1 AND quantity <= 1000 AND "bundleId" <> "componentId"`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'ProductPrice',
        columns: [
          col('cost', 'numeric(18,2)', {
            codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 18, scale: 2 } },
          }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('listPrice', 'numeric(18,2)', {
            notNull: true,
            codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 18, scale: 2 } },
          }),
          col('productId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('reason', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('setById', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'product_price_amounts_e3226c99',
            sql`"listPrice" > 0 AND ("cost" IS NULL OR "cost" >= 0)`,
          ),
        ],
      }),
      this.addColumn({
        schema: 'public',
        table: 'FinanceInvoiceLine',
        column: col('productId', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'FinanceInvoiceLine',
        column: col('sku', 'character varying(40)', {
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 40 } },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'SalesOrderLine',
        column: col('productId', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'SalesOrderLine',
        column: col('sku', 'character varying(40)', {
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 40 } },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'SalesOrderLine',
        column: col('unitCost', 'numeric(18,2)', {
          codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 18, scale: 2 } },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'SalesQuotationLine',
        column: col('productId', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'SalesQuotationLine',
        column: col('sku', 'character varying(40)', {
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 40 } },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'SalesQuotationLine',
        column: col('unitCost', 'numeric(18,2)', {
          codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 18, scale: 2 } },
        }),
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'FinanceInvoiceLine',
        constraint: 'finance_invoice_line_product_285eb2b4',
        expression: sql`("productId" IS NULL) = (sku IS NULL)`,
      }),
      this.addUnique({
        schema: 'public',
        table: 'Product',
        constraint: 'Product_sku_key',
        columns: ['sku'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'ProductBundleItem',
        constraint: 'ProductBundleItem_bundleId_componentId_key',
        columns: ['bundleId', 'componentId'],
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'SalesOrderLine',
        constraint: 'sales_order_line_product_e280ecaf',
        expression: sql`("productId" IS NULL) = (sku IS NULL) AND ("unitCost" IS NULL OR "productId" IS NOT NULL)`,
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'SalesQuotationLine',
        constraint: 'sales_quote_line_product_e280ecaf',
        expression: sql`("productId" IS NULL) = (sku IS NULL) AND ("unitCost" IS NULL OR "productId" IS NOT NULL)`,
      }),
      this.createIndex({
        schema: 'public',
        table: 'FinanceInvoiceLine',
        index: 'FinanceInvoiceLine_productId_idx_5858600a',
        columns: ['productId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Product',
        index: 'Product_createdById_idx_8bf640ed',
        columns: ['createdById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Product',
        index: 'Product_name_idx_ce87e6ba',
        columns: ['name'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Product',
        index: 'Product_status_kind_idx_84b52f6b',
        columns: ['status', 'kind'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'ProductBundleItem',
        index: 'ProductBundleItem_bundleId_idx_ca20b7d2',
        columns: ['bundleId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'ProductBundleItem',
        index: 'ProductBundleItem_componentId_idx_34539a70',
        columns: ['componentId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'ProductPrice',
        index: 'ProductPrice_productId_id_idx_ad7e3593',
        columns: ['productId', 'id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'ProductPrice',
        index: 'ProductPrice_productId_idx_5858600a',
        columns: ['productId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'ProductPrice',
        index: 'ProductPrice_setById_idx_924e0779',
        columns: ['setById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'SalesOrderLine',
        index: 'SalesOrderLine_productId_idx_5858600a',
        columns: ['productId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'SalesQuotationLine',
        index: 'SalesQuotationLine_productId_idx_5858600a',
        columns: ['productId'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Product',
        foreignKey: {
          name: 'Product_createdById_fkey',
          columns: ['createdById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'FinanceInvoiceLine',
        foreignKey: {
          name: 'FinanceInvoiceLine_productId_fkey',
          columns: ['productId'],
          references: { schema: 'public', table: 'Product', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'ProductBundleItem',
        foreignKey: {
          name: 'ProductBundleItem_bundleId_fkey',
          columns: ['bundleId'],
          references: { schema: 'public', table: 'Product', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'ProductBundleItem',
        foreignKey: {
          name: 'ProductBundleItem_componentId_fkey',
          columns: ['componentId'],
          references: { schema: 'public', table: 'Product', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'ProductPrice',
        foreignKey: {
          name: 'ProductPrice_productId_fkey',
          columns: ['productId'],
          references: { schema: 'public', table: 'Product', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'ProductPrice',
        foreignKey: {
          name: 'ProductPrice_setById_fkey',
          columns: ['setById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'SalesOrderLine',
        foreignKey: {
          name: 'SalesOrderLine_productId_fkey',
          columns: ['productId'],
          references: { schema: 'public', table: 'Product', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'SalesQuotationLine',
        foreignKey: {
          name: 'SalesQuotationLine_productId_fkey',
          columns: ['productId'],
          references: { schema: 'public', table: 'Product', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
