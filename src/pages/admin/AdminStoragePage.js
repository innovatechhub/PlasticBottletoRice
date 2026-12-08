import { useState } from "react";
import { Link } from "react-router-dom";
import { PackageCheck, PackagePlus } from "lucide-react";
import { useData } from "../../app/DataContext";
import { AdminSection, LoadErrorNotice, StatusBadge } from "../../components/admin/AdminUI";
import ConfirmDialog from "../../components/admin/ConfirmDialog";
import { LOW_RICE_KG, STORAGE_WARNING_RATIO } from "../../admin/alerts";
import { formatKg } from "../../utils/format";

const MAX_RESTOCK_KG = 1000;

export default function AdminStoragePage() {
  const { system, actions, syncErrors } = useData();

  const [restockOpen, setRestockOpen] = useState(false);
  const [restockKg, setRestockKg] = useState("");
  const [restocking, setRestocking] = useState(false);
  const [restockError, setRestockError] = useState("");
  const [confirmEmpty, setConfirmEmpty] = useState(false);
  const [emptying, setEmptying] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const rice = Number(system.riceStock) || 0;
  const capacity = Number(system.maxBottleCapacity) || 0;
  const stored = Number(system.bottleStorage) || 0;
  const ratio = capacity > 0 ? stored / capacity : 0;

  const riceState =
    rice <= 0
      ? { tone: "critical", label: "Out of stock", note: "Residents can't redeem until rice is restocked." }
      : rice <= LOW_RICE_KG
        ? { tone: "warning", label: "Low stock", note: `At or below ${formatKg(LOW_RICE_KG)}.` }
        : { tone: "good", label: "In stock", note: "Available for redemptions." };

  const storageState =
    ratio >= 1
      ? { tone: "critical", label: "Full" }
      : ratio >= STORAGE_WARNING_RATIO
        ? { tone: "warning", label: "Nearly full" }
        : { tone: "good", label: "Has room" };

  const handleRestock = async (event) => {
    event.preventDefault();
    if (restocking) return;
    const amount = Number(restockKg);
    setRestockError("");
    setNotice("");
    if (!(amount > 0)) {
      setRestockError("Enter how many kilograms of rice you added.");
      return;
    }
    if (amount > MAX_RESTOCK_KG) {
      setRestockError(`That's more than ${MAX_RESTOCK_KG} kg in one go. Check the amount.`);
      return;
    }
    setRestocking(true);
    const result = await actions.restockRice(amount);
    setRestocking(false);
    if (!result.ok) {
      setRestockError(result.error);
      return;
    }
    setNotice(`Added ${formatKg(amount)} of rice. Stock is now ${formatKg(rice + amount)}. It's recorded in the log.`);
    setRestockKg("");
    setRestockOpen(false);
  };

  const handleEmptied = async () => {
    setEmptying(true);
    setError("");
    setNotice("");
    const result = await actions.clearBottleStorage();
    setEmptying(false);
    setConfirmEmpty(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setNotice("Bottle count reset to 0. It's recorded in the log.");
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

      <div className="adm-two-col">
        <AdminSection title="Rice stock" description="Recorded amount for all bins. Goes down with each redemption.">
          <div className={`adm-big-stat adm-big-stat--${riceState.tone}`}>
            <p className="adm-big-stat__value">{rice <= 0 ? "Out of stock" : formatKg(rice)}</p>
            {rice > 0 ? <StatusBadge tone={riceState.tone}>{riceState.label}</StatusBadge> : null}
            <p className="adm-muted">{riceState.note}</p>
          </div>

          {restockOpen ? (
            <form className="adm-form adm-form--inset" onSubmit={handleRestock} aria-label="Record restock">
              <label className="adm-field">
                <span>Rice added (kg)</span>
                <input
                  className="adm-input adm-input--narrow"
                  type="number"
                  inputMode="decimal"
                  min="0.1"
                  step="0.1"
                  max={MAX_RESTOCK_KG}
                  value={restockKg}
                  onChange={(event) => setRestockKg(event.target.value)}
                  required
                />
              </label>
              {Number(restockKg) > 0 ? (
                <p className="adm-muted" aria-live="polite">
                  Stock goes from {formatKg(rice)} to {formatKg(rice + Number(restockKg))}.
                </p>
              ) : null}
              {restockError ? (
                <p className="adm-error" role="alert">
                  {restockError}
                </p>
              ) : null}
              <div className="adm-form__actions">
                <button type="submit" className="adm-btn adm-btn--primary" disabled={restocking}>
                  {restocking ? "Saving…" : "Add to stock"}
                </button>
                <button
                  type="button"
                  className="adm-btn adm-btn--secondary"
                  onClick={() => {
                    setRestockOpen(false);
                    setRestockKg("");
                    setRestockError("");
                  }}
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <div className="adm-form__actions">
              <button
                type="button"
                className="adm-btn adm-btn--primary"
                onClick={() => {
                  setNotice("");
                  setRestockOpen(true);
                }}
              >
                <PackagePlus />
                Record restock
              </button>
            </div>
          )}
          <p className="adm-muted adm-small">Not measured by a sensor. Record each delivery here.</p>
        </AdminSection>

        <AdminSection
          title="Bottle storage"
          description="Estimated: counted from saved bottles, not measured by a sensor."
        >
          <div className={`adm-big-stat adm-big-stat--${storageState.tone}`}>
            <p className="adm-big-stat__value">
              About {stored} <span className="adm-big-stat__unit">of {capacity} bottles</span>
            </p>
            <div className="adm-meter" aria-hidden="true">
              <span style={{ width: `${Math.min(100, ratio * 100)}%` }} />
            </div>
            <StatusBadge tone={storageState.tone}>{storageState.label}</StatusBadge>
          </div>
          <div className="adm-form__actions">
            <button
              type="button"
              className="adm-btn adm-btn--secondary"
              onClick={() => setConfirmEmpty(true)}
              disabled={stored === 0}
            >
              <PackageCheck />
              Mark bottles collected
            </button>
          </div>
          <p className="adm-muted adm-small">Use this after the bottles are taken out of the bins.</p>
        </AdminSection>
      </div>

      <p className="adm-muted">
        Each bin's own fill sensors are on the <Link className="adm-link" to="/admin/hardware">Hardware</Link> page.
      </p>

      {confirmEmpty ? (
        <ConfirmDialog
          title="Reset the bottle count to 0?"
          confirmLabel={emptying ? "Resetting…" : "Reset to 0"}
          busy={emptying}
          onConfirm={handleEmptied}
          onCancel={() => setConfirmEmpty(false)}
        >
          <p>
            Do this once the {stored} stored bottles have been collected. Residents' balances and
            lifetime totals don't change.
          </p>
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
