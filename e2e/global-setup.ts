import { spawnSync } from "node:child_process";
import path from "node:path";

/** Every run starts from an empty practice site. */
export default function globalSetup(): void {
  const result = spawnSync(process.execPath, [path.join(__dirname, "reset-db.mjs")], { stdio: ["ignore", "ignore", "pipe"] });
  if (result.status !== 0) throw new Error(`Could not reset the test database:\n${result.stderr}`);
}
