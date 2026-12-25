-- Whether college reps may still edit, for the web API. The newest row is the
-- current state; older rows are its history. Additive. Run once.
CREATE TABLE IF NOT EXISTS `data_lock` (
  `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT,
  `locked` tinyint(1) NOT NULL,
  `changed_name` varchar(100) NOT NULL,
  `changed_at` datetime NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
