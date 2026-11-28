-- ADR 0006: a Reward has a kind. `name` and `price` become nullable (a Continuous
-- Reward has neither), which SQLite can only do by rebuilding the table.
-- The migration runs inside a transaction, where `PRAGMA foreign_keys=OFF` is a
-- no-op, so dropping `rewards` would cascade-delete its transfers and Tariff
-- history. They are copied aside first and restored after the rebuild.
CREATE TABLE `__bak_reward_transfers` AS SELECT * FROM `reward_transfers`;--> statement-breakpoint
CREATE TABLE `__bak_reward_tariff_history` AS SELECT * FROM `reward_tariff_history`;--> statement-breakpoint
CREATE TABLE `__new_rewards` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`habit_definition_id` integer,
	`kind` text DEFAULT 'priced' NOT NULL,
	`name` text,
	`price` real,
	`tariff` real NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`start_date` text NOT NULL,
	`final_pot` real,
	`closed_on` text,
	`habit_name` text,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`habit_definition_id`) REFERENCES `habit_definitions`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "rewards_kind_shape" CHECK(("kind" = 'priced' AND "name" IS NOT NULL AND "price" IS NOT NULL) OR ("kind" = 'continuous' AND "name" IS NULL AND "price" IS NULL))
);
--> statement-breakpoint
INSERT INTO `__new_rewards`("id", "user_id", "habit_definition_id", "kind", "name", "price", "tariff", "status", "start_date", "final_pot", "closed_on", "habit_name", "created_at") SELECT "id", "user_id", "habit_definition_id", 'priced', "name", "price", "tariff", "status", "start_date", "final_pot", "closed_on", "habit_name", "created_at" FROM `rewards`;--> statement-breakpoint
DROP TABLE `rewards`;--> statement-breakpoint
ALTER TABLE `__new_rewards` RENAME TO `rewards`;--> statement-breakpoint
DELETE FROM `reward_transfers`;--> statement-breakpoint
DELETE FROM `reward_tariff_history`;--> statement-breakpoint
INSERT INTO `reward_transfers` SELECT * FROM `__bak_reward_transfers`;--> statement-breakpoint
INSERT INTO `reward_tariff_history` SELECT * FROM `__bak_reward_tariff_history`;--> statement-breakpoint
DROP TABLE `__bak_reward_transfers`;--> statement-breakpoint
DROP TABLE `__bak_reward_tariff_history`;
