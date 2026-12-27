CREATE TABLE `request_limits` (
	`owner` text PRIMARY KEY NOT NULL,
	`minute` integer NOT NULL,
	`writes` integer NOT NULL,
	`day` integer NOT NULL,
	`bytes` integer NOT NULL
);
