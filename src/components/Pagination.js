// Page controls under a list. With one page it only states the count.
export default function Pagination({ page, totalPages, totalCount, onPageChange, label = "log" }) {
  if (totalCount === 0) {
    return null;
  }

  const count = `${totalCount} ${label}${totalCount === 1 ? "" : "s"}`;

  return (
    <nav className="row-between" style={{ marginTop: 12 }} aria-label="Pages">
      <p className="muted-text">{totalPages > 1 ? `Page ${page} of ${totalPages}, ${count}` : count}</p>
      {totalPages > 1 ? (
        <div className="actions-cell">
          <button
            type="button"
            className="outline-btn"
            onClick={() => onPageChange(Math.max(1, page - 1))}
            disabled={page <= 1}
          >
            Previous
          </button>
          <button
            type="button"
            className="outline-btn"
            onClick={() => onPageChange(Math.min(totalPages, page + 1))}
            disabled={page >= totalPages}
          >
            Next
          </button>
        </div>
      ) : null}
    </nav>
  );
}
