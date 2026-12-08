import { useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  ArrowRight,
  Info,
  OctagonAlert,
  Package,
  Recycle,
  ShoppingBasket,
  Trash2,
  TriangleAlert,
  Users,
  Wheat,
} from "lucide-react";
import { useData } from "../../app/DataContext";
import { activitySeries, dayKey, RANGES, resolveRange } from "../../admin/activity";
import { buildAlerts, LOW_RICE_KG } from "../../admin/alerts";
import { getBinStatus } from "../../admin/binStatus";
import { counterCheck, ledgerByResident } from "../../admin/ledger";
import useNow from "../../admin/useNow";
import {
  AdminSection,
  EmptyRow,
  LoadErrorNotice,
  StatusBadge,
  TypeBadge,
} from "../../components/admin/AdminUI";
import DailyBarChart from "../../components/admin/DailyBarChart";
import { formatDate, formatDateTime, formatKg, formatKgChange } from "../../utils/format";

// Chart colours: the primary green for bottles, rice amber for redemptions.
const CHART_COLORS = { bottles: "#176b3a", rice: "#c2841a" };
const SEVERITY_ICON = { critical: OctagonAlert, warning: TriangleAlert, info: Info };
const SEVERITY_LABEL = { critical: "Urgent", warning: "Check", info: "Info" };

