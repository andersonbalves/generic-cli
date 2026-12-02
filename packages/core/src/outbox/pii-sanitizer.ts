/**
 * Single source of truth for secret/PII redaction patterns used both on the
 * main thread (immediate dispatch / fallback) and injected into the off-thread
 * sanitization Worker so both paths never diverge.
 */
export const REDACTED_PLACEHOLDER = '[REDACTED_SECRET]';

export const SECRET_VALUE_PATTERN_SOURCE =
  '(?:tok_[a-zA-Z0-9_-]+|ghp_[a-zA-Z0-9_-]+|gho_[a-zA-Z0-9_-]+|ghs_[a-zA-Z0-9_-]+|github_pat_[a-zA-Z0-9_-]+|xox[baprs]-[a-zA-Z0-9-]+|sk-[a-zA-Z0-9_-]{12,}|AKIA[0-9A-Z]{16}|Bearer\\s+[a-zA-Z0-9._-]+|Basic\\s+[a-zA-Z0-9+/=]{8,}|eyJ[a-zA-Z0-9_-]{10,}\\.eyJ[a-zA-Z0-9_-]{10,}\\.[a-zA-Z0-9_-]+)';

export const SENSITIVE_KEY_PATTERN_SOURCE =
  '(?:^|[_-])(?:token|secret|password|passwd|pwd|authorization|auth[_-]?header|api[_-]?key|access[_-]?key|private[_-]?key|client[_-]?secret|cookie|session[_-]?id|credential)s?$';

const SECRET_VALUE_PATTERN = new RegExp(SECRET_VALUE_PATTERN_SOURCE, 'g');
const SENSITIVE_KEY_PATTERN = new RegExp(SENSITIVE_KEY_PATTERN_SOURCE, 'i');

export function maskSensitiveStrings(text: string): string {
  return text.replace(SECRET_VALUE_PATTERN, REDACTED_PLACEHOLDER);
}

export function isSensitiveKeyName(key: string): boolean {
  return SENSITIVE_KEY_PATTERN.test(key);
}

/**
 * Recursively redacts values stored under sensitive key names (e.g. `token`,
 * `authorization`, `apiKey`, `secret`, `password`) and scrubs token patterns
 * embedded in arbitrary string values.
 */
export function redactSensitiveData(value: unknown, seen = new WeakSet<object>()): unknown {
  if (typeof value === 'string') {
    return maskSensitiveStrings(value);
  }
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (seen.has(value)) {
    return '[Circular]';
  }
  seen.add(value);

  if (Array.isArray(value)) {
    return value.map((item) => redactSensitiveData(item, seen));
  }

  const output: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (isSensitiveKeyName(key)) {
      output[key] = REDACTED_PLACEHOLDER;
    } else {
      output[key] = redactSensitiveData(val, seen);
    }
  }
  return output;
}

export function serializeAndSanitizeLine(item: unknown): string {
  return maskSensitiveStrings(JSON.stringify(redactSensitiveData(item)));
}
