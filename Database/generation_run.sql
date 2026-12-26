-- One row per request to generate a timetable: the hand-off between the web API
-- and the generator. Additive. Run once. Times are UTC.
--
-- The generator takes the oldest 'queued' row by setting it to 'running' (only if
-- still 'queued'), writes UTC_TIMESTAMP() to heartbeat_at at least every 20
-- seconds, and ends with 'done' or 'failed'. If an update of a 'running' row
-- changes nothing, the run was cancelled or given up: stop.
CREATE TABLE IF NOT EXISTS `generation_run` (
  `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT,
  `status` varchar(10) NOT NULL DEFAULT 'queued',
  `general_settings_id` int(11) DEFAULT NULL,
  `constraint_id` int(11) DEFAULT NULL,
  `exclusion_snapshot_id` int(11) DEFAULT NULL,
  `output_id` int(11) DEFAULT NULL,
  `exam_id` int(11) DEFAULT NULL,
  `optimization_id` int(11) DEFAULT NULL,
  `requested_name` varchar(100) NOT NULL,
  `created_at` datetime NOT NULL,
  `started_at` datetime DEFAULT NULL,
  `finished_at` datetime DEFAULT NULL,
  `heartbeat_at` datetime DEFAULT NULL,
  `message` varchar(255) DEFAULT NULL,
  -- The unique key on this allows only one run to be waiting or running.
  `open_run` tinyint(1) GENERATED ALWAYS AS (IF(`status` IN ('queued','running'), 1, NULL)) STORED,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_generation_run_open` (`open_run`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
