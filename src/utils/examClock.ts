/** Estimate server wall time from the last verified response and elapsed monotonic time. */
export function createExamClock(monotonicNow = () => performance.now(), wallNow = () => Date.now()) {
  let anchor: { server: number; monotonic: number } | null = null;
  return {
    now() {
      if (!anchor) return wallNow();
      return anchor.server + Math.max(0, monotonicNow() - anchor.monotonic);
    },
    sync(serverNow: unknown) {
      if (typeof serverNow !== 'number' || !Number.isFinite(serverNow) || serverNow < 0) return false;
      anchor = { server: serverNow, monotonic: monotonicNow() };
      return true;
    },
  };
}
