import { spawn } from "node:child_process";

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

function shutdown() {
  for (const p of procs) {
    if (!p.killed) p.kill();
  }
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
