import { useState } from "react";

const WIDTH = 480;
const HEIGHT = 170;
const PAD = { top: 12, right: 8, bottom: 26, left: 44 };

// A step of 1, 2, 2.5 or 5 × 10^n at or above `raw`, so axis ticks read as round numbers.
function niceStep(raw) {
  const power = 10 ** Math.floor(Math.log10(raw));
  const fraction = raw / power;
  const nice = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 2.5 ? 2.5 : fraction <= 5 ? 5 : 10;
  return nice * power;
}

// One-series bar chart (a bar per day or week) with a hover tooltip.
// `days` is [{ key, label, longLabel, value }]; `total` is shown beside the title.
// `integer` keeps the axis on whole numbers (counts like bottles).
export default function DailyBarChart({ title, total, days, color, formatValue, integer = false }) {
  const [hovered, setHovered] = useState(null);
  const dataMax = Math.max(1, ...days.map((day) => day.value));
  const rawStep = niceStep(dataMax / 2);
  const step = integer ? Math.max(1, Math.ceil(rawStep)) : rawStep;
  const max = step * 2;
  const plotW = WIDTH - PAD.left - PAD.right;
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  const slot = plotW / days.length;
  // Wide slots keep a 6px gap; dense ranges (90 days, many weeks) shrink bars proportionally.
  const barW = slot > 14 ? slot - 6 : Math.max(2, slot * 0.7);
  const empty = days.every((day) => !day.value);
  const y = (value) => PAD.top + plotH - (value / max) * plotH;
  const ticks = [0, step, max];
  const labelEvery = Math.ceil(days.length / 5);
  const active = hovered === null ? null : days[hovered];

  return (
    <figure className="adm-chart">
      <figcaption className="adm-chart__title">
        <span>{title}</span>
        {total ? <span className="adm-chart__total">{total}</span> : null}
      </figcaption>
      <div className="adm-chart__plot">
        <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={`${title}${total ? `, ${total} in total` : ""}, ${days[0]?.longLabel || ""} to ${days[days.length - 1]?.longLabel || ""}`}>
          {ticks.map((tick) => (
            <g key={tick}>
              <line
                x1={PAD.left}
                x2={WIDTH - PAD.right}
                y1={y(tick)}
                y2={y(tick)}
                className="adm-chart__grid"
              />
              <text x={PAD.left - 6} y={y(tick) + 4} className="adm-chart__tick" textAnchor="end">
                {formatValue(tick, true)}
              </text>
            </g>
          ))}
          {days.map((day, index) => {
            const x = PAD.left + index * slot + (slot - barW) / 2;
            const top = y(day.value);
            const h = PAD.top + plotH - top;
            return (
              <g key={day.key}>
                {day.value > 0 ? (
                  // Rounded top, square base on the axis.
                  <path
                    d={`M${x},${PAD.top + plotH} V${top + Math.min(4, h)} Q${x},${top} ${x + Math.min(4, barW / 2)},${top} H${x + barW - Math.min(4, barW / 2)} Q${x + barW},${top} ${x + barW},${top + Math.min(4, h)} V${PAD.top + plotH} Z`}
                    fill={color}
                    opacity={hovered === null || hovered === index ? 1 : 0.45}
                  />
                ) : null}
                {index === days.length - 1 ||
                (index % labelEvery === 0 && days.length - 1 - index >= labelEvery / 2) ? (
                  <text x={x + barW / 2} y={HEIGHT - 8} className="adm-chart__tick" textAnchor="middle">
                    {day.label}
                  </text>
                ) : null}
                {/* Hit area larger than the bar */}
                <rect
                  x={PAD.left + index * slot}
                  y={PAD.top}
                  width={slot}
                  height={plotH}
                  fill="transparent"
                  onMouseEnter={() => setHovered(index)}
                  onMouseLeave={() => setHovered(null)}
                />
              </g>
            );
          })}
        </svg>
        {empty ? <p className="adm-chart__empty">Nothing in this period</p> : null}
        {active ? (
          <div
            className="adm-chart__tooltip"
            style={{ left: `${((PAD.left + hovered * slot + slot / 2) / WIDTH) * 100}%` }}
          >
            <strong>{formatValue(active.value)}</strong>
            <span>{active.longLabel}</span>
          </div>
        ) : null}
      </div>
    </figure>
  );
}
