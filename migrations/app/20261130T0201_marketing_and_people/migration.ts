#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/b92435c5a6365cc07af56d55dd5fa9d091a3461c792310082fa3d832233c9111/contract';
import endContract from '../../snapshots/b92435c5a6365cc07af56d55dd5fa9d091a3461c792310082fa3d832233c9111/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/c6fcf31a6eef8ca0c8b44388f35094af1db822e38cdf02b71b14912f6516de6f/contract';
import startContract from '../../snapshots/c6fcf31a6eef8ca0c8b44388f35094af1db822e38cdf02b71b14912f6516de6f/contract.json' with { type: 'json' };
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
        constraint: 'SalesLeadEvent_kind_check_60726b95',
      }),
      this.createTable({
        schema: 'public',
        table: 'HrAppeal',
        columns: [
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('reason', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('resolutionNote', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('resolvedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('resolvedById', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
          col('reviewId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('status', 'text', {
            notNull: true,
            default: lit('open'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('submittedById', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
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
            'HrAppeal_status_check_764eac1f',
            sql`"status" IN ('open', 'upheld', 'dismissed')`,
          ),
          checkExpression(
            'hr_appeal_resolution_b2d771f1',
            sql`status = 'open' OR ("resolvedById" IS NOT NULL AND "resolvedAt" IS NOT NULL AND "resolutionNote" IS NOT NULL AND "resolvedById" <> "submittedById")`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'HrGoal',
        columns: [
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('createdById', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('departmentId', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('metricCriteria', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('progressNote', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('status', 'text', {
            notNull: true,
            default: lit('active'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('targetDate', 'date', { notNull: true, codecRef: { codecId: 'pg/date-string@1' } }),
          col('title', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('userId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('version', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'HrGoal_status_check_814d944b',
            sql`"status" IN ('active', 'completed', 'paused', 'cancelled')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'HrIncentive',
        columns: [
          col('amount', 'numeric(18,2)', {
            notNull: true,
            codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 18, scale: 2 } },
          }),
          col('basis', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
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
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('paidAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('paidById', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
          col('payoutReference', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('periodLabel', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('proposedById', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('status', 'text', {
            notNull: true,
            default: lit('proposed'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('title', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('userId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('version', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'HrIncentive_status_check_20dfb032',
            sql`"status" IN ('proposed', 'approved', 'rejected', 'paid', 'cancelled')`,
          ),
          checkExpression('hr_incentive_amount_2612d8b9', sql`amount > 0`),
          checkExpression('hr_incentive_currency_c6d8a335', sql`currency ~ '^[A-Z]{3}$'`),
          checkExpression(
            'hr_incentive_decision_3c1b9716',
            sql`status = 'proposed' OR ("decidedById" IS NOT NULL AND "decidedAt" IS NOT NULL AND "decisionNote" IS NOT NULL)`,
          ),
          checkExpression(
            'hr_incentive_independent_83299c50',
            sql`status NOT IN ('approved', 'paid') OR ("decidedById" <> "proposedById" AND "decidedById" <> "userId")`,
          ),
          checkExpression(
            'hr_incentive_paid_d1954ffc',
            sql`status <> 'paid' OR ("paidAt" IS NOT NULL AND "paidById" IS NOT NULL AND "payoutReference" IS NOT NULL)`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'HrLeaveRequest',
        columns: [
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('daysCount', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('decidedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('decidedById', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
          col('decisionNote', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('endDate', 'date', { notNull: true, codecRef: { codecId: 'pg/date-string@1' } }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('kind', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('reason', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('startDate', 'date', { notNull: true, codecRef: { codecId: 'pg/date-string@1' } }),
          col('status', 'text', {
            notNull: true,
            default: lit('submitted'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('submittedById', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('userId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('version', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'HrLeaveRequest_kind_check_d3c6102b',
            sql`"kind" IN ('annual', 'casual', 'sick', 'parental', 'unpaid', 'other')`,
          ),
          checkExpression(
            'HrLeaveRequest_status_check_dbadcc29',
            sql`"status" IN ('submitted', 'approved', 'rejected', 'cancelled')`,
          ),
          checkExpression(
            'hr_leave_dates_2b53cb4c',
            sql`"endDate" >= "startDate" AND "daysCount" >= 1 AND "daysCount" <= 180`,
          ),
          checkExpression(
            'hr_leave_decision_bbda5fd1',
            sql`status = 'submitted' OR ("decidedById" IS NOT NULL AND "decidedAt" IS NOT NULL AND "decisionNote" IS NOT NULL)`,
          ),
          checkExpression(
            'hr_leave_independent_98c86d8b',
            sql`status <> 'approved' OR "decidedById" <> "userId"`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'HrProfile',
        columns: [
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('createdById', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('employeeCode', 'character varying(30)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 30 } },
          }),
          col('employmentType', 'text', {
            notNull: true,
            default: lit('full_time'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('jobTitle', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('joinedOn', 'date', { notNull: true, codecRef: { codecId: 'pg/date-string@1' } }),
          col('leaveAllowanceDays', 'int4', {
            notNull: true,
            default: lit(14),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('managerId', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
          col('notes', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('userId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('version', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('workLocation', 'text', { codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'HrProfile_employmentType_check_7c83af28',
            sql`"employmentType" IN ('full_time', 'part_time', 'contract', 'intern')`,
          ),
          checkExpression(
            'hr_profile_code_3d9e6a1a',
            sql`"employeeCode" ~ '^[A-Z0-9][A-Z0-9._-]{1,29}$'`,
          ),
          checkExpression(
            'hr_profile_leave_allowance_6f21e8cf',
            sql`"leaveAllowanceDays" >= 0 AND "leaveAllowanceDays" <= 90`,
          ),
          checkExpression(
            'hr_profile_not_self_manager_7df72552',
            sql`"managerId" IS NULL OR "managerId" <> "userId"`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'HrReview',
        columns: [
          col('acknowledgedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('acknowledgementNote', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('closedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('closedById', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('cycleLabel', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('growthAreas', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('qualitySummary', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('reviewerId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('roleExpectations', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('sharedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('status', 'text', {
            notNull: true,
            default: lit('draft'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('strengths', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('userId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('version', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'HrReview_status_check_bb55af97',
            sql`"status" IN ('draft', 'shared', 'acknowledged', 'appealed', 'closed')`,
          ),
          checkExpression(
            'hr_review_closed_fdaacbef',
            sql`status <> 'closed' OR ("closedAt" IS NOT NULL AND "closedById" IS NOT NULL)`,
          ),
          checkExpression('hr_review_independent_e7ec2316', sql`"reviewerId" <> "userId"`),
          checkExpression(
            'hr_review_shared_30b02389',
            sql`status = 'draft' OR "sharedAt" IS NOT NULL`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'HrWorkLog',
        columns: [
          col('category', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('hoursWorked', 'numeric(5,2)', {
            notNull: true,
            codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 5, scale: 2 } },
          }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('outcomeNote', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('recordedById', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('summary', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('userId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('workDate', 'date', { notNull: true, codecRef: { codecId: 'pg/date-string@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'hr_worklog_hours_60538055',
            sql`"hoursWorked" > 0 AND "hoursWorked" <= 24`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'MarketingCampaign',
        columns: [
          col('attributionModel', 'text', {
            notNull: true,
            default: lit('explicit_first_touch'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('budget', 'numeric(18,2)', {
            codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 18, scale: 2 } },
          }),
          col('channel', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('code', 'character varying(40)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 40 } },
          }),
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
          col('endDate', 'date', { codecRef: { codecId: 'pg/date-string@1' } }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('notes', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('ownerId', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
          col('referralCode', 'character varying(40)', {
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 40 } },
          }),
          col('startDate', 'date', { notNull: true, codecRef: { codecId: 'pg/date-string@1' } }),
          col('status', 'text', {
            notNull: true,
            default: lit('draft'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('utmCampaign', 'character varying(80)', {
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 80 } },
          }),
          col('utmMedium', 'character varying(80)', {
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 80 } },
          }),
          col('utmSource', 'character varying(80)', {
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 80 } },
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
            'MarketingCampaign_attributionModel_check_5dc2cc15',
            sql`"attributionModel" IN ('explicit_first_touch', 'referral_code', 'qr_scan_tag', 'utm_tagged', 'manual_outreach')`,
          ),
          checkExpression(
            'MarketingCampaign_channel_check_478b5be6',
            sql`"channel" IN ('facebook_ads', 'google_ads', 'referral', 'qr_print', 'event_expo', 'field_outreach', 'website', 'other')`,
          ),
          checkExpression(
            'MarketingCampaign_status_check_eb8bf9db',
            sql`"status" IN ('draft', 'active', 'paused', 'completed', 'cancelled')`,
          ),
          checkExpression('marketing_campaign_budget_8fd32bb6', sql`budget IS NULL OR budget >= 0`),
          checkExpression(
            'marketing_campaign_code_f08882b7',
            sql`code ~ '^[A-Z0-9][A-Z0-9._-]{1,39}$'`,
          ),
          checkExpression('marketing_campaign_currency_c6d8a335', sql`currency ~ '^[A-Z]{3}$'`),
          checkExpression(
            'marketing_campaign_dates_5299bb00',
            sql`"endDate" IS NULL OR "endDate" >= "startDate"`,
          ),
          checkExpression(
            'marketing_campaign_referral_1aa070b8',
            sql`"referralCode" IS NULL OR "referralCode" ~ '^[A-Z0-9][A-Z0-9._-]{1,39}$'`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'MarketingCampaignSpend',
        columns: [
          col('amount', 'numeric(18,2)', {
            notNull: true,
            codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 18, scale: 2 } },
          }),
          col('campaignId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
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
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('note', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('recordedById', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('reference', 'character varying(80)', {
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 80 } },
          }),
          col('reverseReason', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('reversedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('reversedById', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
          col('spendDate', 'date', { notNull: true, codecRef: { codecId: 'pg/date-string@1' } }),
          col('vendor', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression('marketing_spend_amount_2612d8b9', sql`amount > 0`),
          checkExpression('marketing_spend_currency_c6d8a335', sql`currency ~ '^[A-Z]{3}$'`),
          checkExpression(
            'marketing_spend_reversal_ead0315e',
            sql`("reversedAt" IS NULL) = ("reversedById" IS NULL) AND ("reversedAt" IS NULL) = ("reverseReason" IS NULL)`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'MarketingTask',
        columns: [
          col('assigneeId', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
          col('campaignId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('completedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('completedById', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('createdById', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('dueDate', 'date', { codecRef: { codecId: 'pg/date-string@1' } }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('notes', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('status', 'text', {
            notNull: true,
            default: lit('todo'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('taskType', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('title', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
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
            'MarketingTask_status_check_4116c60a',
            sql`"status" IN ('todo', 'in_progress', 'blocked', 'done', 'cancelled')`,
          ),
          checkExpression(
            'marketing_task_done_8e7faa12',
            sql`status <> 'done' OR ("completedAt" IS NOT NULL AND "completedById" IS NOT NULL)`,
          ),
        ],
      }),
      this.addColumn({
        schema: 'public',
        table: 'SalesLead',
        column: col('attributionNote', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'SalesLead',
        column: col('campaignId', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'SalesLead',
        column: col('utmMedium', 'character varying(80)', {
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 80 } },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'SalesLead',
        column: col('utmSource', 'character varying(80)', {
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 80 } },
        }),
      }),
      this.addUnique({
        schema: 'public',
        table: 'HrProfile',
        constraint: 'HrProfile_userId_key',
        columns: ['userId'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'HrProfile',
        constraint: 'HrProfile_employeeCode_key',
        columns: ['employeeCode'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'MarketingCampaign',
        constraint: 'MarketingCampaign_code_key',
        columns: ['code'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'MarketingCampaign',
        constraint: 'MarketingCampaign_referralCode_key',
        columns: ['referralCode'],
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'SalesLeadEvent',
        constraint: 'SalesLeadEvent_kind_check_10f56628',
        expression: sql`"kind" IN ('created', 'stage_changed', 'note', 'follow_up_set', 'assigned', 'quotation_created', 'order_created', 'customer_linked', 'campaign_attributed')`,
      }),
      this.createIndex({
        schema: 'public',
        table: 'HrAppeal',
        index: 'HrAppeal_resolvedById_idx_fc75edc7',
        columns: ['resolvedById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'HrAppeal',
        index: 'HrAppeal_reviewId_idx_2f51da17',
        columns: ['reviewId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'HrAppeal',
        index: 'HrAppeal_reviewId_status_idx_9875b00a',
        columns: ['reviewId', 'status'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'HrAppeal',
        index: 'HrAppeal_status_createdAt_idx_58610442',
        columns: ['status', 'createdAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'HrAppeal',
        index: 'HrAppeal_submittedById_idx_89341c73',
        columns: ['submittedById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'HrGoal',
        index: 'HrGoal_createdById_idx_8bf640ed',
        columns: ['createdById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'HrGoal',
        index: 'HrGoal_departmentId_idx_8e261ed8',
        columns: ['departmentId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'HrGoal',
        index: 'HrGoal_departmentId_status_idx_0e4018e6',
        columns: ['departmentId', 'status'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'HrGoal',
        index: 'HrGoal_userId_idx_a489d58a',
        columns: ['userId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'HrGoal',
        index: 'HrGoal_userId_status_idx_e4a128ba',
        columns: ['userId', 'status'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'HrIncentive',
        index: 'HrIncentive_decidedById_idx_8194d55f',
        columns: ['decidedById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'HrIncentive',
        index: 'HrIncentive_paidById_idx_406e50ef',
        columns: ['paidById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'HrIncentive',
        index: 'HrIncentive_proposedById_idx_5c61bc5f',
        columns: ['proposedById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'HrIncentive',
        index: 'HrIncentive_status_createdAt_idx_58610442',
        columns: ['status', 'createdAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'HrIncentive',
        index: 'HrIncentive_userId_idx_a489d58a',
        columns: ['userId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'HrIncentive',
        index: 'HrIncentive_userId_status_idx_e4a128ba',
        columns: ['userId', 'status'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'HrLeaveRequest',
        index: 'HrLeaveRequest_decidedById_idx_8194d55f',
        columns: ['decidedById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'HrLeaveRequest',
        index: 'HrLeaveRequest_status_startDate_idx_aa5a3799',
        columns: ['status', 'startDate'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'HrLeaveRequest',
        index: 'HrLeaveRequest_submittedById_idx_89341c73',
        columns: ['submittedById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'HrLeaveRequest',
        index: 'HrLeaveRequest_userId_idx_a489d58a',
        columns: ['userId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'HrLeaveRequest',
        index: 'HrLeaveRequest_userId_status_startDate_idx_61617667',
        columns: ['userId', 'status', 'startDate'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'HrProfile',
        index: 'HrProfile_createdById_idx_8bf640ed',
        columns: ['createdById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'HrProfile',
        index: 'HrProfile_managerId_idx_f8369ba6',
        columns: ['managerId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'HrReview',
        index: 'HrReview_closedById_idx_3fbe6e44',
        columns: ['closedById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'HrReview',
        index: 'HrReview_reviewerId_idx_25a27b4e',
        columns: ['reviewerId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'HrReview',
        index: 'HrReview_reviewerId_status_idx_4f6f6e49',
        columns: ['reviewerId', 'status'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'HrReview',
        index: 'HrReview_userId_idx_a489d58a',
        columns: ['userId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'HrReview',
        index: 'HrReview_userId_status_idx_e4a128ba',
        columns: ['userId', 'status'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'HrWorkLog',
        index: 'HrWorkLog_recordedById_idx_6595df66',
        columns: ['recordedById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'HrWorkLog',
        index: 'HrWorkLog_userId_idx_a489d58a',
        columns: ['userId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'HrWorkLog',
        index: 'HrWorkLog_userId_workDate_idx_3e48748b',
        columns: ['userId', 'workDate'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'MarketingCampaign',
        index: 'MarketingCampaign_channel_idx_6b06af25',
        columns: ['channel'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'MarketingCampaign',
        index: 'MarketingCampaign_createdById_idx_8bf640ed',
        columns: ['createdById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'MarketingCampaign',
        index: 'MarketingCampaign_ownerId_idx_e2d0c1ef',
        columns: ['ownerId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'MarketingCampaign',
        index: 'MarketingCampaign_status_startDate_idx_aa5a3799',
        columns: ['status', 'startDate'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'MarketingCampaignSpend',
        index: 'MarketingCampaignSpend_campaignId_idx_3aacd648',
        columns: ['campaignId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'MarketingCampaignSpend',
        index: 'MarketingCampaignSpend_campaignId_spendDate_idx_98510df5',
        columns: ['campaignId', 'spendDate'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'MarketingCampaignSpend',
        index: 'MarketingCampaignSpend_recordedById_idx_6595df66',
        columns: ['recordedById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'MarketingCampaignSpend',
        index: 'MarketingCampaignSpend_reversedById_idx_5a069f71',
        columns: ['reversedById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'MarketingTask',
        index: 'MarketingTask_assigneeId_idx_fd12ae38',
        columns: ['assigneeId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'MarketingTask',
        index: 'MarketingTask_assigneeId_status_idx_80e4cf3c',
        columns: ['assigneeId', 'status'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'MarketingTask',
        index: 'MarketingTask_campaignId_idx_3aacd648',
        columns: ['campaignId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'MarketingTask',
        index: 'MarketingTask_campaignId_status_idx_8403b4ac',
        columns: ['campaignId', 'status'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'MarketingTask',
        index: 'MarketingTask_completedById_idx_47fde12d',
        columns: ['completedById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'MarketingTask',
        index: 'MarketingTask_createdById_idx_8bf640ed',
        columns: ['createdById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'SalesLead',
        index: 'SalesLead_campaignId_idx_3aacd648',
        columns: ['campaignId'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'HrAppeal',
        foreignKey: {
          name: 'HrAppeal_reviewId_fkey',
          columns: ['reviewId'],
          references: { schema: 'public', table: 'HrReview', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'HrAppeal',
        foreignKey: {
          name: 'HrAppeal_submittedById_fkey',
          columns: ['submittedById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'HrAppeal',
        foreignKey: {
          name: 'HrAppeal_resolvedById_fkey',
          columns: ['resolvedById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'HrGoal',
        foreignKey: {
          name: 'HrGoal_userId_fkey',
          columns: ['userId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'HrGoal',
        foreignKey: {
          name: 'HrGoal_departmentId_fkey',
          columns: ['departmentId'],
          references: { schema: 'public', table: 'Department', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'HrGoal',
        foreignKey: {
          name: 'HrGoal_createdById_fkey',
          columns: ['createdById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'HrIncentive',
        foreignKey: {
          name: 'HrIncentive_userId_fkey',
          columns: ['userId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'HrIncentive',
        foreignKey: {
          name: 'HrIncentive_proposedById_fkey',
          columns: ['proposedById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'HrIncentive',
        foreignKey: {
          name: 'HrIncentive_decidedById_fkey',
          columns: ['decidedById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'HrIncentive',
        foreignKey: {
          name: 'HrIncentive_paidById_fkey',
          columns: ['paidById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'HrLeaveRequest',
        foreignKey: {
          name: 'HrLeaveRequest_userId_fkey',
          columns: ['userId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'HrLeaveRequest',
        foreignKey: {
          name: 'HrLeaveRequest_submittedById_fkey',
          columns: ['submittedById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'HrLeaveRequest',
        foreignKey: {
          name: 'HrLeaveRequest_decidedById_fkey',
          columns: ['decidedById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'HrProfile',
        foreignKey: {
          name: 'HrProfile_userId_fkey',
          columns: ['userId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'HrProfile',
        foreignKey: {
          name: 'HrProfile_managerId_fkey',
          columns: ['managerId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'HrProfile',
        foreignKey: {
          name: 'HrProfile_createdById_fkey',
          columns: ['createdById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'HrReview',
        foreignKey: {
          name: 'HrReview_userId_fkey',
          columns: ['userId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'HrReview',
        foreignKey: {
          name: 'HrReview_reviewerId_fkey',
          columns: ['reviewerId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'HrReview',
        foreignKey: {
          name: 'HrReview_closedById_fkey',
          columns: ['closedById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'HrWorkLog',
        foreignKey: {
          name: 'HrWorkLog_userId_fkey',
          columns: ['userId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'HrWorkLog',
        foreignKey: {
          name: 'HrWorkLog_recordedById_fkey',
          columns: ['recordedById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'MarketingCampaign',
        foreignKey: {
          name: 'MarketingCampaign_ownerId_fkey',
          columns: ['ownerId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'MarketingCampaign',
        foreignKey: {
          name: 'MarketingCampaign_createdById_fkey',
          columns: ['createdById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'MarketingCampaignSpend',
        foreignKey: {
          name: 'MarketingCampaignSpend_campaignId_fkey',
          columns: ['campaignId'],
          references: { schema: 'public', table: 'MarketingCampaign', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'MarketingCampaignSpend',
        foreignKey: {
          name: 'MarketingCampaignSpend_recordedById_fkey',
          columns: ['recordedById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'MarketingCampaignSpend',
        foreignKey: {
          name: 'MarketingCampaignSpend_reversedById_fkey',
          columns: ['reversedById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'MarketingTask',
        foreignKey: {
          name: 'MarketingTask_campaignId_fkey',
          columns: ['campaignId'],
          references: { schema: 'public', table: 'MarketingCampaign', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'MarketingTask',
        foreignKey: {
          name: 'MarketingTask_assigneeId_fkey',
          columns: ['assigneeId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'MarketingTask',
        foreignKey: {
          name: 'MarketingTask_completedById_fkey',
          columns: ['completedById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'MarketingTask',
        foreignKey: {
          name: 'MarketingTask_createdById_fkey',
          columns: ['createdById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'SalesLead',
        foreignKey: {
          name: 'SalesLead_campaignId_fkey',
          columns: ['campaignId'],
          references: { schema: 'public', table: 'MarketingCampaign', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
