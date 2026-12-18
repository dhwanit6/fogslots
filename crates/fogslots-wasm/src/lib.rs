use wasm_bindgen::prelude::*;

use fogslots_core::models::PassengerClaimInput;
use fogslots_core::scenario::{
    build_delhi_morning_wave, build_delhi_winter_hub, build_visibility_scenarios,
    parse_noaa_metar_json,
};
use fogslots_core::solver::solve_fogslots_comparison;

fn js_err(msg: impl ToString) -> JsValue {
    JsValue::from_str(&msg.to_string())
}

#[wasm_bindgen]
pub fn wasm_get_hub_data(fog_intensity: f64, full_scale: bool) -> Result<String, JsValue> {
    let (tails, flights) = if full_scale {
        build_delhi_morning_wave()
    } else {
        build_delhi_winter_hub()
    };
    let scenarios = build_visibility_scenarios(fog_intensity);
    serde_json::to_string(&serde_json::json!({
        "tails": tails,
        "flights": flights,
        "scenarios": scenarios,
    }))
    .map_err(js_err)
}

#[wasm_bindgen]
pub fn wasm_solve_fogslots(
    fog_intensity: f64,
    focal_scenario_id: &str,
    standby_crews: usize,
    full_scale: bool,
) -> Result<String, JsValue> {
    let (tails, flights) = if full_scale {
        build_delhi_morning_wave()
    } else {
        build_delhi_winter_hub()
    };
    let scenarios = build_visibility_scenarios(fog_intensity);
    let res = solve_fogslots_comparison(
        &tails,
        &flights,
        &scenarios,
        focal_scenario_id,
        standby_crews,
    );
    serde_json::to_string(&res).map_err(js_err)
}

#[wasm_bindgen]
pub fn wasm_evaluate_passenger_rights(claim_json: &str) -> Result<String, JsValue> {
    let claim: PassengerClaimInput = serde_json::from_str(claim_json).map_err(js_err)?;
    let report = fogslots_core::cedar_rules::global_cedar_engine().evaluate_passenger_rights(&claim);
    serde_json::to_string(&report).map_err(js_err)
}

#[wasm_bindgen]
pub fn wasm_parse_noaa_metar(raw_json: &str) -> Result<String, JsValue> {
    let parsed = parse_noaa_metar_json(raw_json).map_err(js_err)?;
    serde_json::to_string(&parsed).map_err(js_err)
}
