import { AppTable } from '@/components/common/AppTable';
import type { TableColumn } from '@/types/common';

interface DataTableProps<T extends object> {
  columns: TableColumn<T>[];
  data: T[];
  rowKey: keyof T | ((record: T) => string);
}

export function DataTable<T extends object>(props: DataTableProps<T>) {
  return <AppTable {...props} />;
}
