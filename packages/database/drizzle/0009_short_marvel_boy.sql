ALTER TABLE "approval_claim" ADD COLUMN "decision" text;--> statement-breakpoint
ALTER TABLE "approval_claim" ADD COLUMN "actor" text;--> statement-breakpoint
ALTER TABLE "approval_claim" ADD COLUMN "comment" text;--> statement-breakpoint
ALTER TABLE "approval_claim" ADD COLUMN "decided_at" timestamp with time zone;