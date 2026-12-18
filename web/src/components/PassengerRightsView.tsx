import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Download,
  Plane,
  ShieldCheck,
  XCircle,
} from "lucide-react";

import type {
  DisruptionType,
  MetarObservation,
  PassengerClaimInput,
  PassengerRightsReport,
} from "../types/fogslots";

interface PassengerRightsViewProps {
  metars: MetarObservation[];
  evaluateRights: (input: PassengerClaimInput) => Promise<PassengerRightsReport>;
  externalClaim: PassengerClaimInput | null;
  onClearExternalClaim: () => void;
}

const PRESETS: Array<{ label: string; desc: string; input: PassengerClaimInput }> = [
  {
    label: "Overnight Fog Delay (AI-419)",
    desc: "01:00 IST dep · 7h delay · 40m METAR",
    input: {
      flight_no: "AI-419",
      origin_icao: "VIDP",
      dest_icao: "VOBL",
      disruption_type: "Delay",
      block_time_min: 165,
      delay_min: 420,
      sched_dep_hour_ist: 1,
      cancel_notice_hours: 0,
      alt_flight_delay_hours: null,
      basic_fare_plus_fuel_inr: 7400,
      total_ticket_inr: 8600,
      airline_claimed_fog: true,
      metar_visibility_m: 40,
      checked_in_on_time: true,
    },
  },
  {
    label: "Suspect 'Fog' Cancellation (QP-1302)",
    desc: "6h notice · Airline blames fog, METAR is 600m!",
    input: {
      flight_no: "QP-1302",
      origin_icao: "VIDP",
      dest_icao: "VOHS",
      disruption_type: "Cancellation",
      block_time_min: 140,
      delay_min: 0,
      sched_dep_hour_ist: 8,
      cancel_notice_hours: 6,
      alt_flight_delay_hours: 5,
      basic_fare_plus_fuel_inr: 11200,
      total_ticket_inr: 12900,
      airline_claimed_fog: true,
      metar_visibility_m: 600,
      checked_in_on_time: true,
    },
  },
  {
    label: "Overbooked Denied Boarding (6E-2041)",
    desc: "Bumped at gate · Next flight 5h later",
    input: {
      flight_no: "6E-2041",
      origin_icao: "VIDP",
      dest_icao: "VABB",
      disruption_type: "DeniedBoarding",
      block_time_min: 135,
      delay_min: 300,
      sched_dep_hour_ist: 10,
      cancel_notice_hours: 0,
      alt_flight_delay_hours: 5,
      basic_fare_plus_fuel_inr: 6800,
      total_ticket_inr: 7900,
      airline_claimed_fog: false,
      metar_visibility_m: 900,
      checked_in_on_time: true,
    },
  },
];

const AIRPORTS = [
  { icao: "VIDP", label: "DEL · New Delhi IGI" },
  { icao: "VIJP", label: "JAI · Jaipur" },
  { icao: "VILK", label: "LKO · Lucknow" },
  { icao: "VIAR", label: "ATQ · Amritsar" },
  { icao: "VABB", label: "BOM · Mumbai" },
  { icao: "VOBL", label: "BLR · Bengaluru" },
  { icao: "VOHS", label: "HYD · Hyderabad" },
  { icao: "VECC", label: "CCU · Kolkata" },
  { icao: "VOMM", label: "MAA · Chennai" },
];

