import { generateText, ModelMessage, ToolResultPart, TypedToolCall } from 'ai';
import { google } from '@ai-sdk/google';
import { Expense } from './types';
import { buildDateContext } from './date-context';
import { aggregateTool, runAggregate } from '../tools/aggregate';
import { listExpensesTool, runListExpenses } from '../tools/list-expenses';
import { comparePeriodsTool, runComparePeriods } from '../tools/compare-periods';

const SYSTEM_PROMPT = `You are a personal finance assistant.
${buildDateContext()}
Always use the tools to get expense data and numbers - never guess or invent them.
If the tools cannot answer the question, say so clearly instead of making up an answer.
Answer with simple text or markdown.`;

// The tools as the model sees them (no execute - our loop runs them).
const tools = {
  aggregate: aggregateTool,
  list_expenses: listExpensesTool,
  compare_periods: comparePeriodsTool,
};

// Max number of model calls per user question - protects against endless loops.
const MAX_STEPS = 5;

const FAILURE_MESSAGE =
  "Sorry, I wasn't able to complete this request with the tools I have available. " +
  'Please try rephrasing it or asking something more specific.';

// Tool results must be plain JSON (this also drops undefined fields).
const toJson = (value: unknown) => JSON.parse(JSON.stringify(value));

export class FinanceAgent {
  private expenses: Expense[];
  // The conversation memory: lives as long as the server (one agent instance).
  private messages: ModelMessage[] = [];

  constructor(expenses: Expense[]) {
    this.expenses = expenses;
  }

  async run(query: string): Promise<string> {
    // If anything goes wrong we roll memory back to here, so a half-finished
    // tool conversation never stays in memory and breaks the next question.
    const startLength = this.messages.length;
    this.messages.push({ role: 'user', content: query });

    try {
      for (let step = 0; step < MAX_STEPS; step++) {
        const result = await generateText({
          model: google('gemini-3.5-flash-lite'),
          system: SYSTEM_PROMPT,
          messages: this.messages,
          tools,
        });

        // Keep the model's reply exactly as returned (includes provider metadata).
        this.messages.push(...result.response.messages);

        // No tool requested - this is the final answer.
        if (result.finishReason !== 'tool-calls') return result.text;

        // The model asked for tools: run them and give the results back.
        const toolResults = result.toolCalls.map((call) => this.executeToolCall(call));
        this.messages.push({ role: 'tool', content: toolResults });
      }

      // Reached the step limit and the model still wants tools.
      this.messages.length = startLength;
      return FAILURE_MESSAGE;
    } catch (error) {
      this.messages.length = startLength;
      throw error;
    }
  }

  // Runs one tool the model asked for and wraps the result so the model can read it.
  private executeToolCall(call: TypedToolCall<typeof tools>): ToolResultPart {
    const base = { type: 'tool-result' as const, toolCallId: call.toolCallId, toolName: call.toolName };

    try {
      // Input is unchecked here: bad input from the model is caught below and sent back as an error.
      const input = call.input as never;
      switch (call.toolName) {
        case 'aggregate':
          return { ...base, output: { type: 'json', value: toJson(runAggregate(this.expenses, input)) } };
        case 'list_expenses':
          return { ...base, output: { type: 'json', value: toJson(runListExpenses(this.expenses, input)) } };
        case 'compare_periods':
          return { ...base, output: { type: 'json', value: toJson(runComparePeriods(this.expenses, input)) } };
        default:
          return {
            ...base,
            output: {
              type: 'error-text',
              value: `Tool "${call.toolName}" does not exist. Available tools: ${Object.keys(tools).join(', ')}.`,
            },
          };
      }
    } catch (error) {
      return { ...base, output: { type: 'error-text', value: `Tool failed: ${String(error)}` } };
    }
  }
}
