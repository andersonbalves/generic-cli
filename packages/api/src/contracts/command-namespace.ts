/**
 * Command namespace rules (public contract — addon authors rely on these).
 * - `config` is reserved for platform modules;
 * - governed verbs are shared groups where each addon owns one noun;
 * - any other first segment must match the manifest's `commandPrefix`.
 */
export const RESERVED_ROOTS: readonly string[] = ['config'];

export const GOVERNED_GROUPS: readonly string[] = [
  'install',
  'list',
  'init',
  'uninstall',
  'update',
];
