-- Sign-in sessions, extra roles and the exam officer role for the web API.
-- Additive: no existing table is altered. Run once, after audit_event.sql.
-- Running it again gives the exam officer role back to every administrator.
CREATE TABLE IF NOT EXISTS `user_session` (
  `token_hash` char(64) NOT NULL,
  `user_id` int(10) UNSIGNED NOT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `expires_at` datetime NOT NULL,
  `last_seen_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`token_hash`),
  KEY `idx_session_user` (`user_id`),
  CONSTRAINT `fk_session_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Roles a person holds in addition to users.role_id.
CREATE TABLE IF NOT EXISTS `user_role` (
  `user_id` int(10) UNSIGNED NOT NULL,
  `role_id` int(10) UNSIGNED NOT NULL,
  PRIMARY KEY (`user_id`, `role_id`),
  CONSTRAINT `fk_user_role_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_user_role_role` FOREIGN KEY (`role_id`) REFERENCES `role` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Accounts that may no longer sign in. A separate table, so `users` is not altered.
CREATE TABLE IF NOT EXISTS `user_disabled` (
  `user_id` int(10) UNSIGNED NOT NULL,
  `disabled_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_id`),
  CONSTRAINT `fk_user_disabled_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `role` (`name`, `code`)
SELECT 'EXAM_OFFICER', 'EO' FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM `role` WHERE `code` = 'EO');

-- Existing administrators become exam officers too, or nobody could run generation.
INSERT IGNORE INTO `user_role` (`user_id`, `role_id`)
SELECT u.`id`, eo.`id` FROM `users` u
JOIN `role` r ON r.`id` = u.`role_id` AND r.`code` = 'AD'
JOIN `role` eo ON eo.`code` = 'EO';
