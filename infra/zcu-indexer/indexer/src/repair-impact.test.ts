import { expect, test } from "bun:test";
import { PGlite } from "@electric-sql/pglite";
import { REPAIR_IMPACT_SQL } from "./repair-impact";

test("repair impact counts only the damaged tail without deleting rows", async () => {
  const db = new PGlite();
  try {
    await db.exec(`CREATE TABLE blocks(number bigint); CREATE TABLE transactions(block_number bigint);
      INSERT INTO blocks VALUES(0),(1),(2),(3); INSERT INTO transactions VALUES(0),(2),(2),(3);`);
    const result = await db.query(REPAIR_IMPACT_SQL, [2]);
    expect(result.rows).toEqual([{ affected_blocks: 2, affected_transactions: 3 }]);
    expect((await db.query("SELECT count(*)::int AS remaining FROM blocks")).rows).toEqual([
      { remaining: 4 },
    ]);
  } finally {
    await db.close();
  }
});
