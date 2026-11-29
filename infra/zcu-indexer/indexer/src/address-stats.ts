// Rebuild from canonical rows, never from an accumulated counter. Self-transfers
// share a transaction hash and therefore contribute once.
export const UPSERT_ADDRESS = `INSERT INTO addresses (address, first_seen_block, last_seen_block, tx_count, is_contract)
VALUES ($1,$2,$3,$4,$5)
ON CONFLICT (address) DO UPDATE SET
  first_seen_block = LEAST(addresses.first_seen_block, EXCLUDED.first_seen_block),
  last_seen_block = GREATEST(addresses.last_seen_block, EXCLUDED.last_seen_block),
  tx_count = addresses.tx_count + EXCLUDED.tx_count,
  balance_updated_at = NULL`;

export const REBUILD_ADDRESS_STATS = `
WITH touches AS (
  SELECT from_addr AS address, block_number, hash FROM transactions
  UNION SELECT to_addr, block_number, hash FROM transactions WHERE to_addr IS NOT NULL
  UNION SELECT contract_address, block_number, NULL::text FROM transactions WHERE contract_address IS NOT NULL
  UNION SELECT miner, number, NULL::text FROM blocks
), stats AS (
  SELECT address, min(block_number) AS first_block, max(block_number) AS last_block,
         count(DISTINCT hash) AS tx_count
  FROM touches WHERE ($1::text[] IS NULL OR address = ANY($1)) GROUP BY address
)
INSERT INTO addresses (address, first_seen_block, last_seen_block, tx_count)
SELECT address, first_block, last_block, tx_count FROM stats
ON CONFLICT (address) DO UPDATE SET
  first_seen_block = EXCLUDED.first_seen_block,
  last_seen_block = EXCLUDED.last_seen_block,
  tx_count = EXCLUDED.tx_count, balance_updated_at = NULL`;

export const DELETE_ORPHAN_ADDRESSES = `DELETE FROM addresses a
WHERE ($1::text[] IS NULL OR a.address = ANY($1))
AND NOT EXISTS (SELECT 1 FROM transactions t WHERE t.from_addr = a.address OR t.to_addr = a.address OR t.contract_address = a.address)
AND NOT EXISTS (SELECT 1 FROM blocks b WHERE b.miner = a.address)`;

export const AFFECTED_ADDRESSES = `
SELECT from_addr AS address FROM transactions WHERE block_number > $1
UNION SELECT to_addr FROM transactions WHERE block_number > $1 AND to_addr IS NOT NULL
UNION SELECT contract_address FROM transactions WHERE block_number > $1 AND contract_address IS NOT NULL
UNION SELECT miner FROM blocks WHERE number > $1`;
