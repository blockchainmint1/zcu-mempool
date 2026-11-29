export function holderCache<T>(maximum = 8) {
  const entries = new Map<string, { revision: string; promise: Promise<T> }>();
  return async (token: string, revision: string, load: () => Promise<T>): Promise<T> => {
    const hit = entries.get(token);
    if (hit?.revision === revision) return hit.promise;
    entries.delete(token);
    while (entries.size >= maximum) {
      const oldest = entries.keys().next().value;
      if (oldest == null) break;
      entries.delete(oldest);
    }
    const promise = load();
    entries.set(token, { revision, promise });
    try {
      return await promise;
    } catch (error) {
      if (entries.get(token)?.promise === promise) entries.delete(token);
      throw error;
    }
  };
}
