CREATE TABLE `reward_tariff_history` (
	`reward_id` integer NOT NULL,
	`until_week` text NOT NULL,
	`tariff` real NOT NULL,
	PRIMARY KEY(`reward_id`, `until_week`),
	FOREIGN KEY (`reward_id`) REFERENCES `rewards`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `rewards` ADD `final_pot` real;