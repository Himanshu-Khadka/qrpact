-- Preserve all existing owners, receipts, printed URLs and plans.
-- A verified first sign-in binds an unclaimed email to one immutable Clerk user.
ALTER TABLE accounts ADD COLUMN clerk_id TEXT;
CREATE UNIQUE INDEX accounts_clerk_id ON accounts(clerk_id);
