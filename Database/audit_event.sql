-- One row for every change, refusal or failure made through the web API.
-- Additive: no existing table is altered. Run once before using the API's
-- write routes.
CREATE TABLE IF NOT EXISTS `audit_event` (
  `id` bigint UNSIGNED NOT NULL AUTO_INCREMENT,
  `at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `actor_id` int DEFAULT NULL,
  `actor_username` varchar(100) DEFAULT NULL,
  `actor_role` varchar(4) DEFAULT NULL,
  `actor_college_id` int DEFAULT NULL,
  `actor_department_id` int DEFAULT NULL,
  `identity_verified` tinyint NOT NULL DEFAULT 0,
  `action` varchar(20) NOT NULL,
  `record_type` varchar(60) NOT NULL,
  `record_id` varchar(100) DEFAULT NULL,
  `before_value` longtext DEFAULT NULL,
  `after_value` longtext DEFAULT NULL,
  `reason` varchar(255) DEFAULT NULL,
  `request_id` varchar(64) NOT NULL,
  `outcome` varchar(10) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_audit_record` (`record_type`, `record_id`),
  KEY `idx_audit_at` (`at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
