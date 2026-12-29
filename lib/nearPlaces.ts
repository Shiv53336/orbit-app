import { haversineKm } from "./haversine";
import { knownPin } from "./silhouette";
import type { LatLng } from "./types";

/**
 * "Easy to add nearby" in New trip: well-known places a short way from the ones already on the route. They come from
 * this list, so they are there at once and with no signal; where each one is stands in lib/silhouette.ts.
 *
 * Only places people travel to, and never one in another country: a border can need a visa. The countries of
 * EASY_BORDERS are the exception, because nobody is checked between them.
 */
const BY_COUNTRY: Record<string, string> = {
  India:
    "Mumbai, Delhi, Bengaluru, Hyderabad, Chennai, Kolkata, Pune, Lucknow, Chandigarh, Agra, Fatehpur Sikri, Jaisalmer, Bikaner, Rann of Kutch, Manali, Leh, Nubra Valley, Spiti Valley, Gulmarg, Sonamarg, Pahalgam, Auli, Kedarnath, Badrinath, Gangotri, Yamunotri, Munnar, Vagamon, Wayanad, Coorg, Chikkamagaluru, Sakleshpur, Agumbe, Ooty, Coonoor, Kodaikanal, Yercaud, Araku Valley, Darjeeling, Kalimpong, Gangtok, Pelling, Shimla, Kasauli, Kasol, Dharamshala, Dalhousie, Khajjiar, Bir Billing, Tirthan Valley, Mussoorie, Dehradun, Ranikhet, Mukteshwar, Almora, Kausani, Lansdowne, Chopta, Mahabaleshwar, Panchgani, Lonavala, Matheran, Igatpuri, Saputara, Pachmarhi, Mount Abu, Shillong, Cherrapunji, Ziro, Kohima, Tawang, Alappuzha, Kumarakom, Srinagar, Udaipur, Pushkar, Nainital, Bhimtal, Pangong Lake, Bhandardara, Jaipur, Jodhpur, Bundi, Chittorgarh, Kumbhalgarh, Alwar, Neemrana, Mandawa, Ajmer, Mysuru, Gwalior, Jhansi, Vadodara, Patiala, Varanasi, Haridwar, Rishikesh, Devprayag, Prayagraj, Ayodhya, Mathura, Ujjain, Indore, Omkareshwar, Maheshwar, Nashik, Trimbakeshwar, Pandharpur, Chitrakoot, Guwahati, Majuli, Tirupati, Srikalahasti, Madurai, Rameswaram, Kanchipuram, Thanjavur, Tiruchirappalli, Kumbakonam, Chidambaram, Tiruvannamalai, Palani, Vellore, Velankanni, Srisailam, Vijayawada, Bhadrachalam, Mantralayam, Mahanandi, Ahobilam, Udupi, Dharmasthala, Sringeri, Kukke Subramanya, Belur, Guruvayur, Sabarimala, Puri, Bhubaneswar, Somnath, Dwarka, Shirdi, Shani Shingnapur, Kolhapur, Tuljapur, Bhimashankar, Vaishno Devi, Amritsar, Hampi, Badami, Ajanta, Ellora, Khajuraho, Mandu, Sanchi, Nalanda, Konark, Mahabalipuram, Bidar, Vijayapura, Gandikota, Warangal, Orchha, Dholavira, Goa, Gokarna, Karwar, Murudeshwar, Mangaluru, Kovalam, Varkala, Kollam, Kochi, Kozhikode, Kannur, Bekal, Kanyakumari, Puducherry, Visakhapatnam, Alibaug, Diveagar, Dapoli, Ganpatipule, Malvan, Daman, Diu, Kanha, Bandhavgarh, Pench, Tadoba, Satpura, Ranthambore, Sariska, Jim Corbett, Sasan Gir, Kaziranga, Sundarbans, Thekkady, Bandipur, Dandeli, Athirappilly, Dudhwa",
  Nepal: "Kathmandu, Nagarkot, Pokhara, Rara, Chitwan, Bardia",
  Bhutan: "Thimphu, Paro, Punakha",
  "Sri Lanka": "Colombo, Nuwara Eliya, Ella, Kandy, Jaffna, Sigiriya, Anuradhapura, Polonnaruwa, Galle, Arugam Bay, Trincomalee, Yala",
  Japan: "Tokyo, Osaka, Yokohama, Fukuoka, Nagoya, Kyoto, Uji, Nara, Nikko, Kamakura, Hakone, Kanazawa, Hiroshima, Miyajima, Takayama, Koyasan, Himeji, Kawaguchiko, Sapporo, Niseko, Hakuba, Yakushima",
  "South Korea": "Seoul, Gyeongju, Jeonju, Busan",
  China: "Shanghai, Beijing, Xian, Chengdu, Suzhou, Hangzhou, Pingyao, Lijiang, Dunhuang, Guilin, Zhangjiajie, Guangzhou, Shenzhen",
  Taiwan: "Taipei, Tainan, Jiufen",
  Thailand: "Bangkok, Chiang Mai, Chiang Rai, Ayutthaya, Sukhothai, Phuket, Krabi, Koh Samui, Koh Phangan, Phi Phi, Pattaya, Hua Hin, Khao Sok",
  Vietnam: "Hanoi, Sapa, Ha Giang, Ha Long, Ninh Binh, Ho Chi Minh City, Hue, Hoi An, Da Lat, Da Nang, Nha Trang, Mui Ne, Phu Quoc",
  Laos: "Luang Prabang, Vientiane",
  Malaysia: "Kuala Lumpur, Cameron Highlands, Langkawi, Penang, Taman Negara, Kota Kinabalu, Kuching",
  Indonesia: "Jakarta, Yogyakarta, Mount Bromo, Bali, Ubud, Nusa Penida, Lombok, Labuan Bajo, Lake Toba",
  Philippines: "Manila, Boracay, Palawan, Cebu, Siargao, Bohol",
  "United Arab Emirates": "Dubai, Abu Dhabi, Sharjah",
  "Saudi Arabia": "Riyadh, Jeddah, Mecca, Medina",
  Oman: "Muscat, Salalah",
  Jordan: "Amman, Wadi Rum, Jerash, Petra",
  Uzbekistan: "Samarkand, Bukhara, Khiva, Tashkent",
  Georgia: "Tbilisi, Kazbegi",
  Turkey: "Istanbul, Ankara, Bursa, Konya, Cappadocia, Ephesus, Pamukkale, Antalya, Bodrum, Fethiye",
  Egypt: "Cairo, Abu Simbel, Siwa, Luxor, Aswan, Giza, Alexandria, Sharm El Sheikh, Hurghada",
  Morocco: "Marrakech, Fez, Casablanca, Rabat, Meknes, Merzouga, Zagora, Essaouira, Agadir",
  Tunisia: "Tunis, Djerba",
  Tanzania: "Zanzibar, Serengeti, Ngorongoro, Arusha",
  Kenya: "Nairobi, Mombasa, Amboseli, Tsavo, Masai Mara",
  "South Africa": "Johannesburg, Cape Town, Durban, Kruger",
  Italy: "Rome, Florence, Venice, Milan, Verona, Bologna, Turin, Naples, Pisa, Siena, Lucca, Dolomites, Bellagio, Sirmione, Pompeii, Sorrento, Cinque Terre, Palermo, Taormina, Cagliari, Puglia",
  France: "Paris, Lyon, Bordeaux, Avignon, Chamonix, Annecy, Nice, Saint Tropez, Marseille, Strasbourg, Colmar, Carcassonne, Mont Saint Michel",
  Spain: "Madrid, Barcelona, Seville, Granada, Cordoba, Valencia, Salamanca, Bilbao, Santiago de Compostela, Malaga, Cadiz, San Sebastian, Toledo, Ibiza",
  Portugal: "Lisbon, Porto, Coimbra, Albufeira, Sintra",
  Germany: "Berlin, Munich, Cologne, Dresden, Frankfurt, Hamburg, Heidelberg, Nuremberg, Rothenburg, Black Forest",
  Austria: "Vienna, Graz, Innsbruck, Hallstatt, Salzburg",
  Switzerland: "Zurich, Bern, Basel, Interlaken, Grindelwald, Lauterbrunnen, Zermatt, St Moritz, Davos, Geneva, Montreux, Lucerne",
  Netherlands: "Amsterdam, Rotterdam, Utrecht",
  Belgium: "Brussels, Bruges, Ghent, Antwerp",
  Luxembourg: "Luxembourg",
  Czechia: "Prague, Cesky Krumlov",
  Slovakia: "Bratislava",
  Slovenia: "Ljubljana, Bled",
  Croatia: "Dubrovnik, Zagreb, Plitvice Lakes, Split",
  Hungary: "Budapest",
  Poland: "Warsaw, Krakow, Wroclaw, Gdansk",
  Denmark: "Copenhagen",
  Sweden: "Stockholm",
  Norway: "Oslo, Bergen, Geiranger, Flam, Tromso, Lofoten",
  Estonia: "Tallinn",
  Latvia: "Riga",
  Lithuania: "Vilnius",
  Greece: "Athens, Delphi, Olympia, Mycenae, Santorini, Mykonos, Naxos",
  Romania: "Bucharest, Brasov, Sibiu",
  Bulgaria: "Sofia, Plovdiv",
  Montenegro: "Kotor, Budva",
  "Bosnia and Herzegovina": "Sarajevo, Mostar",
  "United Kingdom": "London, Edinburgh, Glasgow, Bath, Oxford, Cambridge, York, Scottish Highlands, Isle of Skye, Snowdonia, Peak District, Lake District, Loch Ness, Stonehenge, Cotswolds",
  Ireland: "Dublin, Galway, Cork",
  "United States":
    "New York, Boston, Philadelphia, Washington, Chicago, Orlando, Miami, Key West, Los Angeles, San Francisco, San Diego, Las Vegas, Seattle, Grand Canyon, Zion, Death Valley, Lake Tahoe, Yosemite, Big Sur, Napa Valley, Yellowstone, Aspen, Vail",
  Canada: "Toronto, Montreal, Quebec, Niagara Falls, Vancouver, Whistler, Banff, Lake Louise",
  Mexico: "Mexico City, Oaxaca, San Miguel de Allende, Guanajuato, Teotihuacan, Cancun, Tulum, Chichen Itza, Palenque",
  Guatemala: "Antigua Guatemala, Lake Atitlan, Tikal",
  "Costa Rica": "Monteverde, La Fortuna, Manuel Antonio",
  Colombia: "Bogota, Medellin, Cartagena",
  Peru: "Lima, Cusco, Machu Picchu, Puno, Iquitos",
  Argentina: "Buenos Aires, El Chalten, El Calafate, Bariloche, Ushuaia",
  Brazil: "Sao Paulo, Rio de Janeiro, Florianopolis",
  Australia: "Sydney, Melbourne, Brisbane, Gold Coast, Byron Bay, Noosa, Cairns, Whitsundays, Uluru, Alice Springs, Great Ocean Road",
  "New Zealand": "Auckland, Rotorua, Queenstown, Wanaka, Lake Tekapo, Milford Sound",
};

