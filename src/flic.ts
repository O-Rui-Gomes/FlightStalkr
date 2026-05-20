export type FlightRecord = {
  id: string;
  airline: string;
  airlineLogoUrl: string;
  arrivalFlightNumber: string;
  origin: string;
  registration: string;
  aircraftType: string;
  stand: string;
  sta: string;
  eta: string;
  ata: string;
  remarks: string;
  departingFlightNumber: string;
  std: string;
};

export type FlicArrivals = {
  title: string;
  updatedAt: string;
  flights: FlightRecord[];
};

export const FLIC_ARRIVALS_URL =
  "https://flic.tap.pt/flic_ui/FLIC.aspx?id=ME-Arr-TP-OPO_ARR";

const CELL_IDS = {
  airline: "TD_CARR_CD",
  flightSuffix: "TD_FLT_SUF",
  origin: "TD_DEP_AIRP_CD",
  registration: "TD_AIRC_REG",
  aircraftType: "TD_AIRC_TYP",
  stand: "TD_ARR_STAND",
  sta: "TD_ARR_STA_UTC",
  eta: "TD_ARR_ETA_UTC",
  ata: "TD_ARR_ATA_UTC",
  remarks: "TD_DEP_STAT1",
  departingFlightNumber: "TD_LINK_FLT",
  std: "TD_LINK_FLT_STD_LT"
} as const;

export async function fetchFlicArrivals(): Promise<FlicArrivals> {
  const response = await fetch(FLIC_ARRIVALS_URL, {
    headers: {
      Accept: "text/html,application/xhtml+xml"
    }
  });

  if (!response.ok) {
    throw new Error(`FLIC request failed: HTTP ${response.status}`);
  }

  return parseFlicArrivals(await response.text());
}

export function parseFlicArrivals(html: string): FlicArrivals {
  const title = cleanText(
    html.match(/<td[^>]*class="screenHeaderTitle"[^>]*>([\s\S]*?)<\/td>/i)?.[1]
  );
  const updatedAt = extractUpdatedAt(html);

  const bodyHtml = html.match(/<tbody[^>]*>([\s\S]*?)<\/tbody>/i)?.[1] ?? "";
  const rowMatches = bodyHtml.match(/<tr\b[\s\S]*?<\/tr>/gi) ?? [];
  const flights = rowMatches.map(parseRow).filter((flight): flight is FlightRecord => {
    return Boolean(flight?.airline && flight.arrivalFlightNumber);
  });

  return {
    title: title || "ARRIVALS to (OPO)",
    updatedAt,
    flights
  };
}

function parseRow(rowHtml: string): FlightRecord | null {
  const airline = getCell(rowHtml, CELL_IDS.airline);
  const suffix = getCell(rowHtml, CELL_IDS.flightSuffix);

  if (!airline || !suffix) {
    return null;
  }

  const departingFlightNumber = getCell(rowHtml, CELL_IDS.departingFlightNumber);

  return {
    id: [
      airline,
      suffix,
      getCell(rowHtml, CELL_IDS.origin),
      getCell(rowHtml, CELL_IDS.sta),
      departingFlightNumber
    ].join("-"),
    airline,
    airlineLogoUrl: getAirlineLogoUrl(rowHtml),
    arrivalFlightNumber: `${airline}${suffix}`,
    origin: getCell(rowHtml, CELL_IDS.origin),
    registration: getCell(rowHtml, CELL_IDS.registration),
    aircraftType: getCell(rowHtml, CELL_IDS.aircraftType),
    stand: getCell(rowHtml, CELL_IDS.stand),
    sta: getCell(rowHtml, CELL_IDS.sta),
    eta: getCell(rowHtml, CELL_IDS.eta),
    ata: getCell(rowHtml, CELL_IDS.ata),
    remarks: getCell(rowHtml, CELL_IDS.remarks),
    departingFlightNumber,
    std: getCell(rowHtml, CELL_IDS.std)
  };
}

function getCell(rowHtml: string, id: string): string {
  const pattern = new RegExp(
    `<td\\b(?=[^>]*\\bid=["']${id}["'])[^>]*>([\\s\\S]*?)<\\/td>`,
    "i"
  );
  return cleanText(rowHtml.match(pattern)?.[1]);
}

function getAirlineLogoUrl(rowHtml: string): string {
  const cell = rowHtml.match(
    /<td\b(?=[^>]*\bid=["']TD_CARR_LOGO["'])[^>]*>([\s\S]*?)<\/td>/i
  )?.[1];
  const src = cell?.match(/<img\b[^>]*\bsrc=["']([^"']+)["']/i)?.[1];

  if (!src) {
    return "";
  }

  return new URL(decodeEntities(src), FLIC_ARRIVALS_URL).toString();
}

function extractUpdatedAt(html: string): string {
  return cleanText(
    html.match(
      /<td[^>]*class="screenHeaderTitle"[^>]*>[\s\S]*?<\/td>\s*<td[^>]*class="screenHeaderDate"[^>]*>[\s\S]*?<div[^>]*>([\s\S]*?)<\/div\s*>/i
    )?.[1]
  );
}

function cleanText(value?: string): string {
  if (!value) {
    return "";
  }

  return decodeEntities(value.replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

function decodeEntities(value: string): string {
  return value
    .replace(/&nbsp;/gi, " ")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}
