use fogslots_core::models::PassengerClaimInput;
use fogslots_lambdas::{extract_payload, http_ok_response, run_passenger_rights};
use lambda_runtime::{run, service_fn, Error, LambdaEvent};
use serde_json::Value;

async fn handler(event: LambdaEvent<Value>) -> Result<Value, Error> {
    let claim: PassengerClaimInput = extract_payload(event.payload).map_err(Error::from)?;
    let report = run_passenger_rights(&claim);
    Ok(http_ok_response(&report))
}

#[tokio::main]
async fn main() -> Result<(), Error> {
    run(service_fn(handler)).await
}
