use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use fogslots_core::cedar_rules::global_cedar_engine;
use fogslots_core::models::{
    AircraftTail, CedarAuditEntry, ComparisonResult, FlightLeg, MetarObservation,
    PassengerClaimInput, PassengerRightsReport, ScenarioMetrics, SimulatedLeg, VisibilityScenario,
};
use fogslots_core::scenario::{
    build_delhi_morning_wave, build_delhi_winter_hub, build_visibility_scenarios,
    parse_noaa_metar_json,
};
use fogslots_core::solver::{simulate_scenario, solve_fogslots_comparison, Stage1Decision};

pub const NOAA_INDIA_METAR_URL: &str =
    "https://aviationweather.gov/api/data/metar?ids=VIDP,VIJP,VILK,VIAR,VABB,VOBL,VOHS,VECC&format=json";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScenarioWorkerTask {
    pub tails: Vec<AircraftTail>,
    pub flights: Vec<FlightLeg>,
    pub scenario: VisibilityScenario,
    pub plan: Stage1Decision,
    pub enforce_cedar_hard_cancel: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScenarioWorkerOutput {
    pub metrics: ScenarioMetrics,
    pub legs: Vec<SimulatedLeg>,
    pub audit_log: Vec<CedarAuditEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SolveApiRequest {
    #[serde(default = "default_fog_intensity")]
    pub fog_intensity: f64,
    #[serde(default = "default_focal")]
    pub focal_scenario_id: String,
    #[serde(default = "default_standby")]
    pub standby_crews: usize,
    #[serde(default)]
    pub full_scale: bool,
}

fn default_fog_intensity() -> f64 {
    1.0
}
fn default_focal() -> String {
    "S2_EXPECTED".into()
}
fn default_standby() -> usize {
    6
}

pub fn extract_payload<T: for<'de> Deserialize<'de>>(raw: Value) -> Result<T, String> {
    if let Some(body_str) = raw.get("body").and_then(|b| b.as_str()) {
        serde_json::from_str::<T>(body_str).map_err(|e| format!("invalid API body JSON: {e}"))
    } else {
        serde_json::from_value::<T>(raw).map_err(|e| format!("invalid JSON payload: {e}"))
    }
}

pub fn http_ok_response<T: Serialize>(data: &T) -> Value {
    json!({
        "statusCode": 200,
        "headers": {
            "content-type": "application/json",
            "access-control-allow-origin": "*",
            "access-control-allow-methods": "GET,POST,OPTIONS",
            "access-control-allow-headers": "content-type"
        },
        "body": serde_json::to_string(data).unwrap_or_else(|_| "{}".into())
    })
}

pub fn run_scenario_worker(task: ScenarioWorkerTask) -> ScenarioWorkerOutput {
    let cedar = global_cedar_engine();
    let (metrics, legs, audit_log) = simulate_scenario(
        &task.tails,
        &task.flights,
        &task.scenario,
        &task.plan,
        task.enforce_cedar_hard_cancel,
        cedar,
    );
    ScenarioWorkerOutput {
        metrics,
        legs,
        audit_log,
    }
}

pub fn run_solve_api(req: SolveApiRequest) -> ComparisonResult {
    let t0 = std::time::Instant::now();
    let (tails, flights) = if req.full_scale {
        build_delhi_morning_wave()
    } else {
        build_delhi_winter_hub()
    };
    let scenarios = build_visibility_scenarios(req.fog_intensity);
    let mut res = solve_fogslots_comparison(
        &tails,
        &flights,
        &scenarios,
        &req.focal_scenario_id,
        req.standby_crews,
    );
    res.solve_time_ms = t0.elapsed().as_secs_f64() * 1000.0;
    res
}

pub fn run_passenger_rights(input: &PassengerClaimInput) -> PassengerRightsReport {
    global_cedar_engine().evaluate_passenger_rights(input)
}

pub async fn fetch_live_india_metars() -> Result<Vec<MetarObservation>, String> {
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(6))
        .user_agent("FOGSLOTS-AWS-Lambda/0.1 (WinterHacks)")
        .build()
        .map_err(|e| format!("http client build error: {e}"))?;

    let resp = client
        .get(NOAA_INDIA_METAR_URL)
        .send()
        .await
        .map_err(|e| format!("NOAA METAR request error: {e}"))?;
    let text = resp
        .text()
        .await
        .map_err(|e| format!("NOAA METAR body error: {e}"))?;
    parse_noaa_metar_json(&text)
}

#[cfg(test)]
mod tests {
    use super::*;
    use fogslots_core::models::DisruptionType;

    #[test]
    fn step_functions_parallel_workers_and_passenger_api_work_end_to_end() {
        let solve = run_solve_api(SolveApiRequest {
            fog_intensity: 1.0,
            focal_scenario_id: "S2_EXPECTED".into(),
            standby_crews: 6,
            full_scale: false,
        });
        assert_eq!(solve.fogslots_robust.total_cedar_violations, 0);
        assert!(solve.fogslots_robust.expected_cancellations <= 2.0);
        assert!(solve.disruption_reduction_pct >= 49.0);

        let full = run_solve_api(SolveApiRequest {
            fog_intensity: 1.0,
            focal_scenario_id: "S2_EXPECTED".into(),
            standby_crews: 18,
            full_scale: true,
        });
        assert_eq!(full.total_flights, 180);
        assert_eq!(full.fogslots_robust.total_cedar_violations, 0);
        assert!(full.disruption_reduction_pct >= 45.0);

        let (tails, flights) = build_delhi_winter_hub();
        let scenarios = build_visibility_scenarios(1.0);
        let worker_out = run_scenario_worker(ScenarioWorkerTask {
            tails,
            flights,
            scenario: scenarios[1].clone(),
            plan: Stage1Decision::default(),
            enforce_cedar_hard_cancel: false,
        });
        assert!(!worker_out.legs.is_empty());
        assert!(!worker_out.audit_log.is_empty());

        let raw_event = json!({
            "body": serde_json::to_string(&PassengerClaimInput {
                flight_no: "6E-2041".into(),
                origin_icao: "VIDP".into(),
                dest_icao: "VABB".into(),
                disruption_type: DisruptionType::Cancellation,
                block_time_min: 135,
                delay_min: 0,
                sched_dep_hour_ist: 7,
                cancel_notice_hours: 4,
                alt_flight_delay_hours: Some(6),
                basic_fare_plus_fuel_inr: 9200,
                total_ticket_inr: 10500,
                airline_claimed_fog: true,
                metar_visibility_m: 500,
                checked_in_on_time: true,
            }).unwrap()
        });
        let parsed: PassengerClaimInput = extract_payload(raw_event).unwrap();
        let report = run_passenger_rights(&parsed);
        assert!(report.fog_excuse_challenged);
        assert_eq!(report.max_cash_compensation_inr, 9200);
    }
}
