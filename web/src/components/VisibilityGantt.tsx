import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  Clock,
  ShieldAlert,
  UserPlus,
} from "lucide-react";

import {
  fmtMin,
  type AircraftTail,
  type LegOutcome,
  type SimulatedLeg,
  type VisibilityScenario,
} from "../types/fogslots";

interface VisibilityGanttProps {
  tails: AircraftTail[];
  scenarios: VisibilityScenario[];
  focalScenarioId: string;
  legs: SimulatedLeg[];
  selectedFlightNo: string | null;
  onSelectLeg: (leg: SimulatedLeg) => void;
}

const START_MIN = 180; // 03:00 IST
const END_MIN = 1320; // 22:00 IST
const SPAN_MIN = END_MIN - START_MIN;
const HOURS = [3, 5, 7, 9, 11, 13, 15, 17, 19, 21];

function pct(min: number): number {
  return Math.max(0, Math.min(100, ((min - START_MIN) / SPAN_MIN) * 100));
}

function outcomeStyle(leg: SimulatedLeg): {
  bg: string;
  border: string;
  text: string;
  tag: string | null;
} {
  if (leg.outcome === "FdtlCancelled" || !leg.cedar_allowed) {
    return {
      bg: "bg-red-50",
      border: "border-red-500",
      text: "text-red-900",
      tag: "CEDAR FORBID",
    };
  }
  if (leg.outcome === "PreCancelled") {
    return {
      bg: "bg-slate-100",
      border: "border-slate-400 border-dashed",
      text: "text-slate-600 line-through",
      tag: "PRE-CANCEL",
    };
  }
  if (leg.outcome === "DivertedAndRecovered") {
    return {
      bg: "bg-amber-50",
      border: "border-amber-500",
      text: "text-amber-950",
      tag: leg.diverted_to ? `DIV→${leg.diverted_to}` : "DIVERTED",
    };
  }
  if (leg.outcome === "GdpHeld") {
    return {
      bg: "bg-sky-50",
      border: "border-sky-500",
      text: "text-sky-950",
      tag: "GDP HOLD",
    };
  }
  if (leg.swapped) {
    return leg.assigned_cat_rating === "CatIIIB"
      ? {
          bg: "bg-indigo-50",
          border: "border-indigo-500",
          text: "text-indigo-950",
          tag: "→ CAT-IIIB",
        }
      : {
          bg: "bg-violet-50",
          border: "border-violet-400",
          text: "text-violet-950",
          tag: "→ CAT-I",
        };
  }
  if (leg.outcome === "Delayed") {
    return {
      bg: "bg-amber-50/75",
      border: "border-amber-400",
      text: "text-amber-900",
      tag: `+${leg.delay_min}m`,
    };
  }
  return {
    bg: "bg-emerald-50",
    border: "border-emerald-500",
    text: "text-emerald-950",
    tag: null,
  };
}

function buildStepPath(scenario: VisibilityScenario, width: number, height: number): string {
  const maxRvr = 800;
  const xFor = (m: number) =>
    ((Math.max(START_MIN, Math.min(END_MIN, m)) - START_MIN) / SPAN_MIN) * width;
  const yFor = (rvr: number) => height - (Math.min(rvr, maxRvr) / maxRvr) * (height - 14) - 7;

  if (scenario.curve.length === 0) return "";
  let d = `M ${xFor(scenario.curve[0].minute_of_day).toFixed(1)} ${yFor(
    scenario.curve[0].rvr_m,
  ).toFixed(1)}`;
  for (let i = 1; i < scenario.curve.length; i++) {
    const prev = scenario.curve[i - 1];
    const curr = scenario.curve[i];
    d += ` L ${xFor(curr.minute_of_day).toFixed(1)} ${yFor(prev.rvr_m).toFixed(1)}`;
    d += ` L ${xFor(curr.minute_of_day).toFixed(1)} ${yFor(curr.rvr_m).toFixed(1)}`;
  }
  return d;
}

