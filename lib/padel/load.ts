/** Downloads the match's engine and players. */
function download() {
  // The modelled players download alongside the engine; if they fail, the match uses its built-in ones.
  const cast = import("@/lib/padel/cast").then(({ loadCast }) => loadCast()).catch(() => null);
  return Promise.all([import("@/lib/padel/engine"), cast]);
}

let ahead: ReturnType<typeof download> | null = null;

/** Starts the download early, when someone is about to open the match. */
export function preloadMatch() {
  if (ahead) return;
  ahead = download();
  // A failed early download is not final: the match page tries again.
  ahead.catch(() => { ahead = null; });
}

/** The engine and players, from the early download if there was one. Each match gets its own players. */
export function takeMatch() {
  const loading = ahead ?? download();
  ahead = null;
  return loading;
}
