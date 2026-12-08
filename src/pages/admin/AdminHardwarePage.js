import { useMemo, useState } from "react";
import {
  Activity,
  Gauge,
  Magnet,
  Pencil,
  Plus,
  Scale,
  Settings2,
  Trash2,
  Wifi,
  DoorOpen,
} from "lucide-react";
import { useData } from "../../app/DataContext";
import {
  AdminSection,
  EmptyRow,
  LastSeen,
  LoadErrorNotice,
  StatusBadge,
} from "../../components/admin/AdminUI";
import AdminDialog from "../../components/admin/AdminDialog";
import ConfirmDialog from "../../components/admin/ConfirmDialog";
import MoreMenu from "../../components/admin/MoreMenu";
import {
  BIN_STATES,
  BIN_STATUS_THRESHOLDS,
  binStatusSummary,
  describeComponents,
  getBinStatus,
  levelReading,
} from "../../admin/binStatus";
import useNow from "../../admin/useNow";

const COMPONENT_TONE = { ok: "good", warning: "warning", fault: "critical", nodata: "neutral" };
const COMPONENT_ICON = {
  riceLevel: Gauge,
  bottleLevel: Gauge,
  metal: Magnet,
  bottleScale: Scale,
  riceScale: Scale,
  pusher: Settings2,
  riceGate: DoorOpen,
  wifi: Wifi,
};
const COMPONENT_LABEL = { ok: "OK", warning: "Check", fault: "Fault", nodata: "No data" };

// From the hardware design. The current firmware (caspstone_project) only uses
// GPIO 4/5 (bottle scale), 13 (pusher) and 14 (rice gate).
const PIN_MAP = [
  ["Bottle pusher servo", "GPIO 13", "Pushes accepted bottles", true],
  ["Rice gate servo", "GPIO 14", "Dispenses rice", true],
  ["Bottle load cell DOUT / SCK", "GPIO 4 / 5", "HX711 bottle scale", true],
  ["Rice ultrasonic TRIG / ECHO", "GPIO 18 / 34", "Rice hopper level", false],
  ["Bottle ultrasonic TRIG / ECHO", "GPIO 19 / 35", "Bottle bin level", false],
  ["Rice load cell DOUT / SCK", "GPIO 32 / 33", "HX711 rice scale", false],
  ["Metal detector", "GPIO 25", "Inductive reject sensor", false],
];

// Low rice and a full bottle bin are the levels that need someone to go to the bin.
const levelTone = (field, percent) => {
  if (field === "riceLevelPercent") return percent <= 10 ? "critical" : percent <= 25 ? "warning" : "";
  return percent >= 100 ? "critical" : percent >= 90 ? "warning" : "";
};

function Level({ reading, field }) {
  if (!reading.available) return <span className="adm-muted">No data</span>;
  const tone = levelTone(field, reading.percent);
  return (
    <span className="adm-level">
      <span className={`adm-meter adm-meter--inline${tone ? ` adm-meter--${tone}` : ""}`} aria-hidden="true">
        <span style={{ width: `${reading.percent}%` }} />
      </span>
      {reading.label}
      {tone ? <span className="adm-sr-only">{tone === "critical" ? " (urgent)" : " (check)"}</span> : null}
      {!reading.live ? <span className="adm-muted adm-small"> last known</span> : null}
    </span>
  );
}

