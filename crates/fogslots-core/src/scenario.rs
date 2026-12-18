use crate::models::{
    AircraftTail, CatRating, FlightLeg, MetarObservation, VisibilityPoint, VisibilityScenario,
};

/// Build a focused 10-tail (4 CAT-IIIB, 6 CAT-I), 30-flight Delhi IGI (DEL) winter hub schedule.
pub fn build_delhi_winter_hub() -> (Vec<AircraftTail>, Vec<FlightLeg>) {
    let tails = vec![
        AircraftTail {
            reg: "VT-ICA".into(),
            model: "A320ceo".into(),
            cat_rating: CatRating::CatI,
            home_base: "BOM".into(),
            crew_report_min: 200, // 03:20 IST
            standby_crew_used: false,
        },
        AircraftTail {
            reg: "VT-ICB".into(),
            model: "A320ceo".into(),
            cat_rating: CatRating::CatI,
            home_base: "BLR".into(),
            crew_report_min: 215, // 03:35 IST
            standby_crew_used: false,
        },
        AircraftTail {
            reg: "VT-ICC".into(),
            model: "B737-800".into(),
            cat_rating: CatRating::CatI,
            home_base: "DEL".into(),
            crew_report_min: 270, // 04:30 IST
            standby_crew_used: false,
        },
        AircraftTail {
            reg: "VT-ICD".into(),
            model: "A320ceo".into(),
            cat_rating: CatRating::CatI,
            home_base: "DEL".into(),
            crew_report_min: 300, // 05:00 IST
            standby_crew_used: false,
        },
        AircraftTail {
            reg: "VT-ICE".into(),
            model: "A320ceo".into(),
            cat_rating: CatRating::CatI,
            home_base: "HYD".into(),
            crew_report_min: 255, // 04:15 IST
            standby_crew_used: false,
        },
        AircraftTail {
            reg: "VT-ICF".into(),
            model: "B737-800".into(),
            cat_rating: CatRating::CatI,
            home_base: "CCU".into(),
            crew_report_min: 280, // 04:40 IST
            standby_crew_used: false,
        },
        AircraftTail {
            reg: "VT-IFG".into(),
            model: "A320neo-CAT3B".into(),
            cat_rating: CatRating::CatIIIB,
            home_base: "DEL".into(),
            crew_report_min: 340, // 05:40 IST -> prime 25-min Crew-Report Slide candidate!
            standby_crew_used: false,
        },
        AircraftTail {
            reg: "VT-IFH".into(),
            model: "A320neo-CAT3B".into(),
            cat_rating: CatRating::CatIIIB,
            home_base: "DEL".into(),
            crew_report_min: 350, // 05:50 IST -> prime 15-min Crew-Report Slide candidate!
            standby_crew_used: false,
        },
        AircraftTail {
            reg: "VT-IFI".into(),
            model: "A321neo-CAT3B".into(),
            cat_rating: CatRating::CatIIIB,
            home_base: "DEL".into(),
            crew_report_min: 375, // 06:15 IST (daylight)
            standby_crew_used: false,
        },
        AircraftTail {
            reg: "VT-IFJ".into(),
            model: "A321neo-CAT3B".into(),
            cat_rating: CatRating::CatIIIB,
            home_base: "DEL".into(),
            crew_report_min: 400, // 06:40 IST (daylight)
            standby_crew_used: false,
        },
    ];

    let leg = |no: &str,
               tail: &str,
               orig: &str,
               dest: &str,
               dep: u32,
               arr: u32,
               pax: u32,
               fare: u32,
               shuttle: bool| FlightLeg {
        flight_no: no.into(),
        tail_reg: tail.into(),
        origin: orig.into(),
        dest: dest.into(),
        sched_dep_min: dep,
        sched_arr_min: arr,
        pax_count: pax,
        basic_fare_inr: fare,
        is_shuttle: shuttle,
    };

    let flights = vec![
        leg("6E-2041", "VT-ICA", "BOM", "DEL", 250, 375, 182, 6800, false),
        leg("6E-2042", "VT-ICA", "DEL", "BOM", 435, 565, 186, 7200, false),
        leg("6E-2043", "VT-ICA", "BOM", "BLR", 630, 735, 178, 5900, false),
        leg("AI-419", "VT-ICB", "BLR", "DEL", 255, 405, 176, 7400, false),
        leg("AI-420", "VT-ICB", "DEL", "BLR", 470, 625, 184, 7600, false),
        leg("AI-421", "VT-ICB", "BLR", "HYD", 690, 770, 168, 4800, false),
        leg("6E-5112", "VT-ICC", "DEL", "BOM", 345, 475, 185, 7100, false),
        leg("6E-5113", "VT-ICC", "BOM", "DEL", 535, 665, 180, 7000, false),
        leg("6E-5114", "VT-ICC", "DEL", "HYD", 730, 860, 174, 6300, false),
        leg("QP-1302", "VT-ICD", "DEL", "BLR", 375, 535, 179, 6900, false),
        leg("QP-1303", "VT-ICD", "BLR", "DEL", 595, 755, 181, 6900, false),
        leg("QP-1304", "VT-ICD", "DEL", "BOM", 820, 950, 184, 7200, false),
        leg("6E-6210", "VT-ICE", "HYD", "DEL", 300, 430, 172, 6200, false),
        leg("6E-6211", "VT-ICE", "DEL", "HYD", 490, 620, 175, 6400, false),
        leg("6E-6212", "VT-ICE", "HYD", "BLR", 685, 765, 162, 4600, false),
        leg("AI-763", "VT-ICF", "CCU", "DEL", 325, 460, 168, 6500, false),
        leg("AI-764", "VT-ICF", "DEL", "CCU", 525, 655, 170, 6500, false),
        leg("AI-765", "VT-ICF", "CCU", "BOM", 720, 885, 164, 7100, false),
        leg("6E-7101", "VT-IFG", "DEL", "JAI", 400, 455, 88, 3400, true),
        leg("6E-7102", "VT-IFG", "JAI", "DEL", 500, 555, 92, 3400, true),
        leg("6E-7103", "VT-IFG", "DEL", "CCU", 630, 760, 158, 6200, false),
        leg("AI-811", "VT-IFH", "DEL", "LKO", 415, 480, 84, 3600, true),
        leg("AI-812", "VT-IFH", "LKO", "DEL", 525, 590, 90, 3600, true),
        leg("AI-813", "VT-IFH", "DEL", "BOM", 670, 800, 166, 6800, false),
        leg("UK-945", "VT-IFI", "DEL", "BOM", 585, 715, 160, 6900, false),
        leg("UK-946", "VT-IFI", "BOM", "DEL", 775, 905, 162, 6900, false),
        leg("UK-947", "VT-IFI", "DEL", "HYD", 965, 1095, 155, 6100, false),
        leg("UK-819", "VT-IFJ", "DEL", "BLR", 615, 775, 156, 7000, false),
        leg("UK-820", "VT-IFJ", "BLR", "DEL", 835, 995, 158, 7000, false),
        leg("UK-821", "VT-IFJ", "DEL", "CCU", 1055, 1185, 150, 6200, false),
    ];

    (tails, flights)
}

