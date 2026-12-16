import { type ConfigFile, KEY_NAMES, type KeyName, type KeySource, keySource } from "../config.ts";
import { VERSION } from "../core/version.ts";

export interface DoctorReport {
  version: string;
  node: { version: string; ok: boolean };
  keys: Record<KeyName, KeySource>;
  configMode: number | null;
  warnings: string[];
}

const MIN_NODE: [number, number] = [22, 13];

function nodeOk(version: string): boolean {
  const [major = 0, minor = 0] = version.replace(/^v/, "").split(".").map(Number);
  return major > MIN_NODE[0] || (major === MIN_NODE[0] && minor >= MIN_NODE[1]);
}

/** Offline checks only: never prints key values and never calls a provider. */
export function doctor(input: {
  env: NodeJS.ProcessEnv;
  config: ConfigFile;
  nodeVersion: string;
  configMode: number | null;
}): DoctorReport {
  const keys = Object.fromEntries(
    KEY_NAMES.map((k) => [k, keySource(k, input.env, input.config)]),
  ) as Record<KeyName, KeySource>;
  const warnings: string[] = [];
  const ok = nodeOk(input.nodeVersion);
  if (!ok) warnings.push(`Node ${input.nodeVersion} is below 22.13`);
  if (keys.SCRAPECREATORS_API_KEY === "missing")
    warnings.push(
      "SCRAPECREATORS_API_KEY is missing: `run` needs it; `demo` and `score` work without it",
    );
  if (keys.OPENROUTER_API_KEY === "missing")
    warnings.push("OPENROUTER_API_KEY is missing: classification is skipped without it");
  if (input.configMode !== null && (input.configMode & 0o077) !== 0)
    warnings.push("config.json is readable by other users: run chmod 600 on it");
  return {
    version: VERSION,
    node: { version: input.nodeVersion, ok },
    keys,
    configMode: input.configMode,
    warnings,
  };
}

export function formatDoctor(r: DoctorReport): string {
  const lines = [
    `notafluke ${r.version}`,
    `node ${r.node.version} ${r.node.ok ? "ok" : "too old"}`,
    ...KEY_NAMES.map((k) => `${k}: ${r.keys[k] === "missing" ? "missing" : `set (${r.keys[k]})`}`),
  ];
  for (const w of r.warnings) lines.push(`warning: ${w}`);
  return lines.join("\n");
}
