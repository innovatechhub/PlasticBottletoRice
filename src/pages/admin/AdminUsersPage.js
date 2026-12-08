import { useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Pencil, Search, Trash2, UserPlus } from "lucide-react";
import { useData } from "../../app/DataContext";
import { tibiaoBarangays } from "../../constants/tibiaoBarangays";
import Pagination from "../../components/Pagination";
import { AdminSection, EmptyRow, LoadErrorNotice, StatusBadge } from "../../components/admin/AdminUI";
import AdminDialog from "../../components/admin/AdminDialog";
import ConfirmDialog from "../../components/admin/ConfirmDialog";
import MoreMenu from "../../components/admin/MoreMenu";
import { balanceDiffers, ledgerByResident } from "../../admin/ledger";
import useNow from "../../admin/useNow";
import { USERNAME_RULES, isUsernameLogin } from "../../services/firebaseClient";
import { formatKg, formatRelative, formatDateTime, toDate } from "../../utils/format";

const emptyNewUser = {
  name: "",
  username: "",
  barangay: "",
  password: "",
};

const PAGE_SIZE = 10;
const ACTIVE_WITHIN_DAYS = 30;
const MIN_REDEEM_KG = 0.5;

// Username logins are stored as <username>@<project>.firebaseapp.com; older accounts use a real email.
const usernameOf = (user) =>
  user.username || (isUsernameLogin(user.email) ? String(user.email).split("@")[0] : "");
const realEmailOf = (user) => (user.email && !isUsernameLogin(user.email) ? user.email : "");

const SORTS = {
  name: { label: "Name, A to Z", compare: (a, b) => a.name.localeCompare(b.name) },
  balance: { label: "Balance, highest first", compare: (a, b) => (b.weightKg || 0) - (a.weightKg || 0) },
  lifetime: {
    label: "Plastic recycled, most first",
    compare: (a, b) => (b.totalRecycledWeightKg || 0) - (a.totalRecycledWeightKg || 0),
  },
  activity: {
    label: "Last activity, newest first",
    compare: (a, b) => String(b.lastActivity || "").localeCompare(String(a.lastActivity || "")),
  },
};

// Filters live in the URL, so a filtered list survives a reload and can be shared.
function filtersFromParams(params) {
  const barangay = params.get("barangay") || "";
  const balance = params.get("check") === "balance" ? "differs" : params.get("balance") || "";
  const sort = params.get("sort") || "name";
  return {
    search: params.get("q") || "",
    barangay: barangay === "missing" ? "__missing" : barangay,
    activity: params.get("activity") || "",
    balance,
    sort: SORTS[sort] ? sort : "name",
  };
}

function paramsFromFilters(filters) {
  const params = {};
  if (filters.search) params.q = filters.search;
  if (filters.barangay) params.barangay = filters.barangay === "__missing" ? "missing" : filters.barangay;
  if (filters.activity) params.activity = filters.activity;
  if (filters.balance) params.balance = filters.balance;
  if (filters.sort !== "name") params.sort = filters.sort;
  return params;
}

