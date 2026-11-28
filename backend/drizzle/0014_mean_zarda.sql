CREATE TABLE `reward_transfers` (
	`reward_id` integer NOT NULL,
	`week_start` text NOT NULL,
	`amount` real NOT NULL,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	PRIMARY KEY(`reward_id`, `week_start`),
	FOREIGN KEY (`reward_id`) REFERENCES `rewards`(`id`) ON UPDATE no action ON DELETE cascade
);
