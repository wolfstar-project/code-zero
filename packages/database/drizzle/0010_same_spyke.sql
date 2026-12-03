CREATE TABLE "webhook_refusal" (
	"key" text PRIMARY KEY NOT NULL,
	"token" text NOT NULL,
	"claimed_at" timestamp with time zone NOT NULL
);
