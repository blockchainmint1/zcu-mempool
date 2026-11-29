import { expect, test } from "bun:test";
import net from "node:net";
import { attachLinePipeline, MAX_INPUT_BYTES } from "./line-pipeline";

test("output pressure cannot resume reads while the input queue is still full", async () => {
  const socket = new net.Socket();
  const gates: (() => void)[] = [];
  let calls = 0;
  const pipeline = attachLinePipeline(socket, async () => {
    calls++;
    await new Promise<void>((resolve) => gates.push(resolve));
  });
  try {
    socket.emit("data", Buffer.from(Array.from({ length: 100 }, () => "1\n").join("")));
    expect(calls).toBe(1);
    expect(socket.isPaused()).toBe(true);
    pipeline.setOutputBlocked(true);
    gates.shift()?.();
    await new Promise((resolve) => setTimeout(resolve, 1));
    expect(calls).toBe(1);
    pipeline.setOutputBlocked(false);
    expect(socket.isPaused()).toBe(true);
    expect(calls).toBe(2);
    pipeline.close();
    gates.shift()?.();
    await new Promise((resolve) => setTimeout(resolve, 1));
    expect(calls).toBe(2);
  } finally {
    pipeline.close();
    socket.destroy();
    gates.forEach((release) => release());
  }
});

test("aggregate input above four MiB fails closed before dispatch", () => {
  const socket = new net.Socket();
  let calls = 0;
  attachLinePipeline(socket, async () => {
    calls++;
  });
  socket.emit("data", Buffer.alloc(MAX_INPUT_BYTES + 1, 65));
  expect(socket.destroyed).toBe(true);
  expect(calls).toBe(0);
});

test("malformed UTF-8 is rejected rather than rewriting JSON input", async () => {
  const socket = new net.Socket();
  let calls = 0;
  attachLinePipeline(socket, async () => {
    calls++;
  });
  socket.emit("data", Buffer.from([0xff, 10]));
  await Promise.resolve();
  expect(socket.destroyed).toBe(true);
  expect(calls).toBe(0);
});
