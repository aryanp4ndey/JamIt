CREATE TABLE IF NOT EXISTS "listening_history" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
	"video_id" text NOT NULL,
	"source" text DEFAULT 'youtube' NOT NULL,
	"track_name" text NOT NULL,
	"artist_name" text NOT NULL,
	"image" text DEFAULT '' NOT NULL,
	"duration_ms" integer DEFAULT 0 NOT NULL,
	"listened_ms" integer DEFAULT 0 NOT NULL,
	"context_type" text DEFAULT 'solo' NOT NULL,
	"played_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "lh_user_played_idx" ON "listening_history" USING btree ("user_id","played_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "lh_user_track_idx" ON "listening_history" USING btree ("user_id","video_id");
