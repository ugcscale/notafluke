import { existsSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { parseEnv } from "node:util";

export const KEY_NAMES = ["SCRAPECREATORS_API_KEY", "OPENROUTER_API_KEY"] as const;
export type KeyName = (typeof KEY_NAMES)[number];

export type KeySource = "env" | "config" | "missing";

export function configPath(home: string = homedir()): string {
  return join(home, ".config", "notafluke", "config.json");
}

/** Reads `.env` from the working directory into `env`, without overriding variables already set. */
export function loadDotEnv(env: NodeJS.ProcessEnv, cwd: string = process.cwd()): void {
  const file = join(cwd, ".env");
  if (!existsSync(file)) return;
  const parsed = parseEnv(readFileSync(file, "utf8"));
  for (const [k, v] of Object.entries(parsed)) {
    if (env[k] === undefined && v !== undefined) env[k] = v;
  }
}

export interface ConfigFile {
  keys?: Partial<Record<KeyName, string>>;
}

export function readConfig(file: string = configPath()): ConfigFile {
  if (!existsSync(file)) return {};
  return JSON.parse(readFileSync(file, "utf8")) as ConfigFile;
}

/** Unix permission bits of the config file, or null on Windows or when it does not exist. */
export function configMode(file: string = configPath()): number | null {
  if (process.platform === "win32" || !existsSync(file)) return null;
  return statSync(file).mode & 0o777;
}

export function keySource(name: KeyName, env: NodeJS.ProcessEnv, config: ConfigFile): KeySource {
  if (env[name]) return "env";
  if (config.keys?.[name]) return "config";
  return "missing";
}
