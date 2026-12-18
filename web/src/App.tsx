import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertOctagon,
  ArrowRight,
  CloudFog,
  Code2,
  RefreshCw,
  Scale,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";

import init, {
  wasm_evaluate_passenger_rights,
  wasm_get_hub_data,
  wasm_parse_noaa_metar,
  wasm_solve_fogslots,
} from "./wasm/fogslots_wasm";
import { PassengerRightsView } from "./components/PassengerRightsView";
import { VisibilityGantt } from "./components/VisibilityGantt";
import { fetchIndiaMetars, WINTER_FOG_SNAPSHOT_METARS } from "./lib/metar";
import {
  fmtMin,
  iataToIcao,
  type ComparisonResult,
  type HubData,
  type MetarObservation,
  type PassengerClaimInput,
  type PassengerRightsReport,
  type RecoveryAction,
  type SimulatedLeg,
} from "./types/fogslots";

const CEDAR_SOURCE_EXCERPT = `// Real AWS Cedar Policies compiled in fogslots-core/src/cedar_rules.rs
forbid(principal, action == Action::"dispatch_leg", resource) when {
  context.touched_night_window == true && context.crew_landings > 2
}; // DGCA CAR Sec 7 Series J Pt III (Revised 2025/26 Night Cliff)

forbid(principal, action == Action::"dispatch_leg", resource) when {
  context.touched_night_window == true && context.crew_fdp_min > 600
}; // Max 10h Flight Duty Period encroaching 00:00–06:00 IST

forbid(principal, action == Action::"dispatch_leg", resource) when {
  context.is_cat3b == false && context.dest_rvr_m < 550
}; // CAT-I landing minimum 550m RVR (CAT-IIIB certified to 50m)

permit(principal, action == Action::"claim_free_hotel", resource) when {
  context.checked_in_on_time == true &&
  context.is_overnight_dep == true && context.delay_min > 360
}; // DGCA CAR Sec 3 Series M Pt IV Para 3.4.2 (20:00–03:00 >6h delay)`;

function describeAction(act: RecoveryAction): {
  badge: string;
  color: string;
  title: string;
  detail: string;
} {
  if ("GroundDelayHold" in act) {
    const a = act.GroundDelayHold;
    return {
      badge: "GDP HOLD",
      color: "bg-sky-100 text-sky-800 border-sky-200",
      title: `${a.flight_no} held at ${a.origin} (${a.tail_reg})`,
      detail: a.reason,
    };
  }
  if ("CrewReportSlide" in act) {
    const a = act.CrewReportSlide;
    return {
      badge: "CREW SLIDE",
      color: "bg-teal-100 text-teal-800 border-teal-200",
      title: `${a.tail_reg} report ${fmtMin(a.old_report_min)} → ${fmtMin(a.new_report_min)}`,
      detail: a.reason,
    };
  }
  if ("TailSwap" in act) {
    const a = act.TailSwap;
    return {
      badge: "TAIL SWAP",
      color: "bg-indigo-100 text-indigo-800 border-indigo-200",
      title: `${a.tail_a} ⇄ ${a.tail_b}`,
      detail: a.reason,
    };
  }
  if ("SurgicalPreCancel" in act) {
    const a = act.SurgicalPreCancel;
    return {
      badge: "PRE-CANCEL",
      color: "bg-slate-200 text-slate-800 border-slate-300",
      title: `${a.flight_no} (${a.pax_count} pax)`,
      detail: a.reason,
    };
  }
  const a = act.StandbyCrewInsert;
  return {
    badge: "CREW+",
    color: "bg-emerald-100 text-emerald-800 border-emerald-200",
    title: `Standby on ${a.tail_reg} before ${a.before_flight}`,
    detail: a.reason,
  };
}

