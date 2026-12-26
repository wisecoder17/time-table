-- A college rep's confirmation that the college's data is complete for one
-- session and semester. Additive. Run once. The exam officer resets one by
-- removing its row; the audit log keeps the history.
CREATE TABLE IF NOT EXISTS `college_signoff` (
  `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT,
  `college_id` int(10) UNSIGNED NOT NULL,
  `session` varchar(20) NOT NULL,
  `semester` int(11) NOT NULL,
  `signed_name` varchar(100) NOT NULL,
  `signed_at` datetime NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_college_signoff` (`college_id`, `session`, `semester`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
