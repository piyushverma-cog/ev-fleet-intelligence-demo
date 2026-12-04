import { useEffect, useState } from 'react';

export function usePaged<T>(rows: T[], size = 15) {
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(rows.length / size));
  useEffect(() => { if (page >= pages) setPage(0); }, [pages, page]);
  return { page, pages, setPage, slice: rows.slice(page * size, page * size + size), total: rows.length, size };
}
