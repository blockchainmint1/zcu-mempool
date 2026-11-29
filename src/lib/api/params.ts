export function intParam(value: string | null, fallback: number, min: number, max: number): number {
  if (value == null || value.trim() === "") return fallback;
  const number = Number(value);
  if (!Number.isSafeInteger(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

export function validBlockId(id: string): boolean {
  return (
    id === "latest" ||
    /^0x[0-9a-fA-F]{64}$/.test(id) ||
    (/^\d{1,16}$/.test(id) && Number.isSafeInteger(Number(id)))
  );
}

export function blockPage(before: number | undefined, tip: number) {
  const start = before == null ? tip : Math.min(before, tip);
  return { start, cacheSeconds: start < tip ? 300 : 5 };
}
