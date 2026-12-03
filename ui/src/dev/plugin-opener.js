// Ersatz für @tauri-apps/plugin-opener im Browsermodus: nur protokollieren.

export async function openPath(path) {
  console.info("openPath", path);
}

export async function revealItemInDir(path) {
  console.info("revealItemInDir", path);
}
