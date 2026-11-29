import type net from "node:net";

export const MAX_LINE_BYTES = 2 * 1024 * 1024;
export const MAX_INPUT_BYTES = 4 * 1024 * 1024;
export const INPUT_HIGH_WATER = 8;
const INPUT_LOW_WATER = 4;

/** Serial dispatch with bounded wire bytes; ninth lines wait, rather than disconnect. */
export function attachLinePipeline(socket: net.Socket, handle: (line: string) => Promise<void>) {
  let remainder = Buffer.alloc(0);
  const queue: Buffer[] = [];
  let retained = 0;
  let active = false;
  let closed = false;
  let outputBlocked = false;
  let inputBlocked = false;
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const pauseState = () => {
    if (closed || socket.destroyed) return;
    if (inputBlocked || outputBlocked) socket.pause();
    else socket.resume();
  };
  const close = () => {
    closed = true;
    remainder = Buffer.alloc(0);
    queue.length = 0;
    retained = 0;
  };
  const fatal = () => {
    close();
    socket.destroy();
  };
  const fill = () => {
    while (!closed && queue.length + Number(active) < INPUT_HIGH_WATER) {
      const end = remainder.indexOf(10);
      if (end < 0) {
        if (remainder.length > MAX_LINE_BYTES) fatal();
        break;
      }
      if (end > MAX_LINE_BYTES) {
        fatal();
        break;
      }
      // Copies prevent small slices from retaining oversized backing buffers.
      queue.push(Buffer.from(remainder.subarray(0, end)));
      remainder = Buffer.from(remainder.subarray(end + 1));
      retained--; // newline no longer retained
    }
    const depth = queue.length + Number(active);
    if (depth >= INPUT_HIGH_WATER) inputBlocked = true;
    else if (depth <= INPUT_LOW_WATER && remainder.indexOf(10) < 0) inputBlocked = false;
    pauseState();
  };
  const pump = async () => {
    if (closed || active || outputBlocked) return;
    fill();
    const line = queue.shift();
    if (!line || closed) return;
    active = true;
    try {
      await handle(decoder.decode(line));
    } catch {
      fatal();
    } finally {
      active = false;
      if (!closed) {
        retained -= line.length;
        fill();
        void pump();
      }
    }
  };
  socket.on("data", (chunk: Buffer) => {
    if (closed) return;
    if (retained + chunk.length > MAX_INPUT_BYTES) {
      fatal();
      return;
    }
    retained += chunk.length;
    remainder = Buffer.concat([remainder, chunk]);
    fill();
    void pump();
  });
  socket.on("close", close);
  socket.on("error", fatal);
  return {
    setOutputBlocked(blocked: boolean) {
      outputBlocked = blocked;
      pauseState();
      if (!blocked) void pump();
    },
    close,
  };
}
