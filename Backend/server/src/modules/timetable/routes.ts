// Reading what a run produced. The generator writes it (Database/timetable_result.sql).
import type { FastifyInstance } from 'fastify';
import type { Db } from '../../db/index.js';
import { pathId } from '../../plugins/body.js';
import { ApiError } from '../../plugins/errors.js';
import { allow } from '../../plugins/permissions.js';
import { periodMapping } from '../periods/routes.js';

export function timetableRoutes(app: FastifyInstance, db: Db) {
  app.get<{ Params: { id: string } }>('/runs/:id/timetable', allow('cycle.read'), async (request) => {
    const id = pathId(request.params.id);
    const run = await db.selectFrom('generation_run').select(['status', 'message', 'general_settings_id'])
      .where('id', '=', id).executeTakeFirst();
    if (!run) throw new ApiError(404, 'NOT_FOUND', `There is no run ${id}.`);
    // The calendar of the settings the run used, not of whatever was saved since.
    const settings = run.general_settings_id === null
      ? undefined
      : await db.selectFrom('general_settings').selectAll().where('id', '=', run.general_settings_id).executeTakeFirst();
    const periods = (settings && periodMapping(settings).periods) || [];
    // Only a finished run has a timetable to show.
    const entries = run.status !== 'done' ? [] : await db
      .selectFrom('timetable_entry')
      .leftJoin('course', 'course.code', 'timetable_entry.course_code')
      .leftJoin('venue', 'venue.vCode', 'timetable_entry.venue_code')
      .select([
        'timetable_entry.period', 'timetable_entry.course_code as course', 'course.title',
        'timetable_entry.venue_code as venue', 'venue.Name as venueName', 'timetable_entry.students',
      ])
      .where('timetable_entry.run_id', '=', id)
      .orderBy('timetable_entry.period').orderBy('timetable_entry.course_code').orderBy('timetable_entry.venue_code')
      .execute();
    return {
      run: { id, status: run.status, message: run.message },
      periods: periods.map(({ periodIndex, date, weekNumber, periodOfDay, isSystemLocked }) =>
        ({ period: periodIndex, date, week: weekNumber, periodOfDay, outsideDates: isSystemLocked })),
      entries,
    };
  });
}
