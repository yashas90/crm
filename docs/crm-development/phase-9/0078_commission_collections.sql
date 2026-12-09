-- Phase 9 proposal. Not journaled. Not applied.
-- Stores collection installments against an existing transaction closure.
-- A repeated idempotency key inserts nothing.

CREATE TABLE commission_collections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES organizations (id),
  tcf_id uuid NOT NULL REFERENCES transaction_closures (id),
  amount_rs numeric(14, 2) NOT NULL,
  collected_on date NOT NULL,
  idempotency_key text NOT NULL,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT commission_collections_amount_check CHECK (amount_rs > 0),
  CONSTRAINT commission_collections_key_check CHECK (
    length(btrim(idempotency_key)) > 0
  )
);

CREATE UNIQUE INDEX commission_collections_org_key_uidx
  ON commission_collections (org_id, idempotency_key);

CREATE INDEX commission_collections_tcf_idx
  ON commission_collections (tcf_id, collected_on);
