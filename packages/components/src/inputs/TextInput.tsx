import React, { useEffect, useId, useState } from 'react';
import { Text } from '../data-display/Text.js';
import { useKeymap } from '../keymap/useKeymap.js';
import { Row } from '../layout/Row.js';
import { Stack } from '../layout/Stack.js';
import { useKeyboard } from '../runtime/ink-hooks.js';

export interface TextInputProps {
  readonly label?: string;
  readonly value: string;
  readonly placeholder?: string;
  readonly onChange: (next: string) => void;
  readonly onSubmit?: (value: string) => void;
  readonly isActive?: boolean;
  /** Masks typed characters with `•` for passwords, tokens or API keys. */
  readonly secret?: boolean;
  /** Optional inline validator executed on submit (returns error message or null). */
  readonly validate?: (value: string) => string | null;
}

/**
 * Single-focus text input supporting cursor navigation (`←`/`→`, Ctrl+A/E),
 * mid-string editing & multi-character paste, secret masking, and inline validation.
 */
export function TextInput({
  label,
  value,
  placeholder = '',
  onChange,
  onSubmit,
  isActive = true,
  secret = false,
  validate,
}: TextInputProps): React.ReactElement {
  const inputId = useId();
  const { claimTextInputFocus, focusedInputId } = useKeymap();
  const [cursor, setCursor] = useState(value.length);
  const [validationError, setValidationError] = useState<string | null>(null);

  // Clamp cursor if parent resets or shortens `value`
  const clampedCursor = Math.max(0, Math.min(cursor, value.length));
  if (clampedCursor !== cursor) {
    setCursor(clampedCursor);
  }

  useEffect(() => {
    if (!isActive) return;
    return claimTextInputFocus(inputId);
  }, [isActive, inputId, claimTextInputFocus]);

  const hasFocus = isActive && (focusedInputId === null || focusedInputId === inputId);

  useKeyboard(
    (input, key) => {
      if (key.return) {
        if (validate) {
          const errMsg = validate(value);
          if (errMsg) {
            setValidationError(errMsg);
            return;
          }
        }
        setValidationError(null);
        onSubmit?.(value);
        return;
      }

      if (key.leftArrow) {
        setCursor((c) => Math.max(0, c - 1));
        return;
      }
      if (key.rightArrow) {
        setCursor((c) => Math.min(value.length, c + 1));
        return;
      }
      if (key.ctrl && input === 'a') {
        setCursor(0);
        return;
      }
      if (key.ctrl && input === 'e') {
        setCursor(value.length);
        return;
      }
      if (key.backspace) {
        if (clampedCursor > 0) {
          const next = value.slice(0, clampedCursor - 1) + value.slice(clampedCursor);
          onChange(next);
          setCursor(clampedCursor - 1);
          if (validationError) setValidationError(null);
        }
        return;
      }
      if (key.delete) {
        if (clampedCursor < value.length) {
          const next = value.slice(0, clampedCursor) + value.slice(clampedCursor + 1);
          onChange(next);
          if (validationError) setValidationError(null);
        }
        return;
      }
      if (key.ctrl || key.meta || key.escape || key.upArrow || key.downArrow || key.tab) {
        return;
      }
      if (input) {
        // Strip CR/LF on multi-line paste so single-line inputs remain clean
        const sanitized = input.replace(/[\r\n]+/g, ' ');
        const next =
          value.slice(0, clampedCursor) + sanitized + value.slice(clampedCursor);
        onChange(next);
        setCursor(clampedCursor + sanitized.length);
        if (validationError) setValidationError(null);
      }
    },
    { isActive: hasFocus },
  );

  const displayText = secret ? '•'.repeat(value.length) : value;
  const beforeCursor = displayText.slice(0, clampedCursor);
  const afterCursor = displayText.slice(clampedCursor);

  return (
    <Stack gap={0}>
      <Row gap={1}>
        {label ? (
          <Text color="accent.info" bold>
            {label}:
          </Text>
        ) : null}
        {value.length > 0 ? (
          <Text color="fg.primary">
            {beforeCursor}
            {hasFocus ? '█' : ''}
            {afterCursor}
          </Text>
        ) : (
          <Text color="fg.muted">
            {placeholder}
            {hasFocus ? '█' : ''}
          </Text>
        )}
      </Row>
      {validationError ? (
        <Text color="status.danger">✖ {validationError}</Text>
      ) : null}
    </Stack>
  );
}
