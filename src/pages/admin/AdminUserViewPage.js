import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { QRCodeCanvas } from "qrcode.react";
import { ArrowLeft, Copy, Download, KeyRound, Pencil, Printer, Scale } from "lucide-react";
import { useData } from "../../app/DataContext";
import { tibiaoBarangays } from "../../constants/tibiaoBarangays";
import Pagination from "../../components/Pagination";
import { AdminSection, EmptyRow, LoadErrorNotice, StatusBadge, TypeBadge } from "../../components/admin/AdminUI";
import ConfirmDialog from "../../components/admin/ConfirmDialog";
import { balanceDiffers, ledgerByResident } from "../../admin/ledger";
import useNow from "../../admin/useNow";
import { displayLoginId, isUsernameLogin } from "../../services/firebaseClient";
import { formatDate, formatDateTime, formatKg, formatKgChange, formatRelative } from "../../utils/format";
import { APP_URL_MISSING, householdQrValue } from "../../utils/qr";

const PAGE_SIZE = 10;
const RESIDENT_TYPES = new Set(["bottle", "redeem", "adjust"]);

const escapeHtml = (text) =>
  String(text ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const round3 = (value) => Math.round(value * 1000) / 1000;

function Summary({ label, scope, value }) {
  return (
    <div className="adm-summary__item">
      <dt>
        {label}
        <span className="adm-metric__scope">{scope}</span>
      </dt>
      <dd>{value}</dd>
    </div>
  );
}

const emptyAdjustment = { direction: "add", amountKg: "", reason: "" };

export default function AdminUserViewPage() {
  const { userId } = useParams();
  const [searchParams] = useSearchParams();
  const { users, transactions, system, actions, syncErrors } = useData();
  const now = useNow();

  const household = useMemo(
    () => users.find((u) => u.id === userId && u.role === "user") || null,
    [users, userId]
  );
  const ledgerEntry = useMemo(() => ledgerByResident(transactions).get(userId), [transactions, userId]);

  const assignedBinIds = useMemo(
    () =>
      Object.entries(system?.bins || {})
        .filter(([, bin]) => bin?.assignedUserId === userId)
        .map(([binId]) => binId),
    [system, userId]
  );

  const logs = useMemo(
    () => transactions.filter((t) => t.userId === userId && RESIDENT_TYPES.has(t.type)),
    [transactions, userId]
  );

  const [logsPage, setLogsPage] = useState(1);
  const logsTotalPages = Math.max(1, Math.ceil(logs.length / PAGE_SIZE));
  const logsCurrentPage = Math.min(logsPage, logsTotalPages);
  const pagedLogs = logs.slice((logsCurrentPage - 1) * PAGE_SIZE, logsCurrentPage * PAGE_SIZE);

  // Opened straight into editing from the Residents list's "Edit details".
  const [editOpen, setEditOpen] = useState(() => searchParams.get("edit") === "details");
  const [editForm, setEditForm] = useState(() => ({
    name: household?.name || "",
    barangay: household?.barangay || "",
  }));
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [editError, setEditError] = useState("");

  const [adjustOpen, setAdjustOpen] = useState(false);
  const [adjustment, setAdjustment] = useState(emptyAdjustment);
  const [adjusting, setAdjusting] = useState(false);
  const [adjustError, setAdjustError] = useState("");
  const [reconcileOpen, setReconcileOpen] = useState(false);
  const [reconcileReason, setReconcileReason] = useState("Recording an earlier balance edit");
  const [reconcileError, setReconcileError] = useState("");

  const [resetOpen, setResetOpen] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [resetting, setResetting] = useState(false);
  const [resetStatus, setResetStatus] = useState("");
  const [resetError, setResetError] = useState("");
  const [copied, setCopied] = useState("");

  const qrRef = useRef(null);
  const qrValue = householdQrValue(userId);

  // Opened with ?edit=details before the profile finished loading: fill the form once it arrives.
  useEffect(() => {
    if (household && editOpen && !editForm.name) {
      setEditForm({ name: household.name, barangay: household.barangay || "" });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [household]);

  const openEdit = () => {
    setEditForm({ name: household.name, barangay: household.barangay || "" });
    setNotice("");
    setEditError("");
    setResetOpen(false);
    setEditOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (saving) return;
    setEditError("");
    setNotice("");
    setSaving(true);
    const result = await actions.updateUser(userId, editForm);
    setSaving(false);
    if (!result.ok) {
      setEditError(result.error);
      return;
    }
    setNotice("Details saved.");
    setEditOpen(false);
  };

  const balanceKg = Number(household?.weightKg) || 0;
  const amount = Number(adjustment.amountKg) || 0;
  const deltaKg = round3(adjustment.direction === "add" ? amount : -amount);
  const balanceAfter = round3(balanceKg + deltaKg);

  const handleAdjust = async (e) => {
    e.preventDefault();
    if (adjusting) return;
    setAdjustError("");
    setNotice("");
    setAdjusting(true);
    const result = await actions.adjustBalance(userId, { deltaKg, reason: adjustment.reason });
    setAdjusting(false);
    if (!result.ok) {
      setAdjustError(result.error);
      return;
    }
    setNotice(`Balance ${deltaKg > 0 ? "increased" : "reduced"} by ${formatKg(Math.abs(deltaKg))}. It's recorded in the log.`);
    setAdjustment(emptyAdjustment);
    setAdjustOpen(false);
  };

  const gapKg = round3(balanceKg - (ledgerEntry?.balanceKg || 0));
  const handleReconcile = async () => {
    setReconcileError("");
    setAdjusting(true);
    const result = await actions.adjustBalance(userId, {
      deltaKg: gapKg,
      reason: reconcileReason,
      applyToBalance: false,
    });
    setAdjusting(false);
    if (!result.ok) {
      setReconcileError(result.error);
      return;
    }
    setReconcileOpen(false);
    setNotice("The difference is now recorded in the log. The balance didn't change.");
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    setResetStatus("");
    setResetError("");
    setResetting(true);
    const result = await actions.resetResidentPassword(userId, newPassword);
    setResetting(false);
    if (!result.ok) {
      setResetError(result.error);
      return;
    }
    setNewPassword("");
    setResetOpen(false);
    setResetStatus(`Password updated. ${household.name} was signed out and must use the new password.`);
  };

  const copy = async (text, what) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(`${what} copied.`);
    } catch {
      setCopied(`Couldn't copy. Select the ${what.toLowerCase()} and copy it manually.`);
    }
  };

  const handleDownloadQR = () => {
    const canvas = qrRef.current?.querySelector("canvas");
    if (!canvas) return;
    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = `${household?.name || "resident"}-qr.png`;
    a.click();
  };

  const handlePrintQR = () => {
    const canvas = qrRef.current?.querySelector("canvas");
    if (!canvas) return;
    const dataUrl = canvas.toDataURL("image/png");
    const win = window.open("", "_blank");
    if (!win) return;
    win.document.write(`
      <html><head><title>QR code: ${escapeHtml(household?.name)}</title>
      <style>body{display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:100vh;font-family:sans-serif;gap:16px}
      img{width:260px;height:260px}p{color:#444;font-size:14px;margin:0}</style></head>
      <body><img src="${dataUrl}" alt="" /><p><strong>${escapeHtml(household?.name)}</strong></p><p>Username: ${escapeHtml(displayLoginId(household))}</p><p>Scan to open EcoRice sign-in</p></body></html>
    `);
    win.document.close();
    win.focus();
    win.print();
  };

  if (!household) {
    return (
      <div className="adm-page">
        <LoadErrorNotice errors={syncErrors} sources={["users"]} />
        <AdminSection title="Resident not found">
          <p className="adm-muted">This resident doesn't exist or was deleted.</p>
          <Link to="/admin/users" className="adm-link">
            Back to Residents
          </Link>
        </AdminSection>
      </div>
    );
  }

  const realEmail = household.email && !isUsernameLogin(household.email) ? household.email : "";
  const differs = balanceDiffers(household, ledgerEntry);

  return (
    <div className="adm-page">
      <LoadErrorNotice errors={syncErrors} sources={["users", "transactions"]} />

      <div className="adm-profile-head">
        <Link to="/admin/users" className="adm-back">
          <ArrowLeft />
          Residents
        </Link>
        <h2 className="adm-profile-head__name">{household.name}</h2>
        <p className="adm-muted">
          {household.barangay || "No barangay"}. Joined {formatDate(household.createdAt)}
        </p>
      </div>

      {notice ? (
        <div className="adm-notice adm-notice--good" role="status">
          {notice}
        </div>
      ) : null}

      <AdminSection className="adm-summary-section">
        <dl className="adm-summary">
          <Summary label="Balance" scope="Current" value={formatKg(household.weightKg)} />
          <Summary label="Plastic recycled" scope="Lifetime" value={formatKg(household.totalRecycledWeightKg)} />
          <Summary label="Bottles" scope="Lifetime" value={(household.recycledItemCount ?? 0).toLocaleString()} />
          <Summary label="Rice redeemed" scope="From log" value={formatKg(ledgerEntry?.redeemedKg || 0)} />
          <Summary
            label="Last activity"
            scope="From log"
            value={ledgerEntry?.lastActivity ? formatRelative(ledgerEntry.lastActivity, now) : "None yet"}
          />
        </dl>
        {differs ? (
          <div className="adm-section__foot adm-differs">
            <p>
              <StatusBadge tone="warning">Balance differs from the log</StatusBadge> The log adds up to{" "}
              {formatKg(ledgerEntry?.balanceKg || 0)}, {formatKg(Math.abs(gapKg))}{" "}
              {gapKg > 0 ? "less" : "more"} than the balance. It was probably edited by hand before
              edits were logged.
            </p>
            <button type="button" className="adm-btn adm-btn--secondary adm-btn--small" onClick={() => setReconcileOpen(true)}>
              <Scale />
              Record the difference
            </button>
          </div>
        ) : null}
        <div className="adm-section__foot">
          {!adjustOpen ? (
            <button
              type="button"
              className="adm-btn adm-btn--secondary adm-btn--small"
              onClick={() => {
                setAdjustError("");
                setAdjustOpen(true);
              }}
            >
              <Scale />
              Adjust balance
            </button>
          ) : (
            <form className="adm-form adm-form--inset" onSubmit={handleAdjust} aria-label="Adjust balance">
              <fieldset className="adm-segmented">
                <legend className="adm-sr-only">Change</legend>
                {[
                  ["add", "Add to balance"],
                  ["remove", "Remove from balance"],
                ].map(([value, label]) => (
                  <label key={value} className={adjustment.direction === value ? "is-active" : undefined}>
                    <input
                      type="radio"
                      name="adjust-direction"
                      value={value}
                      checked={adjustment.direction === value}
                      onChange={() => setAdjustment((p) => ({ ...p, direction: value }))}
                    />
                    {label}
                  </label>
                ))}
              </fieldset>
              <label className="adm-field">
                <span>Amount (kg)</span>
                <input
                  className="adm-input adm-input--narrow"
                  type="number"
                  inputMode="decimal"
                  min="0.001"
                  step="0.001"
                  value={adjustment.amountKg}
                  onChange={(e) => setAdjustment((p) => ({ ...p, amountKg: e.target.value }))}
                  required
                />
              </label>
              <div className="adm-field">
                <label htmlFor="adjust-reason">Reason</label>
                <input
                  id="adjust-reason"
                  className="adm-input"
                  value={adjustment.reason}
                  onChange={(e) => setAdjustment((p) => ({ ...p, reason: e.target.value }))}
                  placeholder="e.g. Bottles counted by hand at the barangay hall"
                  aria-describedby="adjust-reason-hint"
                  required
                />
                <small id="adjust-reason-hint" className="adm-muted adm-small">
                  The resident sees this in their history.
                </small>
              </div>
              <p className="adm-muted" aria-live="polite">
                {amount > 0
                  ? `Balance goes from ${formatKg(balanceKg)} to ${formatKg(Math.max(0, balanceAfter))}.`
                  : `Current balance: ${formatKg(balanceKg)}.`}
              </p>
              {adjustError ? (
                <p className="adm-error" role="alert">
                  {adjustError}
                </p>
              ) : null}
              <div className="adm-form__actions">
                <button type="submit" className="adm-btn adm-btn--primary" disabled={adjusting}>
                  {adjusting ? "Saving…" : "Save adjustment"}
                </button>
                <button
                  type="button"
                  className="adm-btn adm-btn--secondary"
                  onClick={() => {
                    setAdjustOpen(false);
                    setAdjustment(emptyAdjustment);
                    setAdjustError("");
                  }}
                >
                  Cancel
                </button>
              </div>
            </form>
          )}
        </div>
      </AdminSection>

      <div className="adm-two-col adm-two-col--wide-left">
        <AdminSection
          title="Details"
          actions={
            !editOpen ? (
              <button type="button" className="adm-btn adm-btn--secondary adm-btn--small" onClick={openEdit}>
                <Pencil />
                Edit details
              </button>
            ) : null
          }
        >
          {!editOpen ? (
            <dl className="adm-dl">
              <div>
                <dt>Name</dt>
                <dd>{household.name}</dd>
              </div>
              <div>
                <dt>Username</dt>
                <dd>{displayLoginId(household)}</dd>
              </div>
              {realEmail ? (
                <div>
                  <dt>Email</dt>
                  <dd>{realEmail}</dd>
                </div>
              ) : null}
              <div>
                <dt>Barangay</dt>
                <dd>{household.barangay || <StatusBadge tone="warning">Missing</StatusBadge>}</dd>
              </div>
              <div>
                <dt>Assigned bins</dt>
                <dd>{assignedBinIds.length > 0 ? assignedBinIds.join(", ") : "None"}</dd>
              </div>
              <div>
                <dt>Joined</dt>
                <dd>{formatDate(household.createdAt)}</dd>
              </div>
              <div>
                <dt>Password</dt>
                <dd>
                  {!resetOpen ? (
                    <button
                      type="button"
                      className="adm-btn adm-btn--link"
                      onClick={() => {
                        setResetOpen(true);
                        setResetStatus("");
                        setResetError("");
                      }}
                    >
                      <KeyRound />
                      Set a new password
                    </button>
                  ) : (
                    "Setting a new password"
                  )}
                </dd>
              </div>
            </dl>
          ) : (
            <form className="adm-form" onSubmit={handleSave} aria-label="Edit details">
              <label className="adm-field">
                <span>Name</span>
                <input
                  className="adm-input"
                  value={editForm.name}
                  onChange={(e) => setEditForm((p) => ({ ...p, name: e.target.value }))}
                  required
                />
              </label>
              <label className="adm-field">
                <span>Barangay</span>
                <select
                  className="adm-input"
                  value={editForm.barangay}
                  onChange={(e) => setEditForm((p) => ({ ...p, barangay: e.target.value }))}
                  required
                >
                  <option value="">Select barangay</option>
                  {tibiaoBarangays.map((barangay) => (
                    <option key={barangay} value={barangay}>
                      {barangay}
                    </option>
                  ))}
                </select>
              </label>
              <p className="adm-muted adm-small">To change the balance, use Adjust balance above so it's logged.</p>
              {editError ? (
                <p className="adm-error" role="alert">
                  {editError}
                </p>
              ) : null}
              <div className="adm-form__actions">
                <button type="submit" className="adm-btn adm-btn--primary" disabled={saving}>
                  {saving ? "Saving…" : "Save details"}
                </button>
                <button
                  type="button"
                  className="adm-btn adm-btn--secondary"
                  onClick={() => {
                    setEditOpen(false);
                    setEditError("");
                  }}
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          {!editOpen && resetOpen ? (
            <form className="adm-form adm-form--inset" onSubmit={handleResetPassword}>
              <label className="adm-field">
                <span>New password (at least 6 characters)</span>
                <input
                  className="adm-input"
                  type="text"
                  minLength={6}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                />
              </label>
              {resetError ? (
                <p className="adm-error" role="alert">
                  {resetError}
                </p>
              ) : null}
              <div className="adm-form__actions">
                <button type="submit" className="adm-btn adm-btn--primary" disabled={resetting}>
                  {resetting ? "Saving…" : "Save password"}
                </button>
                <button
                  type="button"
                  className="adm-btn adm-btn--secondary"
                  onClick={() => {
                    setResetOpen(false);
                    setNewPassword("");
                    setResetError("");
                  }}
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : null}
          {!editOpen && resetStatus ? (
            <p className="adm-muted" role="status">
              {resetStatus}
            </p>
          ) : null}

          <details className="adm-details">
            <summary>Technical details</summary>
            <dl className="adm-dl adm-dl--mono">
              <div>
                <dt>Resident ID</dt>
                <dd>
                  <code>{household.id}</code>
                  <button
                    type="button"
                    className="adm-btn adm-btn--ghost adm-btn--small adm-btn--icon"
                    onClick={() => copy(household.id, "Resident ID")}
                    aria-label="Copy"
                    title="Copy resident ID"
                  >
                    <Copy />
                  </button>
                </dd>
              </div>
              <div>
                <dt>Login email</dt>
                <dd>
                  <code>{household.email || "—"}</code>
                </dd>
              </div>
              <div>
                <dt>Created at</dt>
                <dd>
                  <code>{household.createdAt}</code>
                </dd>
              </div>
            </dl>
            {copied ? (
              <p className="adm-muted" role="status">
                {copied}
              </p>
            ) : null}
          </details>
        </AdminSection>

        <AdminSection title="QR code" description="Print it for the resident. Scanning it opens the EcoRice sign-in page.">
          <div className="adm-qr" ref={qrRef}>
            <QRCodeCanvas value={qrValue} size={180} bgColor="#ffffff" fgColor="#154212" level="M" includeMargin />
          </div>
          <p className="adm-qr__url">{qrValue}</p>
          {APP_URL_MISSING ? (
            <p className="adm-notice adm-notice--warning">
              This QR points to this computer. Set REACT_APP_PUBLIC_APP_URL before building for production.
            </p>
          ) : null}
          <div className="adm-form__actions">
            <button type="button" className="adm-btn adm-btn--primary" onClick={handlePrintQR}>
              <Printer />
              Print
            </button>
            <button type="button" className="adm-btn adm-btn--secondary" onClick={handleDownloadQR}>
              <Download />
              Download PNG
            </button>
          </div>
        </AdminSection>
      </div>

      <AdminSection title="Activity">
        <div className="adm-table-wrap">
          <table className="adm-table adm-table--stack">
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col">Type</th>
                <th scope="col">Details</th>
                <th scope="col" className="adm-num">Balance change</th>
                <th scope="col" className="adm-num">Rice</th>
              </tr>
            </thead>
            <tbody>
              {logs.length === 0 ? (
                <EmptyRow colSpan={5}>No bottles or redemptions yet.</EmptyRow>
              ) : (
                pagedLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="adm-table__lead">{formatDateTime(log.timestamp)}</td>
                    <td data-label="Type">
                      <TypeBadge tx={log} />
                    </td>
                    <td data-label="Details" className="adm-details-cell">
                      {log.type === "adjust" ? log.details : log.declineReason || "—"}
                    </td>
                    <td data-label="Balance change" className="adm-num">
                      {formatKgChange(log.kgDelta)}
                    </td>
                    <td data-label="Rice" className="adm-num">
                      {log.type === "redeem" ? formatKg(Math.abs(log.riceDeltaKg)) : "—"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <Pagination
          page={logsCurrentPage}
          totalPages={logsTotalPages}
          totalCount={logs.length}
          onPageChange={setLogsPage}
          label="record"
        />
      </AdminSection>

      {reconcileOpen ? (
        <ConfirmDialog
          title="Record the difference in the log?"
          confirmLabel={adjusting ? "Recording…" : `Record ${formatKgChange(gapKg)}`}
          busy={adjusting}
          onConfirm={handleReconcile}
          onCancel={() => {
            setReconcileOpen(false);
            setReconcileError("");
          }}
        >
          <p>
            Adds a {formatKgChange(gapKg)} adjustment to the log so it matches the current balance of{" "}
            {formatKg(balanceKg)}. The balance itself doesn't change.
          </p>
          <label className="adm-field">
            <span>Reason</span>
            <input className="adm-input" value={reconcileReason} onChange={(e) => setReconcileReason(e.target.value)} />
          </label>
          {reconcileError ? (
            <p className="adm-error" role="alert">
              {reconcileError}
            </p>
          ) : null}
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
