-- CreateEnum
CREATE TYPE "ticket_status" AS ENUM ('pending', 'confirmed', 'declined', 'cancelled', 'refunded');

-- CreateEnum
CREATE TYPE "sales_channel" AS ENUM ('storefront', 'partner');

-- CreateEnum
CREATE TYPE "payment_outcome" AS ENUM ('approved', 'declined');

-- CreateTable
CREATE TABLE "tickets" (
    "id" VARCHAR(24) NOT NULL,
    "code" CHAR(8) NOT NULL,
    "event_id" VARCHAR(24) NOT NULL,
    "status" "ticket_status" NOT NULL DEFAULT 'pending',
    "price_cents" INTEGER NOT NULL,
    "channel" "sales_channel" NOT NULL,
    "buyer_user_id" TEXT,
    "buyer_email" VARCHAR(254) NOT NULL,
    "checked_in_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tickets_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "tickets_price_cents_check" CHECK ("price_cents" > 0),
    CONSTRAINT "tickets_code_check" CHECK ("code" ~ '^[A-Z0-9]{8}$'),
    CONSTRAINT "tickets_buyer_check" CHECK ("channel" = 'partner' OR "buyer_user_id" IS NOT NULL)
);

-- CreateTable
CREATE TABLE "payment_attempts" (
    "id" TEXT NOT NULL,
    "ticket_id" VARCHAR(24) NOT NULL,
    "card_last4" CHAR(4) NOT NULL,
    "outcome" "payment_outcome" NOT NULL,
    "respond_at" TIMESTAMPTZ(6) NOT NULL,
    "processed_at" TIMESTAMPTZ(6),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "last_error" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_attempts_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "payment_attempts_card_last4_check" CHECK ("card_last4" ~ '^[0-9]{4}$')
);

-- CreateIndex
CREATE UNIQUE INDEX "tickets_code_key" ON "tickets"("code");

-- CreateIndex
CREATE INDEX "tickets_event_id_status_idx" ON "tickets"("event_id", "status");

-- CreateIndex
CREATE INDEX "tickets_buyer_user_id_idx" ON "tickets"("buyer_user_id");

-- CreateIndex
CREATE UNIQUE INDEX "payment_attempts_ticket_id_key" ON "payment_attempts"("ticket_id");

-- CreateIndex
CREATE INDEX "payment_attempts_due_idx" ON "payment_attempts"("respond_at") WHERE "processed_at" IS NULL;

-- AddForeignKey
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_buyer_user_id_fkey" FOREIGN KEY ("buyer_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_attempts" ADD CONSTRAINT "payment_attempts_ticket_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "tickets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
