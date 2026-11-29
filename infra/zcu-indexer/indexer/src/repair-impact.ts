/** Read-only impact query runs before deleting any damaged canonical tail. */
export const REPAIR_IMPACT_SQL = `SELECT count(*)::bigint AS affected_blocks,
  (SELECT count(*)::bigint FROM transactions WHERE block_number >= $1) AS affected_transactions
  FROM blocks WHERE number >= $1`;
