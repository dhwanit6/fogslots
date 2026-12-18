import type { MetarObservation } from "../types/fogslots";

export const WINTER_FOG_SNAPSHOT_METARS: MetarObservation[] = [
  {
    icao: "VIDP",
    iata: "DEL",
    city: "New Delhi IGI",
    raw_ob: "METAR VIDP 180030Z 28003KT 0050 R28/0040N FG VV001 07/07 Q1018 NOSIG",
    visibility_m: 40,
    temp_c: 7,
    wind_kt: 3,
    cat_status: "BELOW CAT-IIIB (<50m)",
    observed_at: "DEC WINTER SNAPSHOT",
  },
  {
    icao: "VIJP",
    iata: "JAI",
    city: "Jaipur (Diversion)",
    raw_ob: "METAR VIJP 180030Z 31005KT 1200 BR FEW015 09/07 Q1017",
    visibility_m: 1200,
    temp_c: 9,
    wind_kt: 5,
    cat_status: "CAT-I CLEAR",
    observed_at: "DEC WINTER SNAPSHOT",
  },
  {
    icao: "VILK",
    iata: "LKO",
    city: "Lucknow (Diversion)",
    raw_ob: "METAR VILK 180030Z 29004KT 0800 MIFG 08/07 Q1018",
    visibility_m: 800,
    temp_c: 8,
    wind_kt: 4,
    cat_status: "CAT-I CLEAR",
    observed_at: "DEC WINTER SNAPSHOT",
  },
  {
    icao: "VIAR",
    iata: "ATQ",
    city: "Amritsar",
    raw_ob: "METAR VIAR 180030Z 00000KT 0100 FG VV001 05/05 Q1019",
    visibility_m: 100,
    temp_c: 5,
    wind_kt: 0,
    cat_status: "CAT-IIIB ONLY",
    observed_at: "DEC WINTER SNAPSHOT",
  },
  {
    icao: "VABB",
    iata: "BOM",
    city: "Mumbai",
    raw_ob: "METAR VABB 180030Z 05006KT 4000 HZ 21/14 Q1014",
    visibility_m: 4000,
    temp_c: 21,
    wind_kt: 6,
    cat_status: "CAT-I CLEAR",
    observed_at: "DEC WINTER SNAPSHOT",
  },
  {
    icao: "VOBL",
    iata: "BLR",
    city: "Bengaluru",
    raw_ob: "METAR VOBL 180030Z 08007KT 6000 SCT020 17/13 Q1016",
    visibility_m: 6000,
    temp_c: 17,
    wind_kt: 7,
    cat_status: "CAT-I CLEAR",
    observed_at: "DEC WINTER SNAPSHOT",
  },
];

export interface MetarFetchResult {
  observations: MetarObservation[];
  source: "AWS_LAMBDA_LIVE" | "NOAA_DIRECT_LIVE" | "WINTER_FOG_SNAPSHOT";
}

export async function fetchIndiaMetars(
  awsApiBaseUrl: string,
  parseRawNoaa: (raw: string) => string,
): Promise<MetarFetchResult> {
  const trimmed = awsApiBaseUrl.trim().replace(/\/+$/, "");

  // 1. Prefer deployed AWS ARM64 metar_ingest Lambda (bypasses browser CORS cleanly)
  if (trimmed.length > 0) {
    try {
      const res = await fetch(`${trimmed}/metar`, { signal: AbortSignal.timeout(5000) });
      if (res.ok) {
        const data = (await res.json()) as { observations?: MetarObservation[] };
        if (Array.isArray(data.observations) && data.observations.length > 0) {
          return { observations: data.observations, source: "AWS_LAMBDA_LIVE" };
        }
      }
    } catch {
      // Fall through cleanly
    }
  }

  // 2. Attempt direct NOAA AviationWeather fetch if CORS permits
  try {
    const url =
      "https://aviationweather.gov/api/data/metar?ids=VIDP,VIJP,VILK,VIAR,VABB,VOBL&format=json";
    const res = await fetch(url, { signal: AbortSignal.timeout(4500) });
    if (res.ok) {
      const rawText = await res.text();
      const parsed = JSON.parse(parseRawNoaa(rawText)) as MetarObservation[];
      if (parsed.length > 0) {
        return { observations: parsed, source: "NOAA_DIRECT_LIVE" };
      }
    }
  } catch {
    // Expected in browser if NOAA omits Access-Control-Allow-Origin — fall back cleanly
  }

  return { observations: WINTER_FOG_SNAPSHOT_METARS, source: "WINTER_FOG_SNAPSHOT" };
}