/// Build a full-scale Delhi IGI Morning Bank (60 tails: 24 CAT-IIIB / 36 CAT-I, 180 flights)
/// across real Indian domestic corridors to benchmark real airport-scale throughput & LVP slot queueing.
pub fn build_delhi_morning_wave() -> (Vec<AircraftTail>, Vec<FlightLeg>) {
    let (base_tails, base_flights) = build_delhi_winter_hub();
    let mut tails = Vec::with_capacity(60);
    let mut flights = Vec::with_capacity(180);

    let carriers = ["6E", "AI", "QP", "IX", "SG", "UK"];
    let alt_spokes = [
        ("BOM", 130u32, 6900u32),
        ("BLR", 155, 7300),
        ("HYD", 130, 6300),
        ("CCU", 135, 6500),
        ("MAA", 165, 7400),
        ("PNQ", 125, 6100),
        ("AMD", 95, 4900),
        ("GOX", 145, 6800),
    ];

    // Wave 0 = exact canonical 10-tail hub; Waves 1..5 stagger departures across the full morning bank
    for wave in 0..6usize {
        let stagger = (wave as u32) * 18;
        for (ti, bt) in base_tails.iter().enumerate() {
            let reg = if wave == 0 {
                bt.reg.clone()
            } else {
                let prefix = if bt.cat_rating == CatRating::CatIIIB {
                    "VT-N"
                } else {
                    "VT-C"
                };
                format!("{prefix}{wave}{ti}")
            };

            let home_base = if wave == 0 || bt.home_base == "DEL" {
                bt.home_base.clone()
            } else {
                alt_spokes[(wave + ti) % alt_spokes.len()].0.to_string()
            };

            tails.push(AircraftTail {
                reg: reg.clone(),
                model: bt.model.clone(),
                cat_rating: bt.cat_rating,
                home_base: home_base.clone(),
                crew_report_min: (bt.crew_report_min + stagger).min(470),
                standby_crew_used: false,
            });

            let carrier = carriers[(wave + ti) % carriers.len()];
            let mut leg_seq = 0u32;
            for bf in base_flights.iter().filter(|f| f.tail_reg == bt.reg) {
                leg_seq += 1;
                let flight_no = if wave == 0 {
                    bf.flight_no.clone()
                } else {
                    format!("{carrier}-{}{}{}", wave + 1, ti, leg_seq)
                };

                let (orig, dest, block, fare) = if wave == 0 {
                    (
                        bf.origin.clone(),
                        bf.dest.clone(),
                        bf.sched_arr_min - bf.sched_dep_min,
                        bf.basic_fare_inr,
                    )
                } else if bf.is_shuttle {
                    let s_apt = if ti % 2 == 0 { "JAI" } else { "LKO" };
                    let o = if bf.origin == "DEL" { "DEL" } else { s_apt };
                    let d = if bf.dest == "DEL" { "DEL" } else { s_apt };
                    (o.into(), d.into(), 60, 3500)
                } else {
                    let sp = alt_spokes[(wave * 3 + ti + leg_seq as usize) % alt_spokes.len()];
                    let o = if bf.origin == "DEL" { "DEL" } else { sp.0 };
                    let d = if bf.dest == "DEL" { "DEL" } else { sp.0 };
                    let o_final = if o == d { "BOM" } else { o };
                    (o_final.into(), d.into(), sp.1, sp.2)
                };

                let dep = (bf.sched_dep_min + stagger).min(1200);
                let arr = (dep + block).min(1340);
                flights.push(FlightLeg {
                    flight_no,
                    tail_reg: reg.clone(),
                    origin: orig,
                    dest,
                    sched_dep_min: dep,
                    sched_arr_min: arr,
                    pax_count: bf.pax_count,
                    basic_fare_inr: fare,
                    is_shuttle: bf.is_shuttle,
                });
            }
        }
    }

    (tails, flights)
}

