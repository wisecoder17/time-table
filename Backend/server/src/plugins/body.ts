// Reads request bodies as leniently as existing clients expect: unknown fields
// are ignored, numbers may arrive as text, and an absent field stays absent.
import { ApiError } from './errors.js';

export type Body = Record<string, unknown>;

export const unreadable = () => new ApiError(400, 'BAD_REQUEST', 'The request could not be read.');
export const missing = () => new ApiError(400, 'BAD_REQUEST', 'A required field is missing.');

export function object(input: unknown): Body {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) throw unreadable();
  return input as Body;
}

export function text(body: Body, field: string): string | null | undefined {
  const value = body[field];
  if (value === undefined || value === null) return value;
  if (typeof value === 'object') throw unreadable();
  return String(value);
}

export function integer(body: Body, field: string): number | null | undefined {
  const value = body[field];
  if (value === undefined || value === null) return value;
  if (typeof value === 'number' && Number.isFinite(value)) return Math.trunc(value);
  if (typeof value === 'string') {
    if (value.trim() === '') return null;
    if (/^\s*[+-]?\d+\s*$/.test(value)) return Number(value);
  }
  throw unreadable();
}

/** A true or false answer, stored as 1 or 0. */
export function flag(body: Body, field: string): number | null | undefined {
  const value = body[field];
  if (value === undefined || value === null) return value;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (typeof value === 'number') return value === 0 ? 0 : 1;
  if (value === 'true' || value === 'false') return value === 'true' ? 1 : 0;
  throw unreadable();
}

/** A linked record given as an object, such as `{ "centre": { "id": 1 } }`. */
export function link(body: Body, field: string): Body | null | undefined {
  const value = body[field];
  if (value === undefined || value === null) return value;
  return object(value);
}

export function linkedId(body: Body, field: string): number | null | undefined {
  const linked = link(body, field);
  return linked ? integer(linked, 'id') : linked;
}

/** A number taken from the path. */
export function pathId(value: string): number {
  if (!/^[+-]?\d+$/.test(value)) throw unreadable();
  return Number(value);
}
