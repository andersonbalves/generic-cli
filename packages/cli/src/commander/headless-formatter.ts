import type { CliError, HeadlessOutput, TablePresentation } from '@generic-cli/api';

export interface OutputStreams {
  readonly stdout: (text: string) => void;
  readonly stderr: (text: string) => void;
}

export const DEFAULT_STREAMS: OutputStreams = {
  stdout: (text) => process.stdout.write(text),
  stderr: (text) => process.stderr.write(text),
};

function renderAsciiTable(table: TablePresentation): string {
  const widths = table.columns.map((col) => {
    const maxCell = table.rows.reduce((max, row) => {
      const val = String(row[col.key] ?? '');
      return Math.max(max, val.length);
    }, col.header.length);
    return maxCell + 2;
  });

  const headerLine = table.columns
    .map((col, idx) => col.header.padEnd(widths[idx] ?? col.header.length))
    .join(' ');
  const dividerLine = widths.map((w) => '─'.repeat(w)).join('─');
  const bodyLines = table.rows.map((row) =>
    table.columns
      .map((col, idx) => String(row[col.key] ?? '').padEnd(widths[idx] ?? 10))
      .join(' '),
  );

  return [headerLine, dividerLine, ...bodyLines].join('\n');
}

export function writeHeadlessSuccess(
  output: HeadlessOutput,
  jsonMode: boolean,
  streams: OutputStreams = DEFAULT_STREAMS,
): void {
  if (jsonMode) {
    streams.stdout(`${JSON.stringify({ ok: true, data: output.data }, null, 2)}\n`);
    return;
  }

  if (output.message) {
    streams.stdout(`${output.message}\n`);
  }
  if (output.table) {
    streams.stdout(`${renderAsciiTable(output.table)}\n`);
  }
  if (!output.message && !output.table) {
    streams.stdout(`${JSON.stringify(output.data, null, 2)}\n`);
  }
}

export function writeHeadlessError(
  error: CliError,
  jsonMode: boolean,
  streams: OutputStreams = DEFAULT_STREAMS,
): void {
  if (jsonMode) {
    streams.stdout(
      `${JSON.stringify(
        {
          ok: false,
          error: {
            category: error.category,
            code: error.code,
            message: error.message,
            hint: error.hint,
          },
        },
        null,
        2,
      )}\n`,
    );
    return;
  }

  streams.stderr(`✖ [${error.category}:${error.code}] ${error.message}\n`);
  if (error.hint) {
    streams.stderr(`  💡 Dica: ${error.hint}\n`);
  }
}