pub fn build_visibility_scenarios(fog_intensity: f64) -> Vec<VisibilityScenario> {
    let shift_min = ((fog_intensity - 1.0) * 90.0).round() as i32;
    let clamp_t = |base: u32| -> u32 { (base as i32 + shift_min).clamp(240, 1200) as u32 };
    let rvr_low = if fog_intensity >= 0.9 { 40 } else { 110 };

    vec![
        VisibilityScenario {
            id: "S1_EARLY_LIFT".into(),
            label: "Early Lift (07:30 CAT-IIIB / 08:30 Clear)".into(),
            probability: 0.20,
            curve: vec![
                VisibilityPoint { minute_of_day: 180, rvr_m: 1200, del_slots_per_hr: 42 },
                VisibilityPoint { minute_of_day: 240, rvr_m: rvr_low, del_slots_per_hr: 8 },
                VisibilityPoint { minute_of_day: clamp_t(420), rvr_m: 150, del_slots_per_hr: 20 },
                VisibilityPoint { minute_of_day: clamp_t(510), rvr_m: 650, del_slots_per_hr: 38 },
                VisibilityPoint { minute_of_day: 1320, rvr_m: 1500, del_slots_per_hr: 44 },
            ],
        },
        VisibilityScenario {
            id: "S2_EXPECTED".into(),
            label: "Expected Winter Fog (08:30 CAT-IIIB / 09:30 Clear)".into(),
            probability: 0.35,
            curve: vec![
                VisibilityPoint { minute_of_day: 180, rvr_m: 1200, del_slots_per_hr: 42 },
                VisibilityPoint { minute_of_day: 240, rvr_m: rvr_low, del_slots_per_hr: 8 },
                VisibilityPoint { minute_of_day: clamp_t(480), rvr_m: 140, del_slots_per_hr: 18 },
                VisibilityPoint { minute_of_day: clamp_t(570), rvr_m: 620, del_slots_per_hr: 36 },
                VisibilityPoint { minute_of_day: 1320, rvr_m: 1400, del_slots_per_hr: 44 },
            ],
        },
        VisibilityScenario {
            id: "S3_STUBBORN".into(),
            label: "Stubborn Inversion (09:30 CAT-IIIB / 11:00 Clear)".into(),
            probability: 0.25,
            curve: vec![
                VisibilityPoint { minute_of_day: 180, rvr_m: 1200, del_slots_per_hr: 42 },
                VisibilityPoint { minute_of_day: 240, rvr_m: rvr_low, del_slots_per_hr: 6 },
                VisibilityPoint { minute_of_day: clamp_t(540), rvr_m: 140, del_slots_per_hr: 16 },
                VisibilityPoint { minute_of_day: clamp_t(660), rvr_m: 600, del_slots_per_hr: 36 },
                VisibilityPoint { minute_of_day: 1320, rvr_m: 1200, del_slots_per_hr: 42 },
            ],
        },
        VisibilityScenario {
            id: "S4_NOON_LOCKOUT".into(),
            label: "Severe Noon Lockout (10:30 CAT-IIIB / 12:30 Clear)".into(),
            probability: 0.15,
            curve: vec![
                VisibilityPoint { minute_of_day: 180, rvr_m: 1200, del_slots_per_hr: 42 },
                VisibilityPoint { minute_of_day: 240, rvr_m: 35, del_slots_per_hr: 4 },
                VisibilityPoint { minute_of_day: clamp_t(600), rvr_m: 135, del_slots_per_hr: 14 },
                VisibilityPoint { minute_of_day: clamp_t(750), rvr_m: 600, del_slots_per_hr: 34 },
                VisibilityPoint { minute_of_day: 1320, rvr_m: 1100, del_slots_per_hr: 42 },
            ],
        },
        VisibilityScenario {
            id: "S5_DOUBLE_DIP".into(),
            label: "Double-Dip Fog (Morning + 19:30 Evening Return)".into(),
            probability: 0.05,
            curve: vec![
                VisibilityPoint { minute_of_day: 180, rvr_m: 1200, del_slots_per_hr: 42 },
                VisibilityPoint { minute_of_day: 240, rvr_m: rvr_low, del_slots_per_hr: 8 },
                VisibilityPoint { minute_of_day: clamp_t(510), rvr_m: 150, del_slots_per_hr: 18 },
                VisibilityPoint { minute_of_day: clamp_t(600), rvr_m: 700, del_slots_per_hr: 38 },
                VisibilityPoint { minute_of_day: 1140, rvr_m: 110, del_slots_per_hr: 14 },
                VisibilityPoint { minute_of_day: 1320, rvr_m: 80, del_slots_per_hr: 8 },
            ],
        },
    ]
}

