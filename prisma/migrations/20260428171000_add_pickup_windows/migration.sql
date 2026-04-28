-- Add pickup-window fields for pre-orders. Columns are nullable so existing
-- workshop data can migrate; application validation requires them for new MVP orders.
ALTER TABLE "Order" ADD COLUMN "pickupWindowStart" DATETIME;
ALTER TABLE "Order" ADD COLUMN "pickupWindowEnd" DATETIME;
ALTER TABLE "Order" ADD COLUMN "pickupWindowLabel" TEXT;

CREATE INDEX "Order_pickupWindowStart_idx" ON "Order"("pickupWindowStart");