// Preset ranges as a tab group, plus From and To dates for Custom. Lives in the URL.
function ActivityRange({ range, onPreset, onCustom }) {
  const today = dayKey(new Date());
  return (
    <div className="adm-range">
      <div className="adm-chips" role="group" aria-label="Date range">
        {RANGES.map((option) => (
          <button
            key={option.value}
            type="button"
            className={`adm-chip${range.key === option.value ? " is-active" : ""}`}
            aria-pressed={range.key === option.value}
            onClick={() => onPreset(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
      {range.key === "custom" ? (
        <div className="adm-range__custom">
          <label className="adm-field">
            <span>From</span>
            <input
              type="date"
              className="adm-input"
              value={dayKey(range.from)}
              max={dayKey(range.to)}
              onChange={(event) => event.target.value && onCustom({ from: event.target.value })}
            />
          </label>
          <label className="adm-field">
            <span>To</span>
            <input
              type="date"
              className="adm-input"
              value={dayKey(range.to)}
              min={dayKey(range.from)}
              max={today}
              onChange={(event) => event.target.value && onCustom({ to: event.target.value })}
            />
          </label>
        </div>
      ) : null}
    </div>
  );
}

function MetricCard({ label, scope, value, sub, tone, icon: Icon, children }) {
  return (
    <div className={`adm-metric${tone ? ` adm-metric--${tone}` : ""}`}>
      <div className="adm-metric__head">
        <p className="adm-metric__label">{label}</p>
        {Icon ? <Icon /> : null}
      </div>
      <p className="adm-metric__value">{value}</p>
      {sub ? <p className="adm-metric__sub">{sub}</p> : null}
      <p className="adm-metric__scope">{scope}</p>
      {children}
    </div>
  );
}

export default function AdminDashboardPage() {
  const { users, transactions, notifications = [], system, syncErrors } = useData();
  const now = useNow();
  const [searchParams, setSearchParams] = useSearchParams();

  const residents = useMemo(() => users.filter((u) => u.role === "user"), [users]);
  const alerts = useMemo(
    () => buildAlerts({ system, users, transactions, notifications, now }),
    [system, users, transactions, notifications, now]
  );
  const check = useMemo(
    () => counterCheck({ system, residents, transactions }),
    [system, residents, transactions]
  );
  const ledger = useMemo(() => ledgerByResident(transactions), [transactions]);
  const range = useMemo(() => resolveRange(searchParams, now), [searchParams, now]);
  const activity = useMemo(() => activitySeries(transactions, range.from, range.to), [transactions, range]);
  const series = activity.buckets;
  const per = activity.weekly ? "week" : "day";

  // Other query parameters (none today) are kept; only the range ones change.
  const setRangeParams = (next) => {
    const params = new URLSearchParams(searchParams);
    ["range", "from", "to"].forEach((key) => params.delete(key));
    Object.entries(next).forEach(([key, value]) => params.set(key, value));
    setSearchParams(params, { replace: true });
  };
  const choosePreset = (value) =>
    value === "custom"
      ? setRangeParams({ range: "custom", from: dayKey(range.from), to: dayKey(range.to) })
      : setRangeParams({ range: value });
  const chooseCustom = (change) =>
    setRangeParams({ range: "custom", from: dayKey(range.from), to: dayKey(range.to), ...change });

  const binIds = Object.keys(system.bins || {});
  const binCounts = binIds.reduce((counts, binId) => {
    const { state } = getBinStatus(system.hardwareBins?.[binId], now);
    counts[state] = (counts[state] || 0) + 1;
    return counts;
  }, {});

  const riceStock = Number(system.riceStock) || 0;
  const capacity = Number(system.maxBottleCapacity) || 0;
  const stored = Number(system.bottleStorage) || 0;
  const storagePercent = capacity > 0 ? Math.min(100, (stored / capacity) * 100) : 0;

  const redemptions = transactions.filter((tx) => tx.type === "redeem" && tx.status !== "declined");
  const riceRedeemed = redemptions.reduce((sum, tx) => sum + Math.abs(Number(tx.riceDeltaKg) || 0), 0);

  const barangays = useMemo(() => {
    const groups = new Map();
    residents.forEach((user) => {
      const name = user.barangay || "No barangay";
      const group = groups.get(name) || { name, residents: 0, bottles: 0, earnedKg: 0, balanceKg: 0 };
      const entry = ledger.get(user.id);
      group.residents += 1;
      group.bottles += entry?.bottles || 0;
      group.earnedKg += entry?.earnedKg || 0;
      group.balanceKg += Number(user.weightKg) || 0;
      groups.set(name, group);
    });
    return [...groups.values()].sort((a, b) => b.earnedKg - a.earnedKg);
  }, [residents, ledger]);

  const recent = transactions.slice(0, 8);

  return (
    <div className="adm-page">
      <LoadErrorNotice errors={syncErrors} sources={["users", "transactions", "bin_status"]} />

      <AdminSection title="Needs attention" className="adm-attention">
        {alerts.length === 0 ? (
          <p className="adm-all-clear">
            <StatusBadge tone="good">No issues found</StatusBadge>
            Rice is in stock, every bin reports in, and the totals match the transaction log.
          </p>
        ) : (
          <ul className="adm-alert-list">
            {alerts.map((alert) => {
              const Icon = SEVERITY_ICON[alert.severity];
              return (
                <li key={alert.id} className={`adm-alert-item adm-alert-item--${alert.severity}`}>
                  <span className="adm-alert-item__icon" aria-hidden="true">
                    <Icon />
                  </span>
                  <div className="adm-alert-item__text">
                    <span className="adm-sr-only">{SEVERITY_LABEL[alert.severity]}:</span>
                    <strong>{alert.title}</strong>
                    <span>{alert.detail}</span>
                  </div>
                  {alert.to.startsWith("#") ? (
                    <a className="adm-btn adm-btn--secondary adm-btn--small" href={alert.to}>
                      {alert.linkLabel}
                      <ArrowRight />
                    </a>
                  ) : (
                    <Link className="adm-btn adm-btn--secondary adm-btn--small" to={alert.to}>
                      {alert.linkLabel}
                      <ArrowRight />
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </AdminSection>

      <div className="adm-metrics">
        <MetricCard
          icon={Wheat}
          label="Rice stock"
          scope="Current, all bins"
          value={riceStock <= 0 ? "Out of stock" : formatKg(riceStock)}
          tone={riceStock <= 0 ? "critical" : riceStock <= LOW_RICE_KG ? "warning" : undefined}
          sub={
            riceStock <= 0
              ? "Residents can't redeem until rice is restocked."
              : riceStock <= LOW_RICE_KG
                ? `Low: at or below ${formatKg(LOW_RICE_KG)}. Restock on the Storage page.`
                : "Available for redemptions"
          }
        />
        <MetricCard icon={Trash2} label="Bins" scope="Registered" value={binIds.length}>
          <p className="adm-metric__badges">
            {["online", "delayed", "offline", "nodata"]
              .filter((state) => binCounts[state])
              .map((state) => (
                <StatusBadge
                  key={state}
                  tone={{ online: "good", delayed: "warning", offline: "critical", nodata: "neutral" }[state]}
                >
                  {binCounts[state]} {{ online: "online", delayed: "delayed", offline: "offline", nodata: "no data" }[state]}
                </StatusBadge>
              ))}
          </p>
        </MetricCard>
        <MetricCard
          icon={Package}
          label="Bottle storage"
          scope="Estimated"
          value={`${stored} / ${capacity}`}
          tone={storagePercent >= 90 ? "warning" : undefined}
          sub="Counted from saved bottles, not measured by a sensor"
        >
          <div className="adm-meter" aria-hidden="true">
            <span style={{ width: `${storagePercent}%` }} />
          </div>
        </MetricCard>
        <MetricCard
          icon={Users}
          label="Residents"
          scope="Registered now"
          value={residents.length.toLocaleString()}
          sub={`${residents.filter((u) => !u.barangay).length} without a barangay`}
        />
        <MetricCard
          icon={Recycle}
          label="Bottles recycled"
          scope="Lifetime, stored counter"
          value={(Number(system.totalItemsRecycled) || 0).toLocaleString()}
          sub={`${formatKg(system.totalWeightRecycledKg)} of plastic`}
        />
        <MetricCard
          icon={ShoppingBasket}
          label="Rice redeemed"
          scope="Lifetime, from log"
          value={formatKg(riceRedeemed)}
          sub={`${redemptions.length} redemption${redemptions.length === 1 ? "" : "s"}, refunded ones excluded`}
        />
      </div>

      <AdminSection
        title="Activity"
        description={`${formatDate(range.from)} to ${formatDate(range.to)}${
          activity.weekly ? ", by week" : ""
        }. From the transaction log. Hover a bar for the exact value.`}
        actions={<ActivityRange range={range} onPreset={choosePreset} onCustom={chooseCustom} />}
      >
        <div className="adm-chart-grid">
          <DailyBarChart
            title={`Bottles saved per ${per}`}
            total={`${activity.totals.bottles.toLocaleString()} bottle${activity.totals.bottles === 1 ? "" : "s"}`}
            days={series.map((day) => ({ ...day, value: day.bottles }))}
            color={CHART_COLORS.bottles}
            integer
            formatValue={(value, axis) => (axis ? String(Math.round(value)) : `${value} bottle${value === 1 ? "" : "s"}`)}
          />
          <DailyBarChart
            title={`Rice redeemed per ${per}`}
            total={formatKg(activity.totals.riceKg)}
            days={series.map((day) => ({ ...day, value: day.riceKg }))}
            color={CHART_COLORS.rice}
            formatValue={(value) => formatKg(value)}
          />
        </div>
        <details className="adm-details">
          <summary>Show as table</summary>
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th scope="col">{activity.weekly ? "Week" : "Day"}</th>
                  <th scope="col" className="adm-num">Bottles saved</th>
                  <th scope="col" className="adm-num">Rice redeemed</th>
                </tr>
              </thead>
              <tbody>
                {series.map((day) => (
                  <tr key={day.key}>
                    <td>{day.longLabel}</td>
                    <td className="adm-num">{day.bottles}</td>
                    <td className="adm-num">{formatKg(day.riceKg)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </AdminSection>

      <AdminSection title="Barangays" description="Lifetime figures from the transaction log; balance is current.">
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead>
              <tr>
                <th scope="col">Barangay</th>
                <th scope="col" className="adm-num">Residents</th>
                <th scope="col" className="adm-num">Bottles</th>
                <th scope="col" className="adm-num">Plastic</th>
                <th scope="col" className="adm-num">Balance</th>
              </tr>
            </thead>
            <tbody>
              {barangays.length === 0 ? (
                <EmptyRow colSpan={5}>No residents yet.</EmptyRow>
              ) : (
                barangays.map((group) => (
                  <tr key={group.name}>
                    <td>
                      {group.name === "No barangay" ? (
                        <StatusBadge tone="warning">No barangay</StatusBadge>
                      ) : (
                        group.name
                      )}
                    </td>
                    <td className="adm-num">{group.residents}</td>
                    <td className="adm-num">{group.bottles}</td>
                    <td className="adm-num">{formatKg(group.earnedKg)}</td>
                    <td className="adm-num">{formatKg(group.balanceKg)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </AdminSection>

      <AdminSection
        id="data-check"
        title="Data check"
        description="Read-only. Compares the stored counters with what the transaction log adds up to."
      >
        <p className="adm-data-check__status">
          {check.matches ? (
            <StatusBadge tone="good">All three agree</StatusBadge>
          ) : (
            <StatusBadge tone="warning">They differ. Nothing has been changed.</StatusBadge>
          )}
        </p>
        {/* Open when the figures differ; one line is enough when they agree. */}
        <details className="adm-details" open={!check.matches}>
          <summary>{check.matches ? "Show the figures" : "Figures"}</summary>
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead>
              <tr>
                <th scope="col">Lifetime total</th>
                <th scope="col" className="adm-num">System counter</th>
                <th scope="col" className="adm-num">Residents' counters</th>
                <th scope="col" className="adm-num">Transaction log</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">Bottles</th>
                <td className="adm-num">{check.bottles.system}</td>
                <td className="adm-num">{check.bottles.residents}</td>
                <td className="adm-num">{check.bottles.ledger}</td>
              </tr>
              <tr>
                <th scope="row">Plastic weight</th>
                <td className="adm-num">{formatKg(check.weightKg.system)}</td>
                <td className="adm-num">{formatKg(check.weightKg.residents)}</td>
                <td className="adm-num">{formatKg(check.weightKg.ledger)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        </details>
      </AdminSection>

      <AdminSection
        title="Recent activity"
        actions={
          <Link className="adm-btn adm-btn--secondary adm-btn--small" to="/admin/logs">
            All logs
            <ArrowRight />
          </Link>
        }
      >
        <div className="adm-table-wrap">
          <table className="adm-table adm-table--stack">
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col">Resident</th>
                <th scope="col">Type</th>
                <th scope="col" className="adm-num">Balance change</th>
              </tr>
            </thead>
            <tbody>
              {recent.length === 0 ? (
                <EmptyRow colSpan={4}>No activity yet. Bottle saves and redemptions appear here.</EmptyRow>
              ) : (
                recent.map((tx) => (
                  <tr key={tx.id}>
                    <td data-label="Date">{formatDateTime(tx.timestamp)}</td>
                    <td className="adm-table__lead">{tx.userName}</td>
                    <td data-label="Type">
                      <TypeBadge tx={tx} />
                    </td>
                    <td data-label="Balance change" className="adm-num">
                      {tx.type === "system" ? "—" : formatKgChange(tx.kgDelta)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </AdminSection>
    </div>
  );
}
