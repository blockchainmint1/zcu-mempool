/** A capacity gate, not a per-user rate limiter. Never retain a request queue. */
export function compileAdmission() {
  let active = false;
  return {
    acquire() {
      if (active) return false;
      active = true;
      return true;
    },
    release() {
      active = false;
    },
  };
}
