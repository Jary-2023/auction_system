import type { TableColumn } from '@/types/common';

interface AppTableProps<T> {
  columns: TableColumn<T>[];
  data: T[];
  rowKey: keyof T | ((record: T) => string);
}

export function AppTable<T extends object>({ columns, data, rowKey }: AppTableProps<T>) {
  const getRowKey = (record: T) => (typeof rowKey === 'function' ? rowKey(record) : String(record[rowKey]));
  const getValue = (record: T, key: keyof T | string) => String((record as Record<string, unknown>)[String(key)] ?? '');

  return (
    <div className="overflow-hidden rounded-card border border-border-soft">
      <table className="w-full border-collapse text-left text-sm">
        <thead className="bg-bg-card-soft text-text-muted">
          <tr>
            {columns.map((column) => (
              <th key={String(column.key)} className="px-4 py-3 font-medium" style={{ width: column.width }}>
                {column.title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-white/[0.06]">
          {data.map((record, index) => (
            <tr key={getRowKey(record)} className="bg-bg-card/60 text-text-sub transition hover:bg-white/[0.04]">
              {columns.map((column) => (
                <td key={String(column.key)} className="px-4 py-3">
                  {column.render ? column.render(record, index) : getValue(record, column.key)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
