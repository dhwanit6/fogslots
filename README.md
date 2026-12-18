<div align="center">

# FOGSLOTS

**Two-Stage Stochastic Winter Fog Aviation Recovery · Real AWS Cedar Formal Verification · DGCA Passenger Rights & METAR Auditor**

[![Rust](https://img.shields.io/badge/Rust-Core%20%2B%20WASM%20%2B%20ARM64-0f172a?style=flat-square&logo=rust&logoColor=white)](crates/fogslots-core)
[![AWS Cedar](https://img.shields.io/badge/AWS%20Cedar-v4.16%20Policy%20Engine-059669?style=flat-square)](crates/fogslots-core/src/cedar_rules.rs)
[![WebAssembly](https://img.shields.io/badge/WASM-959%20KB%20gzipped-654ff0?style=flat-square&logo=webassembly&logoColor=white)](crates/fogslots-wasm)
[![AWS Serverless](https://img.shields.io/badge/AWS-ARM64%20Lambda%20%2B%20Step%20Functions-ff9900?style=flat-square&logo=amazonwebservices&logoColor=white)](infra/template.yaml)
[![Tests](https://img.shields.io/badge/Tests-6%2F6%20Passing-0284c7?style=flat-square)](#verified-benchmarks--test-suite)
[![License: MIT](https://img.shields.io/badge/License-MIT-334155?style=flat-square)](LICENSE)

_A shared pure-Rust engine compiling to both browser WebAssembly and AWS ARM64 Graviton2 Lambdas — solving Delhi IGI winter fog cascades across 5 probabilistic visibility curves while formally verifying every flight dispatch and passenger entitlement with AWS Cedar._

</div>

---

<!-- Drop screenshots at docs/occ-dispatch.png and docs/passenger-rights.png and uncomment below -->

| Airline OCC Dispatch · Visibility Fan & Time-Space Gantt | Consumer Passenger Rights · DGCA CAR + METAR Audit |
| :------------------------------------------------------: | :------------------------------------------------: |
|          ![OCC Dispatch](docs/occ-dispatch.png)          |   ![Passenger Rights](docs/passenger-rights.png)   |

## The Problem

Every winter, dense radiation fog drops **Delhi IGI (`VIDP`)** below CAT-IIIB landing (`50 m`) and LVTO takeoff (`125 m`) limits while Indian carriers operate under revised **DGCA CAR Section 7, Series J, Part III** Flight Duty Time Limitations (FDTL). Touching the `00:00–06:00 IST` night window caps a crew at **10 hours Flight Duty Period (FDP)** and **2 landings** — turning a single morning diversion to Jaipur (`JAI`) or Lucknow (`LKO`) into an afternoon cancellation cascade across Mumbai, Bengaluru, Hyderabad, and Kolkata.

At the same time, stranded flyers face blanket _"fog / force majeure"_ refusals at airport gates — even though **DGCA CAR Section 3, Series M, Part IV** mandates free meals, overnight hotel accommodation, and zero-fee refunds regardless of weather, and only waives cash compensation when meteorological minimums were genuinely breached.

**FOGSLOTS** tackles both sides of the disruption using one deterministic, formally verified Rust + AWS Cedar codebase:

1. **OCC Dispatch Optimizer:** Computes robust Stage-1 recovery moves across 5 probabilistic RVR recovery curves, cutting expected cancellations by **72%–86%**, eliminating Jaipur/Lucknow tarmac diversions, and guaranteeing **0 DGCA FDTL/RVR violations**.
2. **Passenger Rights & METAR Auditor:** Evaluates any disrupted flight against exact statutory DGCA Cedar policies + airport METAR visibility, flags suspect _"fog"_ excuses when visibility was above operational minimums (`>= 175 m`), and generates a ready-to-send AirSewa / Duty Manager demand dossier.

---

## System Architecture

```mermaid
flowchart LR
    subgraph Inputs["Live Weather & Operational Inputs"]
        METAR["Official NOAA AviationWeather<br/>VIDP / VIJP / VILK / VABB / VOBL"]
        FAN["5 Probabilistic VIDP RVR Curves<br/>Early Lift · Expected · Stubborn · Lockout · Double-Dip"]
    end

    subgraph Engine["Shared Pure-Rust Core (fogslots-core)"]
        SOLVER["Two-Stage Stochastic IROPS Solver<br/>IndexedHub + Discrete-Event 15m LVP Slot Queue<br/>70% Expected Cost + 30% Tail CVaR"]
        FAST["O(1) Parity-Verified Pruner<br/>fast_dgca_leg_allowed()"]
        CEDAR["Real AWS Cedar v4 Authorizer (OnceLock)<br/>DGCA FDTL + CAT-IIIB + Passenger CAR Policies"]
        SOLVER <--> FAST
        SOLVER --> CEDAR
    end

    subgraph Runtime["Dual Deployment Targets"]
        WASM["Browser WebAssembly (fogslots-wasm)<br/>Zero-backend instant client execution"]
        AWS["AWS Serverless (infra/template.yaml)<br/>4x ARM64 Lambdas + Step Functions Express Map<br/>HTTP API Gateway + DynamoDB Audit Table"]
    end

    subgraph UI["Daylight Swiss 2D Instrument UI (React + TS + Tailwind v4)"]
        OCC["OCC Dispatch<br/>30-Flt Hub / 180-Flt Delhi Wave Gantt<br/>Moves · Cedar Audit · 5-Curve CVaR"]
        PAX["Passenger Rights<br/>DGCA CAR Entitlements + METAR Check<br/>1-Click AirSewa Evidence Dossier"]
    end

    METAR --> AWS
    FAN --> Engine
    Engine --> WASM
    Engine --> AWS
    WASM --> OCC
    WASM --> PAX
    AWS -. "Optional Live API URL" .-> OCC
    AWS -. "Optional Live API URL" .-> PAX
    OCC -- "1-Click Check Passenger Claim" --> PAX
```

---

## Verified Benchmarks & Test Suite

All results below are measured directly from `cargo test --release -p fogslots-core -- --nocapture` with conservative, uninflated IROPS disruption weights (`6h` unplanned stranded cancellation, `4h` proactive Stage-1 pre-cancellation) and full formal AWS Cedar certification of every flight across all 5 visibility scenarios:

| Hub Scale                                                                      | Metric                          | Naive FIFO Dispatch | **FOGSLOTS + AWS Cedar** |    Impact    |
| :----------------------------------------------------------------------------- | :------------------------------ | :-----------------: | :----------------------: | :----------: |
| **Focused Hub**<br/>_(10 Tails · 30 Flights)_<br/>`25.67 ms` release           | Expected Cancellations          |       `14.90`       |        **`2.00`**        | **`−86.6%`** |
|                                                                                | Jaipur / Lucknow Diversions     |       `4.00`        |        **`0.00`**        | **`−100%`**  |
|                                                                                | AWS Cedar FDTL / RVR Violations |        `45`         |         **`0`**          | **`−100%`**  |
|                                                                                | Total Passenger Disruption      |    `19,697.7 h`     |     **`9,986.4 h`**      | **`−49.3%`** |
|                                                                                | Passengers Rescued from Cancel  |         `0`         |     **`2,382 pax`**      | **`+2,382`** |
| **Full Delhi IGI Wave**<br/>_(60 Tails · 180 Flights)_<br/>`181.86 ms` release | Expected Cancellations          |       `69.3`        |        **`19.0`**        | **`−72.6%`** |
|                                                                                | Jaipur / Lucknow Diversions     |       `18.0`        |        **`0.0`**         | **`−100%`**  |
|                                                                                | AWS Cedar FDTL / RVR Violations |        `223`        |         **`0`**          | **`−100%`**  |
|                                                                                | Total Passenger Disruption      |    `100,362.2 h`    |     **`50,650.1 h`**     | **`−49.5%`** |
|                                                                                | Passengers Rescued from Cancel  |         `0`         |     **`9,694 pax`**      | **`+9,694`** |

**Automated Verification:**

- `cargo test --workspace`: **6 / 6 passing** (`5` in `fogslots-core`, `1` end-to-end Lambda & API test in `fogslots-lambdas`), including `fast_bounds_match_real_cedar_authorizer_100_percent` (exhaustive parity check across CAT ratings, origin/dest RVR, night/day windows, FDP limits, and 1–7 landings).
- `wasm-pack build`: Clean `wasm32` build bundling real `cedar-policy v4.16.0` (`959.11 KB` gzipped).
- `bun run lint` (`oxlint`) & `bun run build` (`tsc -b && vite build`): **0 warnings, 0 errors**.

---

## Engineering Deep Dive

### 1. Two-Stage Stochastic Recovery & LVP Slot Sequencing (`solver.rs`)

Instead of solving for one fragile point forecast, `solve_fogslots_comparison` optimizes Stage-1 here-and-now decisions across **5 weighted Delhi IGI visibility scenarios** (`70%` expected cost + `30%` worst-20% tail CVaR) using a zero-allocation integer-indexed `IndexedHub` / `FastPlan` and chronological discrete-event 15-minute runway slot queueing:

- **Phase 0 · Ground Delay Program (GDP) Origin Holds:** Holds early inbound CAT-I flights at Mumbai/Bengaluru/Hyderabad/Kolkata gates until Delhi reaches `>= 550 m` RVR, eliminating Jaipur/Lucknow tarmac strandings and preserving DGCA Landing #1.
- **Phase 1 · Crew-Report Slide (`06:05 IST` Daylight Escape):** Slides `05:40`/`05:50` reports past `06:00 IST` where first departure permits — legally escaping the `00:00–06:00` night cliff (`2 → 6` landings, `10h → 13h` FDP) at zero passenger delay.
- **Phase 2 · CAT-IIIB ↔ CAT-I Hub Tail Swaps:** Reassigns `CAT-IIIB` (`50 m` landing / `125 m` LVTO) aircraft onto early Delhi trunk chains while shifting `CAT-I` aircraft onto post-fog daylight rotations.
- **Phase 3 · Targeted Daylight Standby Insertions:** Deploys fresh post-`06:00` standby crews strictly onto tails still breaching FDTL limits.
- **Phase 4–6 · Flow-Continuous Pre-Cancels & Formal AWS Cedar Gate:** Only pre-cancels atomic round-trip shuttles when strictly net-positive, then formally certifies every operated leg across all 5 curves through the cached `cedar-policy` v4 Authorizer.

### 2. Formal Statutory Verification with AWS Cedar (`cedar_rules.rs`)

Every operational and consumer rule is compiled as an explicit `.cedar` policy — zero LLM legal guessing:

| Domain                     | Policy ID                                                                                   | Statutory Rule Encoded                                                                                                                       |
| :------------------------- | :------------------------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------- |
| **DGCA LVO (Sec 8)**       | `forbid-dgca-cat1-landing-below-550m`<br/>`forbid-dgca-cat3b-landing-below-50m`             | Enforces `550 m` CAT-I and `50 m` CAT-IIIB landing minimums (`400 m` / `125 m` LVTO takeoff).                                                |
| **DGCA FDTL (Sec 7)**      | `forbid-dgca-fdtl-night-max-2-landings`<br/>`forbid-dgca-fdtl-night-fdp-over-10h`           | Enforces revised 2025/26 night-window (`00:00–06:00 IST`) cap of 2 landings and `600 min` FDP.                                               |
| **DGCA FDTL (Sec 7)**      | `forbid-dgca-fdtl-day-fdp-exceeded`<br/>`forbid-dgca-fdtl-day-max-6-landings`               | Enforces `13h` daylight FDP with `−30 min` per landing above 2 (floor `11h`) and max 6 landings.                                             |
| **Passenger Care (Sec 3)** | `permit-dgca-3-4-1a/b/c-free-meals`<br/>`permit-dgca-3-4-2-overnight-hotel`                 | Triggers mandatory airport meals (`2h/3h/4h` by block time) and overnight hotel + transfers (`20:00–03:00` delay `>6h` or any delay `>24h`). |
| **Refund & Cash (Sec 3)**  | `permit-dgca-3-4-3-full-refund-or-rebook`<br/>`forbid-dgca-1-4-verified-force-majeure-cash` | Grants zero-fee refund/rebooking; waives cancellation cash payout _only_ when official METAR confirms visibility `< 175 m`.                  |

### 3. Unified OCC ↔ Passenger Rights Workflow (`web/`)

- **OCC Dispatch:** Toggle `Naive FIFO` vs `FOGSLOTS + Cedar`, switch between `30 Flt Hub` and `180 Flt Delhi Wave`, inspect individual flight pills for FDTL clocks and LVP slot delays, and click **`Check Passenger Claim →`** to pre-load that exact flight into the Passenger Rights verifier.
- **Passenger Rights:** Includes 3 real Indian winter presets (Overnight Fog Delay, Suspect _"Fog"_ Cancellation with `600 m` METAR, Overbooked Denied Boarding), live entitlement cards, and 1-click Copy / Download AirSewa demand dossier.

---

## Honest Scope & Limitations

- **Representative Hub Schedules:** Both the 30-flight focused hub and 180-flight Delhi morning wave are structured synthetic representations of Indian domestic rotations rather than live airline crew-roster feeds.
- **Browser METAR CORS:** Direct browser requests to `aviationweather.gov` may be blocked by CORS depending on browser/proxy policy; the UI gracefully falls back to a realistic December winter fog METAR snapshot unless pointed at the deployed `metar_ingest` AWS Lambda endpoint.
- **AWS Infrastructure Status:** All 4 ARM64 Rust Lambda binaries (`metar_ingest`, `scenario_worker`, `solve_api`, `passenger_rights_api`), the Step Functions Express Map (`infra/statemachine.asl.json`), and the SAM template (`infra/template.yaml`) compile and pass end-to-end Rust unit tests locally; live cloud deployment requires `aws`, `sam`, and `cargo-lambda`.

---

## Quickstart

### Local Development (Browser WASM — Zero Cloud Setup Needed)

```bash
# Prerequisites: Rust (with wasm32-unknown-unknown target), wasm-pack, Bun >= 1.2

# 1. Run full Rust test suite (core + Cedar parity + Lambda pipeline)
cargo test --workspace -- --nocapture

# 2. Run release benchmarks (30-flight hub & 180-flight Delhi morning wave)
cargo test --release -p fogslots-core -- --nocapture

# 3. Compile shared Rust + AWS Cedar core to WebAssembly
wasm-pack build crates/fogslots-wasm --target web --out-dir ../../web/src/wasm

# 4. Install dependencies & launch Daylight Swiss OCC + Passenger Rights UI
cd web
bun install
bun run dev
```

### Deploy AWS Serverless Backend (Optional)

```bash
# Prerequisites: AWS CLI, AWS SAM CLI, cargo-lambda
cd infra
sam build && sam deploy --guided
# Paste the output ApiBaseUrl into the UI's "AWS Endpoint" bar for live /metar, /solve & /passenger-rights
```

---

## Repository Layout

```text
fogslots/
├── crates/
│   ├── fogslots-core/        # Pure Rust: models, real AWS Cedar v4 policies, scenarios, METAR parser, stochastic solver
│   ├── fogslots-wasm/        # wasm-bindgen bridge compiling fogslots-core + cedar-policy into browser WASM
│   └── fogslots-lambdas/     # 4 ARM64 Graviton2 Lambda binaries: metar_ingest, scenario_worker, solve_api, passenger_rights_api
├── infra/
│   ├── template.yaml         # AWS SAM IaC: HTTP API Gateway, 4 ARM64 Lambdas, DynamoDB Cedar Audit table, Express Map
│   └── statemachine.asl.json # AWS Step Functions 5-scenario parallel visibility recourse definition
├── web/
│   └── src/
│       ├── components/       # VisibilityGantt (Visibility Fan + 2D OCC Gantt), PassengerRightsView (DGCA + AirSewa)
│       ├── lib/              # Live AWS Lambda / NOAA METAR client + winter fog fallback snapshot
│       └── types/            # Strict TypeScript interfaces mirrored 1:1 with fogslots-core
├── LICENSE                   # MIT License
└── README.md
```

---

## License

MIT © 2026 Dhwanit Patel
