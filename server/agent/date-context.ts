// "Today" is fixed to match the README's validation values.
export const TODAY = '2025-12-30';

const iso = (d: Date) => d.toISOString().slice(0, 10);

// First and last day of the month that is `monthsBack` months before the month of `today`.
// For the current month the end is `today` itself (the month isn't over yet).
const monthRange = (today: Date, monthsBack: number) => {
  const start = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - monthsBack, 1));
  const end =
    monthsBack === 0
      ? today
      : new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - monthsBack + 1, 0));
  return { start: iso(start), end: iso(end) };
};

// Ready-made date ranges, calculated in code, so the model copies them instead of calculating.
export const buildDateContext = (todayStr: string = TODAY): string => {
  const today = new Date(todayStr);
  const line = (label: string, monthsBack: number) => {
    const { start, end } = monthRange(today, monthsBack);
    return `- ${label}: startDate ${start}, endDate ${end}`;
  };

  return `Today's date is ${todayStr}. Use these exact date ranges for relative dates:
${line('"this month"', 0)}
${line('"last month"', 1)}
${line('"the month before last" / "the month before that"', 2)}
For a month given by name without a year (e.g. "September"), use the most recent such month that is not in the future.
Copy the dates as they are - never calculate them yourself.`;
};
