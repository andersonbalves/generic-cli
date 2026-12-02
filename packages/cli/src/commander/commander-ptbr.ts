import type { Command } from 'commander';

const TITLE_PT_BR: Readonly<Record<string, string>> = {
  'Usage:': 'Uso:',
  'Arguments:': 'Argumentos:',
  'Options:': 'Opções:',
  'Global Options:': 'Opções Globais:',
  'Commands:': 'Comandos:',
};

/**
 * Localizes Commander help headings and built-in help/version descriptions to pt-BR
 * across the entire command tree.
 */
export function applyPtBrCommanderLabels(cmd: Command, isRoot = false): void {
  cmd.helpOption('-h, --help', 'Exibe ajuda do comando');
  cmd.configureHelp({
    styleTitle: (title: string) => TITLE_PT_BR[title] ?? title,
  });

  if (isRoot) {
    cmd.usage('[opções] [comando]');
    cmd.helpCommand('help [comando]', 'Exibe ajuda de um subcomando');
  } else if (cmd.commands.length > 0) {
    cmd.usage('[opções] [comando]');
    cmd.helpCommand('help [comando]', 'Exibe ajuda de um subcomando');
  }

  for (const sub of cmd.commands) {
    applyPtBrCommanderLabels(sub, false);
  }
}
