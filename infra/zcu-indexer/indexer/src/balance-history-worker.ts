// Opt-in Node worker: a separate archive node executes the chain; this worker records exact closing balances.
import { readGenesisFile } from "./balance-genesis-file.js";
import { createHash } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import pg from "pg";
import { withReplaySessions, isConnectionFailure } from "./balance-replay-session.js";
import {
  replayDeadline,
  replayNetworkMs,
  replayPauseReason,
  replayStalls,
} from "./balance-replay-deadline.js";
import { initializeReplaySchema, ReplaySetupError } from "./balance-replay-setup.js";
import { archiveClient } from "./balance-history-rpc.js";
import {
  assertExtension,
  genesisAlloc,
  touchedAccounts,
  wei,
  CHAIN_ID,
  GENESIS_HASH,
  type ReplayBlock,
} from "./balance-history-core.js";
import { saveHistoryBlock } from "./balance-history-store.js";

const shutdown = new AbortController();
for (const sig of ["SIGTERM", "SIGINT"] as const) process.on(sig, () => shutdown.abort());

async function main(): Promise<void> {
  const url = process.env["BALANCE_ARCHIVE_RPC_URL"];
  const filename = process.env["BALANCE_GENESIS_FILE"];
  const expected = process.env["BALANCE_GENESIS_SHA256"];
  const networkMs = replayNetworkMs(process.env["BALANCE_REPLAY_NETWORK_MS"]);
  if (!url || !filename || !expected || !/^[0-9a-f]{64}$/.test(expected))
    throw new Error("Archive endpoint and independently verified genesis file/digest are required");
  const file = await readGenesisFile(filename);
  if (
    file.byteLength > 16 * 1024 * 1024 ||
    createHash("sha256").update(file).digest("hex") !== expected
  )
    throw new Error("Genesis export digest mismatch or size limit");
  const alloc = genesisAlloc(JSON.parse(file.toString("utf8")));
  const archive = archiveClient(url, process.env["BALANCE_ARCHIVE_RPC_TOKEN"]);
  const signal = () => AbortSignal.any([shutdown.signal, AbortSignal.timeout(networkMs)]);
  if (Number(BigInt(await archive.call<string>("eth_chainId", [], signal()))) !== CHAIN_ID)
    throw new Error("Archive node is on the wrong chain");
  const genesis = await archive.call<ReplayBlock>("eth_getBlockByNumber", ["0x0", true], signal());
  if (genesis.hash !== GENESIS_HASH) throw new Error("Archive genesis hash mismatch");
  const genesisBalances = await archive.balances([...alloc.keys()], genesis.hash, signal());
  [...alloc.entries()].forEach(([address, balance], i) => {
    if (wei(genesisBalances[i]) !== balance)
      throw new Error(`Genesis allocation mismatch for ${address}`);
  });
  // Dedicated pool: connection/query waits are bounded without changing public-read settings.
  const pool = new pg.Pool({
    connectionString: process.env["DATABASE_URL"],
    max: 2,
    connectionTimeoutMillis: 5000,
    query_timeout: 5000,
  });
  pool.on("error", () => console.warn("[balance-history] idle database session lost"));
  const stalls = replayStalls();
  try {
    await withReplaySessions(
      pool,
      shutdown.signal,
      async (client, sessionSignal) => {
        await initializeReplaySchema(client);
        console.log(
          "[balance-history] locked database session; verified archive/genesis; replay enabled",
        );
        while (!sessionSignal.aborted) {
          let replayHeight = -1;
          let deadline: ReturnType<typeof replayDeadline> | undefined;
          try {
            const state = await client.query<{
              number: number;
              hash: string;
              genesis_digest: string;
            }>(
              "SELECT number,hash,genesis_digest FROM balance_history_blocks ORDER BY number DESC LIMIT 1",
            );
            const tip = state.rows[0];
            if (tip && tip.genesis_digest !== expected)
              throw new Error("Stored history uses a different genesis export");
            const next = tip ? Number(tip.number) + 1 : 0;
            replayHeight = next;
            const canonical = await client.query<{ hash: string }>(
              "SELECT hash FROM blocks WHERE number=$1",
              [next],
            );
            const hash = canonical.rows[0]?.hash;
            if (!hash) {
              await delay(5000, undefined, { signal: sessionSignal });
              continue;
            }
            deadline = replayDeadline(sessionSignal, networkMs);
            const block = await archive.call<ReplayBlock>(
              "eth_getBlockByHash",
              [hash, true],
              deadline.signal,
            );
            assertExtension(block, next, tip?.hash ?? null);
            let addresses: string[];
            if (next === 0) addresses = [...alloc.keys()];
            else {
              deadline.setPhase("TRACE");
              const traces = block.transactions.length
                ? await archive.call<unknown>(
                    "debug_traceBlockByHash",
                    [
                      hash,
                      {
                        tracer: "callTracer",
                        timeout: "15s",
                        reexec: 0,
                        tracerConfig: { onlyTopCall: false },
                      },
                    ],
                    deadline.signal,
                  )
                : [];
              addresses = touchedAccounts(block, traces);
            }
            deadline.setPhase("BALANCES");
            const values = await archive.balances(addresses, hash, deadline.signal);
            const closing = new Map(addresses.map((address, i) => [address, wei(values[i])]));
            // A hash-pinned balance is canonical at read time. Recheck the block before commit;
            // the indexer's composite FK remains the authority during DB changes.
            deadline.setPhase("CANONICAL_RECHECK");
            const check = await archive.call<ReplayBlock>(
              "eth_getBlockByNumber",
              [block.number, false],
              deadline.signal,
            );
            if (check.hash !== hash) throw new Error("Archive fork changed; replay paused");
            // Abort is a hard gate, including a loss/deadline after the last HTTP response.
            deadline.finish(); // Enforces elapsed time even if its timer callback was delayed.
            sessionSignal.throwIfAborted();
            await saveHistoryBlock(client, block, expected, closing);
            stalls.progress();
            if (next % 100 === 0)
              console.log(
                `[balance-history] checkpoint ${next}; ${addresses.length} accounts; network_ms=${deadline.diagnostics().elapsedMs}`,
              );
            await delay(250, undefined, { signal: sessionSignal });
          } catch (error) {
            if (sessionSignal.aborted) return;
            if (isConnectionFailure(error)) throw error;
            // No remote URLs, credentials, payloads or host details in logs.
            const diagnostics = deadline?.diagnostics();
            const reason = replayPauseReason(error, diagnostics?.timedOut ?? false);
            const repeated = stalls.pause(replayHeight);
            console.warn(
              `[balance-history] paused at block ${replayHeight}; reason=${reason}; phase=${diagnostics?.phase ?? "DATABASE"}; elapsed_ms=${diagnostics?.elapsedMs ?? 0}; phase_ms=${JSON.stringify(diagnostics?.phaseMs ?? {})}; budget_ms=${networkMs}; attempts=${repeated.attempts}; stalled=${repeated.stalled}; persisted checkpoint will be reread before retry`,
            );
            deadline?.close();
            try {
              await delay(5000, undefined, { signal: sessionSignal });
            } catch {
              if (!sessionSignal.aborted) throw new Error("Replay retry interrupted");
            }
          } finally {
            deadline?.close();
          }
        }
      },
      (reason) =>
        console.warn(`[balance-history] reason=${reason}; reconnect requires singleton lock`),
    );
  } finally {
    await pool.end();
  }
}
main().catch((error: unknown) => {
  console.error(
    error instanceof ReplaySetupError
      ? `[balance-history] reason=${error.reason}; setup stopped; operator review required before restart`
      : "[balance-history] startup failed; verify private archive and genesis prerequisites",
  );
  process.exitCode = 1;
});
