#!/usr/bin/env node
import { runCli } from './commander/build-program.js';

const abortController = new AbortController();
let interrupted = false;

process.on('SIGINT', () => {
  if (interrupted) {
    // Second SIGINT forces immediate exit (130, no splash)
    process.exit(130);
  }
  interrupted = true;
  abortController.abort();
  process.exitCode = 130;
});

process.on('uncaughtException', (err) => {
  const detail = err instanceof Error ? err.message : String(err);
  process.stderr.write(`\n✖ [INTERNAL] Erro fatal não tratado: ${detail}\n`);
  process.exit(1);
});

process.on('unhandledRejection', (reason) => {
  const detail = reason instanceof Error ? reason.message : String(reason);
  process.stderr.write(`\n✖ [INTERNAL] Promessa rejeitada sem tratamento: ${detail}\n`);
  process.exit(1);
});

try {
  const { exitCode } = await runCli(process.argv, {
    signal: abortController.signal,
  });
  process.exitCode = interrupted ? 130 : exitCode;
} catch (err) {
  const detail = err instanceof Error ? err.message : String(err);
  process.stderr.write(`\n✖ [INTERNAL] Erro inesperado na CLI: ${detail}\n`);
  process.exitCode = 1;
}