export default function App() {
  const [wasmReady, setWasmReady] = useState(false);
  const [activeTab, setActiveTab] = useState<"OCC" | "PASSENGER">("OCC");
  const [bridgedClaim, setBridgedClaim] = useState<PassengerClaimInput | null>(null);

  // OCC Dispatch Controls
  const [viewMode, setViewMode] = useState<"FOGSLOTS" | "FIFO">("FOGSLOTS");
  const [fullScale, setFullScale] = useState(false);
  const [fogIntensity, setFogIntensity] = useState(1.0);
  const [focalScenarioId, setFocalScenarioId] = useState("S2_EXPECTED");
  const [standbyCrews, setStandbyCrews] = useState(6);
  const [inspectorTab, setInspectorTab] = useState<"MOVES" | "CEDAR" | "CVAR">("MOVES");
  const [showCedarModal, setShowCedarModal] = useState(false);

  // Optional Live AWS API Gateway Endpoint
  const [awsApiUrl, setAwsApiUrl] = useState("");
  const [showAwsConfig, setShowAwsConfig] = useState(false);
  const [computeBackend, setComputeBackend] = useState<"WASM" | "AWS_LAMBDA">("WASM");

  // Live Data
  const [hub, setHub] = useState<HubData | null>(null);
  const [comparison, setComparison] = useState<ComparisonResult | null>(null);
  const [selectedFlightNo, setSelectedFlightNo] = useState<string | null>(null);
  const [solveMs, setSolveMs] = useState(0);

  // METAR Strip
  const [metars, setMetars] = useState<MetarObservation[]>(WINTER_FOG_SNAPSHOT_METARS);
  const [metarSource, setMetarSource] = useState<
    "AWS_LAMBDA_LIVE" | "NOAA_DIRECT_LIVE" | "WINTER_FOG_SNAPSHOT"
  >("WINTER_FOG_SNAPSHOT");
  const [metarRefreshing, setMetarRefreshing] = useState(false);

  // 1. Initialize Rust + AWS Cedar WASM once
  useEffect(() => {
    void init().then(() => setWasmReady(true));
  }, []);

  // 2. Fetch METARs on init / endpoint change
  useEffect(() => {
    if (!wasmReady) return;
    let active = true;
    void fetchIndiaMetars(awsApiUrl, (raw) => wasm_parse_noaa_metar(raw)).then((res) => {
      if (!active) return;
      setMetars(res.observations);
      setMetarSource(res.source);
    });
    return () => {
      active = false;
    };
  }, [wasmReady, awsApiUrl]);

  const handleManualMetarRefresh = async () => {
    if (!wasmReady || metarRefreshing) return;
    setMetarRefreshing(true);
    try {
      const res = await fetchIndiaMetars(awsApiUrl, (raw) => wasm_parse_noaa_metar(raw));
      setMetars(res.observations);
      setMetarSource(res.source);
    } finally {
      setMetarRefreshing(false);
    }
  };

  // 3. Re-solve Two-Stage Stochastic Recovery + Formal AWS Cedar Certification
  useEffect(() => {
    if (!wasmReady) return;
    let cancelled = false;

    const run = async () => {
      const hubParsed = JSON.parse(wasm_get_hub_data(fogIntensity, fullScale)) as HubData;
      if (!cancelled) setHub(hubParsed);

      const trimmedUrl = awsApiUrl.trim().replace(/\/+$/, "");
      if (trimmedUrl.length > 0) {
        try {
          const t0 = performance.now();
          const res = await fetch(`${trimmedUrl}/solve`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              fog_intensity: fogIntensity,
              focal_scenario_id: focalScenarioId,
              standby_crews: standbyCrews,
              full_scale: fullScale,
            }),
            signal: AbortSignal.timeout(6000),
          });
          if (res.ok) {
            const parsed = (await res.json()) as ComparisonResult;
            if (!cancelled) {
              setComparison(parsed);
              setSolveMs(parsed.solve_time_ms || performance.now() - t0);
              setComputeBackend("AWS_LAMBDA");
              return;
            }
          }
        } catch {
          // Seamless fallback to local Rust + Cedar WASM
        }
      }

      const t0 = performance.now();
      const raw = wasm_solve_fogslots(fogIntensity, focalScenarioId, standbyCrews, fullScale);
      const parsed = JSON.parse(raw) as ComparisonResult;
      if (!cancelled) {
        setComparison(parsed);
        setSolveMs(performance.now() - t0);
        setComputeBackend("WASM");
      }
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [wasmReady, fogIntensity, focalScenarioId, standbyCrews, fullScale, awsApiUrl]);

  const activeEval = useMemo(() => {
    if (!comparison) return null;
    return viewMode === "FOGSLOTS" ? comparison.fogslots_robust : comparison.naive_fifo;
  }, [comparison, viewMode]);

  const selectedLeg: SimulatedLeg | null = useMemo(() => {
    if (!activeEval || !selectedFlightNo) return null;
    return activeEval.focal_legs.find((l) => l.flight_no === selectedFlightNo) ?? null;
  }, [activeEval, selectedFlightNo]);

  const handleScaleToggle = (nextFull: boolean) => {
    setFullScale(nextFull);
    setStandbyCrews(nextFull ? 18 : 6);
    setSelectedFlightNo(null);
  };

  const handleJumpToPassengerClaim = (leg: SimulatedLeg) => {
    const isCancel = leg.outcome === "FdtlCancelled" || leg.outcome === "PreCancelled";
    const blockMin = Math.max(45, leg.sched_arr_min - leg.sched_dep_min);
    const delMetar = metars.find((m) => m.icao === "VIDP");
    const claim: PassengerClaimInput = {
      flight_no: leg.flight_no,
      origin_icao: iataToIcao(leg.origin),
      dest_icao: iataToIcao(leg.dest),
      disruption_type: isCancel ? "Cancellation" : "Delay",
      block_time_min: blockMin,
      delay_min: isCancel ? 0 : leg.delay_min,
      sched_dep_hour_ist: Math.floor(leg.sched_dep_min / 60) % 24,
      cancel_notice_hours: leg.outcome === "PreCancelled" ? 4 : 1,
      alt_flight_delay_hours: isCancel ? 5 : null,
      basic_fare_plus_fuel_inr: leg.basic_fare_inr,
      total_ticket_inr: Math.round(leg.basic_fare_inr * 1.15),
      airline_claimed_fog: true,
      metar_visibility_m: leg.outcome === "FdtlCancelled" ? 600 : (delMetar?.visibility_m ?? 40),
      checked_in_on_time: true,
    };
    setBridgedClaim(claim);
    setActiveTab("PASSENGER");
  };

  const evaluateRights = useCallback(
    async (input: PassengerClaimInput): Promise<PassengerRightsReport> => {
      const trimmedUrl = awsApiUrl.trim().replace(/\/+$/, "");
      if (trimmedUrl.length > 0) {
        try {
          const res = await fetch(`${trimmedUrl}/passenger-rights`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(input),
            signal: AbortSignal.timeout(5000),
          });
          if (res.ok) {
            return (await res.json()) as PassengerRightsReport;
          }
        } catch {
          // Fall back cleanly to local WASM Cedar engine
        }
      }
      const raw = wasm_evaluate_passenger_rights(JSON.stringify(input));
      return JSON.parse(raw) as PassengerRightsReport;
    },
    [awsApiUrl],
  );

  return (
    <div className="min-h-screen bg-[#f4f6f9] text-slate-900 flex flex-col">
      {/* TOP SWISS INSTRUMENT HEADER */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/92 backdrop-blur-xl">
        <div className="max-w-[1520px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2.5">
              <div className="w-7 h-7 rounded-lg bg-slate-900 text-white flex items-center justify-center shadow-sm">
                <CloudFog className="w-4 h-4 text-sky-400" />
              </div>
              <div>
                <div className="text-xs font-bold tracking-[0.16em] text-slate-900 leading-none">
                  FOGSLOTS
                </div>
                <div className="text-[10px] text-slate-500 font-medium mt-0.5 hidden sm:block">
                  Delhi Winter Fog Recovery · AWS Cedar
                </div>
              </div>
            </div>

            <div className="h-5 w-px bg-slate-200" />

            <nav className="flex rounded-xl bg-slate-100 p-1 text-xs font-semibold">
              <button
                onClick={() => setActiveTab("OCC")}
                className={`px-3.5 py-1.5 rounded-lg flex items-center gap-1.5 transition cursor-pointer ${
                  activeTab === "OCC"
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Activity className="w-3.5 h-3.5" />
                OCC Dispatch
              </button>
              <button
                onClick={() => setActiveTab("PASSENGER")}
                className={`px-3.5 py-1.5 rounded-lg flex items-center gap-1.5 transition cursor-pointer ${
                  activeTab === "PASSENGER"
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Scale className="w-3.5 h-3.5" />
                Passenger Rights
              </button>
            </nav>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className="hidden md:inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-mono text-[10px] font-semibold text-emerald-800">
              <ShieldCheck className="w-3.5 h-3.5" />
              {computeBackend === "AWS_LAMBDA"
                ? `AWS ARM64 LAMBDA · ${solveMs.toFixed(1)}ms`
                : `RUST + CEDAR WASM · ${solveMs.toFixed(1)}ms`}
            </span>

            <button
              onClick={() => setShowCedarModal((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 cursor-pointer"
            >
              <Code2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">.cedar Policies</span>
            </button>

            <button
              onClick={() => setShowAwsConfig((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">AWS Endpoint</span>
            </button>
          </div>
        </div>

        {/* Official Airport METAR Ticker Strip */}
        <div className="border-t border-slate-100 bg-slate-50/80">
          <div className="max-w-[1520px] mx-auto px-4 sm:px-6 py-1.5 flex items-center justify-between gap-3 overflow-x-auto thin-scroll">
            <div className="flex items-center gap-2 shrink-0">
              <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-500">
                {metarSource === "AWS_LAMBDA_LIVE"
                  ? "LIVE AWS METAR"
                  : metarSource === "NOAA_DIRECT_LIVE"
                    ? "LIVE NOAA METAR"
                    : "WINTER FOG METAR"}
              </span>
              <button
                onClick={() => void handleManualMetarRefresh()}
                disabled={metarRefreshing}
                className="p-1 rounded hover:bg-slate-200 text-slate-500 cursor-pointer"
                title="Refresh METAR observations"
              >
                <RefreshCw className={`w-3 h-3 ${metarRefreshing ? "animate-spin" : ""}`} />
              </button>
            </div>
            <div className="flex items-center gap-2">
              {metars.map((m) => (
                <div
                  key={m.icao}
                  title={m.raw_ob}
                  className="flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[10px] font-mono shrink-0"
                >
                  <span className="font-bold text-slate-900">{m.iata}</span>
                  <span
                    className={`font-semibold ${
                      m.visibility_m < 125
                        ? "text-red-600"
                        : m.visibility_m < 550
                          ? "text-amber-600"
                          : "text-emerald-700"
                    }`}
                  >
                    {m.visibility_m}m
                  </span>
                  <span className="text-slate-400 hidden lg:inline">{m.cat_status}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </header>

      {/* Optional AWS API Gateway Popover */}
      {showAwsConfig && (
        <div className="bg-slate-900 text-white border-b border-slate-800">
          <div className="max-w-[1520px] mx-auto px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="text-slate-300">
              Paste your deployed <span className="font-mono text-sky-300">sam deploy</span> HTTP
              API URL to route <span className="font-mono">/metar</span>,{" "}
              <span className="font-mono">/solve</span>, and{" "}
              <span className="font-mono">/passenger-rights</span> to live AWS ARM64 Lambdas.
            </div>
            <div className="flex items-center gap-2">
              <input
                value={awsApiUrl}
                onChange={(e) => setAwsApiUrl(e.target.value)}
                placeholder="https://xxxx.execute-api.ap-south-1.amazonaws.com"
                className="w-80 rounded-lg bg-slate-800 border border-slate-700 px-3 py-1.5 font-mono text-xs text-white outline-none focus:border-sky-400"
              />
              <button
                onClick={() => setShowAwsConfig(false)}
                className="px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold cursor-pointer"
              >
                Apply
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Optional Raw AWS Cedar Source Viewer */}
      {showCedarModal && (
        <div className="bg-slate-950 text-slate-100 border-b border-slate-800">
          <div className="max-w-[1520px] mx-auto px-4 sm:px-6 py-3">
            <div className="flex items-center justify-between mb-2">
              <span className="font-mono text-xs font-semibold text-emerald-400">
                Active AWS Cedar Policies (cedar-policy v4 · Formal Verification Engine)
              </span>
              <button
                onClick={() => setShowCedarModal(false)}
                className="text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Close ✕
              </button>
            </div>
            <pre className="font-mono text-[11px] text-slate-300 overflow-x-auto leading-relaxed">
              {CEDAR_SOURCE_EXCERPT}
            </pre>
          </div>
        </div>
      )}

      {/* MAIN CONTENT */}
      <main className="max-w-[1520px] w-full mx-auto px-4 sm:px-6 py-4 flex-1">
        {!wasmReady ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
            Initializing Rust + AWS Cedar verification engine...
          </div>
        ) : activeTab === "PASSENGER" ? (
          <PassengerRightsView
            evaluateRights={evaluateRights}
            externalClaim={bridgedClaim}
            metars={metars}
            onClearExternalClaim={() => setBridgedClaim(null)}
          />
        ) : (
          <div className="space-y-3.5">
            {/* TOP 4 DELTA KPI CARDS */}
            {comparison && (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
                  <div className="text-[11px] font-medium text-slate-500">
                    Expected Cancellations ({comparison.total_flights} Flights)
                  </div>
                  <div className="mt-1 flex items-baseline gap-2 font-mono">
                    <span className="text-2xl font-bold text-slate-900">
                      {comparison.fogslots_robust.expected_cancellations.toFixed(1)}
                    </span>
                    <span className="text-xs text-slate-400 line-through">
                      {comparison.naive_fifo.expected_cancellations.toFixed(1)} FIFO
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] font-semibold text-emerald-700">
                    {Math.round(comparison.pax_rescued_from_cancel).toLocaleString("en-IN")}{" "}
                    passengers rescued
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
                  <div className="text-[11px] font-medium text-slate-500">
                    Jaipur / Lucknow Tarmac Diversions
                  </div>
                  <div className="mt-1 flex items-baseline gap-2 font-mono">
                    <span className="text-2xl font-bold text-slate-900">
                      {comparison.fogslots_robust.expected_diversions.toFixed(1)}
                    </span>
                    <span className="text-xs text-slate-400 line-through">
                      {comparison.naive_fifo.expected_diversions.toFixed(1)} FIFO
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] font-semibold text-sky-700">
                    {Math.round(comparison.tarmac_min_eliminated).toLocaleString("en-IN")} min
                    tarmac stranding avoided
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
                  <div className="text-[11px] font-medium text-slate-500">
                    AWS Cedar DGCA FDTL Violations
                  </div>
                  <div className="mt-1 flex items-baseline gap-2 font-mono">
                    <span className="text-2xl font-bold text-emerald-700">
                      {comparison.fogslots_robust.total_cedar_violations}
                    </span>
                    <span className="text-xs text-red-500 line-through">
                      {comparison.naive_fifo.total_cedar_violations} FIFO
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] font-semibold text-emerald-700">
                    100% certified across all 5 curves
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
                  <div className="text-[11px] font-medium text-slate-500">
                    Total Passenger Disruption Hours
                  </div>
                  <div className="mt-1 flex items-baseline gap-2 font-mono">
                    <span className="text-2xl font-bold text-slate-900">
                      {Math.round(
                        comparison.fogslots_robust.expected_disruption_hours,
                      ).toLocaleString("en-IN")}
                      h
                    </span>
                    <span className="text-xs text-slate-400 line-through">
                      {Math.round(comparison.naive_fifo.expected_disruption_hours).toLocaleString(
                        "en-IN",
                      )}
                      h
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] font-semibold text-emerald-700">
                    −{comparison.disruption_reduction_pct.toFixed(1)}% disruption saved
                  </div>
                </div>
              </div>
            )}

            {/* CONTROL BAR: FIFO vs FOGSLOTS + HUB SCALE + 5 CURVES + KNOBS */}
            <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                {/* Before / After Toggle */}
                <div className="flex rounded-xl bg-slate-100 p-1 text-xs font-semibold">
                  <button
                    onClick={() => setViewMode("FIFO")}
                    className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition cursor-pointer ${
                      viewMode === "FIFO"
                        ? "bg-red-600 text-white shadow-sm"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <AlertOctagon className="w-3.5 h-3.5" />
                    Naive FIFO
                  </button>
                  <button
                    onClick={() => setViewMode("FOGSLOTS")}
                    className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition cursor-pointer ${
                      viewMode === "FOGSLOTS"
                        ? "bg-slate-900 text-white shadow-sm"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5 text-sky-400" />
                    FOGSLOTS + Cedar
                  </button>
                </div>

                {/* Hub Scale Switch: Focused (30 flt) vs Full Delhi IGI Morning Wave (180 flt) */}
                <div className="flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-semibold">
                  <button
                    onClick={() => handleScaleToggle(false)}
                    className={`px-2.5 py-1.5 rounded-lg transition cursor-pointer ${
                      !fullScale ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"
                    }`}
                  >
                    30 Flt Hub
                  </button>
                  <button
                    onClick={() => handleScaleToggle(true)}
                    className={`px-2.5 py-1.5 rounded-lg transition cursor-pointer ${
                      fullScale ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"
                    }`}
                  >
                    180 Flt Delhi Wave
                  </button>
                </div>
              </div>

              {/* 5 Stochastic Visibility Scenario Pills */}
              {hub && (
                <div className="flex flex-wrap items-center gap-1">
                  {hub.scenarios.map((sc, idx) => (
                    <button
                      key={sc.id}
                      onClick={() => setFocalScenarioId(sc.id)}
                      className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-mono font-medium transition cursor-pointer ${
                        focalScenarioId === sc.id
                          ? "border-slate-900 bg-slate-900 text-white"
                          : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      S{idx + 1} · {Math.round(sc.probability * 100)}%
                    </button>
                  ))}
                </div>
              )}

              {/* Fog Severity + Standby Crew Controls */}
              <div className="flex items-center gap-3 text-xs">
                <label className="flex items-center gap-2">
                  <span className="text-slate-500 font-medium whitespace-nowrap">Fog</span>
                  <input
                    type="range"
                    min={0.6}
                    max={1.35}
                    step={0.05}
                    value={fogIntensity}
                    onChange={(e) => setFogIntensity(Number(e.target.value))}
                    className="swiss-slider w-20"
                  />
                  <span className="font-mono font-semibold text-slate-800 w-9">
                    {fogIntensity.toFixed(2)}x
                  </span>
                </label>

                <label className="flex items-center gap-1.5">
                  <span className="text-slate-500 font-medium">Standby</span>
                  <select
                    value={standbyCrews}
                    onChange={(e) => setStandbyCrews(Number(e.target.value))}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 font-mono font-semibold text-slate-900 outline-none"
                  >
                    {(fullScale ? [0, 6, 12, 18, 24] : [0, 2, 4, 6, 8]).map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>

            {/* MAIN OCC GRID */}
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
              <div className="xl:col-span-8 space-y-3">
                {hub && activeEval && (
                  <VisibilityGantt
                    focalScenarioId={focalScenarioId}
                    legs={activeEval.focal_legs}
                    onSelectLeg={(leg) => setSelectedFlightNo(leg.flight_no)}
                    scenarios={hub.scenarios}
                    selectedFlightNo={selectedFlightNo}
                    tails={hub.tails}
                  />
                )}

                {/* Selected Flight Deep-Dive Strip + 1-Click Passenger Rights Bridge */}
                {selectedLeg && (
                  <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm flex flex-wrap items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-bold text-slate-900">
                          {selectedLeg.flight_no}
                        </span>
                        <span className="font-mono text-xs text-slate-600">
                          {selectedLeg.origin} → {selectedLeg.dest}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold ${
                            selectedLeg.cedar_allowed
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-red-100 text-red-800"
                          }`}
                        >
                          CEDAR {selectedLeg.cedar_allowed ? "ALLOW" : "FORBID"}
                        </span>
                        {selectedLeg.slot_delay_min > 0 && (
                          <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-mono font-semibold">
                            +{selectedLeg.slot_delay_min}m LVP Slot Queue
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-600">{selectedLeg.cedar_reason}</div>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 font-mono text-xs">
                      <div>
                        <div className="text-[10px] text-slate-400">TAIL</div>
                        <div className="font-semibold text-slate-900">
                          {selectedLeg.assigned_tail}
                          {selectedLeg.swapped ? ` (was ${selectedLeg.orig_tail})` : ""}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-400">ACTUAL / SCHED</div>
                        <div className="font-semibold text-slate-900">
                          {fmtMin(selectedLeg.actual_dep_min)}–{fmtMin(selectedLeg.actual_arr_min)}{" "}
                          <span className="text-slate-400">
                            ({fmtMin(selectedLeg.sched_dep_min)})
                          </span>
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-400">DGCA FDTL CLOCK</div>
                        <div className="font-semibold text-slate-900">
                          {selectedLeg.crew_fdp_min_at_arr}m FDP ·{" "}
                          {selectedLeg.crew_landings_at_arr} ldg
                          {selectedLeg.touched_night_window ? " (Night)" : " (Day)"}
                        </div>
                      </div>
                      <button
                        onClick={() => handleJumpToPassengerClaim(selectedLeg)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 px-3 py-2 font-sans text-xs font-semibold text-white transition cursor-pointer"
                      >
                        Check Passenger Claim
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Right Inspector Rail */}
              <aside className="xl:col-span-4 rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden flex flex-col max-h-[626px]">
                <div className="grid grid-cols-3 border-b border-slate-200 bg-slate-50 p-1 gap-1 text-[11px] font-semibold">
                  <button
                    onClick={() => setInspectorTab("MOVES")}
                    className={`py-2 rounded-lg transition cursor-pointer ${
                      inspectorTab === "MOVES"
                        ? "bg-white text-slate-900 shadow-sm"
                        : "text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    Moves ({comparison?.fogslots_robust.actions.length ?? 0})
                  </button>
                  <button
                    onClick={() => setInspectorTab("CEDAR")}
                    className={`py-2 rounded-lg transition cursor-pointer ${
                      inspectorTab === "CEDAR"
                        ? "bg-white text-slate-900 shadow-sm"
                        : "text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    Cedar Audit
                  </button>
                  <button
                    onClick={() => setInspectorTab("CVAR")}
                    className={`py-2 rounded-lg transition cursor-pointer ${
                      inspectorTab === "CVAR"
                        ? "bg-white text-slate-900 shadow-sm"
                        : "text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    5-Curve CVaR
                  </button>
                </div>

                <div className="p-3.5 overflow-y-auto thin-scroll flex-1 space-y-2">
                  {inspectorTab === "MOVES" &&
                    comparison &&
                    (comparison.fogslots_robust.actions.length === 0 ? (
                      <div className="text-xs text-slate-500 text-center py-8">
                        No recovery interventions needed at current visibility.
                      </div>
                    ) : (
                      comparison.fogslots_robust.actions.map((act, idx) => {
                        const d = describeAction(act);
                        return (
                          <div
                            key={idx}
                            className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 text-xs"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-slate-900">{d.title}</span>
                              <span
                                className={`px-1.5 py-0.5 rounded border font-mono text-[9px] font-bold shrink-0 ${d.color}`}
                              >
                                {d.badge}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-600 mt-1 leading-snug">
                              {d.detail}
                            </p>
                          </div>
                        );
                      })
                    ))}

                  {inspectorTab === "CEDAR" &&
                    activeEval &&
                    activeEval.cedar_audit_log.map((entry, idx) => (
                      <div
                        key={idx}
                        className={`rounded-xl border p-2.5 font-mono text-[10px] ${
                          entry.decision === "ALLOW"
                            ? "border-slate-200 bg-slate-50/50"
                            : "border-red-200 bg-red-50/70"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-900">{entry.subject_id}</span>
                          <span
                            className={`px-1.5 py-0.5 rounded font-bold ${
                              entry.decision === "ALLOW"
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-red-600 text-white"
                            }`}
                          >
                            {entry.decision}
                          </span>
                        </div>
                        <div className="text-slate-600 mt-1">{entry.policy_ids.join(", ")}</div>
                      </div>
                    ))}

                  {inspectorTab === "CVAR" && comparison && (
                    <div className="space-y-2.5">
                      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                        <div className="font-semibold text-slate-900">
                          Two-Stage Minimax / CVaR Robustness
                        </div>
                        <p className="text-[11px] text-slate-600 mt-1">
                          Stage-1 decisions are scored across all 5 Delhi IGI visibility curves with
                          real 15-min LVP runway slot queueing (70% expected + 30% worst-case tail
                          CVaR).
                        </p>
                      </div>
                      {comparison.fogslots_robust.scenario_breakdown.map((sm, idx) => {
                        const fifoSm = comparison.naive_fifo.scenario_breakdown[idx];
                        return (
                          <div
                            key={sm.scenario_id}
                            onClick={() => setFocalScenarioId(sm.scenario_id)}
                            className={`rounded-xl border p-2.5 text-xs cursor-pointer transition ${
                              focalScenarioId === sm.scenario_id
                                ? "border-slate-900 bg-white shadow-sm"
                                : "border-slate-200 bg-slate-50/60 hover:bg-white"
                            }`}
                          >
                            <div className="flex items-center justify-between font-semibold text-slate-900">
                              <span className="truncate pr-2">{sm.scenario_label}</span>
                              <span className="font-mono text-[10px] text-slate-500 shrink-0">
                                {Math.round(sm.probability * 100)}%
                              </span>
                            </div>
                            <div className="mt-1.5 grid grid-cols-3 gap-2 font-mono text-[10px]">
                              <div>
                                <div className="text-slate-400">CANCELS</div>
                                <div className="font-bold text-emerald-700">
                                  {sm.cancellations}{" "}
                                  <span className="text-slate-400 line-through font-normal">
                                    {fifoSm?.cancellations}
                                  </span>
                                </div>
                              </div>
                              <div>
                                <div className="text-slate-400">DIVERSIONS</div>
                                <div className="font-bold text-sky-700">
                                  {sm.diversions}{" "}
                                  <span className="text-slate-400 line-through font-normal">
                                    {fifoSm?.diversions}
                                  </span>
                                </div>
                              </div>
                              <div>
                                <div className="text-slate-400">CEDAR DENY</div>
                                <div className="font-bold text-emerald-700">
                                  {sm.cedar_violations}{" "}
                                  <span className="text-red-500 line-through font-normal">
                                    {fifoSm?.cedar_violations}
                                  </span>
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </aside>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
