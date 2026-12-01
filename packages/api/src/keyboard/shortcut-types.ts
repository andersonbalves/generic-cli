/**
 * Keys reserved globally by the CLI platform for consistent navigation and cancellation:
 * - `escape`: Cancels active async operation if running; otherwise navigates back / exits
 * - `space`: Selects/deselects items in MultiSelectList or expands/collapses TreeView nodes
 * - `return`: Confirms current selection
 * - `tab`: Cycles focus
 * - `up` / `down` / `left` / `right`: Directional navigation
 * - `t`: Cycles live TUI theme preview
 * - `q`: Exits root screen when idle
 */
export type ReservedPlatformKey =
  | 'escape'
  | 'space'
  | 'return'
  | 'tab'
  | 'up'
  | 'down'
  | 'left'
  | 'right'
  | 't'
  | 'q';

type AlphanumericChar =
  | 'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g' | 'h' | 'i' | 'j' | 'k' | 'l' | 'm'
  | 'n' | 'o' | 'p' | 'q' | 'r' | 's' | 't' | 'u' | 'v' | 'w' | 'x' | 'y' | 'z'
  | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9';

/**
 * Compile-time safe shortcut keys available for plugins to bind custom actions
 * and display automatically in the global TUI footer (`KeyHintBar`).
 */
export type PluginShortcutKey = Exclude<AlphanumericChar, ReservedPlatformKey>;

export interface PluginShortcutBinding {
  readonly key: PluginShortcutKey;
  readonly action: string;
  readonly handler: () => void;
}
