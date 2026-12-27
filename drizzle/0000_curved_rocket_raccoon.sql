CREATE TABLE `accounts` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`plan` text DEFAULT '' NOT NULL,
	`extra` integer DEFAULT 0 NOT NULL,
	`requested` text DEFAULT '' NOT NULL,
	`slots` integer DEFAULT 0 NOT NULL,
	`state` text DEFAULT 'New' NOT NULL,
	`roster` text DEFAULT '[]' NOT NULL,
	`created` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `assets` (
	`id` text PRIMARY KEY NOT NULL,
	`rid` text NOT NULL,
	`name` text NOT NULL,
	`type` text NOT NULL,
	`bytes` integer NOT NULL,
	`created` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `messages` (
	`id` text PRIMARY KEY NOT NULL,
	`tid` text NOT NULL,
	`body` text NOT NULL,
	`admin` integer NOT NULL,
	`created` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `releases` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`title` text NOT NULL,
	`artist` text NOT NULL,
	`label` text NOT NULL,
	`date` text NOT NULL,
	`kind` text NOT NULL,
	`notes` text NOT NULL,
	`status` text NOT NULL,
	`feedback` text DEFAULT '' NOT NULL,
	`updated` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `tickets` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`subject` text NOT NULL,
	`category` text NOT NULL,
	`status` text NOT NULL,
	`updated` integer NOT NULL
);
