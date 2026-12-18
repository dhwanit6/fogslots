use lambda_runtime::{run, service_fn, Error, LambdaEvent};
use fogslots_lambdas::{run_scenario_worker, ScenarioWorkerOutput, ScenarioWorkerTask};

async fn handler(event: LambdaEvent<ScenarioWorkerTask>) -> Result<ScenarioWorkerOutput, Error> {
    Ok(run_scenario_worker(event.payload))
}

#[tokio::main]
async fn main() -> Result<(), Error> {
    run(service_fn(handler)).await
}
