import { expect, test } from "bun:test";
import { mkdtemp, writeFile, truncate, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readGenesisFile } from "./balance-genesis-file";

test("genesis loading rejects oversized files while reading and preserves exact accepted bytes", async () => {
  const dir = await mkdtemp(join(tmpdir(), "balance-genesis-"));
  const file = join(dir, "genesis.json");
  try {
    await writeFile(file, '{"alloc":{}}');
    expect((await readGenesisFile(file)).toString()).toBe('{"alloc":{}}');
    await truncate(file, 16 * 1024 * 1024 + 1);
    await expect(readGenesisFile(file)).rejects.toThrow("size limit");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
