import { useRef } from "react";
import AdminDialog from "./AdminDialog";

// Confirmation for consequential actions. Focus starts on Cancel so Enter never
// confirms by accident.
export default function ConfirmDialog({
  title,
  children,
  confirmLabel,
  danger = false,
  busy = false,
  onConfirm,
  onCancel,
}) {
  const cancelRef = useRef(null);

  return (
    <AdminDialog
      role="alertdialog"
      title={title}
      onClose={onCancel}
      busy={busy}
      initialFocusRef={cancelRef}
      actions={
        <>
          <button
            type="button"
            className="adm-btn adm-btn--secondary"
            ref={cancelRef}
            onClick={onCancel}
            disabled={busy}
          >
            Cancel
          </button>
          <button
            type="button"
            className={`adm-btn ${danger ? "adm-btn--danger" : "adm-btn--primary"}`}
            onClick={onConfirm}
            disabled={busy}
          >
            {confirmLabel}
          </button>
        </>
      }
    >
      {children}
    </AdminDialog>
  );
}
