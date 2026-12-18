use std::str::FromStr;
use std::sync::OnceLock;

use cedar_policy::{
    Authorizer, Context, Decision, Entities, EntityUid, Policy, PolicyId, PolicySet, Request,
};
use serde_json::json;

use crate::models::{
    CatRating, CedarAuditEntry, DisruptionType, EntitlementItem, PassengerClaimInput,
    PassengerRightsReport,
};

static GLOBAL_CEDAR: OnceLock<DgcaCedarEngine> = OnceLock::new();

/// Process-wide cached AWS Cedar engine so `.cedar` policies are parsed exactly ONCE
/// across all WASM slider updates and warm AWS Lambda invocations.
pub fn global_cedar_engine() -> &'static DgcaCedarEngine {
    GLOBAL_CEDAR.get_or_init(DgcaCedarEngine::new)
}

/// Real AWS Cedar Policy Suite encoding:
/// 1. DGCA CAR Section 7, Series J, Part III (Revised 2025/2026 FDTL — Night 00:00-06:00 cliff)
/// 2. DGCA CAR Section 8 (Low Visibility Operations — CAT-IIIB 50m / LVTO 125m / CAT-I 550m)
/// 3. DGCA CAR Section 3, Series M, Part IV (Passenger Rights — Meals, Hotel, Refund, Cash Comp)
pub struct DgcaCedarEngine {
    authorizer: Authorizer,
    ops_policies: PolicySet,
    pax_policies: PolicySet,
    dispatch_action: EntityUid,
    claimant_principal: EntityUid,
    empty_entities: Entities,
}

impl Default for DgcaCedarEngine {
    fn default() -> Self {
        Self::new()
    }
}

fn add_named_policy(ps: &mut PolicySet, id: &str, src: &str) {
    let policy = Policy::parse(Some(PolicyId::new(id)), src)
        .unwrap_or_else(|e| panic!("failed to parse Cedar policy {id}: {e}"));
    ps.add(policy)
        .unwrap_or_else(|e| panic!("failed to add Cedar policy {id}: {e}"));
}

