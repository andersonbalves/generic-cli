#!/usr/bin/env node
import { runCli } from './commander/build-program.js';

const { exitCode } = await runCli(process.argv);
process.exitCode = exitCode;