export function PassengerRightsView({
  metars,
  evaluateRights,
  externalClaim,
  onClearExternalClaim,
}: PassengerRightsViewProps) {
  const [form, setForm] = useState<PassengerClaimInput>(externalClaim ?? PRESETS[0].input);
  const [report, setReport] = useState<PassengerRightsReport | null>(null);
  const [copied, setCopied] = useState(false);

  // Sync whenever user jumps here from a clicked OCC Gantt flight pill
  const activeClaim = externalClaim ?? form;

  useEffect(() => {
    let active = true;
    void evaluateRights(activeClaim).then((r) => {
      if (active) setReport(r);
    });
    return () => {
      active = false;
    };
  }, [activeClaim, evaluateRights]);

  const updateForm = (next: PassengerClaimInput) => {
    if (externalClaim) onClearExternalClaim();
    setForm(next);
  };

  const syncAirportMetar = (icao: string) => {
    const found = metars.find((m) => m.icao === icao);
    updateForm({
      ...activeClaim,
      origin_icao: icao,
      metar_visibility_m: found ? found.visibility_m : activeClaim.metar_visibility_m,
    });
  };

  const handleCopyScript = async () => {
    if (!report) return;
    await navigator.clipboard.writeText(report.airsewa_demand_script);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadDossier = () => {
    if (!report) return;
    const lines = [
      "================================================================",
      "FOGSLOTS · DGCA PASSENGER RIGHTS EVIDENCE DOSSIER",
      "Verified deterministically via AWS Cedar (cedar-policy)",
      "================================================================",
      `Flight: ${report.flight_no} (${activeClaim.origin_icao} -> ${activeClaim.dest_icao})`,
      `Verdict: ${report.headline}`,
      `METAR Check: ${report.metar_verdict}`,
      "",
      "--- STATUTORY ENTITLEMENTS & CEDAR POLICY TRACE ---",
      ...report.entitlements.map(
        (e) =>
          `[${e.entitled ? "ENTITLED" : "NOT TRIGGERED"}] ${e.title}${
            e.amount_inr ? ` (Up to Rs ${e.amount_inr})` : ""
          }\n  Rule: ${e.dgca_clause}\n  Cedar Policy: ${e.cedar_policy_id}\n  Detail: ${e.explanation}`,
      ),
      "",
      "--- READY-TO-SEND AIRSEWA / DUTY MANAGER DEMAND ---",
      report.airsewa_demand_script,
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `DGCA_Rights_${report.flight_no}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      {externalClaim && (
        <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-2.5 flex items-center justify-between gap-2 text-xs text-sky-900">
          <span>
            Imported directly from OCC Dispatch Gantt:{" "}
            <strong className="font-mono">{externalClaim.flight_no}</strong> (
            {externalClaim.disruption_type}, {externalClaim.delay_min} min delay)
          </span>
          <button
            onClick={() => updateForm(PRESETS[0].input)}
            className="font-semibold underline cursor-pointer"
          >
            Reset to presets
          </button>
        </div>
      )}

      {/* 1-Click Preset Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {PRESETS.map((p) => (
          <button
            key={p.label}
            onClick={() => updateForm(p.input)}
            className={`rounded-xl border p-3 text-left transition cursor-pointer ${
              !externalClaim &&
              activeClaim.flight_no === p.input.flight_no &&
              activeClaim.disruption_type === p.input.disruption_type &&
              activeClaim.metar_visibility_m === p.input.metar_visibility_m
                ? "border-slate-900 bg-white shadow-sm ring-1 ring-slate-900/10"
                : "border-slate-200 bg-white/75 hover:bg-white"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-900">{p.label}</span>
              <Plane className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">{p.desc}</div>
          </button>
        ))}
      </div>

      {/* Main Two-Column Consumer Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Enter Your Flight Details</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Evaluated deterministically against DGCA CAR Section 3, Series M, Part IV using real
              AWS Cedar policies — zero AI hallucinations.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <label className="space-y-1">
              <span className="font-medium text-slate-700">Flight Number</span>
              <input
                value={activeClaim.flight_no}
                onChange={(e) =>
                  updateForm({ ...activeClaim, flight_no: e.target.value.toUpperCase() })
                }
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono font-semibold text-slate-900 outline-none focus:border-slate-900"
              />
            </label>

            <label className="space-y-1">
              <span className="font-medium text-slate-700">Disruption Type</span>
              <select
                value={activeClaim.disruption_type}
                onChange={(e) =>
                  updateForm({
                    ...activeClaim,
                    disruption_type: e.target.value as DisruptionType,
                  })
                }
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 font-medium text-slate-900 outline-none focus:border-slate-900"
              >
                <option value="Delay">Flight Delay</option>
                <option value="Cancellation">Cancellation</option>
                <option value="DeniedBoarding">Denied Boarding (Overbooked)</option>
                <option value="InvoluntaryDowngrade">Involuntary Downgrade</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="font-medium text-slate-700">Departure Airport</span>
              <select
                value={activeClaim.origin_icao}
                onChange={(e) => syncAirportMetar(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 font-medium text-slate-900 outline-none focus:border-slate-900"
              >
                {AIRPORTS.map((a) => (
                  <option key={a.icao} value={a.icao}>
                    {a.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="font-medium text-slate-700">Destination Airport</span>
              <select
                value={activeClaim.dest_icao}
                onChange={(e) => updateForm({ ...activeClaim, dest_icao: e.target.value })}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 font-medium text-slate-900 outline-none focus:border-slate-900"
              >
                {AIRPORTS.map((a) => (
                  <option key={a.icao} value={a.icao}>
                    {a.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="font-medium text-slate-700">Flight Block Time (min)</span>
              <input
                type="number"
                min={30}
                max={600}
                value={activeClaim.block_time_min}
                onChange={(e) =>
                  updateForm({
                    ...activeClaim,
                    block_time_min: Math.max(30, Number(e.target.value)),
                  })
                }
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900 outline-none"
              />
            </label>

            <label className="space-y-1">
              <span className="font-medium text-slate-700">Scheduled Dep Hour (IST)</span>
              <input
                type="number"
                min={0}
                max={23}
                value={activeClaim.sched_dep_hour_ist}
                onChange={(e) =>
                  updateForm({
                    ...activeClaim,
                    sched_dep_hour_ist: Math.max(0, Math.min(23, Number(e.target.value))),
                  })
                }
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900 outline-none"
              />
            </label>
          </div>

          <div className="space-y-3 pt-1 border-t border-slate-100 text-xs">
            <div>
              <div className="flex justify-between mb-1">
                <span className="font-medium text-slate-700">Actual / Expected Delay</span>
                <span className="font-mono font-bold text-slate-900">
                  {(activeClaim.delay_min / 60).toFixed(1)} hrs ({activeClaim.delay_min} min)
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1620}
                step={30}
                value={activeClaim.delay_min}
                onChange={(e) =>
                  updateForm({ ...activeClaim, delay_min: Number(e.target.value) })
                }
                className="swiss-slider"
              />
            </div>

            {activeClaim.disruption_type === "Cancellation" && (
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="font-medium text-slate-700">Notice Before Dep (hrs)</span>
                  <input
                    type="number"
                    min={0}
                    max={500}
                    value={activeClaim.cancel_notice_hours}
                    onChange={(e) =>
                      updateForm({
                        ...activeClaim,
                        cancel_notice_hours: Math.max(0, Number(e.target.value)),
                      })
                    }
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-slate-700">Alt Flight Delay (hrs)</span>
                  <input
                    type="number"
                    min={0}
                    max={72}
                    value={activeClaim.alt_flight_delay_hours ?? 5}
                    onChange={(e) =>
                      updateForm({
                        ...activeClaim,
                        alt_flight_delay_hours: Number(e.target.value),
                      })
                    }
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono"
                  />
                </label>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1">
                <span className="font-medium text-slate-700">Basic Fare + Fuel (₹)</span>
                <input
                  type="number"
                  step={500}
                  value={activeClaim.basic_fare_plus_fuel_inr}
                  onChange={(e) =>
                    updateForm({
                      ...activeClaim,
                      basic_fare_plus_fuel_inr: Math.max(500, Number(e.target.value)),
                    })
                  }
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium text-slate-700">Total Ticket Paid (₹)</span>
                <input
                  type="number"
                  step={500}
                  value={activeClaim.total_ticket_inr}
                  onChange={(e) =>
                    updateForm({
                      ...activeClaim,
                      total_ticket_inr: Math.max(500, Number(e.target.value)),
                    })
                  }
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono"
                />
              </label>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2.5">
              <label className="flex items-center justify-between cursor-pointer">
                <span className="font-semibold text-slate-800">
                  Airline blamed "Fog / Force Majeure"
                </span>
                <input
                  type="checkbox"
                  checked={activeClaim.airline_claimed_fog}
                  onChange={(e) =>
                    updateForm({ ...activeClaim, airline_claimed_fog: e.target.checked })
                  }
                  className="w-4 h-4 accent-slate-900"
                />
              </label>

              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-slate-600">
                    Official {activeClaim.origin_icao} METAR Visibility
                  </span>
                  <span
                    className={`font-mono font-bold ${
                      activeClaim.metar_visibility_m < 175 ? "text-red-600" : "text-emerald-700"
                    }`}
                  >
                    {activeClaim.metar_visibility_m} m
                  </span>
                </div>
                <input
                  type="range"
                  min={25}
                  max={1200}
                  step={25}
                  value={activeClaim.metar_visibility_m}
                  onChange={(e) =>
                    updateForm({ ...activeClaim, metar_visibility_m: Number(e.target.value) })
                  }
                  className="swiss-slider"
                />
              </div>

              <label className="flex items-center justify-between text-[11px] text-slate-600 cursor-pointer">
                <span>Checked in on time (mandatory for airport care)</span>
                <input
                  type="checkbox"
                  checked={activeClaim.checked_in_on_time}
                  onChange={(e) =>
                    updateForm({ ...activeClaim, checked_in_on_time: e.target.checked })
                  }
                  className="accent-slate-900"
                />
              </label>
            </div>
          </div>
        </div>

        {/* Right: Statutory Verdict + Cedar Cards + AirSewa Script */}
        <div className="lg:col-span-7 space-y-4">
          {report && (
            <>
              <div className="rounded-2xl border border-slate-900 bg-slate-900 text-white p-5 shadow-md">
                <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-emerald-400">
                  <span className="flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4" />
                    AWS CEDAR VERIFIED · DGCA CAR SEC 3, SERIES M, PART IV
                  </span>
                  <span>{report.flight_no}</span>
                </div>
                <div className="text-lg sm:text-xl font-bold tracking-tight mt-2">
                  {report.headline}
                </div>

                <div
                  className={`mt-3 rounded-xl px-3.5 py-2.5 text-xs flex items-start gap-2.5 ${
                    report.fog_excuse_challenged
                      ? "bg-amber-500/20 border border-amber-400/50 text-amber-100"
                      : "bg-white/10 border border-white/15 text-slate-200"
                  }`}
                >
                  <AlertTriangle
                    className={`w-4 h-4 mt-0.5 shrink-0 ${
                      report.fog_excuse_challenged ? "text-amber-300" : "text-sky-300"
                    }`}
                  />
                  <span>{report.metar_verdict}</span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {report.entitlements.map((item) => (
                  <div
                    key={item.id}
                    className={`rounded-xl border p-4 bg-white transition ${
                      item.entitled ? "border-emerald-300 shadow-sm" : "border-slate-200 opacity-75"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="font-semibold text-sm text-slate-900">{item.title}</div>
                      {item.entitled ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800 shrink-0">
                          <CheckCircle2 className="w-3 h-3" />
                          {item.amount_inr ? `₹${item.amount_inr.toLocaleString("en-IN")}` : "OWED"}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500 shrink-0">
                          <XCircle className="w-3 h-3" />
                          N/A
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-600 mt-2 leading-relaxed">
                      {item.explanation}
                    </p>
                    <div className="mt-3 pt-2 border-t border-slate-100 space-y-0.5 font-mono text-[10px]">
                      <div className="text-slate-700 font-semibold">{item.dgca_clause}</div>
                      <div className="text-sky-700">Cedar: {item.cedar_policy_id}</div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                  <div>
                    <div className="text-xs font-bold text-slate-900">
                      Ready-to-Send AirSewa & Gate Manager Demand Script
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Cites exact DGCA clauses + official {activeClaim.origin_icao} METAR visibility
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => void handleCopyScript()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-800 transition cursor-pointer"
                    >
                      {copied ? (
                        <>
                          <ClipboardCheck className="w-3.5 h-3.5 text-emerald-600" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Copy Script
                        </>
                      )}
                    </button>
                    <button
                      onClick={handleDownloadDossier}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white transition cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download Dossier
                    </button>
                  </div>
                </div>
                <pre className="whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 p-3.5 font-mono text-[11px] text-slate-700 leading-relaxed max-h-[210px] overflow-y-auto thin-scroll">
                  {report.airsewa_demand_script}
                </pre>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
