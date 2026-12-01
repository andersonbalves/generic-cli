import React, { useEffect, useState } from 'react';
import { Row } from '../layout/Row.js';
import { Text } from './Text.js';

const SPINNER_FRAMES = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'] as const;

export function Spinner({ label }: { readonly label: string }): React.ReactElement {
  const [frameIndex, setFrameIndex] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => {
      setFrameIndex((prev) => (prev + 1) % SPINNER_FRAMES.length);
    }, 80);
    return () => clearInterval(timer);
  }, []);

  return (
    <Row gap={1}>
      <Text color="accent.brand" bold>
        {SPINNER_FRAMES[frameIndex]}
      </Text>
      <Text color="fg.secondary">{label}</Text>
    </Row>
  );
}
