import type { CliError } from '../errors/cli-error.js';
import type { Result, ResultAsync } from '../fp/result.js';
import type { AddonContext } from './addon-context.js';

export interface ArgDescriptor {
  readonly name: string;
  readonly description: string;
  readonly required?: boolean;
  /** When true, collects multiple positional values (`<name...>` / `[name...]`) as `readonly string[]`. */
  readonly variadic?: boolean;
}

export interface OptionDescriptor {
  readonly flags: string;
  /** Optional legacy metadata; Commander derives option property names directly from `flags`. */
  readonly name?: string;
  readonly description: string;
  readonly defaultValue?: string | boolean;
  readonly choices?: readonly string[];
}

export interface ExecutionEnv {
  readonly isTTY: boolean;
  readonly isCI: boolean;
  readonly forceNoTui: boolean;
  readonly jsonOutput: boolean;
  readonly simulateTui?: boolean;
}

export type ExecutionMode = 'headless' | 'tui';

export interface RawCommandInput {
  readonly args: Readonly<Record<string, string | readonly string[] | undefined>>;
  readonly options: Readonly<Record<string, unknown>>;
  readonly signal?: AbortSignal;
}

export interface TablePresentation {
  readonly columns: ReadonlyArray<{ readonly key: string; readonly header: string }>;
  readonly rows: ReadonlyArray<Readonly<Record<string, string | number | boolean>>>;
}

export interface HeadlessOutput<TData = unknown> {
  readonly data: TData;
  readonly message?: string;
  readonly table?: TablePresentation;
}

export type HeadlessHandler<TData = unknown> = (
  ctx: AddonContext,
  rawInput: RawCommandInput,
) =>
  | ResultAsync<HeadlessOutput<TData>, CliError>
  | Promise<Result<HeadlessOutput<TData>, CliError>>
  | Result<HeadlessOutput<TData>, CliError>;

export interface TuiViewProps {
  readonly ctx: AddonContext;
  readonly rawInput: RawCommandInput;
  readonly onExit: (exitCode?: number) => void;
}

export interface CommandDefinition<TData = unknown> {
  readonly path: readonly [string, ...string[]];
  readonly summary: string;
  readonly description?: string;
  readonly examples?: readonly string[];
  readonly args?: readonly ArgDescriptor[];
  readonly options?: readonly OptionDescriptor[];
  readonly resolveMode?: (input: RawCommandInput, env: ExecutionEnv) => ExecutionMode;
  readonly loadHeadless: () => Promise<{ readonly execute: HeadlessHandler<TData> }>;
  readonly loadTui?: () => Promise<{ readonly View: (props: TuiViewProps) => unknown }>;
}

export function defineCommand<TData = unknown>(
  definition: CommandDefinition<TData>,
): CommandDefinition<TData> {
  return definition;
}
