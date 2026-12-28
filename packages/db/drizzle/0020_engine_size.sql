SET LOCAL lock_timeout = '4s';
--> statement-breakpoint
ALTER TABLE listing_snapshots ADD COLUMN engine_size_l numeric(4, 1);
