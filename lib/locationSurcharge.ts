// lib/locationSurcharge.ts
export interface LocationCoordinates {
  latitude?: number | string | null;
  longitude?: number | string | null;
  address?: string;
}

export interface LocationSurchargeResult {
  amount: number;
  label: string;
}

// +$10: CBD / Central / Orchard / Tanglin
const TIER_10_SECTORS: Record<string, string> = {
  "01": "Raffles Place & Marina",
  "02": "Raffles Place & Marina",
  "03": "Raffles Place & Marina",
  "04": "Raffles Place & Marina",
  "05": "Raffles Place & Marina",
  "06": "Raffles Place & Marina",
  "07": "Tanjong Pagar",
  "08": "Tanjong Pagar",
  "17": "City Hall & Beach Road",
  "18": "Bugis & Golden Mile",
  "19": "Bugis & Golden Mile",
  "22": "Orchard & River Valley",
  "23": "Orchard & River Valley",
  "24": "Tanglin",
};

// +$20: Jurong and Tuas
const TIER_20_SECTORS = new Set(["62", "63"]);

/**
 * Checks if WGS84 coordinates (from OneMap LATITUDE / LONGITUDE) fall inside Sentosa Island.
 * Sentosa Island sits south of Keppel Harbour (~1.2615°N) between 103.805°E and 103.855°E.
 */
export function isSentosaCoordinate(
  latitude?: number | string | null,
  longitude?: number | string | null
): boolean {
  const lat = Number(latitude);
  const lng = Number(longitude);

  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat === 0 || lng === 0) {
    return false;
  }

  return lat >= 1.235 && lat <= 1.2615 && lng >= 103.805 && lng <= 103.855;
}

export function getLocationSurcharge(
  postalCode: string,
  coords?: LocationCoordinates
): LocationSurchargeResult {
  const cleaned = postalCode.replace(/\D/g, "");
  if (cleaned.length < 2) {
    return { amount: 0, label: "" };
  }

  const sector = cleaned.slice(0, 2);

  // 1. +$40: Sentosa (Sector 09 + OneMap coordinate check)
  if (sector === "09") {
    const hasValidCoords =
      coords?.latitude !== undefined &&
      coords?.latitude !== null &&
      coords?.latitude !== "" &&
      coords?.longitude !== undefined &&
      coords?.longitude !== null &&
      coords?.longitude !== "";

    const inSentosa = hasValidCoords
      ? isSentosaCoordinate(coords.latitude, coords.longitude)
      : cleaned.startsWith("098") ||
        Boolean(coords?.address?.toUpperCase().includes("SENTOSA"));

    if (inSentosa) {
      return {
        amount: 40,
        label: "Location Surcharge (Sentosa)",
      };
    }

    // Mainland HarbourFront / Telok Blangah (09xxxx outside Sentosa) has $0 surcharge
    return { amount: 0, label: "" };
  }

  // 2. +$20: Jurong and Tuas (62 - 63)
  if (TIER_20_SECTORS.has(sector)) {
    return {
      amount: 20,
      label: "Location Surcharge (Jurong & Tuas)",
    };
  }

  // 3. +$10: Central / CBD / Orchard / Tanglin
  if (TIER_10_SECTORS[sector]) {
    return {
      amount: 10,
      label: `Location Surcharge (${TIER_10_SECTORS[sector]})`,
    };
  }

  return { amount: 0, label: "" };
}