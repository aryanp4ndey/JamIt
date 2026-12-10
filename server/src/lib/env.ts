import * as dotenv from "dotenv";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const serverRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const envPath = resolve(serverRoot, ".env");
const privateEnvPath = resolve(serverRoot, ".env.private");

dotenv.config(existsSync(envPath) ? { path: envPath } : undefined);
if (existsSync(privateEnvPath)) dotenv.config({ path: privateEnvPath });
