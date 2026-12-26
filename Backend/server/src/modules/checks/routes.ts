// Gaps in the data that would spoil a timetable, for the officer to fix before a run.
// Advisory: nothing here stops a run from being requested.
import type { FastifyInstance } from 'fastify';
import type { Db } from '../../db/index.js';
import type { Database } from '../../db/types.js';
import { pathId } from '../../plugins/body.js';
import { ApiError } from '../../plugins/errors.js';
import { allow } from '../../plugins/permissions.js';
import { signoffs } from '../signoff/routes.js';

interface Gap {
  id: string;
  level: 'blocker' | 'warning';
  message: string;
  page: string;
  examples: string[];
}

const SHOWN = 5;
const many = (count: number, one: string, more: string) => `${count} ${count === 1 ? one : more}`;

async function gaps(db: Db, settings: Database['general_settings']): Promise<Gap[]> {
  const found: Gap[] = [];
  const add = (id: string, level: Gap['level'], page: string, message: string, examples: string[] = []) =>
    found.push({ id, level, page, message, examples: examples.slice(0, SHOWN) });

  if (!settings.start_date || !settings.end_date) add('no-dates', 'blocker', '/settings', 'The exam dates are not set.');

  const venues = await db.selectFrom('venue').select(['vCode', 'Capacity', 'actualcap']).where('InUse', '=', 1)
    .orderBy('vCode').execute();
  const seats = venues.reduce((sum, venue) => sum + (venue.actualcap || venue.Capacity || 0), 0);
  if (!venues.length) add('no-venues', 'blocker', '/venues', 'No venue is marked as in use.');
  const unsized = venues.filter((venue) => !(venue.actualcap || venue.Capacity)).map((venue) => venue.vCode);
  if (unsized.length) {
    add('venue-capacity', 'warning', '/venues',
      `${many(unsized.length, 'venue in use has', 'venues in use have')} no capacity.`, unsized);
  }

  const staff = await db.selectFrom('staffmc').select('serial').where('InUse', '=', 1).limit(1).executeTakeFirst();
  if (!staff) add('no-staff', 'warning', '/staff', 'No staff are marked as in use, so none can invigilate.');

  const { session, semester } = settings;
  if (!session || semester === null) {
    add('no-term', 'blocker', '/settings', 'The settings have no session or semester.');
    return found;
  }

  const unsigned = (await signoffs(db, { session, semester })).filter((college) => !college.signedBy);
  if (unsigned.length) {
    add('unsigned-colleges', 'warning', '/dashboard',
      `${many(unsigned.length, 'college has', 'colleges have')} not confirmed their data.`,
      unsigned.map((college) => college.code));
  }

  const sizes = await db.selectFrom('registration')
    .select((eb) => ['courseCode', eb.fn.count<number>('matricNo').distinct().as('students')])
    .where('session', '=', session).where('semester', '=', semester)
    // The table allows a blank course code.
    .where('courseCode', 'is not', null)
    .groupBy('courseCode').orderBy('courseCode').execute();
  if (!sizes.length) {
    add('no-registrations', 'blocker', '/registrations', `No course registrations for ${session}, semester ${semester}.`);
    return found;
  }

  const courses = await db.selectFrom('course').select(['code', 'semester']).orderBy('code').execute();
  const taken = new Set(sizes.map((size) => size.courseCode.toUpperCase()));
  const empty = courses.filter((course) => course.semester === semester && !taken.has(course.code.toUpperCase()))
    .map((course) => course.code);
  if (empty.length) {
    add('empty-courses', 'warning', '/registrations',
      `${many(empty.length, 'course of this semester has', 'courses of this semester have')} nobody registered.`, empty);
  }

  const oversized = venues.length ? sizes.filter((size) => Number(size.students) > seats) : [];
  if (oversized.length) {
    add('too-big', 'blocker', '/venues',
      `${many(oversized.length, 'course has', 'courses have')} more students than all venues together (${seats} seats).`,
      oversized.map((size) => size.courseCode));
  }
  return found;
}

export function checkRoutes(app: FastifyInstance, db: Db) {
  app.get<{ Querystring: { settingsId?: string } }>('/checks', allow('cycle.read'), async (request) => {
    const wanted = request.query.settingsId;
    const query = db.selectFrom('general_settings').selectAll();
    const settings = wanted
      ? await query.where('id', '=', pathId(wanted)).executeTakeFirst()
      : await query.orderBy('id', 'desc').limit(1).executeTakeFirst();
    if (!settings) {
      if (wanted) throw new ApiError(404, 'NOT_FOUND', 'Those settings do not exist.');
      return { session: null, semester: null, gaps: [] };
    }
    return { session: settings.session, semester: settings.semester, gaps: await gaps(db, settings) };
  });
}
