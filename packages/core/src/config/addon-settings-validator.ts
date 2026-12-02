import {
  type AddonConfigFieldDescriptor,
  CliError,
  type Result,
  err,
  ok,
} from '@generic-cli/api';

function matchesFieldType(
  field: AddonConfigFieldDescriptor,
  value: unknown,
): boolean {
  switch (field.type) {
    case 'string':
      return typeof value === 'string';
    case 'boolean':
      return typeof value === 'boolean';
    case 'number':
      return typeof value === 'number' && Number.isFinite(value);
    case 'enum':
      return (
        typeof value === 'string' &&
        (field.choices ? field.choices.includes(value) : true)
      );
  }
}

/**
 * Resolves validated addon settings against declared `configFields`:
 * - Fields marked `secret: true` are read exclusively from the 0600 secrets store.
 * - Values with invalid types or choices are discarded and replaced with `defaultValue`.
 * - Missing keys receive `defaultValue` when declared.
 */
export function resolveValidatedAddonSettings<T extends Record<string, unknown>>(
  rawConfig: Readonly<Record<string, unknown>>,
  rawSecrets: Readonly<Record<string, string>>,
  configFields?: readonly AddonConfigFieldDescriptor[],
): Readonly<T> {
  if (!configFields || configFields.length === 0) {
    return { ...rawConfig, ...rawSecrets } as Readonly<T>;
  }

  const resolved: Record<string, unknown> = {};
  for (const field of configFields) {
    const rawVal = field.secret ? rawSecrets[field.key] : rawConfig[field.key];
    if (rawVal !== undefined && matchesFieldType(field, rawVal)) {
      resolved[field.key] = rawVal;
    } else if (field.defaultValue !== undefined) {
      resolved[field.key] = field.defaultValue;
    }
  }
  return resolved as Readonly<T>;
}

/**
 * Parses and validates a CLI string value against a declared `AddonConfigFieldDescriptor`.
 */
export function coerceAndValidateFieldValue(
  field: AddonConfigFieldDescriptor,
  rawValue: string,
): Result<string | boolean | number, CliError> {
  switch (field.type) {
    case 'string':
      return ok(rawValue);
    case 'boolean': {
      const norm = rawValue.trim().toLowerCase();
      if (norm === 'true' || norm === '1' || norm === 'yes') return ok(true);
      if (norm === 'false' || norm === '0' || norm === 'no') return ok(false);
      return err(
        CliError.validation(
          'INVALID_ADDON_CONFIG_VALUE',
          `O campo "${field.key}" espera um booleano (true/false), recebido "${rawValue}".`,
        ),
      );
    }
    case 'number': {
      const parsed = Number(rawValue);
      if (!Number.isFinite(parsed) || rawValue.trim().length === 0) {
        return err(
          CliError.validation(
            'INVALID_ADDON_CONFIG_VALUE',
            `O campo "${field.key}" espera um número válido, recebido "${rawValue}".`,
          ),
        );
      }
      return ok(parsed);
    }
    case 'enum': {
      if (field.choices && !field.choices.includes(rawValue)) {
        return err(
          CliError.validation(
            'INVALID_ADDON_CONFIG_VALUE',
            `Valor "${rawValue}" inválido para "${field.key}". Opções válidas: ${field.choices.join(', ')}.`,
          ),
        );
      }
      return ok(rawValue);
    }
  }
}
