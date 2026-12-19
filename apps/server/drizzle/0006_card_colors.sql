ALTER TABLE "cards" ADD COLUMN "logo_colors" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "cards" ADD COLUMN "text_color" text DEFAULT 'auto' NOT NULL;