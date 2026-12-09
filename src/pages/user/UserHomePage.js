import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../app/AuthContext";
import { useData } from "../../app/DataContext";
import ActivityList from "../../components/ActivityList";
import BrandMark from "../../components/BrandMark";
import RiceBowl from "../../components/RiceBowl";
import Sheet from "../../components/Sheet";
import { formatBinName, formatKg } from "../../utils/format";
import { motionAllowed, useCountUp } from "../../utils/motion";
import { MIN_REDEEM_KG } from "../../utils/redeem";
import InsertBottleSession from "./InsertBottleSession";

// Phones show the first two (see resident.css); wide screens have room for all four.
const RECENT_COUNT = 4;

// The rice pours into the bowl once per app load, not on every return to Home.
let poured = false;
const POUR_MS = 900;
const GAIN_MS = 1600;

// Progress toward the smallest amount of rice the Redeem page offers.
function riceProgress(balanceKg, hasRedeemed) {
  if (balanceKg >= MIN_REDEEM_KG) {
    return { percent: 100, text: "Ready to redeem", ready: true };
  }
  return {
    percent: (balanceKg / MIN_REDEEM_KG) * 100,
    text: `${formatKg(MIN_REDEEM_KG - balanceKg)} to your ${hasRedeemed ? "next" : "first"} rice`,
    ready: false,
  };
}

