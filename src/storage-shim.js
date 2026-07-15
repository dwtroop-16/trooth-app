/*
 * window.storage shim
 * --------------------
 * The app was originally built for a host that injected a `window.storage`
 * key/value API (async get/set, with a "shared" flag for the public snapshot).
 * A plain static Netlify site has no such object, so without this shim the app
 * would keep all data in memory only and lose everything on refresh.
 *
 * This backs `window.storage` with the browser's localStorage so the admin's
 * data persists on their own device.
 *
 * NOTE: the `shared` flag is used by the app for the public player-view
 * snapshot. localStorage is per-device, so "shared" here still only persists
 * on the same browser — it does NOT sync a board across devices or to other
 * players. True cross-device sharing requires the Supabase backend described
 * in docs/build-guide.md (Phase 2). Until then, the shared player link only
 * works in the same browser that runs the admin view.
 */
(function installStorageShim() {
  if (typeof window === "undefined") return;
  if (window.storage) return; // a real host already provided one

  const prefix = (shared) => (shared ? "wgb_shared::" : "wgb_local::");

  window.storage = {
    async get(key, shared = false) {
      try {
        const value = window.localStorage.getItem(prefix(shared) + key);
        return value == null ? null : { value };
      } catch {
        return null;
      }
    },
    async set(key, value, shared = false) {
      try {
        window.localStorage.setItem(prefix(shared) + key, String(value));
      } catch {
        /* storage full or blocked — ignore, app degrades to in-memory */
      }
    },
  };
})();
