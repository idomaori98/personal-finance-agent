import { z } from 'zod';
import { Expense } from '../agent/types';
import { isBetween } from '../utils/date-helpers';
import { detectAnomalies } from '../utils/anomaly-helper';

// How many standard deviations above the mean counts as an outlier.
const ANOMALY_THRESHOLD_MULTIPLIER = 2;

// The shared filters: every tool spreads this into its own inputSchema,
// so the model uses the same parameters everywhere.
export const filterShape = {
  category: z
    .string()
    .optional()
    .describe('Only this category, lowercase, e.g. "groceries", "dining"'),
  startDate: z
    .string()
    .optional()
    .describe('Only expenses on or after this date, format YYYY-MM-DD'),
  endDate: z
    .string()
    .optional()
    .describe('Only expenses on or before this date, format YYYY-MM-DD'),
  minAmount: z
    .number()
    .optional()
    .describe('Only expenses with amount greater than or equal to this'),
  maxAmount: z
    .number()
    .optional()
    .describe('Only expenses with amount less than or equal to this'),
  excludeAnomalies: z
    .boolean()
    .optional()
    .describe('If true, removes unusually large one-off expenses (statistical outliers)'),
};

export const filterSchema = z.object(filterShape);
export type Filters = z.infer<typeof filterSchema>;

export const filterExpenses = (expenses: Expense[], filters: Filters): Expense[] => {
  const { category, startDate, endDate, minAmount, maxAmount, excludeAnomalies } = filters;

  const filtered = expenses.filter(
    (e) =>
      (!category || e.category?.toLowerCase() === category.toLowerCase()) &&
      isBetween(e.date, startDate, endDate) &&
      (minAmount === undefined || e.amount >= minAmount) &&
      (maxAmount === undefined || e.amount <= maxAmount)
  );

  if (!excludeAnomalies || filtered.length === 0) return filtered;

  // Outliers are judged within the already-filtered set.
  const anomalies = new Set(detectAnomalies(filtered, ANOMALY_THRESHOLD_MULTIPLIER));
  return filtered.filter((e) => !anomalies.has(e));
};