export default function UserHomePage() {
  const { currentUser } = useAuth();
  const { transactions, system, actions } = useData();

  const availableBins = useMemo(() => Object.keys(system.bins || {}), [system.bins]);

  const [binPickerOpen, setBinPickerOpen] = useState(false);
  const [startError, setStartError] = useState("");
  const [sessionBinId, setSessionBinId] = useState("");
  // While a bottle session covers Home, Home keeps showing the balance from before it,
  // so the rise and the gain play when the resident comes back instead of out of sight.
  const [heldKg, setHeldKg] = useState(null);

  // The bin picker is a Sheet, which locks scrolling itself; the session needs it too.
  useEffect(() => {
    document.body.classList.toggle("portal-modal-lock", Boolean(sessionBinId));
    return () => {
      document.body.classList.remove("portal-modal-lock");
    };
  }, [sessionBinId]);

  const openSession = (binId) => {
    setBinPickerOpen(false);
    setStartError("");
    setHeldKg(Number(currentUser?.weightKg || 0));
    setSessionBinId(binId);
  };

  const handleInsertBottleClick = () => {
    if (sessionBinId) return;
    if (availableBins.length === 0) {
      setStartError("No bins are set up yet. Ask the barangay admin to add one.");
      return;
    }
    if (availableBins.length === 1) {
      openSession(availableBins[0]);
      return;
    }
    setBinPickerOpen(true);
  };

  const finalizeSession = useCallback(
    (weightsKg) => actions.finalizeBottleSession(currentUser.id, weightsKg, sessionBinId),
    [actions, currentUser, sessionBinId]
  );

  const closeSession = useCallback(() => {
    setHeldKg(null);
    setSessionBinId("");
  }, []);

  // Newest first, as stored.
  const myTransactions = useMemo(
    () => (currentUser ? transactions.filter((item) => item.userId === currentUser.id) : []),
    [transactions, currentUser]
  );

  const bottlesRecycled = useMemo(
    () =>
      myTransactions
        .filter((item) => item.type === "bottle")
        .reduce((sum, item) => sum + Number(item.amount || item.bottleDelta || 0), 0),
    [myTransactions]
  );

  const recycledKg = useMemo(
    () =>
      myTransactions
        .filter((item) => item.type === "bottle")
        .reduce((sum, item) => sum + Math.max(0, Number(item.kgDelta) || 0), 0),
    [myTransactions]
  );

  const redeemed = myTransactions.filter(
    (item) => item.type === "redeem" && item.status !== "declined"
  );
  const hasRedeemed = redeemed.length > 0;
  const riceKg = redeemed.reduce(
    (sum, item) => sum + Math.abs(Number(item.riceDeltaKg) || Number(item.kgDelta) || 0),
    0
  );
  const recent = myTransactions.slice(0, RECENT_COUNT);

  const balanceKg = Number(currentUser?.weightKg || 0);
  const displayKg = heldKg ?? balanceKg;

  const [pour] = useState(() => !poured && motionAllowed());
  useEffect(() => {
    poured = true;
  }, []);
  const shownKg = useCountUp(displayKg, { from: pour ? 0 : displayKg, duration: pour ? POUR_MS : 700 });

  // A balance that goes up while Home is on screen (bottles just saved) shows its gain.
  const previousKg = useRef(displayKg);
  const [gain, setGain] = useState(null); // { id, kg }
  useEffect(() => {
    const delta = displayKg - previousKg.current;
    previousKg.current = displayKg;
    if (delta <= 0.0005) return undefined;
    const id = Date.now();
    setGain({ id, kg: delta });
    const timer = setTimeout(() => setGain((current) => (current?.id === id ? null : current)), GAIN_MS);
    return () => clearTimeout(timer);
  }, [displayKg]);
  const progress = riceProgress(displayKg, hasRedeemed);
  const firstName = currentUser?.name?.split(" ")[0] || "";
  const isNew = myTransactions.length === 0 && balanceKg === 0;

  return (
    <div className={`eco-home${pour ? " eco-home--pour" : ""}`}>
      <div className="eco-home__inner">
        <div className="eco-home__top">
          <h1 className="eco-home__greeting">{firstName ? `Hi, ${firstName}` : "Hi"}</h1>
          <BrandMark size={26} className="eco-brand-mark eco-home__mark" />
        </div>

        <section className="eco-balance" aria-labelledby="balance-label">
          <p id="balance-label" className="eco-balance__label">
            Your balance
          </p>
          <p className="eco-balance__value">
            {/* The counting number is for the eye; screen readers get the settled value. */}
            <span className="eco-balance__num" aria-hidden="true">
              {formatKg(shownKg)}
              {gain ? (
                <span key={gain.id} className="eco-gain">
                  +{formatKg(gain.kg)}
                </span>
              ) : null}
            </span>
            <span className="eco-sr-only">{formatKg(balanceKg)}</span>
          </p>
          <p className="eco-sr-only" aria-live="polite">
            {gain ? `Balance up ${formatKg(gain.kg)}, now ${formatKg(balanceKg)}.` : ""}
          </p>

          <RiceBowl
            percent={progress.percent}
            full={progress.ready}
            label={`Progress to ${formatKg(MIN_REDEEM_KG)} of rice`}
            valueText={progress.text}
            pour={pour}
          />

          {progress.ready ? (
            <Link className="eco-btn eco-btn--soft eco-btn--block eco-balance__cta" to="/user/redeem">
              Redeem rice
            </Link>
          ) : (
            <p className="eco-balance__next">{progress.text}</p>
          )}

          <button
            type="button"
            className="eco-btn eco-btn--primary eco-btn--large eco-btn--block eco-balance__insert"
            onClick={handleInsertBottleClick}
            disabled={Boolean(sessionBinId)}
          >
            Insert bottles
          </button>
        </section>

        {startError ? (
          <p className="eco-inline-error" role="alert">
            {startError}
          </p>
        ) : null}

        <div className="eco-home__side">
          {isNew ? (
            <ol className="eco-steps" aria-label="How it works">
              <li>Collect</li>
              <li>Insert</li>
              <li>Get rice</li>
            </ol>
          ) : (
            <>
              <dl className="eco-stats" aria-label="Your recycling">
                <div>
                  <dt>Bottles</dt>
                  <dd>{bottlesRecycled}</dd>
                </div>
                <div>
                  <dt>Recycled</dt>
                  <dd>{formatKg(recycledKg)}</dd>
                </div>
                <div>
                  <dt>Rice received</dt>
                  <dd>{formatKg(riceKg)}</dd>
                </div>
              </dl>

              <section className="eco-section" aria-labelledby="recent-heading">
                <div className="eco-section__head">
                  <h2 id="recent-heading" className="eco-section__title">
                    Recent
                  </h2>
                  <Link className="eco-text-btn" to="/user/history" aria-label="See all activity">
                    See all
                  </Link>
                </div>
                <ActivityList items={recent} label="Recent activity" />
              </section>
            </>
          )}
        </div>
      </div>

      {binPickerOpen ? (
        <Sheet title="Which bin are you at?" onClose={() => setBinPickerOpen(false)}>
          <p className="eco-status">The name is on the front of the bin.</p>
          <ul className="eco-choice-list" aria-label="Bins">
            {availableBins.map((binId) => {
              const bin = system.bins?.[binId];
              const name = formatBinName(binId, bin);
              const hasPlace = Boolean(bin?.location || bin?.name);
              return (
                <li key={binId}>
                  <button type="button" className="eco-choice" onClick={() => openSession(binId)}>
                    <span className="eco-choice__label">{name}</span>
                    {hasPlace ? <span className="eco-choice__meta">{binId}</span> : null}
                    <svg className="eco-choice__chevron" viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </button>
                </li>
              );
            })}
          </ul>
        </Sheet>
      ) : null}

      {sessionBinId && currentUser ? (
        <InsertBottleSession
          binId={sessionBinId}
          user={currentUser}
          onFinalize={finalizeSession}
          onClose={closeSession}
        />
      ) : null}
    </div>
  );
}
