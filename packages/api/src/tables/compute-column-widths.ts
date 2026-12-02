import type { TablePresentation } from '../contracts/command-definition.js';

/**
 * Single source of truth for table column width computation, shared by the
 * headless ASCII formatter (CLI host) and the TUI `<DataTable>` component.
 */
export function computeColumnWidths(table: TablePresentation): readonly number[] {
  return table.columns.map((col) => {
    const maxCell = table.rows.reduce((max, row) => {
      const val = String(row[col.key] ?? '');
      return Math.max(max, val.length);
    }, col.header.length);
    return maxCell + 2;
  });
}
