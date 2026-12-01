const SECRET_PATTERN = /(tok_[a-zA-Z0-9_-]+|ghp_[a-zA-Z0-9_-]+|Bearer\s+[a-zA-Z0-9._-]+)/g;

export function maskSensitiveStrings(text: string): string {
  return text.replace(SECRET_PATTERN, '[REDACTED_SECRET]');
}
