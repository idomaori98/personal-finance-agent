import { tool } from 'ai';
import { z } from 'zod';
import { Expense } from '../agent/types';
import { filterShape, filterSchema, filterExpenses } from './filters';
import { sum } from '../utils/math-helpers';

// Fixed on purpose: the model can't ask for more per call, only for the next page.
// This keeps tool results (which are stored in memory) small.
const PAGE_SIZE = 20;

export const listExpensesTool = tool({
  description: `Lists individual expenses (date, amount, category, vendor), after applying filters.
Use it when the user wants to SEE specific expenses, e.g. "show me all expenses from September"
or "expenses over $200".
Do NOT use it to calculate totals, averages or comparisons - use aggregate for that.
Returns at most ${PAGE_SIZE} expenses per call, sorted by date. If hasMore is true,
call it again with the offset given in nextOffset to get the next page.`,
  inputSchema: z.object({
    ...filterShape,
    offset: z
      .number()
      .int()
      .min(0)
      .optional()
      .describe('How many expenses to skip. Use nextOffset from the previous result to get the next page'),
  }),
});

type ListInput = z.infer<typeof filterSchema> & { offset?: number };

// What our code does when the model asks for this tool.
export const runListExpenses = (allExpenses: Expense[], input: ListInput) => {
  const { offset = 0, ...filters } = input;
  const filtered = filterExpenses(allExpenses, filters).sort((a, b) =>
    a.date.localeCompare(b.date)
  );

  const page = filtered.slice(offset, offset + PAGE_SIZE);
  const hasMore = offset + PAGE_SIZE < filtered.length;

  return {
    total: filtered.length,
    // Sum of ALL matching expenses, not just this page - so the model never has to add rows itself.
    sumOfAll: Math.round(sum(filtered.map((e) => e.amount)) * 100) / 100,
    offset,
    returned: page.length,
    hasMore,
    ...(hasMore && { nextOffset: offset + PAGE_SIZE }),
    expenses: page,
  };
};
