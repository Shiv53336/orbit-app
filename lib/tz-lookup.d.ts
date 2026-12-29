declare module "tz-lookup" {
  /** The IANA time zone at a place, e.g. "Asia/Kolkata". Throws for coordinates off the map. */
  export default function tzlookup(lat: number, lng: number): string;
}
