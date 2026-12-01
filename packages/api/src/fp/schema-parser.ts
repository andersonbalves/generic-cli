import type { StandardSchemaV1 } from '@standard-schema/spec';
import { CliError } from '../errors/cli-error.js';
import { type Result, ResultAsync, err, errAsync, ok, okAsync } from './result.js';

export type { StandardSchemaV1 };

function formatIssues(issues: readonly StandardSchemaV1.Issue[]): string {
  return issues
    .map((issue) => {
      const path = issue.path
        ?.map((segment) =>
          typeof segment === 'object' ? String(segment.key) : String(segment),
        )
        .join('.');
      return path ? `${path}: ${issue.message}` : issue.message;
    })
    .join('; ');
}

export function parseSchema<TSchema extends StandardSchemaV1>(
  schema: TSchema,
  input: unknown,
  errorCode = 'SCHEMA_VALIDATION_FAILED',
): Result<StandardSchemaV1.InferOutput<TSchema>, CliError> {
  const result = schema['~standard'].validate(input);
  if (result instanceof Promise) {
    return err(
      CliError.internal(
        'ASYNC_SCHEMA_IN_SYNC_PARSE',
        'Async schema passed to synchronous parseSchema(); use parseSchemaAsync().',
      ),
    );
  }

  if (result.issues) {
    return err(
      CliError.validation(errorCode, formatIssues(result.issues), {
        hint: 'Verifique os parâmetros informados ou execute com --help.',
      }),
    );
  }

  return ok(result.value);
}

export function parseSchemaAsync<TSchema extends StandardSchemaV1>(
  schema: TSchema,
  input: unknown,
  errorCode = 'SCHEMA_VALIDATION_FAILED',
): ResultAsync<StandardSchemaV1.InferOutput<TSchema>, CliError> {
  return ResultAsync.fromPromise(
    Promise.resolve(schema['~standard'].validate(input)),
    (cause) =>
      CliError.internal('SCHEMA_VALIDATOR_CRASHED', 'Unexpected validator failure', {
        cause,
      }),
  ).andThen((result) => {
    if (result.issues) {
      return errAsync(
        CliError.validation(errorCode, formatIssues(result.issues), {
          hint: 'Verifique os parâmetros informados ou execute com --help.',
        }),
      );
    }
    return okAsync(result.value);
  });
}
