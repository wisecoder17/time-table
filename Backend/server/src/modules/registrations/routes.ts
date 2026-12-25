import type { FastifyInstance } from 'fastify';
import type { Db } from '../../db/index.js';

export function registrationRoutes(app: FastifyInstance, db: Db) {
  app.get('/registration/get', async () =>
    db
      .selectFrom('registration')
      .select(['regIDMC as id', 'matricNo as studentId', 'courseCode as courseId', 'session', 'semester'])
      .orderBy('regIDMC')
      .execute(),
  );

  app.get('/sem/get', async () =>
    db
      .selectFrom('student_semester_registration')
      .select(['id', 'student_id as studentId', 'session', 'semester', 'level'])
      .orderBy('id')
      .execute(),
  );
}
