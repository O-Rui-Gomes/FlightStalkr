import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/flic.ts", import.meta.url), "utf8");
const js = source
  .replace(/export type[\s\S]*?;\n\n/g, "")
  .replace(/export const /g, "const ")
  .replace(/export async function /g, "async function ")
  .replace(/export function /g, "function ")
  .replace(/ as const/g, "")
  .replace(/([A-Za-z0-9_]+)\?:/g, "$1:")
  .replace(/: Promise<[^)]*>/g, "")
  .replace(/: string/g, "")
  .replace(/: FlicArrivals/g, "")
  .replace(/: FlightRecord \| null/g, "")
  .replace(/\(flight\): flight is FlightRecord =>/g, "(flight) =>");

const html = await fetch(
  "https://flic.tap.pt/flic_ui/FLIC.aspx?id=ME-Arr-TP-OPO_ARR"
).then((response) => response.text());

const parseFlicArrivals = new Function(`${js}; return parseFlicArrivals;`)();
const result = parseFlicArrivals(html);

console.log(JSON.stringify({
  title: result.title,
  updatedAt: result.updatedAt,
  flightCount: result.flights.length,
  firstFlight: result.flights[0]
}, null, 2));