impl DgcaCedarEngine {
    pub fn new() -> Self {
        let mut ops_policies = PolicySet::new();

        add_named_policy(
            &mut ops_policies,
            "permit-flight-dispatch-base",
            r#"
            permit(
                principal,
                action == Action::"dispatch_leg",
                resource
            );
            "#,
        );

        add_named_policy(
            &mut ops_policies,
            "forbid-dgca-cat1-landing-below-550m",
            r#"
            forbid(
                principal,
                action == Action::"dispatch_leg",
                resource
            ) when {
                context.is_cat3b == false && context.dest_rvr_m < 550
            };
            "#,
        );

        add_named_policy(
            &mut ops_policies,
            "forbid-dgca-cat3b-landing-below-50m",
            r#"
            forbid(
                principal,
                action == Action::"dispatch_leg",
                resource
            ) when {
                context.is_cat3b == true && context.dest_rvr_m < 50
            };
            "#,
        );

        add_named_policy(
            &mut ops_policies,
            "forbid-dgca-cat1-takeoff-below-400m",
            r#"
            forbid(
                principal,
                action == Action::"dispatch_leg",
                resource
            ) when {
                context.is_cat3b == false && context.origin_rvr_m < 400
            };
            "#,
        );

        add_named_policy(
            &mut ops_policies,
            "forbid-dgca-lvto-takeoff-below-125m",
            r#"
            forbid(
                principal,
                action == Action::"dispatch_leg",
                resource
            ) when {
                context.is_cat3b == true && context.origin_rvr_m < 125
            };
            "#,
        );

        add_named_policy(
            &mut ops_policies,
            "forbid-dgca-fdtl-night-fdp-over-10h",
            r#"
            forbid(
                principal,
                action == Action::"dispatch_leg",
                resource
            ) when {
                context.touched_night_window == true && context.crew_fdp_min > 600
            };
            "#,
        );

        add_named_policy(
            &mut ops_policies,
            "forbid-dgca-fdtl-night-max-2-landings",
            r#"
            forbid(
                principal,
                action == Action::"dispatch_leg",
                resource
            ) when {
                context.touched_night_window == true && context.crew_landings > 2
            };
            "#,
        );

        add_named_policy(
            &mut ops_policies,
            "forbid-dgca-fdtl-day-fdp-exceeded",
            r#"
            forbid(
                principal,
                action == Action::"dispatch_leg",
                resource
            ) when {
                context.touched_night_window == false && context.crew_fdp_min > context.max_day_fdp_min
            };
            "#,
        );

        add_named_policy(
            &mut ops_policies,
            "forbid-dgca-fdtl-day-max-6-landings",
            r#"
            forbid(
                principal,
                action == Action::"dispatch_leg",
                resource
            ) when {
                context.touched_night_window == false && context.crew_landings > 6
            };
            "#,
        );

        // --- Consumer Passenger Rights Cedar Policies (DGCA CAR Section 3, Series M, Part IV) ---
        let mut pax_policies = PolicySet::new();

        add_named_policy(
            &mut pax_policies,
            "permit-dgca-3-4-1a-free-meals",
            r#"
            permit(
                principal,
                action == Action::"claim_free_meals",
                resource
            ) when {
                context.checked_in_on_time == true &&
                context.block_time_min <= 150 &&
                context.delay_min >= 120
            };
            "#,
        );

        add_named_policy(
            &mut pax_policies,
            "permit-dgca-3-4-1b-free-meals",
            r#"
            permit(
                principal,
                action == Action::"claim_free_meals",
                resource
            ) when {
                context.checked_in_on_time == true &&
                context.block_time_min > 150 &&
                context.block_time_min <= 300 &&
                context.delay_min >= 180
            };
            "#,
        );

        add_named_policy(
            &mut pax_policies,
            "permit-dgca-3-4-1c-free-meals",
            r#"
            permit(
                principal,
                action == Action::"claim_free_meals",
                resource
            ) when {
                context.checked_in_on_time == true &&
                context.block_time_min > 300 &&
                context.delay_min >= 240
            };
            "#,
        );

        add_named_policy(
            &mut pax_policies,
            "permit-dgca-3-3-1-cancel-wait-meals",
            r#"
            permit(
                principal,
                action == Action::"claim_free_meals",
                resource
            ) when {
                context.is_cancellation == true && context.checked_in_on_time == true
            };
            "#,
        );

        add_named_policy(
            &mut pax_policies,
            "permit-dgca-3-4-2-overnight-hotel",
            r#"
            permit(
                principal,
                action == Action::"claim_free_hotel",
                resource
            ) when {
                context.checked_in_on_time == true &&
                context.is_overnight_dep == true &&
                context.delay_min > 360
            };
            "#,
        );

        add_named_policy(
            &mut pax_policies,
            "permit-dgca-3-4-2-24h-hotel",
            r#"
            permit(
                principal,
                action == Action::"claim_free_hotel",
                resource
            ) when {
                context.checked_in_on_time == true &&
                context.delay_min > 1440
            };
            "#,
        );

        add_named_policy(
            &mut pax_policies,
            "permit-dgca-3-4-3-full-refund-or-rebook",
            r#"
            permit(
                principal,
                action == Action::"claim_refund_or_rebook",
                resource
            ) when {
                context.delay_min > 360 || context.is_cancellation == true || context.is_denied_boarding == true
            };
            "#,
        );

        add_named_policy(
            &mut pax_policies,
            "permit-dgca-3-3-2-cancellation-cash",
            r#"
            permit(
                principal,
                action == Action::"claim_cash_compensation",
                resource
            ) when {
                context.is_cancellation == true &&
                context.cancel_notice_hours < 336 &&
                context.alt_within_2h == false
            };
            "#,
        );

        add_named_policy(
            &mut pax_policies,
            "permit-dgca-3-2-2-denied-boarding-cash",
            r#"
            permit(
                principal,
                action == Action::"claim_cash_compensation",
                resource
            ) when {
                context.is_denied_boarding == true &&
                context.alt_within_1h == false
            };
            "#,
        );

        add_named_policy(
            &mut pax_policies,
            "permit-dgca-3-5-1-downgrade-refund",
            r#"
            permit(
                principal,
                action == Action::"claim_cash_compensation",
                resource
            ) when {
                context.is_downgrade == true
            };
            "#,
        );

        add_named_policy(
            &mut pax_policies,
            "forbid-dgca-1-4-verified-force-majeure-cash",
            r#"
            forbid(
                principal,
                action == Action::"claim_cash_compensation",
                resource
            ) when {
                context.is_cancellation == true &&
                context.airline_claimed_fog == true &&
                context.metar_visibility_m < 175
            };
            "#,
        );

        Self {
            authorizer: Authorizer::new(),
            ops_policies,
            pax_policies,
            dispatch_action: EntityUid::from_str("Action::\"dispatch_leg\"").unwrap(),
            claimant_principal: EntityUid::from_str("Passenger::\"claimant\"").unwrap(),
            empty_entities: Entities::empty(),
        }
    }