export function VisibilityGantt({
  tails,
  scenarios,
  focalScenarioId,
  legs,
  selectedFlightNo,
  onSelectLeg,
}: VisibilityGanttProps) {
  const [laneFilter, setLaneFilter] = useState<"ALL" | "RECOVERED" | "ISSUES">("ALL");

  const focal = useMemo(
    () => scenarios.find((s) => s.id === focalScenarioId) ?? scenarios[0],
    [scenarios, focalScenarioId],
  );

  const fogBand = useMemo(() => {
    if (!focal) return { left: 0, width: 0, cat3Left: 0, cat3Width: 0 };
    let fogStart: number | null = null;
    let fogEnd = START_MIN;
    let cat3Start: number | null = null;
    let cat3End = START_MIN;

    for (let i = 0; i < focal.curve.length; i++) {
      const pt = focal.curve[i];
      const nextMin = focal.curve[i + 1]?.minute_of_day ?? END_MIN;
      if (pt.rvr_m < 550) {
        if (fogStart === null) fogStart = pt.minute_of_day;
        fogEnd = nextMin;
      }
      if (pt.rvr_m < 125) {
        if (cat3Start === null) cat3Start = pt.minute_of_day;
        cat3End = nextMin;
      }
    }
    return {
      left: fogStart !== null ? pct(fogStart) : 0,
      width: fogStart !== null ? Math.max(0, pct(fogEnd) - pct(fogStart)) : 0,
      cat3Left: cat3Start !== null ? pct(cat3Start) : 0,
      cat3Width: cat3Start !== null ? Math.max(0, pct(cat3End) - pct(cat3Start)) : 0,
    };
  }, [focal]);

  const legsByTail = useMemo(() => {
    const map = new Map<string, SimulatedLeg[]>();
    for (const t of tails) map.set(t.reg, []);
    for (const leg of legs) {
      const arr = map.get(leg.assigned_tail);
      if (arr) arr.push(leg);
    }
    return map;
  }, [tails, legs]);

  const visibleTails = useMemo(() => {
    if (laneFilter === "ALL") return tails;
    return tails.filter((t) => {
      const row = legsByTail.get(t.reg) ?? [];
      if (laneFilter === "ISSUES") {
        return row.some(
          (l) => !l.cedar_allowed || l.outcome === "DivertedAndRecovered" || l.delay_min >= 60,
        );
      }
      return row.some((l) => l.swapped || l.gdp_held || l.standby_inserted_before || l.crew_slid);
    });
  }, [tails, legsByTail, laneFilter]);

  const outcomeCounts = useMemo(() => {
    const c: Record<LegOutcome, number> = {
      OnTime: 0,
      Delayed: 0,
      GdpHeld: 0,
      DivertedAndRecovered: 0,
      PreCancelled: 0,
      FdtlCancelled: 0,
    };
    for (const l of legs) c[l.outcome] += 1;
    return c;
  }, [legs]);

  return (
    <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
      {/* Synchronized Visibility Fan Header */}
      <div className="grid grid-cols-[164px_1fr] border-b border-slate-200 bg-slate-50/70">
        <div className="px-3.5 py-2.5 border-r border-slate-200 flex flex-col justify-between">
          <div>
            <div className="text-[10px] font-mono font-semibold uppercase tracking-wider text-slate-500">
              VIDP Visibility Fan
            </div>
            <div className="text-xs font-semibold text-slate-900 mt-0.5">
              5 Stochastic Curves
            </div>
          </div>
          <div className="space-y-0.5 text-[10px] font-mono text-slate-500">
            <div className="flex items-center justify-between">
              <span>CAT-I Min</span>
              <span className="text-amber-700 font-semibold">550m</span>
            </div>
            <div className="flex items-center justify-between">
              <span>CAT-IIIB LVTO</span>
              <span className="text-sky-700 font-semibold">125m</span>
            </div>
            <div className="flex items-center justify-between">
              <span>CAT-IIIB Land</span>
              <span className="text-red-600 font-semibold">50m</span>
            </div>
          </div>
        </div>

        <div className="relative h-[88px] px-2">
          <svg viewBox="0 0 1000 88" preserveAspectRatio="none" className="w-full h-full block">
            <rect
              x={0}
              y={0}
              width={(pct(360) / 100) * 1000}
              height={88}
              fill="rgba(15, 23, 42, 0.05)"
            />
            <line
              x1={0}
              y1={88 - (550 / 800) * 74 - 7}
              x2={1000}
              y2={88 - (550 / 800) * 74 - 7}
              stroke="#d97706"
              strokeWidth="1"
              strokeDasharray="4 4"
              opacity={0.55}
            />
            <line
              x1={0}
              y1={88 - (125 / 800) * 74 - 7}
              x2={1000}
              y2={88 - (125 / 800) * 74 - 7}
              stroke="#0284c7"
              strokeWidth="1"
              strokeDasharray="3 3"
              opacity={0.6}
            />
            <line
              x1={0}
              y1={88 - (50 / 800) * 74 - 7}
              x2={1000}
              y2={88 - (50 / 800) * 74 - 7}
              stroke="#dc2626"
              strokeWidth="1"
              opacity={0.5}
            />

            {scenarios
              .filter((s) => s.id !== focalScenarioId)
              .map((sc) => (
                <path
                  key={sc.id}
                  d={buildStepPath(sc, 1000, 88)}
                  fill="none"
                  stroke="#94a3b8"
                  strokeWidth="1.4"
                  opacity={0.42}
                />
              ))}

            {focal && (
              <path
                d={buildStepPath(focal, 1000, 88)}
                fill="none"
                stroke="#0f172a"
                strokeWidth="2.4"
              />
            )}
          </svg>
          <div className="pointer-events-none absolute top-1.5 left-3 text-[9px] font-mono font-semibold text-slate-500 bg-white/85 px-1.5 py-0.5 rounded border border-slate-200">
            03:00–06:00 DGCA NIGHT FDTL CLIFF (MAX 2 LDG / 10H FDP)
          </div>
        </div>
      </div>

      {/* Time Axis + Compact Lane Filters */}
      <div className="grid grid-cols-[164px_1fr] border-b border-slate-200 bg-white text-[10px] font-mono text-slate-500">
        <div className="px-3 py-1.5 border-r border-slate-200 flex items-center justify-between gap-1">
          <span className="font-semibold text-slate-700">
            TAILS ({visibleTails.length}/{tails.length})
          </span>
          <div className="flex gap-0.5">
            {(
              [
                ["ALL", "All"],
                ["RECOVERED", "Opt"],
                ["ISSUES", "Risk"],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                onClick={() => setLaneFilter(k)}
                className={`px-1.5 py-0.5 rounded text-[9px] font-semibold cursor-pointer ${
                  laneFilter === k
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>
        <div className="relative h-7 mx-2">
          {HOURS.map((hr, idx) => (
            <div
              key={hr}
              style={{ left: `${pct(hr * 60)}%` }}
              className={`absolute top-1.5 font-medium ${
                idx === 0 ? "translate-x-0" : "-translate-x-1/2"
              }`}
            >
              {String(hr).padStart(2, "0")}:00
            </div>
          ))}
        </div>
      </div>

      {/* Compact Scrollable Aircraft Lanes (All 10 tails fit cleanly on screen in Focused mode!) */}
      <div className="divide-y divide-slate-100 max-h-[468px] overflow-y-auto thin-scroll">
        {visibleTails.map((tail) => {
          const rowLegs = legsByTail.get(tail.reg) ?? [];
          const hasViolation = rowLegs.some((l) => !l.cedar_allowed);
          const hasSlide = rowLegs.some((l) => l.crew_slid);

          return (
            <div
              key={tail.reg}
              className={`grid grid-cols-[164px_1fr] min-h-[44px] transition-colors ${
                hasViolation ? "bg-red-50/35" : "hover:bg-slate-50/60"
              }`}
            >
              {/* Tail Info Column */}
              <div className="px-3 py-1 border-r border-slate-200 flex flex-col justify-center">
                <div className="flex items-center justify-between gap-1">
                  <span className="font-mono text-[11px] font-bold text-slate-900">{tail.reg}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[8.5px] font-mono font-bold ${
                      tail.cat_rating === "CatIIIB"
                        ? "bg-sky-100 text-sky-800 border border-sky-200"
                        : "bg-slate-100 text-slate-600 border border-slate-200"
                    }`}
                  >
                    {tail.cat_rating === "CatIIIB" ? "CAT-IIIB" : "CAT-I"}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[9.5px] text-slate-500 mt-0.5">
                  <span>{tail.home_base}</span>
                  <span className={`font-mono ${hasSlide ? "text-emerald-700 font-semibold" : ""}`}>
                    {hasSlide ? "Slid 06:05" : `Rpt ${fmtMin(tail.crew_report_min)}`}
                  </span>
                </div>
              </div>

              {/* Time-Space Lane */}
              <div className="relative h-[44px] mx-2 overflow-hidden">
                {HOURS.map((hr) => (
                  <div
                    key={hr}
                    style={{ left: `${pct(hr * 60)}%` }}
                    className="pointer-events-none absolute inset-y-0 border-l border-slate-100"
                  />
                ))}

                {fogBand.width > 0 && (
                  <div
                    style={{ left: `${fogBand.left}%`, width: `${fogBand.width}%` }}
                    className="pointer-events-none absolute inset-y-0 bg-amber-400/[0.07]"
                  />
                )}
                {fogBand.cat3Width > 0 && (
                  <div
                    style={{ left: `${fogBand.cat3Left}%`, width: `${fogBand.cat3Width}%` }}
                    className="pointer-events-none absolute inset-y-0 bg-red-500/[0.07]"
                  />
                )}

                {rowLegs.map((leg) => {
                  const st = outcomeStyle(leg);
                  const left = pct(leg.actual_dep_min);
                  const width = Math.max(4.6, pct(leg.actual_arr_min) - left);
                  const schedLeft = pct(leg.sched_dep_min);
                  const schedWidth = Math.max(4.0, pct(leg.sched_arr_min) - schedLeft);
                  const isSelected = selectedFlightNo === leg.flight_no;

                  return (
                    <div key={leg.flight_no}>
                      {leg.delay_min > 20 &&
                        leg.outcome !== "FdtlCancelled" &&
                        leg.outcome !== "PreCancelled" && (
                          <div
                            style={{ left: `${schedLeft}%`, width: `${schedWidth}%` }}
                            className="pointer-events-none absolute top-2 bottom-2 rounded border border-dashed border-slate-300 bg-slate-200/30"
                          />
                        )}

                      <button
                        onClick={() => onSelectLeg(leg)}
                        style={{ left: `${left}%`, width: `${width}%` }}
                        title={`${leg.flight_no} ${leg.origin}->${leg.dest} | ${fmtMin(
                          leg.actual_dep_min,
                        )}-${fmtMin(leg.actual_arr_min)} | Slot queue +${leg.slot_delay_min}m | ${
                          leg.cedar_reason
                        }`}
                        className={`absolute top-1 bottom-1 rounded-md border px-1.5 flex flex-col justify-center text-left transition cursor-pointer overflow-hidden ${st.bg} ${st.border} ${st.text} ${
                          isSelected
                            ? "ring-2 ring-slate-900 ring-offset-1 z-20"
                            : "hover:brightness-95 z-10"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1 leading-none">
                          <span className="font-mono text-[9.5px] font-bold truncate">
                            {leg.flight_no}
                          </span>
                          <span className="flex items-center gap-0.5 shrink-0">
                            {leg.standby_inserted_before && (
                              <UserPlus className="w-2.5 h-2.5 text-emerald-700" />
                            )}
                            {leg.swapped && (
                              <ArrowLeftRight className="w-2.5 h-2.5 text-indigo-700" />
                            )}
                            {!leg.cedar_allowed && (
                              <ShieldAlert className="w-2.5 h-2.5 text-red-600" />
                            )}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-1 mt-0.5 leading-none">
                          <span className="font-mono text-[8.5px] opacity-80 truncate">
                            {leg.origin}→{leg.dest}
                          </span>
                          {st.tag && (
                            <span className="font-mono text-[8px] font-bold uppercase tracking-tight shrink-0">
                              {st.tag}
                            </span>
                          )}
                        </div>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* Crisp Footer Legend Bar */}
      <div className="px-4 py-2 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-slate-600">
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
            On-Time ({outcomeCounts.OnTime})
          </span>
          <span className="flex items-center gap-1">
            <Clock className="w-3.5 h-3.5 text-sky-600" />
            GDP Gate Hold ({outcomeCounts.GdpHeld})
          </span>
          <span className="flex items-center gap-1">
            <ArrowLeftRight className="w-3.5 h-3.5 text-indigo-600" />
            Swapped (→ CAT-IIIB / → CAT-I)
          </span>
          <span className="flex items-center gap-1">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
            Delayed / Diverted ({outcomeCounts.Delayed + outcomeCounts.DivertedAndRecovered})
          </span>
          <span className="flex items-center gap-1">
            <ShieldAlert className="w-3.5 h-3.5 text-red-600" />
            Cedar FDTL Cancelled ({outcomeCounts.FdtlCancelled})
          </span>
        </div>
        <span className="font-mono text-[10px] text-slate-500">
          Click any flight pill for FDTL trace & Passenger DGCA Claim →
        </span>
      </div>
    </div>
  );
}
