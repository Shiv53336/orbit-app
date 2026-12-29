/**
 * The paper an agency collects from each traveller: a photo ID at home, a passport for a trip abroad, a signed consent
 * form for a school trip. The agency can choose it on the Travellers page; until then it follows from where the trip
 * goes. Orbit only keeps that it came in, never the paper.
 *
 * Pure: no storage and no browser APIs.
 */
import { landOf } from "./emergency";
import { countryOfNumber } from "./phone";
import type { PaperAsked, Trip } from "./types";

export interface PaperWords {
  /** "photo ID" */
  one: string;
  /** "photo IDs" */
  more: string;
  /** "Photo ID", at the start of a line */
  One: string;
  /** "Photo IDs" */
  More: string;
  /** "a photo of your passport" */
  please: string;
}

export const PAPERS: Record<PaperAsked, PaperWords> = {
  id: { one: "photo ID", more: "photo IDs", One: "Photo ID", More: "Photo IDs", please: "a photo of your photo ID" },
  passport: { one: "passport", more: "passports", One: "Passport", More: "Passports", please: "a photo of your passport" },
  consent: { one: "consent form", more: "consent forms", One: "Consent form", More: "Consent forms", please: "the signed consent form" },
};
export const PAPER_KEYS = Object.keys(PAPERS) as PaperAsked[];

/** Countries whose people cross between them with the ID card they have at home */
const BY_ID_CARD = [
  "AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE IS LI NO CH",
  "IN NP",
  "IN BT",
  "AE SA QA OM BH KW",
  "AR BR UY PY CL PE CO EC BO",
  "GB IE",
].map((l) => new Set(l.split(" ")));

type Asks = Pick<Trip, "days"> & { agency?: Trip["agency"] };

/** What the trip asks for before anyone has chosen: a passport only when it surely goes to a country that wants one. */
export function usualPaper(trip: Asks): PaperAsked {
  const home = countryOfNumber(trip.agency?.phone ?? "");
  if (!home) return "id";
  const abroad = trip.days
    .flatMap((d) => d.stops.flatMap((s) => (s.coords ? [landOf(s.coords)] : [])))
    .some((land) => land && land !== home && !BY_ID_CARD.some((g) => g.has(home) && g.has(land)));
  return abroad ? "passport" : "id";
}

/** The words for it, wherever the trip speaks of the papers it waits for */
export const paperOf = (trip: Asks): PaperWords => PAPERS[trip.agency?.paper ?? usualPaper(trip)];
