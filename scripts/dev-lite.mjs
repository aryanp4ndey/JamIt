import { execFileSync, execSync, spawn } from "node:child_process";
import path from "node:path";

const root = process.cwd();
const npmCmd = process.platform === "win32" ? "npm.cmd" : "npm";
const npxCmd = process.platform === "win32" ? "npx.cmd" : "npx";

console.log("[dev:lite] Building backend cleanly once...");
execFileSync(npmCmd, ["--prefix", "server", "run", "build"], {
  cwd: root,
  stdio: "inherit",
  shell: process.platform === "win32",
});

console.log("[dev:lite] Starting low-memory server (512MB cap) + Next.js webpack (1536MB cap)...");

const procs = [
  spawn(process.execPath, ["--max-old-space-size=512", "dist/index.js"], {
    cwd: path.join(root, "server"),
    stdio: "inherit",
    env: {
      ...process.env,
      NODE_ENV: process.env.NODE_ENV || "development",
    },
  }),
  spawn(
    npxCmd,
    ["next", "dev", "--webpack", "--disable-source-maps"],
    {
      cwd: path.join(root, "client"),
      stdio: "inherit",
      shell: process.platform === "win32",
      env: {
        ...process.env,
        JAMIT_LOW_MEM: "1",
        NEXT_TELEMETRY_DISABLED: "1",
        NODE_OPTIONS: "--max-old-space-size=1536",
      },
    },
  ),
];

let shuttingDown = false;
function shutdown(code = 0) {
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
  process.exit(code);
}

for (const p of procs) {
  p.on("exit", (code) => {
    if (!shuttingDown && code && code !== 0) {
      shutdown(code);
    }
  });
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));
process.on("exit", () => shutdown(0));
