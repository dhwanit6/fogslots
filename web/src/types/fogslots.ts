export type CatRating = "CatI" | "CatIIIB";

export interface AircraftTail {
  reg: string;
  model: string;
  cat_rating: CatRating;
  home_base: string;
  crew_report_min: number;
  standby_crew_used: boolean;
}

export interface FlightLeg {
  flight_no: string;
  tail_reg: string;
  origin: string;
  dest: string;
  sched_dep_min: number;
  sched_arr_min: number;
  pax_count: number;
  basic_fare_inr: number;
  is_shuttle: boolean;
}

export interface VisibilityPoint {
  minute_of_day: number;
  rvr_m: number;
  del_slots_per_hr: number;
}

export interface VisibilityScenario {
  id: string;
  label: string;
  probability: number;
  curve: VisibilityPoint[];
}

export interface HubData {
  tails: AircraftTail[];
  flights: FlightLeg[];
  scenarios: VisibilityScenario[];
}

export type LegOutcome =
  | "OnTime"
  | "Delayed"
  | "GdpHeld"
  | "DivertedAndRecovered"
  | "PreCancelled"
  | "FdtlCancelled";

export interface CedarAuditEntry {
  subject_id: string;
  action: string;
  decision: "ALLOW" | "DENY" | string;
  policy_ids: string[];
  summary: string;
}

export interface SimulatedLeg {
  flight_no: string;
  orig_tail: string;
  assigned_tail: string;
  assigned_cat_rating: CatRating;
  swapped: boolean;
  standby_inserted_before: boolean;
  crew_slid: boolean;
  gdp_held: boolean;
  origin: string;
  dest: string;
  sched_dep_min: number;
  sched_arr_min: number;
  actual_dep_min: number;
  actual_arr_min: number;
  delay_min: number;
  slot_delay_min: number;
  pax_count: number;
  basic_fare_inr: number;
  outcome: LegOutcome;
  diverted_to: string | null;
  tarmac_hold_min: number;
  crew_fdp_min_at_arr: number;
  crew_landings_at_arr: number;
  touched_night_window: boolean;
  cedar_allowed: boolean;
  cedar_policy_ids: string[];
  cedar_reason: string;
}

export type RecoveryAction =
  | {
      GroundDelayHold: {
        flight_no: string;
        origin: string;
        tail_reg: string;
        avoided_diversion: string;
        reason: string;
      };
    }
  | {
      CrewReportSlide: {
        tail_reg: string;
        old_report_min: number;
        new_report_min: number;
        reason: string;
      };
    }
  | {
      TailSwap: {
        tail_a: string;
        tail_b: string;
        from_minute: number;
        reason: string;
      };
    }
  | {
      SurgicalPreCancel: {
        flight_no: string;
        pax_count: number;
        freed_tail: string;
        reason: string;
      };
    }
  | {
      StandbyCrewInsert: {
        tail_reg: string;
        before_flight: string;
        report_min: number;
        reason: string;
      };
    };

export interface ScenarioMetrics {
  scenario_id: string;
  scenario_label: string;
  probability: number;
  total_pax_delay_min: number;
  effective_disruption_min: number;
  total_slot_queue_min: number;
  cancelled_pax: number;
  cancellations: number;
  pre_cancellations: number;
  diversions: number;
  tarmac_stranding_min: number;
  cedar_violations: number;
  total_cost_score: number;
}

export interface PlanEvaluation {
  mode_name: string;
  actions: RecoveryAction[];
  expected_pax_delay_min: number;
  expected_disruption_hours: number;
  expected_slot_queue_min: number;
  expected_cancelled_pax: number;
  cvar95_cost_score: number;
  expected_cancellations: number;
  expected_diversions: number;
  expected_tarmac_min: number;
  total_cedar_violations: number;
  scenario_breakdown: ScenarioMetrics[];
  focal_scenario_id: string;
  focal_legs: SimulatedLeg[];
  cedar_audit_log: CedarAuditEntry[];
}

export interface ComparisonResult {
  hub_label: string;
  total_tails: number;
  total_flights: number;
  naive_fifo: PlanEvaluation;
  fogslots_robust: PlanEvaluation;
  disruption_hours_saved: number;
  disruption_reduction_pct: number;
  pax_rescued_from_cancel: number;
  cancellations_avoided: number;
  diversions_avoided: number;
  tarmac_min_eliminated: number;
  slot_queue_min_saved: number;
  fdtl_violations_eliminated: number;
  solve_time_ms: number;
}

export interface MetarObservation {
  icao: string;
  iata: string;
  city: string;
  raw_ob: string;
  visibility_m: number;
  temp_c: number | null;
  wind_kt: number | null;
  cat_status: string;
  observed_at: string;
}

export type DisruptionType =
  | "Delay"
  | "Cancellation"
  | "DeniedBoarding"
  | "InvoluntaryDowngrade";

export interface PassengerClaimInput {
  flight_no: string;
  origin_icao: string;
  dest_icao: string;
  disruption_type: DisruptionType;
  block_time_min: number;
  delay_min: number;
  sched_dep_hour_ist: number;
  cancel_notice_hours: number;
  alt_flight_delay_hours: number | null;
  basic_fare_plus_fuel_inr: number;
  total_ticket_inr: number;
  airline_claimed_fog: boolean;
  metar_visibility_m: number;
  checked_in_on_time: boolean;
}

export interface EntitlementItem {
  id: string;
  title: string;
  entitled: boolean;
  amount_inr: number | null;
  dgca_clause: string;
  cedar_policy_id: string;
  explanation: string;
}

export interface PassengerRightsReport {
  flight_no: string;
  headline: string;
  metar_verdict: string;
  fog_excuse_challenged: boolean;
  max_cash_compensation_inr: number;
  entitlements: EntitlementItem[];
  cedar_audit_log: CedarAuditEntry[];
  airsewa_demand_script: string;
}

export function fmtMin(minOfDay: number): string {
  const clamped = Math.max(0, Math.round(minOfDay));
  const h = Math.floor(clamped / 60) % 24;
  const m = clamped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function iataToIcao(iata: string): string {
  const map: Record<string, string> = {
    DEL: "VIDP",
    JAI: "VIJP",
    LKO: "VILK",
    ATQ: "VIAR",
    BOM: "VABB",
    BLR: "VOBL",
    HYD: "VOHS",
    CCU: "VECC",
    MAA: "VOMM",
    PNQ: "VAPO",
    AMD: "VAAH",
    GOX: "VOGA",
  };
  return map[iata] ?? "VIDP";
}
