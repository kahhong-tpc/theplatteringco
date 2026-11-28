export interface LocationSurchargeResult {
  amount: number;
  label: string;
}

// +$70: Jurong Island, Tuas
const TIER_70_SECTORS = new Set([
  "62", // Jurong Island, Tuas (West)
  "63", // Tuas
]);

// +$60: Jurong, Sembawang, Canberra, Admiralty, Senoko, Sentosa, Changi Airport
const TIER_60_SECTORS = new Set([
  "60", // Jurong East
  "61", // Jurong West / Boon Lay
  "64", // Jurong West
  "73", // Kranji, Woodgrove, Admiralty
  "75", // Yishun, Sembawang, Canberra, Senoko
  "76", // Yishun, Canberra
  "81", // Changi Airport, Changi
]);

// +$50: Tanjong Pagar, Raffles Place, Shenton Way, Robinson Road, Outram Park,
//       Telok Ayer, Clarke Quay, River Valley, Suntec, City Hall, Marina Bay,
//       Orchard, Somerset, Bugis, Chinatown, Dhoby Ghaut, HarbourFront, Newton, Novena, Little India
const TIER_50_SECTORS = new Set([
  "01", // Raffles Place, Cecil, Marina Bay
  "02", // Anson, Tanjong Pagar
  "03", // Queenstown, Tiong Bahru / Outram
  "04", // Telok Blangah, HarbourFront
  "05", // Chinatown / Upper Cross St / Outram
  "06", // High Street, City Hall, Telok Ayer
  "07", // Middle Road, Golden Mile, Bugis
  "08", // Little India, Farrer Park, Outram Park
  "17", // High Street, City Hall, Clarke Quay
  "18", // Middle Road, Bugis, Suntec
  "19", // Middle Road, Bugis
  "20", // Little India
  "21", // Little India
  "22", // Orchard, Cairnhill, River Valley
  "23", // Orchard, River Valley, Somerset, Dhoby Ghaut
  "24", // Tanglin, River Valley
  "28", // Novena, Thomson
  "29", // Novena, Thomson
  "30", // Novena, Thomson, Newton
]);

export function getLocationSurcharge(
  postalCode: string
): LocationSurchargeResult {
  const cleaned = postalCode.replace(/\D/g, "");
  if (cleaned.length < 2) {
    return { amount: 0, label: "" };
  }

  const sector = cleaned.slice(0, 2);

  // 1. +$70: Jurong Island, Tuas
  if (TIER_70_SECTORS.has(sector)) {
    return {
      amount: 70,
      label: "Location Surcharge (Jurong Island / Tuas)",
    };
  }

  // 2. Sector 09 split: Sentosa (098xxx) = +$60, HarbourFront (099xxx / 090-097) = +$50
  if (sector === "09") {
    if (cleaned.startsWith("098")) {
      return {
        amount: 60,
        label: "Location Surcharge (Sentosa)",
      };
    }
    return {
      amount: 50,
      label: "Location Surcharge (HarbourFront)",
    };
  }

  // 3. +$60: Jurong, Sembawang, Canberra, Admiralty, Senoko, Changi Airport
  if (TIER_60_SECTORS.has(sector)) {
    return {
      amount: 60,
      label: "Location Surcharge (Outer / Airport / Sentosa)",
    };
  }

  // 4. +$50: CBD / Central / Orchard / Novena / Little India
  if (TIER_50_SECTORS.has(sector)) {
    return {
      amount: 50,
      label: "Location Surcharge (CBD / Central)",
    };
  }

  return { amount: 0, label: "" };
}