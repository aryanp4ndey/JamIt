ALTER TABLE "room_queue" ADD COLUMN IF NOT EXISTS "source" text DEFAULT 'youtube' NOT NULL;
