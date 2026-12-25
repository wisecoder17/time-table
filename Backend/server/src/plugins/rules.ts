// What a value must look like before it is stored. Applied to values already read
// from the request, so an absent or null field is left to the route.
import { z } from 'zod';
import { ApiError } from './errors.js';

const filled = z.string().trim().min(1, 'must not be empty').nullish();
const between = (low: number, high: number) =>
  z.number().int().min(low, `must be at least ${low}`).max(high, `must be at most ${high}`).nullish();

const RULES = {
  account: {
    username: z.string().trim().min(3, 'must be at least 3 characters').nullish(),
    password: z.string().min(8, 'must be at least 8 characters').nullish(),
  },
  college: { Code: filled, name: filled },
  department: { Name: filled },
  program: { Name: filled, Duration: between(1, 10) },
  course: { code: filled, title: filled, unit: between(0, 30), semester: between(1, 3) },
  student: { matricNo: filled, fulLname: filled, level: between(100, 900) },
  staff: { Surname: filled, DutyCount: between(0, 1000) },
  venue: { vCode: filled, Capacity: between(0, 100_000), actualcap: between(0, 100_000) },
  settings: { days_per_week: between(1, 7), periods_per_day: between(1, 12), exam_weeks: between(1, 12) },
};

const SHOWN: Record<string, string> = {
  fulLname: 'full name', vCode: 'venue code', actualcap: 'actual capacity', DutyCount: 'duty count',
  days_per_week: 'days per week', periods_per_day: 'periods per day', exam_weeks: 'exam weeks',
};

export function check(kind: keyof typeof RULES, values: object) {
  const result = z.object(RULES[kind]).safeParse(values);
  if (result.success) return;
  const issue = result.error.issues[0]!;
  const field = String(issue.path[0]);
  const name = SHOWN[field] ?? field.toLowerCase();
  throw new ApiError(400, 'INVALID_ARGUMENT', `The ${name} ${issue.message}.`);
}
