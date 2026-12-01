import { useInput } from 'ink';
import React, { useEffect } from 'react';
import { Text } from '../data-display/Text.js';
import { useKeymap } from '../keymap/useKeymap.js';
import { Row } from '../layout/Row.js';

export interface TextInputProps {
  readonly label?: string;
  readonly value: string;
  readonly placeholder?: string;
  readonly onChange: (next: string) => void;
  readonly onSubmit?: (value: string) => void;
  readonly isActive?: boolean;
}

export function TextInput({
  label,
  value,
  placeholder = '',
  onChange,
  onSubmit,
  isActive = true,
}: TextInputProps): React.ReactElement {
  const { setTextInputFocused } = useKeymap();

  useEffect(() => {
    if (!isActive) return;
    setTextInputFocused(true);
    return () => {
      setTextInputFocused(false);
    };
  }, [isActive, setTextInputFocused]);

  useInput(
    (input, key) => {
      if (key.return) {
        onSubmit?.(value);
        return;
      }
      if (key.backspace || key.delete) {
        onChange(value.slice(0, -1));
        return;
      }
      if (key.ctrl || key.meta || key.escape || key.upArrow || key.downArrow || key.tab) {
        return;
      }
      if (input) {
        onChange(value + input);
      }
    },
    { isActive },
  );

  return (
    <Row gap={1}>
      {label ? (
        <Text color="accent.info" bold>
          {label}:
        </Text>
      ) : null}
      {value.length > 0 ? (
        <Text color="fg.primary">{value}█</Text>
      ) : (
        <Text color="fg.muted">{placeholder}█</Text>
      )}
    </Row>
  );
}