/** Letters the list above leaves out, so that it can be looked up */
const WRITTEN: Record<string, string> = {
  Xian: "Xi'an",
  Cordoba: "Córdoba",
  Malaga: "Málaga",
  Cadiz: "Cádiz",
  "Saint Tropez": "Saint-Tropez",
  "Mont Saint Michel": "Mont Saint-Michel",
  "St Moritz": "St. Moritz",
  "Cesky Krumlov": "Český Krumlov",
  Krakow: "Kraków",
  Wroclaw: "Wrocław",
  Gdansk: "Gdańsk",
  Flam: "Flåm",
  Tromso: "Tromsø",
  Brasov: "Brașov",
  Quebec: "Quebec City",
  Cancun: "Cancún",
  "Lake Atitlan": "Lake Atitlán",
  Bogota: "Bogotá",
  Medellin: "Medellín",
  "El Chalten": "El Chaltén",
  "Sao Paulo": "São Paulo",
  Florianopolis: "Florianópolis",
};

const EASY_BORDERS = new Set(["Italy", "France", "Spain", "Portugal", "Germany", "Austria", "Switzerland", "Netherlands", "Belgium", "Luxembourg", "Czechia", "Slovakia", "Slovenia", "Croatia", "Hungary", "Poland", "Denmark", "Sweden", "Norway", "Estonia", "Latvia", "Lithuania", "Greece"]);

