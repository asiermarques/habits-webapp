CREATE TABLE `routine_membership_history` (
	`routine_id` integer NOT NULL,
	`until_week` text NOT NULL,
	`habit_definition_id` integer NOT NULL,
	PRIMARY KEY(`routine_id`, `until_week`, `habit_definition_id`),
	FOREIGN KEY (`routine_id`) REFERENCES `routines`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `rewards` ADD `routine_id` integer REFERENCES routines(id) ON DELETE set null;--> statement-breakpoint
ALTER TABLE `rewards` ADD `routine_name` text;--> statement-breakpoint
ALTER TABLE `rewards` ADD `routine_snapshot` text;