import { ChevronLeft, ChevronRight } from 'lucide-react';

export function Pager({ page, pages, setPage, total, size }: { page: number; pages: number; setPage: (p: number) => void; total: number; size: number }) {
  if (total <= size) return null;
  return (
    <div className="ev-pager">
      <span>{page * size + 1}–{Math.min(total, (page + 1) * size)} of {total.toLocaleString('en-IN')}</span>
      <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        <button className="ev-btn ev-btn--sm" disabled={page === 0} onClick={() => setPage(page - 1)}><ChevronLeft size={14} /></button>
        <span>Page {page + 1} / {pages}</span>
        <button className="ev-btn ev-btn--sm" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}><ChevronRight size={14} /></button>
      </span>
    </div>
  );
}
