import { type CliErrorCategory, ERROR_EXIT_CODES } from './exit-codes.js';

export interface CliErrorOptions {
  readonly hint?: string;
  readonly recoverable?: boolean;
  readonly cause?: unknown;
  readonly metadata?: Readonly<Record<string, string | number | boolean>>;
}

export class CliError {
  readonly _tag = 'CliError' as const;
  readonly category: CliErrorCategory;
  readonly code: string;
  readonly message: string;
  readonly hint?: string;
  readonly recoverable: boolean;
  readonly cause?: unknown;
  readonly metadata?: Readonly<Record<string, string | number | boolean>>;

  private constructor(
    category: CliErrorCategory,
    code: string,
    message: string,
    options?: CliErrorOptions,
  ) {
    this.category = category;
    this.code = code;
    this.message = message;
    this.hint = options?.hint;
    this.recoverable = options?.recoverable ?? category !== 'INTERNAL';
    this.cause = options?.cause;
    this.metadata = options?.metadata;
  }

  get exitCode(): number {
    return ERROR_EXIT_CODES[this.category];
  }

  static validation(code: string, message: string, options?: CliErrorOptions): CliError {
    return new CliError('VALIDATION', code, message, options);
  }

  static auth(code: string, message: string, options?: CliErrorOptions): CliError {
    return new CliError('AUTH', code, message, options);
  }

  static notFound(code: string, message: string, options?: CliErrorOptions): CliError {
    return new CliError('NOT_FOUND', code, message, options);
  }

  static conflict(code: string, message: string, options?: CliErrorOptions): CliError {
    return new CliError('CONFLICT', code, message, options);
  }

  static network(code: string, message: string, options?: CliErrorOptions): CliError {
    return new CliError('NETWORK', code, message, options);
  }

  static cancelled(code = 'OPERATION_CANCELLED', message = 'Operação cancelada pelo usuário.'): CliError {
    return new CliError('CANCELLED', code, message, { recoverable: true });
  }

  static internal(code: string, message: string, options?: CliErrorOptions): CliError {
    return new CliError('INTERNAL', code, message, { ...options, recoverable: false });
  }
}

export function isCliError(value: unknown): value is CliError {
  return (
    typeof value === 'object' &&
    value !== null &&
    '_tag' in value &&
    (value as { _tag?: unknown })._tag === 'CliError'
  );
}
