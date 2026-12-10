import { spawn, execSync } from "node:child_process";

const procs = [
  spawn("npm", ["run", "dev:single"], {
    cwd: "server",
    stdio: "inherit",
    shell: true,
  }),
  spawn("npm", ["run", "dev"], {
    cwd: "client",
    stdio: "inherit",
    shell: true,
  }),
];

let shuttingDown = false;
function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;

  for (const p of procs) {
    if (!p.pid || p.killed) continue;
    try {
      if (process.platform === "win32") {
        execSync(`taskkill /PID ${p.pid} /T /F`, { stdio: "ignore" });
      } else {
        p.kill("SIGTERM");
      }
    } catch {}
  }
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
process.on("exit", shutdown);
