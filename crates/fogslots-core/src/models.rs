use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum CatRating {
    CatI,    // Requires >= 550m landing RVR, >= 400m takeoff RVR
    CatIIIB, // Certified down to 50m landing RVR, 125m LVTO takeoff RVR
}

impl CatRating {
    pub fn min_landing_rvr_m(self) -> u32 {
        match self {
            Self::CatI => 550,
            Self::CatIIIB => 50,
        }
    }

    pub fn min_takeoff_rvr_m(self) -> u32 {
        match self {
            Self::CatI => 400,
            Self::CatIIIB => 125,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AircraftTail {
    pub reg: String,
    pub model: String,
    pub cat_rating: CatRating,
    pub home_base: String,
    /// Crew report time in minutes from 00:00 IST (e.g. 210 = 03:30 IST)
    pub crew_report_min: u32,
    pub standby_crew_used: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FlightLeg {
    pub flight_no: String,
    pub tail_reg: String,
    pub origin: String,
    pub dest: String,
    /// Scheduled departure & arrival in minutes from 00:00 IST
    pub sched_dep_min: u32,
    pub sched_arr_min: u32,
    pub pax_count: u32,
    pub basic_fare_inr: u32,
    pub is_shuttle: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VisibilityPoint {
    pub minute_of_day: u32,
    pub rvr_m: u32,
    pub del_slots_per_hr: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VisibilityScenario {
    pub id: String,
    pub label: String,
    pub probability: f64,
    pub curve: Vec<VisibilityPoint>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum LegOutcome {
    OnTime,
    Delayed,
    GdpHeld,
    DivertedAndRecovered,
    PreCancelled,
    FdtlCancelled,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CedarAuditEntry {
    pub subject_id: String,
    pub action: String,
    pub decision: String, // "ALLOW" | "DENY"
    pub policy_ids: Vec<String>,
    pub summary: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SimulatedLeg {
    pub flight_no: String,
    pub orig_tail: String,
    pub assigned_tail: String,
    pub assigned_cat_rating: CatRating,
    pub swapped: bool,
    pub standby_inserted_before: bool,
    pub crew_slid: bool,
    pub gdp_held: bool,
    pub origin: String,
    pub dest: String,
    pub sched_dep_min: u32,
    pub sched_arr_min: u32,
    pub actual_dep_min: u32,
    pub actual_arr_min: u32,
    pub delay_min: u32,
    pub slot_delay_min: u32,
    pub pax_count: u32,
    pub basic_fare_inr: u32,
    pub outcome: LegOutcome,
    pub diverted_to: Option<String>,
    pub tarmac_hold_min: u32,
    pub crew_fdp_min_at_arr: u32,
    pub crew_landings_at_arr: u32,
    pub touched_night_window: bool,
    pub cedar_allowed: bool,
    pub cedar_policy_ids: Vec<String>,
    pub cedar_reason: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub enum RecoveryAction {
    GroundDelayHold {
        flight_no: String,
        origin: String,
        tail_reg: String,
        avoided_diversion: String,
        reason: String,
    },
    CrewReportSlide {
        tail_reg: String,
        old_report_min: u32,
        new_report_min: u32,
        reason: String,
    },
    TailSwap {
        tail_a: String,
        tail_b: String,
        from_minute: u32,
        reason: String,
    },
    SurgicalPreCancel {
        flight_no: String,
        pax_count: u32,
        freed_tail: String,
        reason: String,
    },
    StandbyCrewInsert {
        tail_reg: String,
        before_flight: String,
        report_min: u32,
        reason: String,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScenarioMetrics {
    pub scenario_id: String,
    pub scenario_label: String,
    pub probability: f64,
    pub total_pax_delay_min: u64,
    pub effective_disruption_min: f64,
    pub total_slot_queue_min: u32,
    pub cancelled_pax: u32,
    pub cancellations: u32,
    pub pre_cancellations: u32,
    pub diversions: u32,
    pub tarmac_stranding_min: u32,
    pub cedar_violations: u32,
    pub total_cost_score: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PlanEvaluation {
    pub mode_name: String,
    pub actions: Vec<RecoveryAction>,
    pub expected_pax_delay_min: f64,
    pub expected_disruption_hours: f64,
    pub expected_slot_queue_min: f64,
    pub expected_cancelled_pax: f64,
    pub cvar95_cost_score: f64,
    pub expected_cancellations: f64,
    pub expected_diversions: f64,
    pub expected_tarmac_min: f64,
    pub total_cedar_violations: u32,
    pub scenario_breakdown: Vec<ScenarioMetrics>,
    pub focal_scenario_id: String,
    pub focal_legs: Vec<SimulatedLeg>,
    pub cedar_audit_log: Vec<CedarAuditEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ComparisonResult {
    pub hub_label: String,
    pub total_tails: usize,
    pub total_flights: usize,
    pub naive_fifo: PlanEvaluation,
    pub fogslots_robust: PlanEvaluation,
    pub disruption_hours_saved: f64,
    pub disruption_reduction_pct: f64,
    pub pax_rescued_from_cancel: f64,
    pub cancellations_avoided: f64,
    pub diversions_avoided: f64,
    pub tarmac_min_eliminated: f64,
    pub slot_queue_min_saved: f64,
    pub fdtl_violations_eliminated: u32,
    pub solve_time_ms: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MetarObservation {
    pub icao: String,
    pub iata: String,
    pub city: String,
    pub raw_ob: String,
    pub visibility_m: u32,
    pub temp_c: Option<f32>,
    pub wind_kt: Option<u32>,
    pub cat_status: String,
    pub observed_at: String,
}

// --- Consumer Passenger Rights Models (DGCA CAR Section 3, Series M, Part IV) ---

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum DisruptionType {
    Delay,
    Cancellation,
    DeniedBoarding,
    InvoluntaryDowngrade,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PassengerClaimInput {
    pub flight_no: String,
    pub origin_icao: String,
    pub dest_icao: String,
    pub disruption_type: DisruptionType,
    pub block_time_min: u32,
    pub delay_min: u32,
    pub sched_dep_hour_ist: u32,
    pub cancel_notice_hours: u32,
    pub alt_flight_delay_hours: Option<u32>,
    pub basic_fare_plus_fuel_inr: u32,
    pub total_ticket_inr: u32,
    pub airline_claimed_fog: bool,
    pub metar_visibility_m: u32,
    pub checked_in_on_time: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EntitlementItem {
    pub id: String,
    pub title: String,
    pub entitled: bool,
    pub amount_inr: Option<u32>,
    pub dgca_clause: String,
    pub cedar_policy_id: String,
    pub explanation: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PassengerRightsReport {
    pub flight_no: String,
    pub headline: String,
    pub metar_verdict: String,
    pub fog_excuse_challenged: bool,
    pub max_cash_compensation_inr: u32,
    pub entitlements: Vec<EntitlementItem>,
    pub cedar_audit_log: Vec<CedarAuditEntry>,
    pub airsewa_demand_script: String,
}
