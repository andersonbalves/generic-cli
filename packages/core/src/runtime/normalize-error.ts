import { CliError, type CliErrorCategory, ERROR_EXIT_CODES, isCliError } from '@generic-cli/api';

const VALID_CATEGORIES = new Set<string>(Object.keys(ERROR_EXIT_CODES));

/**
 * Host safety net for *returned* errors: a plugin must return `CliError`, but a
 * buggy (or hostile) plugin can return any duck-typed object. Invalid
 * categories must never map to exit 0.
 */
export function normalizeCliError(value: unknown): CliError {
  if (
    isCliError(value) &&
    VALID_CATEGORIES.has(value.category) &&
    typeof value.code === 'string' &&
    value.code.length > 0 &&
    typeof value.message === 'string' &&
    value.message.length > 0
  ) {
    return value;
  }

  const message =
    value instanceof Error
      ? value.message
      : typeof value === 'object' && value !== null && 'message' in value
        ? String((value as { message: unknown }).message)
        : String(value);

  return CliError.internal(
    'INVALID_PLUGIN_ERROR',
    `O plugin devolveu um erro fora do contrato CliError: ${message}`,
    {
      hint: 'Plugins devem retornar CliError (category válida) em vez de objetos arbitrários.',
      cause: value,
    },
  );
}

export function isValidCliErrorCategory(category: string): category is CliErrorCategory {
  return VALID_CATEGORIES.has(category);
}
