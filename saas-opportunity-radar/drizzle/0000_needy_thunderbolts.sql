CREATE TABLE "app_settings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"value" jsonb NOT NULL,
	"description" text,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "app_settings_key_unique" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE "auth_settings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"password_hash" text,
	"session_secret" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "execution_plans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"opportunity_id" uuid,
	"custom_idea" text,
	"target_customer" text,
	"problem" text,
	"plan" jsonb NOT NULL,
	"verdict" text NOT NULL,
	"next_action" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "incumbents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"category" text NOT NULL,
	"pricing_url" text,
	"homepage_url" text,
	"github_repo" text,
	"description" text,
	"tier" integer DEFAULT 1,
	"is_active" boolean DEFAULT true,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "incumbents_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "opportunities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"title" text NOT NULL,
	"problem_summary" text NOT NULL,
	"target_customer" text NOT NULL,
	"friction_type" text NOT NULL,
	"incumbent_ids" uuid[] NOT NULL,
	"labels" text[] DEFAULT '{}',
	"status" text DEFAULT 'new',
	"v1_score" real,
	"latest_v2_score" real,
	"signal_count" integer DEFAULT 0,
	"first_seen_at" timestamp DEFAULT now() NOT NULL,
	"last_updated_at" timestamp DEFAULT now() NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "opportunities_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "opportunity_scores" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"opportunity_id" uuid NOT NULL,
	"v1_score" real,
	"v2_score" real,
	"score_breakdown" jsonb,
	"signal_count_at_time" integer,
	"computed_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "opportunity_signals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"opportunity_id" uuid NOT NULL,
	"signal_id" uuid NOT NULL,
	"relevance_score" real,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pricing_snapshots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"incumbent_id" uuid NOT NULL,
	"snapshot" jsonb NOT NULL,
	"fetched_at" timestamp DEFAULT now() NOT NULL,
	"has_changes" boolean DEFAULT false,
	"change_summary" text
);
--> statement-breakpoint
CREATE TABLE "run_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agent" text NOT NULL,
	"status" text NOT NULL,
	"started_at" timestamp DEFAULT now() NOT NULL,
	"completed_at" timestamp,
	"signals_fetched" integer DEFAULT 0,
	"signals_new" integer DEFAULT 0,
	"opportunities_new" integer DEFAULT 0,
	"opportunities_updated" integer DEFAULT 0,
	"error" text,
	"metadata" jsonb
);
--> statement-breakpoint
CREATE TABLE "signals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source" text NOT NULL,
	"source_id" text NOT NULL,
	"url" text NOT NULL,
	"title" text,
	"content" text,
	"author" text,
	"metadata" jsonb,
	"fetched_at" timestamp DEFAULT now() NOT NULL,
	"content_hash" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "execution_plans" ADD CONSTRAINT "execution_plans_opportunity_id_opportunities_id_fk" FOREIGN KEY ("opportunity_id") REFERENCES "public"."opportunities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opportunity_scores" ADD CONSTRAINT "opportunity_scores_opportunity_id_opportunities_id_fk" FOREIGN KEY ("opportunity_id") REFERENCES "public"."opportunities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opportunity_signals" ADD CONSTRAINT "opportunity_signals_opportunity_id_opportunities_id_fk" FOREIGN KEY ("opportunity_id") REFERENCES "public"."opportunities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opportunity_signals" ADD CONSTRAINT "opportunity_signals_signal_id_signals_id_fk" FOREIGN KEY ("signal_id") REFERENCES "public"."signals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pricing_snapshots" ADD CONSTRAINT "pricing_snapshots_incumbent_id_incumbents_id_fk" FOREIGN KEY ("incumbent_id") REFERENCES "public"."incumbents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "execution_plans_opportunity_idx" ON "execution_plans" USING btree ("opportunity_id");--> statement-breakpoint
CREATE INDEX "opportunities_status_idx" ON "opportunities" USING btree ("status");--> statement-breakpoint
CREATE INDEX "opportunities_v2_score_idx" ON "opportunities" USING btree ("latest_v2_score");--> statement-breakpoint
CREATE INDEX "opportunities_friction_type_idx" ON "opportunities" USING btree ("friction_type");--> statement-breakpoint
CREATE INDEX "opportunity_scores_opportunity_idx" ON "opportunity_scores" USING btree ("opportunity_id");--> statement-breakpoint
CREATE INDEX "opportunity_scores_computed_at_idx" ON "opportunity_scores" USING btree ("computed_at");--> statement-breakpoint
CREATE INDEX "opportunity_signals_opportunity_idx" ON "opportunity_signals" USING btree ("opportunity_id");--> statement-breakpoint
CREATE INDEX "opportunity_signals_signal_idx" ON "opportunity_signals" USING btree ("signal_id");--> statement-breakpoint
CREATE UNIQUE INDEX "opportunity_signals_unique_idx" ON "opportunity_signals" USING btree ("opportunity_id","signal_id");--> statement-breakpoint
CREATE INDEX "pricing_snapshots_incumbent_idx" ON "pricing_snapshots" USING btree ("incumbent_id");--> statement-breakpoint
CREATE INDEX "pricing_snapshots_fetched_at_idx" ON "pricing_snapshots" USING btree ("fetched_at");--> statement-breakpoint
CREATE INDEX "run_logs_agent_idx" ON "run_logs" USING btree ("agent");--> statement-breakpoint
CREATE INDEX "run_logs_started_at_idx" ON "run_logs" USING btree ("started_at");--> statement-breakpoint
CREATE UNIQUE INDEX "signals_source_source_id_idx" ON "signals" USING btree ("source","source_id");--> statement-breakpoint
CREATE INDEX "signals_content_hash_idx" ON "signals" USING btree ("content_hash");--> statement-breakpoint
CREATE INDEX "signals_fetched_at_idx" ON "signals" USING btree ("fetched_at");