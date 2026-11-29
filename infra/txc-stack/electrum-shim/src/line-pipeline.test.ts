import { expect, test } from "bun:test";
import net from "node:net";
import { once } from "node:events";
import {
  attachLinePipeline,
  MAX_LINE_BYTES,
  MAX_INPUT_BYTES,
  INPUT_HIGH_WATER,
} from "./line-pipeline";

async function connection(handle: (line: string) => Promise<void>) {
  let accepted: net.Socket | undefined;
  const server = net.createServer((socket) => {
    accepted = socket;
    attachLinePipeline(socket, handle);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No socket listener");
  const client = net.connect(address.port, "127.0.0.1");
  client.on("error", () => {});
  await once(client, "connect");
  return {
    client,
    server,
    get accepted() {
      return accepted;
    },
    async close() {
      client.destroy();
      accepted?.destroy();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

test("100 pipelined socket requests survive the ninth line and run serially", async () => {
  const values: number[] = [];
  let complete: () => void = () => {};
  const done = new Promise<void>((resolve) => {
    complete = resolve;
  });
  let active = 0,
    maximum = 0;
  const conn = await connection(async (line) => {
    active++;
    maximum = Math.max(maximum, active);
    await new Promise((resolve) => setTimeout(resolve, 1));
    values.push(Number(line));
    active--;
    conn.accepted?.write(`${line}\n`);
    if (values.length === 100) complete();
  });
  let responses = "";
  conn.client.on("data", (chunk) => {
    responses += chunk.toString();
  });
  try {
    conn.client.write(Array.from({ length: 100 }, (_, i) => `${i}\n`).join(""));
    await done;
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(values).toEqual(Array.from({ length: 100 }, (_, i) => i));
    expect(responses.trim().split("\n").map(Number)).toEqual(values);
    expect(maximum).toBe(1);
    expect(conn.client.destroyed).toBe(false);
    expect(INPUT_HIGH_WATER).toBe(8);
  } finally {
    await conn.close();
  }
}, 5000);

test("split UTF-8 is preserved and input byte limits stay fixed", async () => {
  let received: (value: string) => void = () => {};
  const done = new Promise<string>((resolve) => {
    received = resolve;
  });
  const conn = await connection(async (line) => {
    received(line);
  });
  try {
    const bytes = Buffer.from('"wallet €"\n');
    for (const byte of bytes) {
      conn.client.write(Buffer.from([byte]));
      await new Promise((resolve) => setTimeout(resolve, 1));
    }
    expect(await done).toBe('"wallet €"');
    expect(MAX_LINE_BYTES).toBe(2 * 1024 * 1024);
    expect(MAX_INPUT_BYTES).toBe(4 * 1024 * 1024);
  } finally {
    await conn.close();
  }
});

test("oversized unterminated line closes without dispatch", async () => {
  let calls = 0;
  const conn = await connection(async () => {
    calls++;
  });
  try {
    const closed = new Promise<void>((resolve) => conn.client.once("close", () => resolve()));
    conn.client.write(Buffer.alloc(MAX_LINE_BYTES + 1, 65));
    await closed;
    expect(calls).toBe(0);
  } finally {
    await conn.close();
  }
});

test("disconnect discards remaining queued requests", async () => {
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let started: () => void = () => {};
  const begun = new Promise<void>((resolve) => {
    started = resolve;
  });
  let calls = 0;
  const conn = await connection(async () => {
    calls++;
    started();
    await gate;
  });
  try {
    conn.client.write("1\n2\n3\n");
    await begun;
    const closed = conn.accepted ? once(conn.accepted, "close") : Promise.resolve();
    conn.client.destroy();
    await closed;
    release();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(calls).toBe(1);
  } finally {
    release();
    await conn.close();
  }
});