    #[allow(clippy::too_many_arguments)]
    pub fn authorize_flight_leg(
        &self,
        flight_no: &str,
        tail_reg: &str,
        cat_rating: CatRating,
        origin_rvr_m: u32,
        dest_rvr_m: u32,
        touched_night_window: bool,
        crew_fdp_min: u32,
        crew_landings: u32,
    ) -> (bool, Vec<String>, String) {
        let max_day_fdp_min: i64 = if crew_landings <= 2 {
            780
        } else {
            (780i64 - ((crew_landings as i64 - 2) * 30)).max(660)
        };

        let principal = EntityUid::from_str(&format!("Tail::\"{tail_reg}\"")).unwrap();
        let resource = EntityUid::from_str(&format!("Flight::\"{flight_no}\"")).unwrap();
        let ctx = Context::from_json_value(
            json!({
                "is_cat3b": cat_rating == CatRating::CatIIIB,
                "origin_rvr_m": origin_rvr_m as i64,
                "dest_rvr_m": dest_rvr_m as i64,
                "touched_night_window": touched_night_window,
                "crew_fdp_min": crew_fdp_min as i64,
                "crew_landings": crew_landings as i64,
                "max_day_fdp_min": max_day_fdp_min,
            }),
            None,
        )
        .unwrap();

        let req =
            Request::new(principal, self.dispatch_action.clone(), resource, ctx, None).unwrap();
        let resp =
            self.authorizer
                .is_authorized(&req, &self.ops_policies, &self.empty_entities);
        let allowed = resp.decision() == Decision::Allow;
        let ids: Vec<String> = resp
            .diagnostics()
            .reason()
            .map(|id| id.to_string())
            .collect();

        let summary = if allowed {
            format!("PERMIT {flight_no} ({tail_reg}) · FDTL {crew_fdp_min}m / {crew_landings} ldg")
        } else {
            format!(
                "FORBID {flight_no} ({tail_reg}) · violated {}",
                ids.join(", ")
            )
        };
        (allowed, ids, summary)
    }

