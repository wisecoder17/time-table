-- A student's enrolment for a session and semester, which the /sem routes and
-- course registration check. It is missing from schema3.sql. Additive.
CREATE TABLE IF NOT EXISTS `student_semester_registration` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `student_id` varchar(22) NOT NULL,
  `session` varchar(20) NOT NULL,
  `semester` int(11) NOT NULL,
  `level` int(11) DEFAULT 100,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_semester_registration` (`student_id`, `session`, `semester`),
  CONSTRAINT `fk_semester_student` FOREIGN KEY (`student_id`) REFERENCES `student` (`matricNo`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
