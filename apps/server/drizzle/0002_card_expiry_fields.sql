ALTER TABLE "cards" ADD COLUMN "expires_on" date;--> statement-breakpoint
ALTER TABLE "cards" ADD COLUMN "fields" jsonb DEFAULT '[]'::jsonb NOT NULL;