    pub fn evaluate_passenger_rights(&self, input: &PassengerClaimInput) -> PassengerRightsReport {
        let is_overnight_dep = input.sched_dep_hour_ist >= 20 || input.sched_dep_hour_ist < 3;
        let is_cancellation = input.disruption_type == DisruptionType::Cancellation;
        let is_denied_boarding = input.disruption_type == DisruptionType::DeniedBoarding;
        let is_downgrade = input.disruption_type == DisruptionType::InvoluntaryDowngrade;

        let alt_within_1h = matches!(input.alt_flight_delay_hours, Some(h) if h <= 1);
        let alt_within_2h = matches!(input.alt_flight_delay_hours, Some(h) if h <= 2);

        let ctx_json = json!({
            "checked_in_on_time": input.checked_in_on_time,
            "block_time_min": input.block_time_min as i64,
            "delay_min": input.delay_min as i64,
            "is_overnight_dep": is_overnight_dep,
            "is_cancellation": is_cancellation,
            "is_denied_boarding": is_denied_boarding,
            "is_downgrade": is_downgrade,
            "cancel_notice_hours": input.cancel_notice_hours as i64,
            "alt_within_1h": alt_within_1h,
            "alt_within_2h": alt_within_2h,
            "airline_claimed_fog": input.airline_claimed_fog,
            "metar_visibility_m": input.metar_visibility_m as i64,
        });

        let resource = EntityUid::from_str(&format!("Flight::\"{}\"", input.flight_no)).unwrap();

        let eval_action = |act_name: &str| -> (bool, Vec<String>) {
            let action = EntityUid::from_str(&format!("Action::\"{act_name}\"")).unwrap();
            let ctx = Context::from_json_value(ctx_json.clone(), None).unwrap();
            let req = Request::new(
                self.claimant_principal.clone(),
                action,
                resource.clone(),
                ctx,
                None,
            )
            .unwrap();
            let resp = self
                .authorizer
                .is_authorized(&req, &self.pax_policies, &self.empty_entities);
            let allowed = resp.decision() == Decision::Allow;
            let ids: Vec<String> = resp
                .diagnostics()
                .reason()
                .map(|id| id.to_string())
                .collect();
            (allowed, ids)
        };

        let (meals_ok, meals_ids) = eval_action("claim_free_meals");
        let (hotel_ok, hotel_ids) = eval_action("claim_free_hotel");
        let (refund_ok, refund_ids) = eval_action("claim_refund_or_rebook");
        let (cash_ok, cash_ids) = eval_action("claim_cash_compensation");

        let cash_inr: u32 = if !cash_ok {
            0
        } else if is_cancellation {
            let cap = if input.block_time_min <= 60 {
                5_000
            } else if input.block_time_min <= 120 {
                7_500
            } else {
                10_000
            };
            cap.min(input.basic_fare_plus_fuel_inr)
        } else if is_denied_boarding {
            let within_24h = matches!(input.alt_flight_delay_hours, Some(h) if h <= 24);
            if within_24h {
                (input.basic_fare_plus_fuel_inr * 2).min(10_000)
            } else {
                (input.basic_fare_plus_fuel_inr * 4).min(20_000)
            }
        } else if is_downgrade {
            (input.total_ticket_inr * 75) / 100
        } else {
            0
        };

        let fog_excuse_challenged = input.airline_claimed_fog && input.metar_visibility_m >= 175;
        let metar_verdict = if !input.airline_claimed_fog {
            format!(
                "Official METAR at {} reported {}m visibility. No meteorological force-majeure waiver claimed.",
                input.origin_icao, input.metar_visibility_m
            )
        } else if fog_excuse_challenged {
            format!(
                "CHALLENGE AIRLINE 'FOG' EXCUSE: Official METAR at {} reported {}m visibility — well above CAT-IIIB (50m) / LVTO (125m) limits. Force-majeure cash exemption (CAR Para 1.4) does NOT automatically hold.",
                input.origin_icao, input.metar_visibility_m
            )
        } else {
            format!(
                "Verified dense fog: Official METAR at {} reported {}m (<175m). CAR Para 1.4 waives cash compensation for cancellations, but DUTY OF CARE (free meals, overnight hotel, and full zero-fee refund) STILL APPLIES.",
                input.origin_icao, input.metar_visibility_m
            )
        };

        let meal_threshold_h = if input.block_time_min <= 150 {
            "2h"
        } else if input.block_time_min <= 300 {
            "3h"
        } else {
            "4h"
        };

        let entitlements = vec![
            EntitlementItem {
                id: "meals".into(),
                title: "Free Meals & Refreshments".into(),
                entitled: meals_ok,
                amount_inr: None,
                dgca_clause: "DGCA CAR Sec 3, Series M, Pt IV · Para 3.4.1 & 3.8.1(a)".into(),
                cedar_policy_id: meals_ids
                    .first()
                    .cloned()
                    .unwrap_or_else(|| "default-deny".into()),
                explanation: if meals_ok {
                    format!(
                        "Mandatory free meals & refreshments at the airport (threshold {meal_threshold_h} crossed for a {} min flight; applies even during fog delays).",
                        input.block_time_min
                    )
                } else {
                    format!(
                        "Requires delay >= {meal_threshold_h} for a {} min flight (and on-time check-in).",
                        input.block_time_min
                    )
                },
            },
            EntitlementItem {
                id: "hotel".into(),
                title: "Free Hotel Accommodation + Transfers".into(),
                entitled: hotel_ok,
                amount_inr: None,
                dgca_clause: "DGCA CAR Sec 3, Series M, Pt IV · Para 3.4.2 & 3.8.1(b)".into(),
                cedar_policy_id: hotel_ids
                    .first()
                    .cloned()
                    .unwrap_or_else(|| "default-deny".into()),
                explanation: if hotel_ok {
                    if is_overnight_dep {
                        "Mandatory free hotel room + airport transfers: flight scheduled between 20:00–03:00 IST delayed >6 hours.".into()
                    } else {
                        "Mandatory free hotel room + airport transfers: delay exceeds 24 hours.".into()
                    }
                } else {
                    "Triggered if delay exceeds 6h for 20:00–03:00 IST departures, or exceeds 24h for daytime departures.".into()
                },
            },
            EntitlementItem {
                id: "refund".into(),
                title: "Full Zero-Fee Refund or Free Alternate Flight".into(),
                entitled: refund_ok,
                amount_inr: None,
                dgca_clause: "DGCA CAR Sec 3, Series M, Pt IV · Para 3.4.3 / 3.3.1".into(),
                cedar_policy_id: refund_ids
                    .first()
                    .cloned()
                    .unwrap_or_else(|| "default-deny".into()),
                explanation: if refund_ok {
                    "You can demand either an alternate flight at zero extra fare OR a 100% full refund without cancellation fees (no forced credit shells without consent).".into()
                } else {
                    "Full zero-fee refund right triggers on cancellations or domestic delays exceeding 6 hours.".into()
                },
            },
            EntitlementItem {
                id: "cash".into(),
                title: "Statutory Cash / Bank Compensation".into(),
                entitled: cash_ok,
                amount_inr: if cash_ok { Some(cash_inr) } else { None },
                dgca_clause: if is_denied_boarding {
                    "DGCA CAR Sec 3, Series M, Pt IV · Para 3.2.2 & 3.7".into()
                } else if is_downgrade {
                    "DGCA CAR Sec 3, Series M, Pt IV · Para 3.5.1".into()
                } else {
                    "DGCA CAR Sec 3, Series M, Pt IV · Para 3.3.2, 1.4 & 3.7".into()
                },
                cedar_policy_id: cash_ids
                    .first()
                    .cloned()
                    .unwrap_or_else(|| "default-deny".into()),
                explanation: if cash_ok {
                    format!(
                        "Eligible for up to Rs {cash_inr} via cash or bank transfer (vouchers ONLY with your signed consent under Para 3.7)."
                    )
                } else if cash_ids.iter().any(|id| id.contains("force-majeure")) {
                    "Waived under CAR Para 1.4 because official METAR verified dense fog (<175m). Meals, hotel, and full refund rights above remain enforceable.".into()
                } else {
                    "Under DGCA rules, delays alone provide meals, hotel, and refund rights; cash payouts apply to short-notice cancellations, denied boarding, or involuntary downgrades.".into()
                },
            },
        ];

        let cedar_audit_log = vec![
            CedarAuditEntry {
                subject_id: input.flight_no.clone(),
                action: "claim_free_meals".into(),
                decision: if meals_ok { "ALLOW" } else { "DENY" }.into(),
                policy_ids: meals_ids,
                summary: "DGCA Para 3.4.1 / 3.8.1(a) Meals".into(),
            },
            CedarAuditEntry {
                subject_id: input.flight_no.clone(),
                action: "claim_free_hotel".into(),
                decision: if hotel_ok { "ALLOW" } else { "DENY" }.into(),
                policy_ids: hotel_ids,
                summary: "DGCA Para 3.4.2 / 3.8.1(b) Hotel".into(),
            },
            CedarAuditEntry {
                subject_id: input.flight_no.clone(),
                action: "claim_refund_or_rebook".into(),
                decision: if refund_ok { "ALLOW" } else { "DENY" }.into(),
                policy_ids: refund_ids,
                summary: "DGCA Para 3.4.3 / 3.3.1 Refund/Rebook".into(),
            },
            CedarAuditEntry {
                subject_id: input.flight_no.clone(),
                action: "claim_cash_compensation".into(),
                decision: if cash_ok { "ALLOW" } else { "DENY" }.into(),
                policy_ids: cash_ids,
                summary: format!("DGCA Cash Payout (Rs {cash_inr})"),
            },
        ];

        let mut owed_parts: Vec<String> = Vec::new();
        if meals_ok {
            owed_parts.push("Free Meals".into());
        }
        if hotel_ok {
            owed_parts.push("Free Hotel + Transfers".into());
        }
        if refund_ok {
            owed_parts.push("Full Refund / Alternate Flight".into());
        }
        if cash_ok && cash_inr > 0 {
            owed_parts.push(format!("Up to Rs {cash_inr} Cash"));
        }

        let headline = if owed_parts.is_empty() {
            "Currently below DGCA mandatory care thresholds".into()
        } else {
            format!("AIRLINE OWES YOU: {}", owed_parts.join(" + "))
        };

        let airsewa_demand_script = format!(
            "Subject: Formal DGCA CAR Section 3, Series M, Part IV Demand — Flight {} ({}->{})\n\n\
            To the Duty Manager / Nodal Officer,\n\
            I hold a confirmed booking on Flight {} ({} to {}, scheduled block {} min, scheduled departure {:02}:00 IST). \
            Due to a {:?} ({} min delay), I am formally invoking my statutory entitlements under DGCA CAR Section 3, Series M, Part IV:\n\
            - {}\n\
            METAR Weather Record ({}): {}m visibility ({}).\n\n\
            Under Para 3.7, any applicable monetary compensation must be paid via cash/bank transfer (I do not consent to travel vouchers). \
            Please issue written confirmation at the gate or I will escalate this timestamped dossier on the MoCA AirSewa portal (Para 3.9.2).",
            input.flight_no,
            input.origin_icao,
            input.dest_icao,
            input.flight_no,
            input.origin_icao,
            input.dest_icao,
            input.block_time_min,
            input.sched_dep_hour_ist,
            input.disruption_type,
            input.delay_min,
            if owed_parts.is_empty() {
                "Written delay reason and status updates (Para 3.1)".to_string()
            } else {
                owed_parts.join(", ")
            },
            input.origin_icao,
            input.metar_visibility_m,
            if fog_excuse_challenged {
                "above CAT-IIIB/LVTO limits — force majeure waiver contested"
            } else {
                "logged from official ICAO METAR"
            }
        );

        PassengerRightsReport {
            flight_no: input.flight_no.clone(),
            headline,
            metar_verdict,
            fog_excuse_challenged,
            max_cash_compensation_inr: cash_inr,
            entitlements,
            cedar_audit_log,
            airsewa_demand_script,
        }
    }
}

