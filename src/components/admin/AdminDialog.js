import { useEffect, useId, useRef } from "react";
import { X } from "lucide-react";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// The admin modal. Focus moves in (to `initialFocusRef`, else the first field),
// Tab stays inside, Esc or a click outside closes it, and focus returns to the opener.
// `onClose` is skipped while `busy`, so a save in progress can't be abandoned halfway.
export default function AdminDialog({
  title,
  role = "dialog",
  onClose,
  busy = false,
  initialFocusRef,
  children,
  actions,
  wide = false,
}) {
  const titleId = useId();
  const bodyId = useId();
  const dialogRef = useRef(null);
  const closeRef = useRef(onClose);
  const busyRef = useRef(busy);
  closeRef.current = onClose;
  busyRef.current = busy;

  const requestClose = () => {
    if (!busyRef.current) closeRef.current();
  };

  useEffect(() => {
    const opener = document.activeElement;
    const target =
      initialFocusRef?.current || dialogRef.current?.querySelector(FOCUSABLE) || dialogRef.current;
    target?.focus();
    document.body.classList.add("portal-modal-lock");
    return () => {
      document.body.classList.remove("portal-modal-lock");
      opener?.focus?.();
    };
    // Runs once per opening; later prop changes must not move focus.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleKeyDown = (event) => {
    if (event.key === "Escape") {
      event.stopPropagation();
      requestClose();
      return;
    }
    if (event.key !== "Tab") return;
    const items = [...dialogRef.current.querySelectorAll(FOCUSABLE)];
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && (document.activeElement === first || document.activeElement === dialogRef.current)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  return (
    <div
      className="adm-dialog-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) requestClose();
      }}
    >
      <div
        ref={dialogRef}
        className={`adm-dialog${wide ? " adm-dialog--wide" : ""}`}
        role={role}
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        aria-busy={busy || undefined}
        tabIndex={-1}
        onKeyDown={handleKeyDown}
      >
        <h2 id={titleId} className="adm-dialog__title">
          {title}
        </h2>
        <div id={bodyId} className="adm-dialog__body">
          {children}
        </div>
        {actions ? <div className="adm-dialog__actions">{actions}</div> : null}
        {/* Last in the DOM so focus starts on the first field, drawn top-right. */}
        {role === "alertdialog" ? null : (
          <button
            type="button"
            className="adm-btn adm-btn--ghost adm-btn--small adm-btn--icon adm-dialog__close"
            aria-label="Close"
            onClick={requestClose}
            disabled={busy}
          >
            <X />
          </button>
        )}
      </div>
    </div>
  );
}