export default function AdminHardwarePage() {
  const { system, users, actions, syncErrors } = useData();
  const now = useNow(15000);
  const readings = system.hardwareBins || {};
  const bins = system.bins || {};

  const binIds = useMemo(
    () => [...new Set([...Object.keys(system.bins || {}), ...Object.keys(system.hardwareBins || {})])].sort(),
    [system.bins, system.hardwareBins]
  );
  const [selectedId, setSelectedId] = useState("");
  const binId = binIds.includes(selectedId) ? selectedId : binIds[0] || "";
  const reading = readings[binId];
  const status = getBinStatus(reading, now);
  const summary = binStatusSummary(status, binId, now);
  const components = describeComponents(reading, status);
  const showLocation = binIds.some((id) => bins[id]?.location);

  const residents = useMemo(
    () => users.filter((u) => u.role === "user").sort((a, b) => a.name.localeCompare(b.name)),
    [users]
  );
  const emptyBin = { id: "", location: "", userId: "" };
  const [addOpen, setAddOpen] = useState(false);
  const [newBin, setNewBin] = useState(emptyBin);
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [binError, setBinError] = useState("");
  const [editing, setEditing] = useState(null); // { id, location, userId }
  const [editError, setEditError] = useState("");
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(null); // bin id
  const [removeBusy, setRemoveBusy] = useState(false);

  const openAdd = () => {
    setNewBin(emptyBin);
    setBinError("");
    setNotice("");
    setError("");
    setAddOpen(true);
  };

  const handleAddBin = async (event) => {
    event.preventDefault();
    if (adding) return;
    setNotice("");
    setBinError("");
    const assignedUser = residents.find((user) => user.id === newBin.userId);
    setAdding(true);
    const result = await actions.addBin(newBin.id, assignedUser?.id || "", assignedUser?.name || "", newBin.location);
    setAdding(false);
    if (!result.ok) {
      setBinError(result.error);
      return;
    }
    setNotice(`Bin ${newBin.id.trim()} added. It still needs its own device login before it can report in.`);
    setNewBin(emptyBin);
    setAddOpen(false);
  };

  const handleSaveBin = async (event) => {
    event.preventDefault();
    if (saving) return;
    setEditError("");
    setSaving(true);
    const result = await actions.updateBin(editing.id, { location: editing.location, userId: editing.userId });
    setSaving(false);
    if (!result.ok) {
      setEditError(result.error);
      return;
    }
    setNotice(`Saved ${editing.id}.`);
    setEditing(null);
  };

  const handleRemoveBin = async () => {
    setRemoveBusy(true);
    setNotice("");
    setError("");
    const result = await actions.removeBin(removing);
    setRemoveBusy(false);
    if (!result.ok) {
      setError(result.error);
      setRemoving(null);
      return;
    }
    setNotice(`Removed ${removing}. Residents can no longer choose it. Its history stays in the log.`);
    setRemoving(null);
  };

  return (
    <div className="adm-page">
      <LoadErrorNotice errors={syncErrors} sources={["bin_status"]} />
      {notice ? (
        <div className="adm-notice adm-notice--good" role="status">
          {notice}
        </div>
      ) : null}
      {error ? (
        <div className="adm-notice adm-notice--critical" role="alert">
          {error}
        </div>
      ) : null}

      <AdminSection
        title="Bins"
        description={`Status comes from each bin's latest update: Online within ${
          BIN_STATUS_THRESHOLDS.onlineWithinMs / 60000
        } min, Delayed within ${BIN_STATUS_THRESHOLDS.delayedWithinMs / 60000} min, otherwise Offline.`}
        actions={
          <button type="button" className="adm-btn adm-btn--primary" onClick={openAdd}>
            <Plus />
            Add bin
          </button>
        }
      >
        <div className="adm-table-wrap">
          <table className="adm-table adm-table--stack">
            <thead>
              <tr>
                <th scope="col">Bin</th>
                {showLocation ? <th scope="col">Location</th> : null}
                <th scope="col">Status</th>
                <th scope="col">Last seen</th>
                <th scope="col">Rice level</th>
                <th scope="col">Bottle level</th>
                <th scope="col">Assigned to</th>
                <th scope="col">
                  <span className="adm-sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {binIds.length === 0 ? (
                <EmptyRow colSpan={showLocation ? 8 : 7}>No bins yet. Use Add bin to register the first one.</EmptyRow>
              ) : (
                binIds.map((id) => {
                  const binStatus = getBinStatus(readings[id], now);
                  const meta = BIN_STATES[binStatus.state];
                  const registered = Boolean(bins[id]);
                  return (
                    <tr key={id} className={id === binId ? "is-selected" : undefined}>
                      <td className="adm-table__lead">
                        <strong>{id}</strong>
                        {!registered ? <span className="adm-muted adm-block adm-small">Reporting, not registered</span> : null}
                      </td>
                      {showLocation ? (
                        <td data-label="Location">{bins[id]?.location || <span className="adm-muted">—</span>}</td>
                      ) : null}
                      <td data-label="Status">
                        <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>
                      </td>
                      <td data-label="Last seen">
                        <LastSeen value={binStatus.lastSeen} now={now} />
                      </td>
                      <td data-label="Rice level">
                        <Level field="riceLevelPercent" reading={levelReading(readings[id], "riceLevelPercent", binStatus)} />
                      </td>
                      <td data-label="Bottle level">
                        <Level field="bottleLevelPercent" reading={levelReading(readings[id], "bottleLevelPercent", binStatus)} />
                      </td>
                      <td data-label="Assigned to">{bins[id]?.assignedUserName || "Unassigned"}</td>
                      <td className="adm-table__actions">
                        <div className="adm-row-actions">
                          <button
                            type="button"
                            className="adm-btn adm-btn--secondary adm-btn--small"
                            aria-pressed={id === binId}
                            onClick={() => setSelectedId(id)}
                          >
                            <Activity />
                            {id === binId ? "Showing" : "Diagnose"}
                          </button>
                          {registered ? (
                            <MoreMenu
                              label={`More actions for ${id}`}
                              items={[
                                {
                                  label: "Edit",
                                  icon: Pencil,
                                  onSelect: () => {
                                    setEditError("");
                                    setEditing({
                                      id,
                                      location: bins[id]?.location || "",
                                      userId: bins[id]?.assignedUserId || "",
                                    });
                                  },
                                },
                                { label: "Remove", icon: Trash2, danger: true, onSelect: () => setRemoving(id) },
                              ]}
                            />
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </AdminSection>

      {binId ? (
        <AdminSection title={`Diagnostics: ${binId}`}>
          <div className={`adm-notice adm-notice--${BIN_STATES[status.state].tone}`}>
            <StatusBadge tone={BIN_STATES[status.state].tone}>{BIN_STATES[status.state].label}</StatusBadge>{" "}
            {summary.text}
            {summary.nextStep ? <span className="adm-block adm-next-step">Next step: {summary.nextStep}</span> : null}
          </div>
          {!status.isLive && status.state !== "nodata" ? (
            <p className="adm-muted">Readings below are the last known values, not live.</p>
          ) : null}

          <ul className="adm-components">
            {components.map((item) => {
              const Icon = COMPONENT_ICON[item.key] || Settings2;
              return (
              <li key={item.key} className="adm-component">
                <div className="adm-component__head">
                  <span className="adm-component__icon" aria-hidden="true">
                    <Icon />
                  </span>
                  <span className="adm-component__name">{item.name}</span>
                  <StatusBadge tone={COMPONENT_TONE[item.state]}>{COMPONENT_LABEL[item.state]}</StatusBadge>
                </div>
                <p className="adm-component__summary">
                  {item.lastKnown ? <span className="adm-tag">Last known</span> : null}
                  {item.summary}
                </p>
                {item.value ? <p className="adm-muted adm-small">{item.value}</p> : null}
                {item.nextStep ? <p className="adm-next-step">Next step: {item.nextStep}</p> : null}
              </li>
              );
            })}
          </ul>

          <details className="adm-details">
            <summary>Technical details</summary>
            <h3 className="adm-subhead">Latest raw status ({binId})</h3>
            <pre className="adm-raw">{reading ? JSON.stringify(reading, null, 2) : "Nothing received yet."}</pre>
            <h3 className="adm-subhead">Pin map</h3>
            <p className="adm-muted adm-small">
              From the hardware design. Rows marked "Not in firmware" are not used by the current bin
              firmware.
            </p>
            <div className="adm-table-wrap">
              <table className="adm-table">
                <thead>
                  <tr>
                    <th scope="col">Component</th>
                    <th scope="col">Pins</th>
                    <th scope="col">Role</th>
                    <th scope="col">Firmware</th>
                  </tr>
                </thead>
                <tbody>
                  {PIN_MAP.map(([name, pins, role, inFirmware]) => (
                    <tr key={name}>
                      <td>{name}</td>
                      <td>
                        <code>{pins}</code>
                      </td>
                      <td>{role}</td>
                      <td>{inFirmware ? "Used" : <span className="adm-muted">Not in firmware</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </AdminSection>
      ) : null}

      {addOpen ? (
        <AdminDialog title="Add a bin" onClose={() => setAddOpen(false)} busy={adding}>
          <p className="adm-muted">Registers a bin ID so residents can use it. The bin also needs its own device login.</p>
          <form className="adm-form" onSubmit={handleAddBin}>
            <label className="adm-field">
              <span>Bin ID</span>
              <input
                className="adm-input"
                value={newBin.id}
                onChange={(event) => setNewBin((prev) => ({ ...prev, id: event.target.value }))}
                placeholder="e.g. bin_002"
                autoCapitalize="none"
                autoComplete="off"
                spellCheck={false}
                required
              />
            </label>
            <div className="adm-field">
              <label htmlFor="new-bin-location">Location (optional)</label>
              <input
                id="new-bin-location"
                className="adm-input"
                value={newBin.location}
                onChange={(event) => setNewBin((prev) => ({ ...prev, location: event.target.value }))}
                placeholder="e.g. Poblacion chapel"
                aria-describedby="new-bin-location-hint"
              />
              <small id="new-bin-location-hint">Residents see this as the bin's name when they pick one.</small>
            </div>
            <label className="adm-field">
              <span>Assign to resident (optional)</span>
              <select
                className="adm-input"
                value={newBin.userId}
                onChange={(event) => setNewBin((prev) => ({ ...prev, userId: event.target.value }))}
              >
                <option value="">Unassigned</option>
                {residents.map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.name}
                  </option>
                ))}
              </select>
            </label>
            {binError ? (
              <p className="adm-error" role="alert">
                {binError}
              </p>
            ) : null}
            <div className="adm-form__actions">
              <button type="button" className="adm-btn adm-btn--secondary" onClick={() => setAddOpen(false)} disabled={adding}>
                Cancel
              </button>
              <button type="submit" className="adm-btn adm-btn--primary" disabled={adding}>
                <Plus />
                {adding ? "Adding…" : "Add bin"}
              </button>
            </div>
          </form>
        </AdminDialog>
      ) : null}

      {editing ? (
        <AdminDialog title={`Edit ${editing.id}`} onClose={() => setEditing(null)} busy={saving}>
          <form className="adm-form" onSubmit={handleSaveBin}>
            <label className="adm-field">
              <span>Location</span>
              <input
                className="adm-input"
                value={editing.location}
                onChange={(event) => setEditing((prev) => ({ ...prev, location: event.target.value }))}
                placeholder="e.g. Poblacion chapel"
              />
            </label>
            <label className="adm-field">
              <span>Assigned to</span>
              <select
                className="adm-input"
                value={editing.userId}
                onChange={(event) => setEditing((prev) => ({ ...prev, userId: event.target.value }))}
              >
                <option value="">Unassigned</option>
                {residents.map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.name}
                  </option>
                ))}
              </select>
            </label>
            {editError ? (
              <p className="adm-error" role="alert">
                {editError}
              </p>
            ) : null}
            <div className="adm-form__actions">
              <button type="button" className="adm-btn adm-btn--secondary" onClick={() => setEditing(null)} disabled={saving}>
                Cancel
              </button>
              <button type="submit" className="adm-btn adm-btn--primary" disabled={saving}>
                {saving ? "Saving…" : "Save bin"}
              </button>
            </div>
          </form>
        </AdminDialog>
      ) : null}

      {removing ? (
        <ConfirmDialog
          title={`Remove ${removing}?`}
          confirmLabel={removeBusy ? "Removing…" : `Remove ${removing}`}
          danger
          busy={removeBusy}
          onConfirm={handleRemoveBin}
          onCancel={() => setRemoving(null)}
        >
          <p>
            Residents can no longer choose this bin. Bottles and redemptions already made there stay in the
            log. You can add it again later with the same ID.
          </p>
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
