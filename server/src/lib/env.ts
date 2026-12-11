import * as dotenv from "dotenv";
import dns from "node:dns";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const serverRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const envPath = resolve(serverRoot, ".env");
const privateEnvPath = resolve(serverRoot, ".env.private");

dotenv.config(existsSync(envPath) ? { path: envPath } : undefined);
if (existsSync(privateEnvPath)) dotenv.config({ path: privateEnvPath });

// Prefer IPv4 first on Windows/dual-stack networks and fall back to public DNS if OS getaddrinfo drops a record
dns.setDefaultResultOrder?.("ipv4first");

const rawLookup = dns.lookup.bind(dns);
const fallbackResolver = new dns.Resolver();
fallbackResolver.setServers(["8.8.8.8", "1.1.1.1"]);

(dns as any).lookup = function resilientLookup(
  hostname: string,
  options: any,
  callback?: any,
) {
  let opts = options;
  let cb = callback;
  if (typeof opts === "function") {
    cb = opts;
    opts = undefined;
  }

  return rawLookup(hostname, opts, (err: NodeJS.ErrnoException | null, address: any, family: number) => {
    if (!err || (err.code !== "ENOTFOUND" && err.code !== "EAI_AGAIN")) {
      return cb(err, address, family);
    }

    fallbackResolver.resolve4(hostname, (rErr, addresses) => {
      if (rErr || !addresses?.length) {
        return cb(err, address, family);
      }
      if (opts && typeof opts === "object" && opts.all) {
        return cb(
          null,
          addresses.map((ip) => ({ address: ip, family: 4 })),
        );
      }
      return cb(null, addresses[0], 4);
    });
  });
};
