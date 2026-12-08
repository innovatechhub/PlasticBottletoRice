import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Check, Download, Search, Undo2, X } from "lucide-react";
import { useData } from "../../app/DataContext";
import Pagination from "../../components/Pagination";
import { AdminSection, EmptyRow, LoadErrorNotice, StatusBadge, TypeBadge } from "../../components/admin/AdminUI";
import ConfirmDialog from "../../components/admin/ConfirmDialog";
import { unconfirmedDispenses } from "../../admin/alerts";
import { downloadCsv, toCsv } from "../../admin/csv";
import { formatDateTime, formatKg, formatKgChange, toDate } from "../../utils/format";

const PAGE_SIZE = 15;

const TYPES = [
  { value: "all", label: "All" },
  { value: "bottle", label: "Bottles" },
  { value: "redeem", label: "Redemptions" },
  { value: "adjust", label: "Adjustments" },
  { value: "system", label: "System" },
];
const TYPE_VALUES = new Set(TYPES.map((type) => type.value));

// Bottle entries name the bin in their text ("… via bin_001 …"); transactions have no bin field.
const binFromDetails = (details) => {
  const match = /via ([A-Za-z0-9_-]+)/.exec(details || "");
  return match ? match[1] : "";
};

// Details without what other columns already show.
function shortDetails(tx) {
  if (tx.type === "bottle") {
    const count = Number(tx.bottleDelta ?? tx.amount) || 0;
    const bin = binFromDetails(tx.details);
    return `${count} bottle${count === 1 ? "" : "s"}${bin ? ` at ${bin}` : ""}`;
  }
  if (tx.type === "redeem") return tx.declineReason ? `Refunded: ${tx.declineReason}` : "";
  return tx.details || "";
}

const startOfDay = (value) => (value ? new Date(`${value}T00:00:00`).getTime() : null);
const endOfDay = (value) => (value ? new Date(`${value}T23:59:59.999`).getTime() : null);

const emptyFilters = { type: "all", search: "", from: "", to: "", barangay: "" };

