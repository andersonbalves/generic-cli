import {
  type ArgDescriptor,
  type CliError,
  CURRENT_API_VERSION,
  type ExecutionEnv,
  type ExecutionMode,
  type HeadlessOutput,
  type OptionDescriptor,
  type RawCommandInput,
  type Result,
  type ResultAsync,
} from '@generic-cli/api';
import type { PlatformContext } from './platform-context.js';

export interface PlatformHeadlessHandler<TData = unknown> {
  (
    ctx: PlatformContext,
    rawInput: RawCommandInput,
  ):
    | ResultAsync<HeadlessOutput<TData>, CliError>
    | Promise<Result<HeadlessOutput<TData>, CliError>>
    | Result<HeadlessOutput<TData>, CliError>;
}

export interface PlatformTuiViewProps {
  readonly ctx: PlatformContext;
  readonly rawInput: RawCommandInput;
  readonly onExit: (exitCode?: number) => void;
}

export interface PlatformCommandDefinition<TData = unknown> {
  readonly path: readonly [string, ...string[]];
  readonly summary: string;
  readonly description?: string;
  readonly examples?: readonly string[];
  readonly args?: readonly ArgDescriptor[];
  readonly options?: readonly OptionDescriptor[];
  readonly resolveMode?: (input: RawCommandInput, env: ExecutionEnv) => ExecutionMode;
  readonly loadHeadless: () => Promise<{ readonly execute: PlatformHeadlessHandler<TData> }>;
  readonly loadTui?: () => Promise<{ readonly View: (props: PlatformTuiViewProps) => unknown }>;
}

export interface PlatformModuleManifest {
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly apiVersion: typeof CURRENT_API_VERSION;
  readonly description: string;
  readonly commands: readonly PlatformCommandDefinition[];
}

export function definePlatformModule(manifest: PlatformModuleManifest): PlatformModuleManifest {
  return manifest;
}
