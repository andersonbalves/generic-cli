export interface ThemePalette {
  readonly base: string;
  readonly surface: string;
  readonly overlay: string;
  readonly text: string;
  readonly subtext: string;
  readonly muted: string;
  readonly brand: string;
  readonly blue: string;
  readonly cyan: string;
  readonly green: string;
  readonly yellow: string;
  readonly red: string;
}

export interface ThemeDefinition {
  readonly name: string;
  readonly mode: 'dark' | 'light';
  readonly palette: ThemePalette;
}
