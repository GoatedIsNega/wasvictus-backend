import { join } from "node:path";

const configured = Number(Bun.env.WEB_WORKERS ?? "1");
const workers = Number.isFinite(configured) && configured > 0 ? Math.floor(configured) : 1;
const rootDir = join(import.meta.dir, "..");

if (workers <= 1) {
  await import("./index");
} else {
  const children = new Set<ReturnType<typeof Bun.spawn>>();
  let shuttingDown = false;

  const spawnWorker = () => {
    const child = Bun.spawn([process.execPath, "src/index.ts"], {
      cwd: rootDir,
      env: process.env,
      stdout: "inherit",
      stderr: "inherit",
      stdin: "inherit",
    });
    children.add(child);
    void child.exited.then((code) => {
      children.delete(child);
      if (!shuttingDown) {
        console.error(`worker exited with code ${code}; respawning`);
        spawnWorker();
      }
    });
    return child;
  };

  for (let index = 0; index < workers; index += 1) {
    spawnWorker();
  }

  const shutdown = () => {
    shuttingDown = true;
    for (const child of children) {
      try {
        child.kill("SIGTERM");
      } catch {
        void 0;
      }
    }
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}