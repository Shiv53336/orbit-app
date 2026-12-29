/**
 * Cities and sights that lie wholly in one country, though its border is near. The app's table of places is coarse (it
 * has Eilat in Jordan and Leticia in Brazil), so lib/emergency.ts trusts it only far from a border. Here it need not.
 * Each line is a box: south, west, north, east, and what is in it. Keep a box well inside its country.
 */
const PLACES: Record<string, string> = {
  AD: "42.49 1.48 42.56 1.6 Andorra la Vella",
  AE: "24.9 55 25.45 55.55 Dubai, Sharjah | 24.35 54.3 24.6 54.75 Abu Dhabi",
  AL: "41.28 19.75 41.37 19.88 Tirana",
  AM: "40.1 44.4 40.3 44.6 Yerevan",
  AR: "-34.75 -58.55 -34.5 -58.34 Buenos Aires | -54.84 -68.4 -54.78 -68.2 Ushuaia | -32.95 -68.9 -32.85 -68.75 Mendoza | -41.2 -71.45 -41.1 -71.2 Bariloche | -50.37 -72.3 -50.3 -72.2 El Calafate | -25.62 -54.585 -25.597 -54.55 Puerto Iguazu",
  BA: "43.82 18.3 43.88 18.45 Sarajevo | 43.3 17.75 43.4 17.87 Mostar",
  BD: "23.65 90.3 23.95 90.5 Dhaka | 22.25 91.75 22.45 91.88 Chittagong | 21.35 91.95 21.5 92.05 Cox's Bazar",
  BH: "26.1 50.45 26.3 50.65 Manama",
  BN: "4.85 114.9 4.95 114.98 Bandar Seri Begawan",
  BR: "-25.57 -54.575 -25.48 -54.45 Foz do Iguacu",
  BT: "27.35 89.35 27.6 89.95 Paro, Thimphu, Punakha",
  BW: "-24.72 25.85 -24.58 25.95 Gaborone",
  CL: "-33.65 -70.85 -33.3 -70.5 Santiago | -33.1 -71.65 -32.95 -71.45 Valparaiso | -22.93 -68.22 -22.89 -68.18 San Pedro de Atacama | -53.2 -70.98 -53.1 -70.85 Punta Arenas | -51.76 -72.53 -51.7 -72.45 Puerto Natales | -41.5 -73.05 -41.3 -72.9 Puerto Varas",
  CN: "22.95 113.15 23.3 113.45 Guangzhou",
  CR: "9.85 -84.3 10.05 -83.95 San Jose | 10.4 -84.8 10.5 -84.6 Arenal | 10.27 -84.85 10.35 -84.78 Monteverde | 10.55 -85.7 10.65 -85.4 Liberia, Papagayo | 10.25 -85.87 10.35 -85.8 Tamarindo",
  CY: "34.7 32.35 34.85 32.5 Paphos | 34.64 32.95 34.73 33.12 Limassol | 34.85 33.55 34.95 33.66 Larnaca | 34.97 33.95 35.02 34.08 Ayia Napa",
  EC: "-0.35 -78.6 0.05 -78.4 Quito | -2.95 -79.05 -2.85 -78.95 Cuenca",
  EG: "27.8 34.2 28.05 34.45 Sharm el-Sheikh | 28.45 34.45 28.55 34.55 Dahab | 28.5 33.9 28.6 34.05 Saint Catherine",
  ES: "27.5 -18.3 29.5 -13.3 The Canary Islands | 36.45 -5 36.8 -4.3 Malaga, Marbella | 36.45 -6.35 36.6 -6.2 Cadiz",
  GE: "41.65 44.7 41.8 44.9 Tbilisi",
  GR: "39.35 19.75 39.7 19.96 Corfu | 40.55 22.88 40.68 23.02 Thessaloniki | 39.65 21.55 39.75 21.7 Meteora",
  HK: "22.19 113.87 22.42 114.3 Hong Kong Island, Kowloon, Lantau, the airport, Sha Tin",
  HR: "42.635 18.05 42.665 18.13 Dubrovnik | 43.48 16.35 43.55 16.55 Split | 44.07 15.18 44.17 15.3 Zadar | 44.84 15.55 44.92 15.68 Plitvice | 45.72 15.85 45.88 16.15 Zagreb",
  ID: "1 103.9 1.15 104.15 Batam | 1 104.25 1.25 104.6 Bintan",
  IL: "31.68 35.15 31.88 35.27 Jerusalem, Bethlehem | 32 34.74 32.15 34.85 Tel Aviv | 32.75 34.95 32.85 35.05 Haifa | 32.68 35.27 32.73 35.33 Nazareth | 32.76 35.5 32.81 35.55 Tiberias",
  JO: "31.85 35.8 32.05 36 Amman | 30.25 35.4 30.4 35.55 Petra | 32.25 35.86 32.3 35.92 Jerash | 29.5 35.35 29.65 35.5 Wadi Rum",
  KE: "-1.45 36.65 -1.15 37.05 Nairobi | -4.4 39.5 -3.9 39.8 Mombasa, Diani | -1.5 35 -1.2 35.35 Masai Mara",
  KH: "11.45 104.8 11.7 105 Phnom Penh | 13.3 103.7 13.6 104.1 Siem Reap, Angkor | 10.55 103.45 10.7 103.65 Sihanoukville",
  KR: "37.4 126.75 37.68 127.2 Seoul | 37.35 126.35 37.55 126.75 Incheon and its airport",
  KW: "29.25 47.9 29.4 48.1 Kuwait City",
  KZ: "43.15 76.75 43.35 77.05 Almaty",
  LA: "19.8 102.05 20 102.25 Luang Prabang | 18.88 102.4 18.98 102.5 Vang Vieng",
  LK: "9.62 79.98 9.72 80.08 Jaffna",
  LT: "54.6 25.1 54.8 25.4 Vilnius",
  MA: "35.7 -5.95 35.8 -5.75 Tangier | 35.12 -5.32 35.22 -5.22 Chefchaouen",
  ME: "42.25 18.7 42.45 18.95 Kotor, Budva | 42.4 19.2 42.47 19.3 Podgorica",
  MY: "6.25 99.65 6.45 99.95 Langkawi | 1.45 110.2 1.65 110.5 Kuching | 2.15 102.15 2.3 102.35 Melaka | 5.25 100.17 5.5 100.42 Penang | 2.95 101.5 3.3 101.8 Kuala Lumpur",
  NO: "59.8 10.6 60 10.95 Oslo | 63.38 10.3 63.46 10.5 Trondheim | 69.6 18.85 69.7 19.05 Tromso | 68.4 17.35 68.46 17.5 Narvik",
  NP: "27.6 85.2 27.8 85.55 Kathmandu | 28.15 83.9 28.3 84.05 Pokhara | 27.65 86.65 27.86 86.88 Lukla, Namche, Tengboche | 27.55 84.35 27.65 84.55 Chitwan | 27.462 83.26 27.5 83.3 Lumbini",
  PK: "31.4 74.2 31.6 74.4 Lahore | 33.6 72.9 33.8 73.2 Islamabad",
  QA: "25.2 51.4 25.45 51.6 Doha",
  RS: "44.7 20.35 44.9 20.6 Belgrade",
  RW: "-2.02 29.98 -1.85 30.2 Kigali",
  SA: "26.2 49.95 26.5 50.25 Dammam, Khobar",
  SG: "1.2 103.68 1.4 104.03 Singapore | 1.4 103.74 1.42 103.86 The zoo, Yishun",
  TH: "18.65 98.85 18.95 99.1 Chiang Mai | 19.8 99.7 20 99.95 Chiang Rai | 19.3 98.38 19.42 98.5 Pai | 13.95 99.45 14.1 99.6 Kanchanaburi | 12.45 99.85 12.65 100 Hua Hin | 11.95 102.2 12.2 102.45 Koh Chang | 6.95 100.4 7.05 100.55 Hat Yai",
  TN: "33.7 10.7 33.9 11.05 Djerba",
  TZ: "-3.45 36.6 -3.3 36.8 Arusha | -3.4 37.28 -3.3 37.4 Moshi | -2.6 34.7 -2.3 35 Serengeti, Seronera",
  UG: "0 32.4 0.4 32.7 Kampala, Entebbe",
  US: "25.5 -80.4 26.5 -80 Miami, Fort Lauderdale",
  UZ: "39.6 66.9 39.7 67.05 Samarkand | 39.72 64.35 39.82 64.5 Bukhara | 41.36 60.34 41.4 60.39 Khiva | 41.2 69.15 41.38 69.4 Tashkent",
  VN: "10.65 106.5 10.95 106.9 Ho Chi Minh City | 16.4 107.5 16.55 107.7 Hue | 15.8 108.1 16.15 108.4 Da Nang, Hoi An | 20.85 106.95 21 107.2 Ha Long | 22.28 103.75 22.38 103.95 Sapa | 10 103.85 10.35 104.1 Phu Quoc | 9.95 105.7 10.1 105.85 Can Tho | 11.85 108.35 12 108.55 Da Lat",
  ZA: "-25.05 31.5 -24.9 31.65 Skukuza, in the Kruger park",
  ZM: "-15.5 28.2 -15.3 28.45 Lusaka | -17.87 25.82 -17.8 25.9 Livingstone",
  TW: "24.95 121.4 25.2 121.7 Taipei",
  OM: "23.5 58.1 23.7 58.65 Muscat",
  GB: "54.35 -3.25 54.65 -2.8 The Lake District | 54.55 -6.05 54.66 -5.85 Belfast",
  FR: "48.5 -2.1 48.7 -1.4 Mont Saint-Michel, Saint-Malo",
  MK: "41.95 21.35 42.05 21.5 Skopje | 41.09 20.78 41.13 20.83 Ohrid",
  UA: "49.77 23.9 49.9 24.1 Lviv",
  MD: "46.95 28.75 47.1 28.95 Chisinau",
  GI: "36.108 -5.368 36.153 -5.337 Gibraltar",
};

export interface Box {
  iso: string;
  south: number;
  west: number;
  north: number;
  east: number;
  name: string;
}

export const SURE_PLACES: Box[] = Object.entries(PLACES).flatMap(([iso, list]) =>
  list.split(" | ").map((line) => {
    const [south, west, north, east, ...name] = line.split(" ");
    return { iso, south: +south, west: +west, north: +north, east: +east, name: name.join(" ") };
  }),
);
