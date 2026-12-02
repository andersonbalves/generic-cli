/**
 * Single source of truth for official plugins: whitelist (trust), marketplace
 * showcase and built-in list in one file, owned by the host CLI.
 * When a marketplace API exists it replaces this data; nothing else changes.
 */
export interface CatalogEntry {
  /** npm package name — trust matching is done against this name read by the host. */
  readonly packageName: string;
  readonly label: string;
  readonly category: string;
  readonly summary?: string;
  /** Ships with the CLI itself. */
  readonly builtin: boolean;
  /** Already usable right after install (built-ins are always preinstalled). */
  readonly preinstalled: boolean;
}
