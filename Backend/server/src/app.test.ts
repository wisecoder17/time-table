// Behaviour that needs no database. Everything else is covered by the parity suite.
import { describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import type { Db } from './db/index.js';
import { periodMapping } from './modules/periods/routes.js';

const app = buildApp({} as Db, { frontendOrigin: 'http://localhost:3000' });

describe('requests', () => {
  it('answers 404 for an unknown URL and 405 for a wrong method', async () => {
    expect((await app.inject({ url: '/nope' })).statusCode).toBe(404);
    expect((await app.inject({ method: 'PUT', url: '/course/get' })).statusCode).toBe(405);
    expect((await app.inject({ method: 'PATCH', url: '/users/parity_cr' })).statusCode).toBe(405);
  });

  it('refuses another origin', async () => {
    const response = await app.inject({ url: '/course/get', headers: { origin: 'http://elsewhere.test' } });
    expect(response.statusCode).toBe(403);
  });

  it('asks an unknown caller to sign in, whatever name header is sent', async () => {
    const response = await app.inject({ url: '/course/get', headers: { 'x-actor-username': 'admin' } });
    expect(response.statusCode).toBe(401);
  });

  it('does not show internal errors to the client', async () => {
    // A cookie makes the API look the session up, and this app has no database.
    const response = await app.inject({ url: '/course/get', headers: { cookie: 'sid=anything' } });
    expect(response.statusCode).toBe(500);
    expect(response.json().message).toBe('Something went wrong on the server.');
  });
});

describe('periodMapping', () => {
  it('counts from the Monday before the start date and locks days outside the exam', () => {
    const mapping = periodMapping({
      id: 1, description: null, days_per_week: 5, periods_per_day: 2, semester: 1, session: null,
      start_date: '2031-01-08', end_date: '2031-01-09', exam_category: null, campus_type: null,
      exam_level: null, exam_weeks: null,
    });
    expect(mapping.totalPeriods).toBe(14);
    const periods = mapping.periods ?? [];
    expect(periods[0]).toMatchObject({ date: '2031-01-06', periodIndex: 0, isSystemLocked: true });
    expect(periods[4]).toMatchObject({ date: '2031-01-08', periodIndex: 4, isSystemLocked: false });
  });
});
