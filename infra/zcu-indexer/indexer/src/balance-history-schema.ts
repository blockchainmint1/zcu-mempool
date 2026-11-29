/** Applied only by the opt-in history worker, never on a browser request. */
export const BALANCE_HISTORY_SCHEMA = `
CREATE UNIQUE INDEX IF NOT EXISTS blocks_number_hash_idx ON blocks(number, hash);
CREATE TABLE IF NOT EXISTS balance_history_blocks (
  number BIGINT PRIMARY KEY,
  hash TEXT NOT NULL,
  parent_hash TEXT NOT NULL,
  timestamp BIGINT NOT NULL,
  genesis_digest TEXT NOT NULL,
  FOREIGN KEY (number, hash) REFERENCES blocks(number, hash) ON DELETE CASCADE,
  UNIQUE(number, hash)
);
CREATE INDEX IF NOT EXISTS balance_history_time_idx ON balance_history_blocks(timestamp DESC);
CREATE TABLE IF NOT EXISTS balance_history_values (
  address TEXT NOT NULL CHECK (address ~ '^0x[0-9a-f]{40}$'),
  block_number BIGINT NOT NULL,
  block_hash TEXT NOT NULL,
  balance_wei NUMERIC(78,0) NOT NULL CHECK (balance_wei >= 0),
  PRIMARY KEY(address, block_number),
  FOREIGN KEY(block_number, block_hash) REFERENCES balance_history_blocks(number, hash) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS balance_history_values_block_idx ON balance_history_values(block_number);
`;
