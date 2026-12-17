-- Courier quotes (server/courier.js, COURIER_QUOTES): the guaranteed amounts a job was taken on, as JSON
-- { on, silver, gold, late, tip, silverMs, goldMs }, in cents and ms from pickup. NULL for a job taken without a quote,
-- which keeps the listed-pay rules. Set once at take; the drop pays from it and never below it.
ALTER TABLE deliveries ADD COLUMN quote TEXT;