export default function AdminLogsPage() {
  const { transactions, users, notifications = [], actions, syncErrors } = useData();
  const [searchParams] = useSearchParams();
  // Links from notifications and alerts arrive with ?type= and ?q=.
  const [filters, setFilters] = useState(() => ({
    ...emptyFilters,
    type: TYPE_VALUES.has(searchParams.get("type")) ? searchParams.get("type") : "all",
    search: searchParams.get("q") || "",
  }));
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);
  const [pending, setPending] = useState(null); // { kind: "refund" | "received", tx }
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const barangayByUserId = useMemo(() => {
    const map = new Map();
    users.forEach((user) => map.set(user.id, user.barangay || ""));
    return map;
  }, [users]);

  const barangayOptions = useMemo(
    () => [...new Set(users.map((u) => u.barangay).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
    [users]
  );

  // Redemptions the bin never confirmed, keyed by transaction id.
  const unconfirmed = useMemo(
    () => new Map(unconfirmedDispenses({ transactions, notifications }).map((item) => [item.tx.id, item])),
    [transactions, notifications]
  );

  const runAction = async () => {
    const { kind, tx } = pending;
    setBusy(true);
    setError("");
    setStatus("");
    const result =
      kind === "refund"
        ? await actions.declineRedemption(tx.id, reason)
        : await actions.confirmDispense(tx.id);
    setBusy(false);
    setPending(null);
    setReason("");
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setStatus(
      kind === "refund"
        ? `Refunded ${formatKg(Math.abs(tx.riceDeltaKg))} to ${tx.userName}. They'll see it in their history.`
        : `Marked ${tx.userName}'s rice as received. No refund was made.`
    );
  };

  const matchesNonType = useMemo(() => {
    const query = filters.search.trim().toLowerCase();
    const from = startOfDay(filters.from);
    const to = endOfDay(filters.to);
    return (tx) => {
      if (query && !`${tx.userName} ${tx.details}`.toLowerCase().includes(query)) return false;
      const time = toDate(tx.timestamp)?.getTime();
      if (from !== null && !(time >= from)) return false;
      if (to !== null && !(time <= to)) return false;
      if (filters.barangay === "__missing" && (tx.type === "system" || barangayByUserId.get(tx.userId))) {
        return false;
      }
      if (filters.barangay && filters.barangay !== "__missing" && barangayByUserId.get(tx.userId) !== filters.barangay) {
        return false;
      }
      return true;
    };
  }, [filters.search, filters.from, filters.to, filters.barangay, barangayByUserId]);

  const counts = useMemo(() => {
    const result = { all: 0, bottle: 0, redeem: 0, adjust: 0, system: 0 };
    transactions.forEach((tx) => {
      if (!matchesNonType(tx)) return;
      result.all += 1;
      if (result[tx.type] !== undefined) result[tx.type] += 1;
    });
    return result;
  }, [transactions, matchesNonType]);

  const filtered = useMemo(
    () => transactions.filter((tx) => (filters.type === "all" || tx.type === filters.type) && matchesNonType(tx)),
    [transactions, filters.type, matchesNonType]
  );

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const paged = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const setFilter = (key, value) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
    setPage(1);
  };
  const filtersActive = filters.search || filters.from || filters.to || filters.barangay || filters.type !== "all";

  const exportCsv = () => {
    const csv = toCsv(
      [
        { label: "Date", value: (tx) => tx.timestamp },
        { label: "Resident", value: (tx) => tx.userName },
        { label: "Barangay", value: (tx) => barangayByUserId.get(tx.userId) || "" },
        { label: "Type", value: (tx) => tx.type },
        { label: "Status", value: (tx) => tx.status },
        { label: "Bottles", value: (tx) => (tx.type === "bottle" ? tx.bottleDelta ?? tx.amount : "") },
        { label: "Balance change (kg)", value: (tx) => (tx.type === "system" ? "" : Number(tx.kgDelta).toFixed(3)) },
        { label: "Rice (kg)", value: (tx) => (tx.type === "redeem" ? Math.abs(Number(tx.riceDeltaKg)).toFixed(3) : "") },
        { label: "Details", value: (tx) => tx.declineReason || tx.details },
      ],
      filtered
    );
    const stamp = new Date().toISOString().slice(0, 10);
    downloadCsv(`ecorice-logs-${stamp}.csv`, csv);
  };


  return (
    <div className="adm-page">
      <LoadErrorNotice errors={syncErrors} sources={["transactions", "users"]} />
      {status ? (
        <div className="adm-notice adm-notice--good" role="status">
          {status}
        </div>
      ) : null}
      {error ? (
        <div className="adm-notice adm-notice--critical" role="alert">
          {error}
        </div>
      ) : null}

      <AdminSection
        title="Transaction log"
        description="Every bottle save, redemption, balance adjustment and system change."
        actions={
          <button
            type="button"
            className="adm-btn adm-btn--secondary"
            onClick={exportCsv}
            disabled={filtered.length === 0}
          >
            <Download />
            Export CSV ({filtered.length})
          </button>
        }
      >
        <div className="adm-chips" role="group" aria-label="Type">
          {TYPES.map((type) => (
            <button
              key={type.value}
              type="button"
              className={`adm-chip${filters.type === type.value ? " is-active" : ""}`}
              aria-pressed={filters.type === type.value}
              onClick={() => setFilter("type", type.value)}
            >
              {type.label}
              <span className="adm-chip__count">{counts[type.value]}</span>
            </button>
          ))}
        </div>

        <div className="adm-filters" role="search" aria-label="Filter logs">
          <label className="adm-field adm-field--grow">
            <span>Search</span>
            <span className="adm-search">
              <Search />
              <input
                type="search"
                className="adm-input"
                value={filters.search}
                onChange={(e) => setFilter("search", e.target.value)}
                placeholder="Resident or details"
              />
            </span>
          </label>
          <label className="adm-field">
            <span>From</span>
            <input type="date" className="adm-input" value={filters.from} max={filters.to || undefined} onChange={(e) => setFilter("from", e.target.value)} />
          </label>
          <label className="adm-field">
            <span>To</span>
            <input type="date" className="adm-input" value={filters.to} min={filters.from || undefined} onChange={(e) => setFilter("to", e.target.value)} />
          </label>
          <label className="adm-field">
            <span>Barangay</span>
            <select className="adm-input" value={filters.barangay} onChange={(e) => setFilter("barangay", e.target.value)}>
              <option value="">All barangays</option>
              <option value="__missing">Missing barangay</option>
              {barangayOptions.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          {filtersActive ? (
            <button
              type="button"
              className="adm-btn adm-btn--link adm-filters__clear"
              onClick={() => {
                setFilters(emptyFilters);
                setPage(1);
              }}
            >
              <X />
              Clear filters
            </button>
          ) : null}
        </div>

        <div className="adm-table-wrap">
          <table className="adm-table adm-table--stack">
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col">Resident</th>
                <th scope="col">Barangay</th>
                <th scope="col">Type</th>
                <th scope="col">Details</th>
                <th scope="col" className="adm-num">Balance change</th>
                <th scope="col" className="adm-num">Rice</th>
                <th scope="col">
                  <span className="adm-sr-only">Action</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <EmptyRow colSpan={8}>
                  {transactions.length === 0 ? "No activity yet." : "No logs match these filters."}
                </EmptyRow>
              ) : (
                paged.map((tx) => {
                  const barangay = barangayByUserId.get(tx.userId);
                  const needsDecision = tx.type === "redeem" && tx.status !== "declined" && unconfirmed.has(tx.id);
                  return (
                    <tr key={tx.id} className={needsDecision ? "is-flagged" : undefined}>
                      <td className="adm-nowrap" data-label="Date">
                        {formatDateTime(tx.timestamp)}
                      </td>
                      <td className="adm-table__lead">{tx.userName}</td>
                      <td data-label="Barangay">
                        {tx.type === "system" ? "—" : barangay || <span className="adm-muted">Missing</span>}
                      </td>
                      <td data-label="Type">
                        <span className="adm-badges">
                          <TypeBadge tx={tx} />
                          {needsDecision ? <StatusBadge tone="warning">Not confirmed by bin</StatusBadge> : null}
                        </span>
                      </td>
                      <td data-label="Details" className="adm-details-cell">
                        {shortDetails(tx) || "—"}
                      </td>
                      <td data-label="Balance change" className="adm-num">
                        {tx.type === "system" ? "—" : formatKgChange(tx.kgDelta)}
                      </td>
                      <td data-label="Rice" className="adm-num">
                        {tx.type === "redeem" ? formatKg(Math.abs(tx.riceDeltaKg)) : "—"}
                      </td>
                      <td className="adm-table__actions">
                        {tx.type === "redeem" && tx.status !== "declined" ? (
                          <div className="adm-row-actions">
                            {needsDecision ? (
                              <button
                                type="button"
                                className="adm-btn adm-btn--secondary adm-btn--small"
                                aria-label={`Rice received by ${tx.userName} on ${formatDateTime(tx.timestamp)}`}
                                onClick={() => setPending({ kind: "received", tx })}
                              >
                                <Check />
                                Rice received
                              </button>
                            ) : null}
                            <button
                              type="button"
                              className="adm-btn adm-btn--danger-outline adm-btn--small"
                              aria-label={`Refund redemption by ${tx.userName} on ${formatDateTime(tx.timestamp)}`}
                              onClick={() => setPending({ kind: "refund", tx })}
                            >
                              <Undo2 />
                              Refund
                            </button>
                          </div>
                        ) : null}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {filtered.length === 0 && filtersActive ? null : (
          <Pagination
            page={currentPage}
            totalPages={totalPages}
            totalCount={filtered.length}
            onPageChange={setPage}
            label="log"
          />
        )}
      </AdminSection>

      {pending?.kind === "refund" ? (
        <ConfirmDialog
          title={`Refund ${pending.tx.userName}'s ${formatKg(Math.abs(pending.tx.riceDeltaKg))}?`}
          confirmLabel={busy ? "Refunding…" : "Refund to balance"}
          danger
          busy={busy}
          onConfirm={runAction}
          onCancel={() => {
            setPending(null);
            setReason("");
          }}
        >
          <p>
            {formatKg(Math.abs(pending.tx.kgDelta))} goes back to their balance and the rice goes back into
            stock. Do this when no rice came out of the bin.
          </p>
          <label className="adm-field">
            <span>Reason (optional, the resident sees it)</span>
            <input
              className="adm-input"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. The bin jammed and no rice came out"
            />
          </label>
        </ConfirmDialog>
      ) : null}

      {pending?.kind === "received" ? (
        <ConfirmDialog
          title={`Did ${pending.tx.userName} get their rice?`}
          confirmLabel={busy ? "Saving…" : "Yes, rice received"}
          busy={busy}
          onConfirm={runAction}
          onCancel={() => setPending(null)}
        >
          <p>
            The bin didn't confirm this {formatKg(Math.abs(pending.tx.riceDeltaKg))} dispense. Mark it as received
            only after checking with the resident. Nothing is refunded.
          </p>
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
