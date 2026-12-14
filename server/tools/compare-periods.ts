import { tool } from 'ai';
import { z } from 'zod';
import { Expense } from '../agent/types';
import { filterShape, filterExpenses } from './filters';
import { calculate } from './aggregate';
import { groupBy } from '../utils/array-helpers';

// The filters are shared by both periods, so the dates are not part of them here -
// each period gets its own dates instead.
const { startDate: _s, endDate: _e, ...sharedFilterShape } = filterShape;

const periodSchema = z.object({
  startDate: z.string().describe('First day of the period, format YYYY-MM-DD'),
  endDate: z.string().describe('Last day of the period, format YYYY-MM-DD'),
});

const METRICS = ['sum', 'mean', 'median', 'count', 'min', 'max'] as const;

const inputSchema = z.object({
  ...sharedFilterShape,
  period1: periodSchema.describe('The first period (e.g. the earlier month)'),
  period2: periodSchema.describe('The second period (e.g. the later month)'),
  metric: z.enum(METRICS).describe('Which statistic to calculate in each period'),
  groupBy: z
    .enum(['category'])
    .optional()
    .describe('If set, compares each category separately instead of one overall number'),
});

export const comparePeriodsTool = tool({
  description: `Calculates the same statistic over two time periods and returns both values plus the difference.
Use it for questions like "compare September vs October" or "did I spend more this month than last month".
The filters (category, amounts, excludeAnomalies) apply to BOTH periods.
difference = period2 minus period1: positive means period2 is higher.
With groupBy "category" it compares every category (sorted by period2 value, highest first).`,
  inputSchema,
});

type ComparePeriodsInput = z.infer<typeof inputSchema>;

const round = (n: number) => Math.round(n * 100) / 100;

// Difference and % change, calculated in code - never by the model.
const compare = (v1: number | null, v2: number | null) => {
  if (v1 === null || v2 === null) return { difference: null, percentChange: null };
  return {
    difference: round(v2 - v1),
    percentChange: v1 === 0 ? null : round(((v2 - v1) / v1) * 100),
  };
};

// What our code does when the model asks for this tool.
export const runComparePeriods = (allExpenses: Expense[], input: ComparePeriodsInput) => {
  const { period1, period2, metric, groupBy: groupKey, ...filters } = input;

  const set1 = filterExpenses(allExpenses, { ...filters, ...period1 });
  const set2 = filterExpenses(allExpenses, { ...filters, ...period2 });

  if (!groupKey) {
    const value1 = calculate(set1, metric);
    const value2 = calculate(set2, metric);
    return {
      metric,
      period1: { ...period1, count: set1.length, value: value1 },
      period2: { ...period2, count: set2.length, value: value2 },
      ...compare(value1, value2),
    };
  }

  const key = (e: Expense) => e.category ?? 'uncategorized';
  const groups1 = groupBy(set1, key);
  const groups2 = groupBy(set2, key);
  const categories = new Set([...Object.keys(groups1), ...Object.keys(groups2)]);

  const groups = [...categories]
    .map((category) => {
      const value1 = calculate(groups1[category] ?? [], metric);
      const value2 = calculate(groups2[category] ?? [], metric);
      return { category, value1, value2, ...compare(value1, value2) };
    })
    .sort((a, b) => (b.value2 ?? 0) - (a.value2 ?? 0));

  return { metric, groupBy: groupKey, period1, period2, groups };
};