/// O(1) bit-identical fast-path mirror of the DGCA Cedar operational rules used strictly inside
/// the solver's inner search loop. Every final winning schedule & FIFO baseline is formally
/// certified through the real `DgcaCedarEngine::authorize_flight_leg` authorizer.
#[inline]
#[allow(clippy::too_many_arguments)]
pub fn fast_dgca_leg_allowed(
    cat_rating: CatRating,
    origin_rvr_m: u32,
    dest_rvr_m: u32,
    touched_night_window: bool,
    crew_fdp_min: u32,
    crew_landings: u32,
) -> bool {
    match cat_rating {
        CatRating::CatI => {
            if dest_rvr_m < 550 || origin_rvr_m < 400 {
                return false;
            }
        }
        CatRating::CatIIIB => {
            if dest_rvr_m < 50 || origin_rvr_m < 125 {
                return false;
            }
        }
    }
    if touched_night_window {
        crew_fdp_min <= 600 && crew_landings <= 2
    } else {
        let max_day_fdp: u32 = if crew_landings <= 2 {
            780
        } else {
            780u32.saturating_sub((crew_landings - 2) * 30).max(660)
        };
        crew_fdp_min <= max_day_fdp && crew_landings <= 6
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cedar_blocks_night_third_landing_and_cat1_low_rvr() {
        let engine = global_cedar_engine();

        let (ok, ids, _) = engine.authorize_flight_leg(
            "6E-2041",
            "VT-ICA",
            CatRating::CatI,
            1200,
            40,
            true,
            240,
            1,
        );
        assert!(!ok);
        assert!(ids.iter().any(|s| s == "forbid-dgca-cat1-landing-below-550m"));

        let (ok2, _, _) = engine.authorize_flight_leg(
            "6E-2041",
            "VT-IFG",
            CatRating::CatIIIB,
            1200,
            75,
            true,
            480,
            2,
        );
        assert!(ok2);

        let (ok3, ids3, _) = engine.authorize_flight_leg(
            "6E-2043",
            "VT-IFG",
            CatRating::CatIIIB,
            1200,
            1500,
            true,
            510,
            3,
        );
        assert!(!ok3);
        assert!(ids3
            .iter()
            .any(|s| s == "forbid-dgca-fdtl-night-max-2-landings"));
    }

    #[test]
    fn cedar_evaluates_passenger_rights_and_challenges_fake_fog_excuse() {
        let engine = global_cedar_engine();

        let overnight = engine.evaluate_passenger_rights(&PassengerClaimInput {
            flight_no: "AI-419".into(),
            origin_icao: "VIDP".into(),
            dest_icao: "VOBL".into(),
            disruption_type: DisruptionType::Delay,
            block_time_min: 165,
            delay_min: 420,
            sched_dep_hour_ist: 1,
            cancel_notice_hours: 0,
            alt_flight_delay_hours: None,
            basic_fare_plus_fuel_inr: 7200,
            total_ticket_inr: 8400,
            airline_claimed_fog: true,
            metar_visibility_m: 40,
            checked_in_on_time: true,
        });
        assert!(overnight
            .entitlements
            .iter()
            .find(|e| e.id == "meals")
            .unwrap()
            .entitled);
        assert!(overnight
            .entitlements
            .iter()
            .find(|e| e.id == "hotel")
            .unwrap()
            .entitled);
        assert!(overnight
            .entitlements
            .iter()
            .find(|e| e.id == "refund")
            .unwrap()
            .entitled);
        assert!(!overnight.fog_excuse_challenged);

        let fake_fog = engine.evaluate_passenger_rights(&PassengerClaimInput {
            flight_no: "QP-1302".into(),
            origin_icao: "VIDP".into(),
            dest_icao: "VOHS".into(),
            disruption_type: DisruptionType::Cancellation,
            block_time_min: 140,
            delay_min: 0,
            sched_dep_hour_ist: 8,
            cancel_notice_hours: 6,
            alt_flight_delay_hours: Some(5),
            basic_fare_plus_fuel_inr: 11500,
            total_ticket_inr: 13200,
            airline_claimed_fog: true,
            metar_visibility_m: 600,
            checked_in_on_time: true,
        });
        assert!(fake_fog.fog_excuse_challenged);
        assert_eq!(fake_fog.max_cash_compensation_inr, 10_000);
    }

    #[test]
    fn fast_bounds_match_real_cedar_authorizer_100_percent() {
        let engine = global_cedar_engine();
        for cat in [CatRating::CatI, CatRating::CatIIIB] {
            for &orvr in &[40u32, 125, 399, 400, 1200] {
                for &drvr in &[40u32, 50, 549, 550, 1200] {
                    for night in [false, true] {
                        for &fdp in &[580u32, 600, 601, 690, 720, 780, 781] {
                            for ldg in 1..=7 {
                                let fast = fast_dgca_leg_allowed(cat, orvr, drvr, night, fdp, ldg);
                                let (cedar_ok, _, _) = engine.authorize_flight_leg(
                                    "6E-TEST", "VT-TST", cat, orvr, drvr, night, fdp, ldg,
                                );
                                assert_eq!(
                                    fast, cedar_ok,
                                    "mismatch for cat={cat:?} orvr={orvr} drvr={drvr} night={night} fdp={fdp} ldg={ldg}"
                                );
                            }
                        }
                    }
                }
            }
        }
    }
}
