/** Read a request body as text, stopping as soon as it exceeds `maximum` bytes. */
export async function boundedText(request: Request, maximum: number): Promise<string> {
  const reader = request.body?.getReader();
  if (!reader) return "";
  return new TextDecoder().decode(await readBounded(reader, maximum));
}

async function readBounded(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  maximum: number,
): Promise<Uint8Array> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maximum) {
        await reader.cancel();
        throw new RangeError("Body too large");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

export async function boundedJson(
  request: Request,
  maximum = 1_000_000,
): Promise<Record<string, unknown>> {
  const reader = request.body?.getReader();
  if (!reader) throw new SyntaxError("Missing body");
  const bytes = await readBounded(reader, maximum);
  const body: unknown = JSON.parse(new TextDecoder().decode(bytes));
  if (!body || typeof body !== "object" || Array.isArray(body))
    throw new SyntaxError("Expected a JSON object");
  return body as Record<string, unknown>;
}
