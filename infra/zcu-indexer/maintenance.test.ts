import { expect, test } from "bun:test";
import { mkdtemp, mkdir, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("renewal is checked twice daily and backups run nightly", async () => {
  const dir = await mkdtemp(join(tmpdir(), "zcu-maintenance-"));
  try {
    const bin = join(dir, "bin");
    await mkdir(bin);
    await writeFile(join(bin, "id"), "#!/bin/sh\nprintf '0\\n'\n", { mode: 0o755 });
    const proc = Bun.spawn(
      ["bash", new URL("./install-maintenance.sh", import.meta.url).pathname],
      {
        env: {
          ...process.env,
          PATH: `${bin}:${process.env["PATH"] ?? ""}`,
          CRON_DIR: join(dir, "cron"),
          STACK_DIR: dir,
        },
        stdout: "pipe",
        stderr: "pipe",
      },
    );
    expect(await proc.exited).toBe(0);
    const renewal = (await readFile(join(dir, "cron/zcu-indexer-certbot"), "utf8"))
      .trim()
      .split(/\s+/);
    expect(renewal.slice(0, 5)).toEqual(["17", "3,15", "*", "*", "*"]);
    const backup = (await readFile(join(dir, "cron/zcu-indexer-backup"), "utf8"))
      .trim()
      .split(/\s+/);
    expect(backup.slice(0, 5)).toEqual(["43", "2", "*", "*", "*"]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("nginx reloads only after certificate changes and retains failed-reload markers", async () => {
  const dir = await mkdtemp(join(tmpdir(), "zcu-renew-"));
  try {
    const bin = join(dir, "bin");
    await mkdir(bin);
    const log = join(dir, "calls");
    await writeFile(
      join(bin, "docker"),
      `#!/bin/sh\necho "$*" >> "$CALL_LOG"\nif [ "$FAIL_RELOAD" = 1 ] && [ "$*" = 'compose exec -T nginx nginx -t' ]; then exit 1; fi\n`,
      { mode: 0o755 },
    );
    const run = async (fail = false) => {
      const proc = Bun.spawn(["bash", new URL("./renew.sh", import.meta.url).pathname], {
        env: {
          ...process.env,
          PATH: `${bin}:${process.env["PATH"] ?? ""}`,
          STACK_DIR: dir,
          CALL_LOG: log,
          FAIL_RELOAD: fail ? "1" : "0",
        },
        stdout: "pipe",
        stderr: "pipe",
      });
      return proc.exited;
    };
    expect(await run()).toBe(0);
    expect((await readFile(log, "utf8")).includes("compose exec -T nginx")).toBe(false);
    await writeFile(join(dir, "data/certbot/www/.renewed"), "changed");
    expect(await run(true)).toBe(1);
    expect(await readFile(join(dir, "data/certbot/www/.renewed"), "utf8")).toBe("changed");
    expect(await run()).toBe(0);
    expect((await readFile(log, "utf8")).includes("compose exec -T nginx nginx -s reload")).toBe(
      true,
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
