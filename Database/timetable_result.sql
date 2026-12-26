-- The timetable a run produced. Additive. Run once, after generation_run.sql.
--
-- ASSUMED SHAPE, not yet agreed with the generator: one row for each course in
-- each venue it sits in. `period` counts from 0 over the exam calendar of the
-- run's settings record, as the excluded periods do. The generator writes all
-- rows and sets the run to 'done' in one transaction.
CREATE TABLE IF NOT EXISTS `timetable_entry` (
  `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT,
  `run_id` int(10) UNSIGNED NOT NULL,
  `period` int(11) NOT NULL,
  `course_code` varchar(15) NOT NULL,
  `venue_code` varchar(13) NOT NULL,
  `students` int(11) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_timetable_entry` (`run_id`, `period`, `course_code`, `venue_code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
