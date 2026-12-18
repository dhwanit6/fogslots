use lambda_runtime::{run, service_fn, Error, LambdaEvent};
use serde_json::Value;

use fogslots_lambdas::{extract_payload, http_ok_response, run_solve_api, SolveApiRequest};

async fn handler(event: LambdaEvent<Value>) -> Result<Value, Error> {
    let req: SolveApiRequest = extract_payload(event.payload).unwrap_or(SolveApiRequest {
        fog_intensity: 1.0,
        focal_scenario_id: "S2_EXPECTED".into(),
        standby_crews: 6,
        full_scale: false,
    });
    let result = run_solve_api(req);
    Ok(http_ok_response(&result))
}

#[tokio::main]
async fn main() -> Result<(), Error> {
    run(service_fn(handler)).await
}
