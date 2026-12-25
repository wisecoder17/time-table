-- Suggested changes and reported problems for the web API.
-- Additive: no existing table is altered. Run once, after access.sql.
CREATE TABLE IF NOT EXISTS `change_request` (
  `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT,
  `type` varchar(10) NOT NULL COMMENT 'change (accepting applies it) or report',
  `category` varchar(20) DEFAULT NULL COMMENT 'reports only',
  `kind` varchar(10) DEFAULT NULL COMMENT 'venue or course',
  `action` varchar(10) DEFAULT NULL COMMENT 'changes only: add or change',
  `record_key` varchar(100) DEFAULT NULL,
  `records` text DEFAULT NULL COMMENT 'JSON: the records it concerns, with their names',
  `before_value` text DEFAULT NULL COMMENT 'JSON: the touched fields when it was asked',
  `proposed_value` text DEFAULT NULL COMMENT 'JSON: the values asked for',
  `reason` varchar(1000) NOT NULL,
  `status` varchar(10) NOT NULL DEFAULT 'open' COMMENT 'open, accepted, resolved, declined, withdrawn',
  `requested_by` int(10) UNSIGNED DEFAULT NULL,
  `requested_name` varchar(100) NOT NULL,
  -- No keys on these two, so removing a college or department behaves as before.
  `college_id` int(10) UNSIGNED DEFAULT NULL,
  `department_id` int(10) UNSIGNED DEFAULT NULL,
  `created_at` datetime NOT NULL,
  `decided_by` int(10) UNSIGNED DEFAULT NULL,
  `decided_name` varchar(100) DEFAULT NULL,
  `decided_at` datetime DEFAULT NULL,
  `decision_note` varchar(500) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_request_status` (`status`, `id`),
  KEY `idx_request_by` (`requested_by`),
  CONSTRAINT `fk_request_by` FOREIGN KEY (`requested_by`) REFERENCES `users` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_request_decided_by` FOREIGN KEY (`decided_by`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