export default function AdminUsersPage() {
  const { users, transactions, actions, syncErrors } = useData();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const now = useNow();

  const [newUser, setNewUser] = useState(emptyNewUser);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);
  const [pendingDelete, setPendingDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const filters = useMemo(() => filtersFromParams(searchParams), [searchParams]);

  const ledger = useMemo(() => ledgerByResident(transactions), [transactions]);

  const residents = useMemo(
    () =>
      users
        .filter((user) => user.role === "user")
        .map((user) => {
          const entry = ledger.get(user.id);
          return {
            ...user,
            username: usernameOf(user),
            realEmail: realEmailOf(user),
            lastActivity: entry?.lastActivity || null,
            balanceDiffers: balanceDiffers(user, entry),
          };
        }),
    [users, ledger]
  );

  const barangayOptions = useMemo(() => {
    const present = residents.map((user) => user.barangay).filter(Boolean);
    return [...new Set([...tibiaoBarangays, ...present])].sort((a, b) => a.localeCompare(b));
  }, [residents]);

  const filtered = useMemo(() => {
    const query = filters.search.trim().toLowerCase();
    const activeSince = now - ACTIVE_WITHIN_DAYS * 24 * 60 * 60 * 1000;
    return residents
      .filter((user) => {
        if (query) {
          const haystack = [user.name, user.username, user.realEmail, user.barangay, user.id]
            .filter(Boolean)
            .join(" ")
            .toLowerCase();
          if (!haystack.includes(query)) return false;
        }
        if (filters.barangay === "__missing" && user.barangay) return false;
        if (filters.barangay && filters.barangay !== "__missing" && user.barangay !== filters.barangay) {
          return false;
        }
        const last = toDate(user.lastActivity);
        if (filters.activity === "active" && !(last && last.getTime() >= activeSince)) return false;
        if (filters.activity === "inactive" && last && last.getTime() >= activeSince) return false;
        if (filters.activity === "never" && last) return false;
        if (filters.balance === "redeemable" && (user.weightKg || 0) < MIN_REDEEM_KG) return false;
        if (filters.balance === "zero" && (user.weightKg || 0) > 0) return false;
        if (filters.balance === "differs" && !user.balanceDiffers) return false;
        return true;
      })
      .sort(SORTS[filters.sort].compare);
  }, [residents, filters, now]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const paged = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const setFilter = (key, value) => {
    setSearchParams(paramsFromFilters({ ...filters, [key]: value }), { replace: true });
    setPage(1);
  };
  const clearFilters = () => {
    setSearchParams(paramsFromFilters({ ...filters, search: "", barangay: "", activity: "", balance: "" }), {
      replace: true,
    });
    setPage(1);
  };
  const filtersActive = filters.search || filters.barangay || filters.activity || filters.balance;

  const openCreateForm = () => {
    setCreateError("");
    setShowCreateForm(true);
  };
  const closeCreateForm = () => {
    setShowCreateForm(false);
    setCreateError("");
  };

  const handleCreateUser = async (event) => {
    event.preventDefault();
    if (creating) return;
    setCreateError("");
    setStatus("");
    setError("");
    setCreating(true);
    const result = await actions.addUser({ ...newUser });
    setCreating(false);
    if (!result.ok) {
      setCreateError(result.error);
      return;
    }
    setStatus(
      `Created an account for ${result.user.name}. Give them their username, ${result.user.username}, and the password you set.`
    );
    setNewUser(emptyNewUser);
    setShowCreateForm(false);
  };

  const confirmDelete = async () => {
    const { id, name } = pendingDelete;
    setDeleting(true);
    setError("");
    setStatus("");
    const result = await actions.deleteUser(id);
    setDeleting(false);
    setPendingDelete(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setStatus(`Deleted ${name}. Their login can no longer access any data.`);
  };

  return (
    <div className="adm-page">
      <LoadErrorNotice errors={syncErrors} sources={["users", "transactions"]} />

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
        title={`${residents.length} resident${residents.length === 1 ? "" : "s"}`}
        description="Bottles and plastic are lifetime totals. Balance is what they can redeem now."
        actions={
          <button type="button" className="adm-btn adm-btn--primary" onClick={openCreateForm}>
            <UserPlus />
            Add resident
          </button>
        }
      >
        <div className="adm-filters" role="search" aria-label="Filter residents">
          <label className="adm-field adm-field--grow">
            <span>Search</span>
            <span className="adm-search">
              <Search />
              <input
                type="search"
                className="adm-input"
                value={filters.search}
                onChange={(e) => setFilter("search", e.target.value)}
                placeholder="Name, username or barangay"
              />
            </span>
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
          <label className="adm-field">
            <span>Activity</span>
            <select className="adm-input" value={filters.activity} onChange={(e) => setFilter("activity", e.target.value)}>
              <option value="">Any</option>
              <option value="active">Active in last {ACTIVE_WITHIN_DAYS} days</option>
              <option value="inactive">Not active in {ACTIVE_WITHIN_DAYS} days</option>
              <option value="never">No activity yet</option>
            </select>
          </label>
          <label className="adm-field">
            <span>Balance</span>
            <select className="adm-input" value={filters.balance} onChange={(e) => setFilter("balance", e.target.value)}>
              <option value="">Any</option>
              <option value="redeemable">Can redeem (500 g or more)</option>
              <option value="zero">Zero</option>
              <option value="differs">Differs from transaction log</option>
            </select>
          </label>
          <label className="adm-field">
            <span>Sort by</span>
            <select className="adm-input" value={filters.sort} onChange={(e) => setFilter("sort", e.target.value)}>
              {Object.entries(SORTS).map(([key, sort]) => (
                <option key={key} value={key}>
                  {sort.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <p className="adm-muted adm-result-count" aria-live="polite">
          Showing {filtered.length} of {residents.length}
        </p>

        <div className="adm-table-wrap">
          <table className="adm-table adm-table--stack">
            <thead>
              <tr>
                <th scope="col">Resident</th>
                <th scope="col">Username</th>
                <th scope="col">Barangay</th>
                <th scope="col" className="adm-num">Bottles</th>
                <th scope="col" className="adm-num">Plastic</th>
                <th scope="col" className="adm-num">Balance</th>
                <th scope="col">Last activity</th>
                <th scope="col">
                  <span className="adm-sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <EmptyRow colSpan={8}>
                  {residents.length === 0
                    ? "No residents yet. Use Add resident to create the first account."
                    : "No residents match these filters."}
                  {filtersActive && residents.length > 0 ? (
                    <button type="button" className="adm-btn adm-btn--link" onClick={clearFilters}>
                      Clear filters
                    </button>
                  ) : null}
                </EmptyRow>
              ) : (
                paged.map((user) => (
                  <tr key={user.id}>
                    <td className="adm-table__lead">
                      <strong>{user.name}</strong>
                      {user.realEmail ? (
                        <span className="adm-muted adm-block adm-small adm-break">{user.realEmail}</span>
                      ) : null}
                      {user.balanceDiffers ? (
                        <span className="adm-block">
                          <StatusBadge tone="warning">Balance differs from log</StatusBadge>
                        </span>
                      ) : null}
                    </td>
                    <td data-label="Username">{user.username || "—"}</td>
                    <td data-label="Barangay">
                      {user.barangay ? user.barangay : <StatusBadge tone="warning">Missing</StatusBadge>}
                    </td>
                    <td data-label="Bottles" className="adm-num">
                      {user.recycledItemCount ?? 0}
                    </td>
                    <td data-label="Plastic" className="adm-num">
                      {formatKg(user.totalRecycledWeightKg)}
                    </td>
                    <td data-label="Balance" className="adm-num">
                      {formatKg(user.weightKg)}
                    </td>
                    <td data-label="Last activity">
                      {user.lastActivity ? (
                        <span title={formatDateTime(user.lastActivity)}>{formatRelative(user.lastActivity, now)}</span>
                      ) : (
                        <span className="adm-muted">None yet</span>
                      )}
                    </td>
                    <td className="adm-table__actions">
                      <div className="adm-row-actions">
                        <Link
                          to={`/admin/users/${user.id}`}
                          className="adm-btn adm-btn--secondary adm-btn--small"
                          aria-label={`View ${user.name}`}
                        >
                          View
                        </Link>
                        <MoreMenu
                          label={`More actions for ${user.name}`}
                          items={[
                            {
                              label: "Edit details",
                              icon: Pencil,
                              onSelect: () => navigate(`/admin/users/${user.id}?edit=details`),
                            },
                            {
                              label: "Delete",
                              icon: Trash2,
                              danger: true,
                              onSelect: () => setPendingDelete({ id: user.id, name: user.name }),
                            },
                          ]}
                        />
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <Pagination
          page={currentPage}
          totalPages={totalPages}
          totalCount={filtered.length}
          onPageChange={setPage}
          label="resident"
        />
      </AdminSection>

      {pendingDelete ? (
        <ConfirmDialog
          title={`Delete ${pendingDelete.name}?`}
          confirmLabel={deleting ? "Deleting…" : `Delete ${pendingDelete.name}`}
          danger
          busy={deleting}
          onConfirm={confirmDelete}
          onCancel={() => setPendingDelete(null)}
        >
          <p>
            Their resident profile is removed, so their login can no longer see any data. Their past
            transactions stay in the logs.
          </p>
          <p>This can't be undone from the app.</p>
        </ConfirmDialog>
      ) : null}

      {showCreateForm ? (
        <AdminDialog title="Add resident" onClose={closeCreateForm} busy={creating} wide>
          <form className="adm-form adm-form--grid" onSubmit={handleCreateUser}>
            <label className="adm-field">
              <span>Full name</span>
              <input
                className="adm-input"
                value={newUser.name}
                onChange={(event) => setNewUser((prev) => ({ ...prev, name: event.target.value }))}
                autoComplete="off"
                required
              />
            </label>
            <label className="adm-field">
              <span>Barangay</span>
              <select
                className="adm-input"
                value={newUser.barangay}
                onChange={(event) => setNewUser((prev) => ({ ...prev, barangay: event.target.value }))}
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
            <div className="adm-field">
              <label htmlFor="new-username">Username</label>
              <input
                id="new-username"
                className="adm-input"
                type="text"
                value={newUser.username}
                onChange={(event) =>
                  setNewUser((prev) => ({ ...prev, username: event.target.value.toLowerCase() }))
                }
                placeholder="e.g. juan.delacruz"
                pattern="[a-z0-9][a-z0-9._\-]{2,29}"
                title={USERNAME_RULES}
                autoCapitalize="none"
                autoComplete="off"
                spellCheck={false}
                aria-describedby="new-username-hint"
                required
              />
              <small id="new-username-hint" className="adm-muted adm-small">
                {USERNAME_RULES}
              </small>
            </div>
            <div className="adm-field">
              <label htmlFor="new-password">Password</label>
              <input
                id="new-password"
                className="adm-input"
                type="text"
                minLength={6}
                autoComplete="new-password"
                spellCheck={false}
                value={newUser.password}
                onChange={(event) => setNewUser((prev) => ({ ...prev, password: event.target.value }))}
                aria-describedby="new-password-hint"
                required
              />
              <small id="new-password-hint" className="adm-muted adm-small">
                At least 6 characters. Shown so you can read it out to the resident.
              </small>
            </div>
            {createError ? (
              <p className="adm-error adm-form__full" role="alert">
                {createError}
              </p>
            ) : null}
            <div className="adm-form__actions adm-form__full">
              <button type="button" className="adm-btn adm-btn--secondary" onClick={closeCreateForm} disabled={creating}>
                Cancel
              </button>
              <button className="adm-btn adm-btn--primary" type="submit" disabled={creating}>
                {creating ? "Creating account…" : "Create account"}
              </button>
            </div>
          </form>
        </AdminDialog>
      ) : null}
    </div>
  );
}