#[inline]
pub fn del_rvr_at(scenario: &VisibilityScenario, minute: u32) -> u32 {
    let mut rvr = 1500u32;
    for pt in &scenario.curve {
        if minute >= pt.minute_of_day {
            rvr = pt.rvr_m;
        } else {
            break;
        }
    }
    rvr
}

#[inline]
pub fn del_slots_per_hr_at(scenario: &VisibilityScenario, minute: u32) -> u32 {
    let mut slots = 42u32;
    for pt in &scenario.curve {
        if minute >= pt.minute_of_day {
            slots = pt.del_slots_per_hr;
        } else {
            break;
        }
    }
    slots
}

pub fn earliest_del_clear_min(scenario: &VisibilityScenario, from_min: u32, min_rvr_m: u32) -> u32 {
    if del_rvr_at(scenario, from_min) >= min_rvr_m {
        return from_min;
    }
    for pt in &scenario.curve {
        if pt.minute_of_day > from_min && pt.rvr_m >= min_rvr_m {
            return pt.minute_of_day;
        }
    }
    1380
}

pub fn parse_noaa_metar_json(raw_json: &str) -> Result<Vec<MetarObservation>, String> {
    let vals: Vec<serde_json::Value> =
        serde_json::from_str(raw_json).map_err(|e| format!("METAR JSON parse error: {e}"))?;

    let meta = |icao: &str| -> (&'static str, &'static str) {
        match icao {
            "VIDP" => ("DEL", "New Delhi IGI"),
            "VIJP" => ("JAI", "Jaipur"),
            "VILK" => ("LKO", "Lucknow"),
            "VIAR" => ("ATQ", "Amritsar"),
            "VABB" => ("BOM", "Mumbai"),
            "VOBL" => ("BLR", "Bengaluru"),
            "VOHS" => ("HYD", "Hyderabad"),
            "VECC" => ("CCU", "Kolkata"),
            _ => ("IND", "India Airport"),
        }
    };

    let mut out = Vec::new();
    for item in vals {
        let icao = item
            .get("icaoId")
            .and_then(|v| v.as_str())
            .unwrap_or("VIDP")
            .to_string();
        let (iata, city) = meta(&icao);
        let raw_ob = item
            .get("rawOb")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();

        let visib_sm: f64 = if let Some(n) = item.get("visib").and_then(|v| v.as_f64()) {
            n
        } else if let Some(s) = item.get("visib").and_then(|v| v.as_str()) {
            s.trim_end_matches('+').parse::<f64>().unwrap_or(6.0)
        } else {
            6.0
        };
        let visibility_m = (visib_sm * 1609.34).round().clamp(25.0, 9999.0) as u32;

        let cat_status = if visibility_m < 50 {
            "BELOW CAT-IIIB (<50m)"
        } else if visibility_m < 175 {
            "CAT-IIIB ONLY"
        } else if visibility_m < 550 {
            "CAT-II / IIIA"
        } else {
            "CAT-I CLEAR"
        }
        .to_string();

        let temp_c = item.get("temp").and_then(|v| v.as_f64()).map(|t| t as f32);
        let wind_kt = item.get("wspd").and_then(|v| v.as_u64()).map(|w| w as u32);
        let observed_at = item
            .get("reportTime")
            .and_then(|v| v.as_str())
            .unwrap_or("LIVE")
            .to_string();

        out.push(MetarObservation {
            icao,
            iata: iata.into(),
            city: city.into(),
            raw_ob,
            visibility_m,
            temp_c,
            wind_kt,
            cat_status,
            observed_at,
        });
    }
    Ok(out)
}
