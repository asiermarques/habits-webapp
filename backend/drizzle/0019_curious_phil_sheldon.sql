CREATE TABLE `habit_pauses` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`habit_definition_id` integer NOT NULL,
	`paused_on` text NOT NULL,
	`resumed_on` text,
	FOREIGN KEY (`habit_definition_id`) REFERENCES `habit_definitions`(`id`) ON UPDATE no action ON DELETE cascade
);
