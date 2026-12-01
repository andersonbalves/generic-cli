import { Box as InkBox } from 'ink';
import React from 'react';

export interface RowProps {
  readonly gap?: number;
  readonly paddingX?: number;
  readonly paddingY?: number;
  readonly align?: 'flex-start' | 'center' | 'flex-end';
  readonly justify?: 'flex-start' | 'center' | 'flex-end' | 'space-between';
  readonly wrap?: 'nowrap' | 'wrap';
  readonly shrink?: number;
  readonly width?: number | string;
  readonly children: React.ReactNode;
}

export function Row({
  gap = 1,
  paddingX,
  paddingY,
  align = 'center',
  justify = 'flex-start',
  wrap = 'nowrap',
  shrink,
  width,
  children,
}: RowProps): React.ReactElement {
  return (
    <InkBox
      flexDirection="row"
      gap={gap}
      paddingX={paddingX}
      paddingY={paddingY}
      alignItems={align}
      justifyContent={justify}
      flexWrap={wrap}
      flexShrink={shrink}
      width={width}
    >
      {children}
    </InkBox>
  );
}
