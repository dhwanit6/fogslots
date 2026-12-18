use lambda_runtime::{run, service_fn, Error, LambdaEvent};
use serde_json::{json, Value};

use fogslots_lambdas::{fetch_live_india_metars, http_ok_response};

async fn handler(_event: LambdaEvent<Value>) -> Result<Value, Error> {
    match fetch_live_india_metars().await {
        Ok(obs) => Ok(http_ok_response(&json!({
            "source": "NOAA_AVIATIONWEATHER_LIVE",
            "observations": obs
        }))),
        Err(err) => Ok(http_ok_response(&json!({
            "source": "FALLBACK_ERROR",
            "error": err,
            "observations": []
        }))),
    }
}

#[tokio::main]
async fn main() -> Result<(), Error> {
    run(service_fn(handler)).await
}
