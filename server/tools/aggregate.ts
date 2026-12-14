import { tool } from 'ai';
import { z } from 'zod';
import { Expense } from '../agent/types';
import { filterShape, filterSchema, filterExpenses } from './filters';
import { sum, mean, median, min, max } from '../utils/math-helpers';
import { groupBy } from '../utils/array-helpers';

const METRICS = ['sum', 'mean', 'median', 'count', 'min', 'max'] as const;

// What the model sees: name, description and parameters.
// There is no `execute` on purpose - our agent loop runs the tool (see runAggregate).
export const aggregateTool = tool({
  description: `Calculates a statistic over the user's expenses, after applying filters.
Use it for questions like "how much did I spend", "what's my average/median", "how many expenses",
and for "spending by category" (set groupBy to "category").
Do NOT use it to list individual expenses - use list_expenses for that.
With groupBy, results are sorted from highest to lowest value (useful for "top N categories").`,
  inputSchema: z.object({
    ...filterShape,
    metric: z.enum(METRICS).describe('Which statistic to calculate'),
    groupBy: z
      .enum(['category'])
      .optional()
      .describe('If set, returns one result per category instead of a single number'),
  }),
});

export type AggregateInput = z.infer<typeof filterSchema> & {
  metric: (typeof METRICS)[number];
  groupBy?: 'category';
};

const round = (n: number) => Math.round(n * 100) / 100;

export const calculate = (expenses: Expense[], metric: AggregateInput['metric']): number | null => {
  if (metric === 'count') return expenses.length;
  if (metric === 'sum') return round(sum(expenses.map((e) => e.amount)));
  if (expenses.length === 0) return null; // mean/median/min/max of nothing is undefined

  const amounts = expenses.map((e) => e.amount);
  const fn = { sum, mean, median, min, max }[metric];
  return round(fn(amounts));
};

// What our code does when the model asks for this tool.
export const runAggregate = (allExpenses: Expense[], input: AggregateInput) => {
  const { metric, groupBy: groupKey, ...filters } = input;
  const filtered = filterExpenses(allExpenses, filters);

  if (!groupKey) {
    return { metric, count: filtered.length, value: calculate(filtered, metric) };
  }

  const groups = groupBy(filtered, (e) => e.category ?? 'uncategorized');
  const results = Object.entries(groups)
    .map(([category, items]) => ({
      category,
      count: items.length,
      value: calculate(items, metric),
    }))
    .sort((a, b) => (b.value ?? 0) - (a.value ?? 0));

  return { metric, groupBy: groupKey, groups: results };
};
