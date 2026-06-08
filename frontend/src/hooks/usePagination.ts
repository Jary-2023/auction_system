import { useMemo, useState } from 'react';

export function usePagination<T>(data: T[], pageSize = 8) {
  const [page, setPage] = useState(1);
  const totalPage = Math.max(1, Math.ceil(data.length / pageSize));
  const pageData = useMemo(() => data.slice((page - 1) * pageSize, page * pageSize), [data, page, pageSize]);

  return { page, setPage, totalPage, pageData };
}
