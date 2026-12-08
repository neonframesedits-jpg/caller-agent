// Is the database somewhere that survives a redeploy? On Railway that means inside an attached Volume.
import { resolve, sep } from "node:path";
import { config } from "./config.js";

export interface StorageStatus {
  path: string;
  persistent: boolean;
  problem: string | null;
}

export function storageStatus(
  dbPath = config.databasePath,
  railway: { detected: boolean; volumeMountPath: string } = config.railway,
): StorageStatus {
  const path = resolve(dbPath);
  if (!railway.detected) return { path, persistent: true, problem: null };
  if (!railway.volumeMountPath) {
    return {
      path,
      persistent: false,
      problem: "No Railway Volume is attached, so all data is wiped every time the site updates. Attach a Volume (mount path /data) to this service.",
    };
  }
  const volume = resolve(railway.volumeMountPath);
  if (path !== volume && !path.startsWith(volume + sep)) {
    return {
      path,
      persistent: false,
      problem: `The database is saved at ${path}, outside the Volume at ${volume}, so it's wiped on every update. Delete the DATABASE_PATH variable (or set it to ${volume}/pickam.db).`,
    };
  }
  return { path, persistent: true, problem: null };
}
