import { createReadStream } from "node:fs";

/** Enforce the bound while reading, before allocating the entire export. */
export async function readGenesisFile(filename: string): Promise<Buffer> {
  const stream = createReadStream(filename);
  const chunks: Buffer[] = [];
  let bytes = 0;
  try {
    for await (const chunk of stream) {
      const part = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      bytes += part.byteLength;
      if (bytes > 16 * 1024 * 1024) throw new Error("Genesis export size limit exceeded");
      chunks.push(part);
    }
    return Buffer.concat(chunks);
  } finally {
    stream.destroy();
  }
}