export interface NearPlace {
  name: string;
  country: string;
  coords: LatLng;
}

let list: NearPlace[] | null = null;
export const nearList = (): NearPlace[] =>
  (list ??= Object.entries(BY_COUNTRY).flatMap(([country, names]) =>
    names.split(", ").flatMap((n) => {
      const coords = knownPin(n);
      return coords ? [{ name: WRITTEN[n] ?? n, country, coords }] : [];
    }),
  ));

/** Closer than this it is the same place, or one of its beaches; further than that it is a journey of its own */
const SAME_KM = 12;
const FAR_KM = 330;
/** How close a place of the list must be to say which country somebody is in */
const HERE_KM = 120;

/**
 * Up to `most` places near a route, those near its last place first. Empty where the list knows nothing: then New
 * trip only says that more places can be added.
 */
export function placesNearby(route: { name: string; country?: string; coords: LatLng | null }[], most = 4): NearPlace[] {
  const pinned = route.filter((r) => r.coords) as { name: string; country?: string; coords: LatLng }[];
  const names = new Set(route.map((r) => r.name.trim().toLowerCase()));
  const all = nearList();
  const out: NearPlace[] = [];
  for (const from of [...pinned].reverse()) {
    const byKm = all.map((p) => ({ p, km: haversineKm(from.coords, p.coords) })).sort((a, b) => a.km - b.km);
    const said = all.some((p) => p.country === from.country) ? from.country : undefined;
    const country = said ?? (byKm[0]?.km <= HERE_KM ? byKm[0].p.country : undefined);
    if (!country) continue;
    const ok = (p: NearPlace) => p.country === country || (EASY_BORDERS.has(country) && EASY_BORDERS.has(p.country));
    for (const { p, km } of byKm) {
      if (km > FAR_KM || out.length >= most) break;
      if (!ok(p) || names.has(p.name.toLowerCase()) || out.includes(p) || pinned.some((r) => haversineKm(r.coords, p.coords) < SAME_KM)) continue;
      out.push(p);
    }
  }
  return out;
}
