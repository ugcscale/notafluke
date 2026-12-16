import { chmodSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { PRIVACY_ROUTING } from "../classify/openrouter.ts";
import { type ConfigFile, configPath, KEY_NAMES, type KeyName, readConfig } from "../config.ts";

/** Writes the config file readable only by its owner (0600; on Windows the file stays in the user profile). */
export function writeConfig(
  keys: Partial<Record<KeyName, string>>,
  file: string = configPath(),
): ConfigFile {
  const current = readConfig(file);
  const merged: ConfigFile = { ...current, keys: { ...current.keys } };
  for (const k of KEY_NAMES) {
    const v = keys[k]?.trim();
    if (v) (merged.keys as Record<string, string>)[k] = v;
  }
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  writeFileSync(file, `${JSON.stringify(merged, null, 2)}\n`, { mode: 0o600 });
  chmodSync(file, 0o600);
  return merged;
}

export function privacyNotice(): string {
  return [
    "Every classification request to OpenRouter sends this routing, so no provider may store or train on the videos:",
    `  provider: ${JSON.stringify(PRIVACY_ROUTING)}`,
    "Free models are never used. Video is sent inline and deleted from disk right after each call.",
  ].join("\n");
}

export function keysFromEnv(env: NodeJS.ProcessEnv): Partial<Record<KeyName, string>> {
  const out: Partial<Record<KeyName, string>> = {};
  for (const k of KEY_NAMES) if (env[k]) out[k] = env[k];
  return out;
}

export const configExists = (file: string = configPath()) => existsSync(file);
