#!/usr/bin/env node
import { buildProgram } from "./program.ts";

// node:sqlite is stable enough for our use; hide its ExperimentalWarning on Node 22.
const emit = process.emitWarning.bind(process);
process.emitWarning = ((warning: string | Error, ...rest: unknown[]) => {
  const msg = typeof warning === "string" ? warning : warning.message;
  if (/SQLite/i.test(msg)) return;
  (emit as (...a: unknown[]) => void)(warning, ...rest);
}) as typeof process.emitWarning;

await buildProgram().parseAsync(process.argv);
