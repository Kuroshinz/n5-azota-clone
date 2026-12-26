/** Estimate a non-decreasing lower bound on server time from verified samples.
 * The response timestamp may be older than our existing estimate because of
 * network delay; accepting it unconditionally would give the UI extra time. */
export function createExamClock(monotonicNow = () => performance.now(), wallNow = () => Date.now()) {
  let anchor: { server: number; monotonic: number } | null = null;
  return {
    now() {
      if (!anchor) return wallNow();
      return anchor.server + Math.max(0, monotonicNow() - anchor.monotonic);
    },
    sync(serverNow: unknown) {
      if (typeof serverNow !== 'number' || !Number.isFinite(serverNow) || serverNow < 0) return false;
      const received=monotonicNow();
      const prior=anchor ? anchor.server+Math.max(0,received-anchor.monotonic) : serverNow;
      anchor = { server: Math.max(prior,serverNow), monotonic: received };
      return true;
    },
  };
}
