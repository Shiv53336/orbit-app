import { haversineKm } from "./haversine"; // not from geo.ts: the server reads this file too (lib/shareLink.ts), and geo.ts brings the screens along
import { besideMourning, isMourning } from "./mourning";
import type { LatLng } from "./types";
import { inEnglish } from "./words";

/**
 * Which of Orbit's own drawings stands for a place. No place is shown with a photo from the web: a trip, a town or a
 * sight gets one of the big scenes, and a stop one of the small pictures (public/art), worked out here from its name,
 * a line about it and where it is. The same place always gives the same picture, on every phone and with no signal.
 *
 * Pure: the app, the public plan page and the server (lib/shareLink.ts) use it alike.
 */

/** The big scenes, /art/<scene>.jpg */
export const SCENES = ["river", "coast", "island", "temple", "ruins", "ruins-2", "columns", "hills", "palace", "city", "oldtown", "pagoda", "mosque", "desert", "snow", "lake", "lake-2", "forest", "road", "tower", "clock", "canal", "castle"] as const;
export type Scene = (typeof SCENES)[number];

/** The small square pictures, /art/p-<kind>.jpg. "own-stop" is the map with a pin, for a stop nothing fits. */
export const KINDS = [
  "temple", "temple-2", "temple-3", "temple-4", "temple-5", "temple-6", "temple-7", "temple-8", "temple-9", "temple-10", "temple-11", "temple-12", "temple-13", "temple-14", "temple-15", "stupa", "shrine", "church", "mosque", "pagoda", "fort", "castle", "palace", "ruins", "ruins-2", "columns", "monument", "statue", "museum", "tower", "clock", "keep", "spire", "minar", "lighthouse", "bridge", "street", "market", "market-2", "shop",
  "park", "stadium", "beach", "sea", "island", "lake", "lake-2", "waterfall", "river", "ghat", "ghat-2", "ghat-3", "mountain", "snow", "desert", "forest", "bamboo", "cave", "view", "trek", "city",
  "cafe", "food", "thali", "chaat", "drink", "night", "show", "theatre", "hotel", "train", "bus", "flight", "car", "road", "ship",
] as const;
export type StopKind = (typeof KINDS)[number] | "own-stop";

export const sceneFile = (scene: Scene): string => `/art/${scene}.jpg`;
/** What a small tile shows for a picture: of a big scene its small copy, /art/c-<scene>.jpg (480 px wide), and the scene itself where that can't be had */
export const tileFiles = (file: string): string[] => (SCENES.some((s) => sceneFile(s) === file) ? [file.replace("/art/", "/art/c-"), file] : [file]);
export const kindFile = (kind: StopKind): string => (kind === "own-stop" ? "/art/own-stop.jpg" : `/art/p-${kind}.jpg`);

export interface PlaceInput {
  name: string;
  /** One line about it ("Hindu temple in Varanasi, India") */
  about?: string;
  coords?: LatLng | null;
  /** The titles of the days spent there, or anything else that says what the trip is */
  days?: string[];
}

export interface StopInput {
  name: string;
  about?: string;
  coords?: LatLng | null;
  /** Where the trip is, for a stop without a pin: it says which part of the world to draw, never what the stop is */
  around?: LatLng | null;
  /** What it was filed as: a Vault or expense category, or the map's own class ("tourism:museum") */
  category?: string;
}

// ---------- words ----------

/** Letters that stay whole when the accents go */
const LETTERS: Record<string, string> = { œ: "oe", æ: "ae", ø: "o", ł: "l", đ: "d", ß: "ss", ı: "i" };
/** Small letters, no accents, single spaces: "São Paulo!" and "sao paulo" are the same place */
export const plain = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[œæøłđßı]/g, (c) => LETTERS[c])
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/**
 * Well-known places, by the scene that suits them: "name|other name@lat,lng", with the pin left out for whole
 * countries. A name that starts with "=" is also an everyday word, so it only counts when nothing else is said.
 */
const PLACES: Record<Scene, string> = {
  oldtown: `
    florence|firenze@43.77,11.26; venice|venezia@45.44,12.32; milan|milano@45.46,9.19; verona@45.44,10.99; bologna@44.49,11.34; turin|torino@45.07,7.69; naples|napoli@40.85,14.27; pisa@43.72,10.4; siena@43.32,11.33; lucca@43.84,10.5; vatican|vatican city@41.9,12.45;
    vienna|wien@48.21,16.37; graz@47.07,15.44; warsaw@52.23,21.01; wroclaw@51.11,17.04;
    lisbon|lisboa@38.72,-9.14; porto@41.15,-8.61; coimbra@40.2,-8.41; madrid@40.42,-3.7; barcelona@41.39,2.17; seville|sevilla@37.39,-5.98; granada@37.18,-3.6; cordoba@37.88,-4.78; valencia@39.47,-0.38; salamanca@40.97,-5.66; bilbao@43.26,-2.93; santiago de compostela@42.88,-8.54;
    brussels@50.85,4.35; cologne|koln@50.94,6.96; munich|munchen@48.14,11.58; berlin@52.52,13.41; dresden@51.05,13.74; lyon@45.76,4.84; bordeaux@44.84,-0.58; avignon@43.95,4.81; zurich@47.38,8.54; bern@46.95,7.45; basel@47.56,7.59;
    riga@56.95,24.11; vilnius@54.69,25.28; glasgow@55.86,-4.25; dublin@53.35,-6.26; galway@53.27,-9.05; =bath@51.38,-2.36; oxford@51.75,-1.26; cambridge@52.2,0.12; york@53.96,-1.08; =cork@51.9,-8.47;
    dubrovnik@42.65,18.09; zagreb@45.81,15.98; belgrade@44.79,20.45; sarajevo@43.86,18.41; mostar@43.34,17.81; kotor@42.42,18.77; bucharest@44.43,26.1; =sofia@42.7,23.32; plovdiv@42.14,24.75; kyiv|kiev@50.45,30.52; lviv@49.84,24.03; moscow@55.76,37.62; saint petersburg|st petersburg@59.93,30.34; valletta|malta@35.9,14.51;
    havana@23.11,-82.37; cartagena@10.39,-75.51; cusco|cuzco@-13.53,-71.97; quito@-0.18,-78.47; antigua guatemala@14.56,-90.73; oaxaca@17.07,-96.72; mexico city@19.43,-99.13; san miguel de allende@20.91,-100.74; guanajuato@21.02,-101.26; quebec|old quebec@46.81,-71.21; bogota@4.71,-74.07;
    italy; spain; portugal; germany; austria; poland; hungary; serbia; bulgaria; lithuania; latvia; estonia; europe|euro trip|eurotrip; cuba; colombia; ukraine; russia`,
  city: `
    new york|new york city|nyc|manhattan|brooklyn|times square@40.71,-74.01; chicago@41.88,-87.63; los angeles|hollywood@34.05,-118.24; san francisco@37.77,-122.42; seattle@47.61,-122.33; boston@42.36,-71.06; las vegas|vegas@36.17,-115.14; houston@29.76,-95.37; dallas@32.78,-96.8; atlanta@33.75,-84.39; philadelphia@39.95,-75.17; washington|washington dc@38.91,-77.04; orlando@28.54,-81.38; toronto@43.65,-79.38; vancouver@49.28,-123.12; montreal@45.5,-73.57;
    tokyo@35.68,139.69; osaka@34.69,135.5; yokohama@35.44,139.64; fukuoka@33.59,130.4; nagoya@35.18,136.91; seoul@37.57,126.98; shanghai@31.23,121.47; hong kong@22.32,114.17; macau@22.2,113.54; shenzhen@22.54,114.06; guangzhou@23.13,113.26; taipei@25.03,121.57; singapore@1.35,103.82; kuala lumpur@3.14,101.69; bangkok@13.76,100.5; jakarta@-6.21,106.85; manila@14.6,120.98; ho chi minh city|saigon@10.82,106.63;
    dubai@25.2,55.27; abu dhabi@24.45,54.38; doha|qatar@25.29,51.53; bahrain|manama@26.23,50.59; kuwait@29.38,47.99; riyadh@24.71,46.68; tel aviv@32.09,34.78; united arab emirates|uae;
    mumbai|bombay@19.08,72.88; delhi|new delhi@28.61,77.21; bangalore|bengaluru@12.97,77.59; hyderabad@17.39,78.49; chennai|madras@13.08,80.27; kolkata|calcutta@22.57,88.36; pune@18.52,73.86; ahmedabad@23.02,72.57; gurgaon|gurugram@28.46,77.03; noida@28.54,77.39; navi mumbai@19.03,73.03; nagpur@21.15,79.09; indore@22.72,75.86; surat@21.17,72.83; lucknow@26.85,80.95; chandigarh@30.73,76.78; colombo@6.93,79.86; dhaka@23.81,90.41; karachi@24.86,67; islamabad@33.68,73.05;
    sydney@-33.87,151.21; melbourne@-37.81,144.96; brisbane@-27.47,153.03; =perth@-31.95,115.86; adelaide@-34.93,138.6; auckland@-36.85,174.76; johannesburg@-26.2,28.05; sao paulo@-23.55,-46.63; buenos aires@-34.6,-58.38; lima@-12.05,-77.04; =santiago@-33.45,-70.67; panama city@8.98,-79.52; frankfurt@50.11,8.68; rotterdam@51.92,4.48; oslo@59.91,10.75; helsinki@60.17,24.94; united states|usa`,
  pagoda: `
    kyoto@35.01,135.77; arashiyama@35.01,135.67; uji@34.88,135.8; nara@34.69,135.8; nikko@36.75,139.6; kamakura@35.32,139.55; hakone@35.23,139.11; kanazawa@36.56,136.66; hiroshima@34.39,132.46; miyajima@34.3,132.32; takayama@36.15,137.25; koyasan|mount koya@34.21,135.58; himeji@34.82,134.69; mount fuji|mt fuji|fuji@35.36,138.73; kawaguchiko|fujikawaguchiko@35.5,138.76;
    beijing@39.9,116.4; xian|xi an@34.34,108.94; chengdu@30.57,104.07; suzhou@31.3,120.58; hangzhou@30.27,120.16; pingyao@37.2,112.18; lijiang@26.87,100.23; gyeongju@35.86,129.22; jeonju@35.82,127.15; tainan@22.99,120.21; jiufen@25.11,121.85; hanoi@21.03,105.85; =hue@16.46,107.59; hoi an@15.88,108.33; chiang mai@18.79,98.98; chiang rai@19.91,99.84; luang prabang@19.89,102.13; vientiane@17.98,102.63; yangon|rangoon@16.84,96.17; mandalay@21.96,96.09; bagan@21.17,94.86; phnom penh@11.56,104.92;
    japan; china; korea|south korea; vietnam; laos; myanmar|burma; taiwan`,
  mosque: `
    istanbul@41.01,28.98; ankara@39.93,32.86; bursa@40.18,29.07; konya@37.87,32.48; agra|taj mahal@27.18,78.01; fatehpur sikri@27.09,77.66; cairo@30.04,31.24; marrakech|marrakesh@31.63,-7.99; fez|fes@34.03,-5; casablanca@33.57,-7.59; rabat@34.02,-6.84; meknes@33.9,-5.55; tunis@36.81,10.18; algiers@36.75,3.06; jerusalem@31.78,35.23; amman@31.95,35.93; damascus@33.51,36.28; beirut@33.89,35.5; baghdad@33.31,44.37; isfahan|esfahan@32.65,51.67; shiraz@29.59,52.58; tehran@35.69,51.39; yazd@31.9,54.36; samarkand@39.65,66.96; bukhara@39.77,64.42; khiva@41.38,60.36; tashkent@41.3,69.24; muscat@23.59,58.38; jeddah@21.49,39.19; mecca|makkah@21.39,39.86; medina|madinah@24.52,39.57; lahore@31.55,74.34; sharjah@25.35,55.39;
    turkey|turkiye; morocco; iran; iraq; uzbekistan; tunisia; algeria; oman; pakistan; lebanon; syria; umrah|hajj`,
  desert: `
    petra@30.33,35.44; abu simbel@22.34,31.63; jordan;
    jaisalmer@26.91,70.91; bikaner@28.02,73.31; rann of kutch|great rann|kutch|kachchh|dhordo@23.83,69.6; thar@26.6,70.5; dubai desert|desert safari@24.9,55.6; wadi rum@29.58,35.42; sahara|merzouga@31.1,-4.01; zagora@30.33,-5.84; siwa@29.2,25.52; luxor@25.69,32.64; aswan@24.09,32.9; giza@29.98,31.13; namib|sossusvlei@-24.73,15.29; atacama|san pedro de atacama@-22.91,-68.2; gobi@43.5,104; uluru|ayers rock@-25.34,131.04; alice springs@-23.7,133.88; death valley@36.51,-117.08; dunhuang@40.14,94.66;
    egypt; saudi arabia; namibia; mongolia; libya; sudan; mauritania; niger`,
  snow: `
    manali@32.24,77.19; solang|solang valley@32.32,77.16; rohtang@32.37,77.25; leh|ladakh@34.15,77.58; nubra|nubra valley@34.68,77.57; spiti|spiti valley|kaza@32.22,78.07; keylong|lahaul@32.57,77.03; gulmarg@34.05,74.38; sonamarg|sonmarg@34.3,75.29; pahalgam@34.02,75.32; amarnath@34.21,75.5; auli@30.53,79.57; kedarnath@30.73,79.07; badrinath@30.74,79.49; hemkund|hemkund sahib@30.7,79.62; gangotri@30.99,78.94; yamunotri@31.01,78.46; char dham|chardham@30.7,79.2; tawang@27.59,91.86; zanskar@33.5,76.9; everest|everest base camp|ebc|namche bazaar|lukla@27.8,86.72; annapurna@28.53,83.88; kilimanjaro@-3.07,37.35;
    interlaken@46.69,7.86; grindelwald@46.62,8.03; lauterbrunnen@46.59,7.91; jungfrau|jungfraujoch@46.55,7.98; zermatt|matterhorn@46.02,7.75; st moritz@46.5,9.84; davos@46.8,9.84; chamonix|mont blanc@45.92,6.87; innsbruck@47.27,11.39; dolomites|cortina@46.54,12.14; banff@51.18,-115.57; whistler@50.12,-122.95; aspen@39.19,-106.82; vail@39.64,-106.37; alaska|anchorage@61.22,-149.9; denali@63.07,-151;
    iceland|reykjavik@64.15,-21.94; tromso@69.65,18.96; lofoten@68.2,14.4; lapland|rovaniemi@66.5,25.73; svalbard@78.22,15.65; greenland@64.18,-51.72; patagonia|torres del paine@-50.94,-73.41; el chalten@-49.33,-72.89; el calafate@-50.34,-72.27; ushuaia@-54.8,-68.3; antarctica; hokkaido|sapporo@43.06,141.35; niseko@42.8,140.69; hakuba@36.7,137.86; kazbegi|gudauri@42.66,44.64; tibet|lhasa@29.65,91.13;
    nepal; himalaya|himalayas; alps|swiss alps|french alps; switzerland; chile`,
  hills: `
    machu picchu|sacred valley|ollantaytambo@-13.16,-72.55; bromo|mount bromo|malang@-7.94,112.95; peru;
    munnar@10.09,77.06; vagamon@9.69,76.91; ponmudi@8.76,77.12; wayanad@11.69,76.13; coorg|kodagu|madikeri@12.42,75.74; chikmagalur|chikkamagaluru|chikkamagalur@13.32,75.77; sakleshpur@12.94,75.78; agumbe@13.5,75.09; ooty|udhagamandalam|nilgiris@11.41,76.7; coonoor@11.35,76.8; kodaikanal@10.24,77.49; yercaud@11.78,78.21; yelagiri@12.58,78.64; araku|araku valley@18.33,82.88;
    darjeeling@27.04,88.27; kalimpong@27.06,88.47; gangtok|sikkim@27.34,88.61; pelling@27.3,88.24; shimla@31.1,77.17; kufri@31.1,77.27; kasauli@30.9,76.97; kasol@32.01,77.31; dharamshala|dharamsala|mcleodganj|mcleod ganj|triund@32.22,76.32; dalhousie@32.54,75.97; khajjiar@32.55,76.06; bir billing@32.04,76.72; tirthan|tirthan valley@31.64,77.35; mussoorie@30.46,78.07; dehradun@30.32,78.03; ranikhet@29.64,79.43; mukteshwar@29.47,79.65; almora@29.6,79.66; kausani@29.84,79.6; lansdowne@29.84,78.68; chopta@30.49,79.17;
    mahabaleshwar@17.92,73.66; panchgani@17.92,73.8; lonavala|khandala@18.75,73.41; matheran@18.99,73.27; igatpuri@19.7,73.56; saputara@20.58,73.75; pachmarhi@22.47,78.43; mount abu@24.59,72.71; shillong@25.57,91.88; cherrapunji|sohra@25.28,91.73; ziro@27.59,93.83; kohima@25.67,94.11; nuwara eliya@6.95,80.79; =ella@6.87,81.05; kandy@7.29,80.63; cameron highlands@4.47,101.38; sapa@22.34,103.84; ha giang@22.82,104.98; da lat|dalat@11.94,108.46; guilin|yangshuo@24.78,110.5; zhangjiajie@29.12,110.48;
    thimphu@27.47,89.64; paro@27.43,89.42; punakha@27.59,89.86; kathmandu@27.72,85.32; nagarkot@27.72,85.52; highlands|scottish highlands@57.12,-4.71; isle of skye@57.27,-6.22; snowdonia@53.07,-4.08; peak district@53.35,-1.83; madeira|funchal@32.65,-16.91; grand canyon@36.11,-112.11; zion@37.3,-113.03; medellin@6.24,-75.58; cappadocia|goreme@38.64,34.83;
    bhutan; meghalaya; himachal|himachal pradesh; uttarakhand; nagaland; arunachal|arunachal pradesh; assam; north east india|northeast india; western ghats; sahyadri; scotland; wales; armenia; ethiopia; rwanda; maharashtra`,
  lake: `
    alleppey|alappuzha@9.5,76.34; kumarakom@9.62,76.43; srinagar|dal lake|kashmir@34.08,74.8; udaipur@24.58,73.71; pushkar@26.49,74.55; nainital@29.38,79.46; bhimtal@29.35,79.56; pangong|pangong tso|pangong lake@33.76,78.66; tso moriri@32.9,78.31; bhandardara@19.54,73.76; pawna|pawna lake@18.65,73.48;
    kerala backwaters`,
  "lake-2": `
    pokhara@28.21,83.99; rara@29.53,82.09;
    lake como|bellagio@45.99,9.26; =como@45.81,9.09; lake garda|sirmione@45.6,10.63; geneva|lake geneva@46.2,6.14; montreux@46.43,6.91; lucerne|luzern@47.05,8.31; annecy@45.9,6.13; bled|lake bled@46.37,14.09; hallstatt@47.56,13.65; plitvice|plitvice lakes@44.88,15.62; ohrid@41.12,20.8; lake district|windermere@54.46,-3.09; loch ness|inverness@57.48,-4.22; bergen@60.39,5.32; geiranger@62.1,7.21; flam@60.86,7.11;
    queenstown@-45.03,168.66; wanaka@-44.7,169.13; tekapo|lake tekapo@-44,170.48; milford sound@-44.67,167.93; rotorua@-38.14,176.25; lake tahoe|tahoe@39.1,-120.03; lake louise|moraine lake@51.42,-116.18; crater lake@42.94,-122.1; niagara|niagara falls@43.09,-79.08; titicaca|puno@-15.84,-70.02; atitlan|lake atitlan@14.69,-91.2; bariloche@-41.13,-71.31; ha long|ha long bay|halong|halong bay@20.91,107.18; ninh binh@20.25,105.97; inle|inle lake@20.55,96.91; lake toba|toba@2.68,98.88; baikal|lake baikal@53.56,108.17; azores@37.74,-25.67;
    norway; slovenia; finland; new zealand; canada; malawi`,
  palace: `
    jaipur@26.91,75.79; jodhpur@26.24,73.02; bundi@25.44,75.64; =kota@25.18,75.84; chittorgarh|chittaurgarh@24.88,74.63; kumbhalgarh@25.15,73.58; alwar@27.55,76.63; neemrana@27.99,76.39; mandawa|shekhawati@28.05,75.15; ajmer@26.45,74.64; mysore|mysuru@12.3,76.64; gwalior@26.22,78.18; jhansi@25.45,78.57; vadodara|baroda@22.31,73.18; patiala@30.34,76.39;
    rajasthan; golden triangle; north india; india; gujarat`,
  river: `
    varanasi|banaras|benares|kashi@25.32,82.97; haridwar@29.95,78.16; rishikesh@30.09,78.27; devprayag@30.15,78.6; prayagraj|allahabad@25.44,81.85; ayodhya@26.8,82.2; mathura|vrindavan@27.5,77.68; ujjain@23.18,75.78; omkareshwar@22.24,76.15; maheshwar@22.18,75.58; nashik|nasik@19.99,73.79; trimbakeshwar@19.93,73.53; pandharpur@17.68,75.33; chitrakoot@25.18,80.87; patna@25.59,85.14; guwahati@26.14,91.74; majuli@26.95,94.17; ganges; kumbh|kumbh mela; bihar; bangladesh`,
  temple: `
    tirupati|tirumala@13.63,79.42; srikalahasti@13.75,79.7; madurai@9.93,78.12; rameswaram|rameshwaram@9.29,79.31; kanchipuram@12.83,79.7; thanjavur|tanjore@10.79,79.14; trichy|tiruchirappalli|srirangam@10.8,78.69; kumbakonam@10.96,79.38; chidambaram@11.4,79.69; tiruvannamalai@12.23,79.07; palani@10.45,77.52; vellore@12.92,79.13; velankanni@10.68,79.84; srisailam@16.07,78.87; vijayawada@16.51,80.65; bhadrachalam@17.67,80.89; yadadri|yadagirigutta@17.59,78.94; mantralayam@15.94,77.43; mahanandi@15.47,78.62; ahobilam@15.13,78.72; nanded@19.15,77.31;
    udupi@13.34,74.74; dharmasthala@12.95,75.38; sringeri@13.42,75.25; kukke|kukke subramanya@12.66,75.62; belur|halebidu@13.16,75.87; guruvayur@10.59,76.04; sabarimala@9.43,77.08; =puri@19.81,85.83; bhubaneswar@20.3,85.82; somnath@20.89,70.4; dwarka@22.24,68.97; shirdi@19.77,74.48; shani shingnapur@19.38,74.86; kolhapur@16.71,74.24; tuljapur@18.01,76.07; bhimashankar@19.07,73.54; vaishno devi|katra@32.99,74.95; amritsar@31.63,74.87; jaffna@9.66,80.02;
    ashtavinayak; jyotirlinga|jyotirlingas; tamil nadu; andhra pradesh; telangana; odisha|orissa; south india`,
  ruins: `
    hampi@15.34,76.46; badami|pattadakal|aihole@15.92,75.68; ajanta@20.55,75.7; ellora@20.03,75.18; =aurangabad|chhatrapati sambhajinagar|chhatrapati sambhaji nagar@19.88,75.34; khajuraho@24.83,79.92; mandu@22.33,75.4; sanchi@23.48,77.74; nalanda|rajgir@25.14,85.44; konark@19.89,86.09; mahabalipuram|mamallapuram@12.62,80.19; bidar@17.91,77.52; bijapur|vijayapura@16.83,75.71; gandikota@14.81,78.28; warangal@17.97,79.59; orchha@25.35,78.64; dholavira@23.89,70.21;
    karnataka`,
  "ruins-2": `
    chichen itza@20.68,-88.57; teotihuacan@19.69,-98.84; tikal@17.22,-89.62; palenque@17.48,-92.05; angkor|angkor wat|siem reap@13.36,103.86; ayutthaya@14.35,100.57; sukhothai@17.01,99.82; borobudur|prambanan|yogyakarta@-7.8,110.36; sigiriya|dambulla@7.96,80.76; anuradhapura@8.31,80.4; polonnaruwa@7.94,81; lalibela@12.03,39.05;
    cambodia; mexico; guatemala`,
  columns: `
    rome|roma@41.9,12.5;
    jerash@32.27,35.89; roman forum|forum romanum|colosseum@41.89,12.49; pompeii@40.75,14.49; athens|acropolis@37.98,23.73; delphi@38.48,22.5; olympia@37.64,21.62; mycenae@37.73,22.76; ephesus|selcuk@37.94,27.34; pamukkale@37.92,29.12; baalbek@34.01,36.2; persepolis@29.93,52.89;
    greece`,
  coast: `
    goa|north goa|south goa|panaji|panjim|baga|calangute|candolim|anjuna|vagator|morjim|arambol|mandrem|colva|palolem@15.5,73.83; gokarna@14.55,74.32; karwar@14.81,74.13; murudeshwar@14.09,74.48; mangalore|mangaluru@12.91,74.86; kovalam|trivandrum|thiruvananthapuram@8.52,76.94; varkala@8.74,76.71; kollam@8.89,76.61; kochi|cochin|fort kochi|fort cochin@9.97,76.24; kozhikode|calicut@11.26,75.78; kannur@11.87,75.37; bekal@12.39,75.03; kanyakumari@8.09,77.54; pondicherry|puducherry|pondy|auroville@11.93,79.83; vizag|visakhapatnam@17.69,83.22; gopalpur@19.26,84.9; digha|mandarmani@21.63,87.51;
    alibaug|alibag@18.64,72.87; kashid|murud@18.38,72.92; diveagar|shrivardhan@18.17,72.99; dapoli@17.76,73.19; ganpatipule|ratnagiri@17.15,73.27; tarkarli|malvan|sindhudurg@16.02,73.49; daman@20.4,72.83; =diu@20.71,70.99; andaman|andamans|andaman islands|port blair|havelock|neil island@11.97,92.99; lakshadweep|agatti@10.86,72.19; maldives|=male@4.18,73.51; galle|mirissa|unawatuna|bentota|hikkaduwa@6.03,80.22; arugam bay@6.84,81.83; trincomalee@8.59,81.22;
    phuket@7.88,98.39; krabi|ao nang|railay@8.09,98.91; koh samui|ko samui|samui@9.51,100.01; koh phangan|koh tao@9.74,100.03; phi phi|koh phi phi@7.74,98.78; pattaya@12.93,100.88; hua hin@12.57,99.96; langkawi@6.35,99.8; penang|george town@5.41,100.33; boracay@11.97,121.92; palawan|el nido|coron@11.19,119.4; cebu@10.32,123.89; siargao@9.86,126.05; bohol@9.65,123.85; da nang|danang@16.05,108.21; nha trang@12.24,109.19; phu quoc@10.23,103.97; mui ne@10.93,108.29; okinawa|naha@26.21,127.68; jeju@33.5,126.53; busan@35.18,129.08; sanya|hainan@18.25,109.51;
    santorini@36.39,25.46; mykonos@37.45,25.33; crete|chania|heraklion@35.34,25.13; =rhodes@36.44,28.22; corfu@39.62,19.92; naxos|paros|milos@37.1,25.37; zakynthos@37.79,20.9; greek islands; amalfi|amalfi coast|positano|sorrento|capri@40.63,14.6; cinque terre@44.13,9.71; sicily|palermo@38.12,13.36; taormina|catania@37.85,15.29; sardinia|cagliari@39.22,9.12; puglia|polignano@40.99,17.22; =nice|french riviera|cote d azur|cannes|monaco@43.7,7.27; st tropez|saint tropez@43.27,6.64; corsica@42.04,9.01; marseille@43.3,5.37; mallorca|majorca|palma de mallorca@39.57,2.65; ibiza@38.91,1.43; menorca@39.95,4.11; tenerife|canary islands@28.29,-16.63; gran canaria@27.92,-15.55; lanzarote@29.05,-13.59; algarve|albufeira|=lagos@37.09,-8.25; malaga|marbella|costa del sol@36.72,-4.42; cadiz@36.53,-6.29; san sebastian@43.32,-1.98; =split|hvar@43.51,16.44; budva@42.29,18.84; saranda|ksamil@39.87,20; paphos@34.78,32.42; ayia napa|limassol@34.98,34;
    antalya@36.9,30.7; bodrum@37.03,27.43; fethiye|oludeniz@36.62,29.12; alexandria@31.2,29.92; sharm el sheikh|dahab@27.92,34.33; hurghada@27.26,33.81; djerba@33.81,10.88; essaouira@31.51,-9.77; agadir@30.43,-9.6; salalah@17.02,54.09; zanzibar@-6.17,39.2; mombasa|diani@-4.04,39.67; mauritius@-20.35,57.55; seychelles|mahe|praslin|la digue@-4.68,55.49; cape town@-33.92,18.42; durban@-29.86,31.02; cape verde@15.12,-23.61;
    miami|miami beach@25.76,-80.19; key west|florida keys@24.56,-81.78; san diego@32.72,-117.16; santa monica|malibu@34.02,-118.5; hawaii|honolulu|waikiki|oahu@21.31,-157.86; maui@20.8,-156.33; kauai@22.1,-159.53; cancun|playa del carmen|riviera maya|cozumel@21.16,-86.85; tulum@20.21,-87.47; cabo san lucas|los cabos@22.89,-109.92; puerto vallarta@20.65,-105.23; belize@17.25,-88.77; nassau|bahamas@25.05,-77.36; jamaica|montego bay|negril@18.47,-77.92; barbados@13.19,-59.54; aruba@12.52,-69.97; punta cana|dominican republic@18.58,-68.4; puerto rico|san juan@18.47,-66.11; saint lucia|st lucia@13.91,-60.98; rio|rio de janeiro|copacabana|ipanema@-22.91,-43.17; florianopolis@-27.6,-48.55;
    gold coast|surfers paradise@-28.02,153.4; byron bay@-28.65,153.61; noosa@-26.39,153.09; cairns|great barrier reef|port douglas@-16.92,145.77; whitsundays@-20.27,148.72; bondi|bondi beach@-33.89,151.28; fiji|nadi@-17.77,177.44; bora bora@-16.5,-151.74; tahiti|french polynesia@-17.65,-149.43;
    nusa penida|nusa lembongan@-8.73,115.54; lombok|gili trawangan|gili islands@-8.65,116.32; flores|labuan bajo|komodo@-8.5,119.89; raja ampat@-0.5,130.6;
    kerala; konkan; sri lanka; thailand; philippines; malaysia; croatia; montenegro; albania; cyprus; florida; caribbean; brazil; australia; samoa; tonga; vanuatu`,
  island: `
    bali|denpasar|kuta|seminyak|canggu|sanur|uluwatu|nusa dua@-8.65,115.15; ubud@-8.51,115.26; indonesia; java; sulawesi`,
  forest: `
    kanha@22.33,80.61; bandhavgarh@23.72,80.96; pench@21.7,79.3; tadoba@20.22,79.36; satpura@22.55,78.1; ranthambore|ranthambhore@26.02,76.5; sariska@27.32,76.43; jim corbett|corbett@29.53,78.77; sasan gir|gir forest|gir national park@21.12,70.82; kaziranga@26.58,93.17; sundarbans|sundarban@21.95,88.9; periyar|thekkady@9.6,77.16; bandipur|nagarhole|kabini|mudumalai|masinagudi@11.66,76.63; dandeli@15.25,74.62; athirappilly|athirapally@10.29,76.57; dudhwa@28.5,80.6; chitwan@27.53,84.35; bardia@28.3,81.5; yala@6.37,81.52;
    masai mara|maasai mara@-1.49,35.14; serengeti@-2.33,34.83; ngorongoro@-3.24,35.49; amboseli@-2.65,37.26; tsavo@-2.98,38.47; nairobi@-1.29,36.82; arusha@-3.39,36.68; bwindi@-1.05,29.66; kruger@-23.99,31.55; okavango|chobe|maun@-19.98,23.42; victoria falls@-17.93,25.83; amazon|manaus@-3.12,-60.02; iquitos@-3.75,-73.25; monteverde@10.31,-84.81; la fortuna|arenal@10.47,-84.64; manuel antonio@9.39,-84.14; borneo|kota kinabalu|sabah@5.98,116.07; kuching|sarawak@1.55,110.34; taman negara@4.7,102.47; khao sok@8.91,98.53; yellowstone@44.43,-110.59; yosemite@37.87,-119.54; sequoia|redwood|redwoods@36.49,-118.57; olympic national park@47.8,-123.6; great smoky mountains|smoky mountains@35.61,-83.49; black forest@48.3,8.15; yakushima@30.34,130.51;
    kenya; tanzania; uganda; south africa; botswana; zambia; zimbabwe; madagascar; costa rica; sweden; tasmania`,
  road: `
    stonehenge@51.18,-1.83;
    road trip|roadtrip; route 66; great ocean road@-38.68,143.39; pacific coast highway|big sur@36.27,-121.81; north coast 500; ring road; wild atlantic way; tuscany|toscana@43.35,11.02; provence@43.95,5.8; cotswolds@51.83,-1.83; napa|napa valley@38.5,-122.27; ireland; punjab`,
  tower: `
    paris@48.86,2.35; disneyland paris@48.87,2.78; france`,
  clock: `
    london@51.51,-0.13; england; united kingdom|uk|great britain`,
  canal: `
    amsterdam@52.37,4.9; utrecht@52.09,5.12; bruges|brugge@51.21,3.22; ghent@51.05,3.72; antwerp@51.22,4.4; copenhagen@55.68,12.57; stockholm@59.33,18.07; hamburg@53.55,9.99; strasbourg@48.57,7.75; colmar@48.08,7.36; gdansk@54.35,18.65; netherlands|holland; belgium; denmark`,
  castle: `
    prague|praha@50.08,14.44; cesky krumlov@48.81,14.32; salzburg@47.81,13.06; budapest@47.5,19.04; bratislava@48.15,17.11; krakow@50.06,19.94; sintra@38.8,-9.39; toledo@39.86,-4.03; carcassonne@43.21,2.35; mont saint michel@48.64,-1.51; luxembourg@49.61,6.13; heidelberg@49.4,8.69; nuremberg@49.45,11.08; rothenburg@49.38,10.18; tallinn@59.44,24.75; edinburgh@55.95,-3.19; ljubljana@46.06,14.51; brasov@45.66,25.6; sibiu@45.8,24.15; tbilisi@41.72,44.79; czechia|czech republic; slovakia; romania`,
};

interface Known {
  scene: Scene;
  at: LatLng | null;
  /** The name is an everyday word too: it counts only on its own */
  alone: boolean;
}
let book: Map<string, Known> | null = null;
let pins: { scene: Scene; at: LatLng }[] = [];

/** The list above by name, read the first time it is needed */
function places(): Map<string, Known> {
  if (book) return book;
  book = new Map();
  pins = [];
  for (const scene of SCENES)
    for (const line of PLACES[scene].split(";")) {
      const [names, pin] = line.trim().split("@");
      if (!names) continue;
      const [lat, lng] = (pin ?? "").split(",").map(Number);
      const at = pin ? { lat, lng } : null;
      if (at) pins.push({ scene, at });
      for (const n of names.split("|")) book.set(n.replace(/^=/, ""), { scene, at, alone: n.startsWith("=") });
    }
  return book;
}

/** Whether a name is a well-known place's, and where that is (`at` null: a whole country or state) */
export const knownPlace = (name: string): { at: LatLng | null } | null => places().get(plain(name)) ?? null;
/** Every name of a place above that has a pin, as it is written there */
export const knownNames = (): string[] => [...places()].flatMap(([name, k]) => (k.at ? [name] : []));
/** Where a well-known place is, or null for one that isn't in the list (or is a whole country) */
export const knownPin = (name: string): LatLng | null => places().get(plain(name))?.at ?? null;

/** Words around a place's name that say nothing about where it is */
const FILLER = /\b(?:trip|trips|weekend|long|holiday|holidays|vacation|getaway|tour|visit|days?|nights?|in|the|a|my|our|\d+)\b/g;
const MOST_WORDS = 4;

/** The first well-known place named in a text; of two that start at the same word, the longer name ("Goa" before "Hampi" in "Goa and Hampi"). */
function named(text: string): Known | null {
  const list = places();
  const t = plain(text);
  const only = list.get(t.replace(FILLER, " ").replace(/\s+/g, " ").trim()) ?? list.get(t);
  if (only) return only;
  const w = t.split(" ");
  for (let i = 0; i < w.length; i++)
    for (let n = Math.min(MOST_WORDS, w.length - i); n > 0; n--) {
      const hit = list.get(w.slice(i, i + n).join(" "));
      if (hit && !hit.alone) return hit;
    }
  return null;
}

/** "Mumbai to Goa" is a trip to Goa */
function goingTo(text: string): string | null {
  const parts = text.split(/\s+to\s+|→|->|➔/i);
  return parts.length > 1 ? parts[parts.length - 1] : null;
}

/** How far from a well-known place its picture still fits */
const NEAR_KM = 45;

/** The scene of the nearest well-known place, or null when there is none close by */
export function nearScene(at: LatLng): Scene | null {
  places();
  let best: Scene | null = null;
  let km = NEAR_KM;
  for (const p of pins) {
    // A degree is about 111 km: most of the world is left out without any trigonometry
    if (Math.abs(p.at.lat - at.lat) > 0.5) continue;
    const d = haversineKm(p.at, at);
    if (d < km) {
      km = d;
      best = p.scene;
    }
  }
  return best;
}

// ---------- parts of the world ----------

type Box = [south: number, north: number, west: number, east: number];
const inBox = (c: LatLng, [s, n, w, e]: Box): boolean => c.lat >= s && c.lat <= n && c.lng >= w && c.lng <= e;
const inAny = (c: LatLng, boxes: Box[]): boolean => boxes.some((b) => inBox(c, b));

/** India, Nepal, Bhutan, Bangladesh, Sri Lanka and Pakistan */
const SOUTH_ASIA: Box[] = [[5.5, 37, 66, 92.7], [23.7, 29.5, 92.7, 97.4], [6.5, 14, 92, 94.2]];
const SRI_LANKA: Box = [5.8, 9.9, 79.5, 82];
/** Where temples have a gopuram */
const SOUTH_INDIA: Box[] = [[7.9, 18.2, 74, 82.4]];
/** Where the temples are pagodas and wats */
const EAST_ASIA: Box[] = [[5.6, 29.5, 97.4, 110], [18, 46, 100, 125], [24, 46, 122, 146], [12, 23.7, 92.7, 97.5], [21.8, 25.4, 119.9, 122.1], [-9.2, -5.8, 105, 117]];
const JAPAN: Box[] = [[30, 46, 129.3, 146], [24, 30, 122.9, 131.5]];
/** Bali, whose temples are the drawing of an island. The small islands around it are beaches. */
const BALI: Box[] = [[-9.2, -7.9, 114.4, 117]];
const EUROPE: Box[] = [[36, 71, -11, 28], [46, 60, 28, 40]];
/** Greece, Egypt and the old Roman coast: a temple there is a ruin */
const ANCIENT: Box[] = [[21, 42, 19, 37]];

/**
 * What a part of the world looks like, for a place nothing else is known about. The first box a place is in counts, so
 * the narrow ones come before the wide ones. Rough on purpose: it only has to be right about the kind of land.
 */
const LANDS: [Scene, Box][] = [
  // South Asia
  ["road", [29.8, 32, 73.8, 76.9]],
  ["snow", [31.6, 37, 74.4, 80.5]],
  ["snow", [30.4, 31.6, 78.4, 81]],
  ["hills", [28.8, 31.6, 77, 81]],
  ["snow", [27.8, 30.4, 81, 89]],
  ["hills", [26.6, 28.8, 85.2, 97.4]],
  ["hills", [23.5, 26.1, 90.4, 95]],
  ["desert", [24.6, 29.5, 69, 72.3]],
  ["palace", [23.8, 29.8, 72.3, 76.9]],
  ["coast", [14.7, 20.2, 72.6, 73.6]],
  ["coast", [8, 10.6, 75.9, 76.55]],
  ["coast", [10.6, 14.8, 73.9, 75.9]],
  ["hills", [8.6, 13.8, 75.9, 77.3]],
  ["temple", [8, 14.5, 77.3, 80.4]],
  ["river", [24, 29, 76.9, 90.4]],
  ["river", [21.5, 24, 86.5, 90.4]],
  ["palace", [20, 24.6, 68.5, 73]],
  ["coast", [5.8, 9.9, 79.5, 82]],
  ["coast", [6.5, 14, 92, 94.2]],
  ["coast", [-1, 12, 71.5, 74]],
  ["temple", [14.5, 18.5, 76.5, 82.4]],
  ["hills", [8, 26, 73, 90.4]],
  // East and South East Asia
  ["snow", [27.5, 38, 79, 101]],
  ["snow", [41.4, 46, 139.5, 146]],
  ["pagoda", [30, 41.4, 125, 146]],
  ["coast", [24, 30, 122.9, 131.5]],
  ["pagoda", [18, 43, 101, 125]],
  ["coast", [5, 12, 97.5, 100.9]],
  ["pagoda", [10, 29, 92.7, 110]],
  ["coast", [4.5, 19, 116.8, 127]],
  ["coast", [1, 7, 99.5, 104.5]],
  ["island", [-11, 6, 95, 141]],
  ["desert", [38, 52, 87, 120]],
  // Middle East, North Africa, Central Asia
  ["hills", [41.2, 43.7, 40, 47]],
  ["hills", [38.8, 41.2, 43.4, 46.6]],
  ["mosque", [36, 42, 26.2, 45]],
  ["mosque", [25, 42, 44, 72]],
  ["mosque", [31, 37.5, 34, 44]],
  ["desert", [12, 33, 34.5, 60]],
  ["coast", [27.4, 29.5, -18.3, -13.3]],
  ["mosque", [30, 37.4, -13.2, 11.5]],
  ["desert", [16, 33, -17.2, 37]],
  // Africa
  ["desert", [-29, -17, 11.5, 20]],
  ["coast", [-26, -11, 47, 64]],
  ["forest", [-35, 16, -17.6, 52]],
  // Europe
  ["snow", [60.8, 72, -25, 70]],
  ["snow", [45.8, 47.6, 6.2, 13.5]],
  ["coast", [34.5, 37.8, 19.5, 28.4]],
  ["hills", [55.9, 59, -8, -2.5]],
  ["road", [51.3, 55.4, -10.7, -5.4]],
  ["oldtown", [36, 60.8, -10, 60]],
  // The Americas
  ["snow", [59, 84, -170, -20]],
  ["coast", [18.5, 23, -161, -154]],
  ["snow", [48.5, 59, -140, -113]],
  ["lake-2", [46, 59, -113, -52]],
  ["coast", [24, 27.6, -83, -79.5]],
  ["road", [31, 49, -125, -66]],
  ["road", [27.6, 31, -106, -79]],
  ["coast", [10, 27, -85, -59]],
  ["oldtown", [14, 32, -118, -86]],
  ["forest", [5, 18, -93, -77]],
  ["snow", [-56, -38, -76, -64]],
  ["hills", [-38, 8, -80, -65.5]],
  ["forest", [-18, 8, -65.5, -44]],
  ["coast", [-35, 0, -55, -34]],
  ["hills", [-56, 13, -82, -34]],
  // Australia and the Pacific
  ["lake-2", [-47.5, -34, 166, 179]],
  ["forest", [-44, -39.5, 143.5, 148.7]],
  ["desert", [-31, -18, 119, 141]],
  ["coast", [-40, -10, 112, 154.5]],
  ["coast", [-30, 30, 154.5, 180]],
  ["coast", [-30, 18, -180, -120]],
];
const landOf = (at: LatLng): Scene | null => (Math.abs(at.lat) > 66 ? "snow" : (LANDS.find(([, box]) => inBox(at, box))?.[0] ?? null));

/**
 * A lake has a houseboat of Kerala on it, and ruins are the gate tower and boulders of Hampi, only in India: the rest of
 * the world has a plain lake and stone steps in a forest. A well-known place close by knows best (Pokhara, Sigiriya).
 */
const lakeOr = (at: LatLng | null | undefined): "lake" | "lake-2" => twoOf("lake", at);
const ruinsOr = (at: LatLng | null | undefined): "ruins" | "ruins-2" => twoOf("ruins", at);
function twoOf<S extends "lake" | "ruins">(own: S, at: LatLng | null | undefined): S | `${S}-2` {
  const other = `${own}-2` as const;
  if (!at) return other;
  const near = nearScene(at);
  if (near === own || near === other) return near as S | `${S}-2`;
  return inAny(at, SOUTH_ASIA) && !inBox(at, SRI_LANKA) ? own : other;
}

// ---------- the big scene of a place ----------

/** What a word in a name or a line says about the land, the surest first. A word whose picture is from one part of the world is checked against where the place is. */
const LAND_WORDS: [RegExp, (at: LatLng | null) => Scene][] = [
  [/\b(?:national park|wildlife|safari|tiger reserve|game reserve|bird sanctuary|rainforest|rain forest|jungle|forest|woods|camping|campsite|glamping)\b/, () => "forest"],
  [/\b(?:old town|old city|cathedral|christmas markets?|medieval)\b/, () => "oldtown"],
  [/\bcastles?\b/, (at) => (!at || inAny(at, EUROPE) ? "castle" : "oldtown")],
  [/\b(?:ski|skiing|snow|snowy|glacier|glaciers|northern lights|aurora|frozen)\b/, () => "snow"],
  [/\b(?:deserts?|sand dunes|dunes|oasis|camel|camels)\b/, () => "desert"],
  [/\b(?:beach|beaches|coast|coastal|seaside|seashore|surf|surfing|snorkell?ing|scuba|diving|islands?|isle|isles|sea|bay|riviera|cruise)\b/, (at) => (at && nearScene(at) === "island" ? "island" : "coast")],
  [/\b(?:backwaters?|houseboats?)\b/, (at) => (at ? lakeOr(at) : "lake")],
  [/\b(?:lakes?|lagoon|fjords?|loch|lough|reservoir|dam|waterfalls?|falls)\b/, lakeOr],
  [/\b(?:pagodas?|torii|shinto|cherry blossoms?|sakura|zen|wat)\b/, () => "pagoda"],
  [/\b(?:mosques?|masjid|dargah|minarets?|kasbah|souks?)\b/, () => "mosque"],
  [/\b(?:hill station|hill stations|hills?|mountains?|treks?|trekking|hikes?|hiking|tea estates?|tea gardens?|coffee estates?|valley|western ghats)\b/, () => "hills"],
  [/\b(?:ghats?|ganga|aarti|rivers?|riverside|rafting|riverfront)\b/, (at) => (!at || inAny(at, SOUTH_ASIA) ? "river" : "lake-2")],
  [
    /\b(?:temples?|mandir|darshan|yatra|jyotirlingas?|pilgrimage|devasthanam|kovil|gopuram|balaji|shrines?)\b/,
    (at) => (at && !inAny(at, SOUTH_ASIA) ? (inAny(at, EAST_ASIA) || inAny(at, JAPAN) ? "pagoda" : inAny(at, ANCIENT) ? "columns" : "temple") : "temple"),
  ],
  [/\b(?:greek|roman|acropolis|forum|amphitheat(?:re|er))\b/, () => "columns"],
  [/\b(?:ruins?|ruined|archaeological|archaeology|ancient|pyramids?|heritage site|rock cut)\b/, (at) => (at && inAny(at, ANCIENT) ? "columns" : ruinsOr(at))],
  [/\b(?:palaces?|forts?|fortress|maharaja|haveli|havelis|royal)\b/, (at) => (!at || inAny(at, SOUTH_ASIA) ? "palace" : "oldtown")],
  [/\b(?:road trip|roadtrip|bike trip|bike ride|motorbike|motorcycle|circuit|road|drive|ride)\b/, () => "road"],
  [/\b(?:church|churches|basilica|abbey|vineyards?)\b/, () => "oldtown"],
  [/\b(?:city|downtown|skyline|metropolis|shopping|nightlife)\b/, () => "city"],
];

function landWords(text: string, at: LatLng | null): Scene | null {
  const t = plain(text);
  return LAND_WORDS.find(([re]) => re.test(t))?.[1](at) ?? null;
}

/** "City in Italy", "Town in Goa": what an article says first about any town, which is no reason for a skyline */
const EVERY_TOWN = /\b(?:capital(?: city)?|city|town|village|municipality|metropolis|commune)\b/gi;

/**
 * The scene of a place or a whole trip: a well-known name, then what its name or the line about it says, then the same
 * for its days, then where it is on the map. Null when none of them says anything. A place of mourning has the misty
 * hills: no parasols for the prison on an island, and a day there doesn't make the picture of a trip.
 */
export function knownScene({ name, about = "", coords = null, days = [] }: PlaceInput): Scene | null {
  const to = goingTo(name);
  const first = name.split(PARTS)[0];
  const beside = besideMourning(first);
  if (beside !== null && !named(first)) return landWords(beside, coords) ?? "hills";
  const hit = (to ? named(to) : null) ?? named(name);
  if (hit) return hit.scene;
  if (mourned(about)) return "hills";
  const said = landWords(name, coords) ?? landWords(about.replace(EVERY_TOWN, " "), coords);
  if (said) return said;
  for (const day of days) {
    const there = named(goingTo(day) ?? day) ?? named(day);
    const scene = there?.scene ?? landWords(besideMourning(day) ?? day, coords);
    if (scene) return scene;
  }
  return coords && (nearScene(coords) ?? landOf(coords));
}

/** The same, with misty hills for a place nothing is known about: every place has a picture */
export const placeScene = (place: PlaceInput): Scene => knownScene(place) ?? "hills";

// ---------- the small picture of a stop ----------

type Sort = StopKind | "holy" | "island?" | "palace?" | "monastery" | "meal" | "boat" | "gondola" | "stage" | "festival" | "shrine?" | "bazaar";

/**
 * The temples of the south, each with a picture of its own: its names, the town it stands in, and where it is. A visit
 * is known by any of them: "Darshan slot" pinned at the Padmanabhaswamy temple shows that temple.
 */
const TEMPLES: [kind: StopKind, names: string, towns: string, pins: [number, number][]][] = [
  ["temple-4", "mallikarjuna|bhramaramba|nataraja|ekambareswarar|ekambaranathar|kamakshi", "srisailam|chidambaram|kanchipuram", [[16.0741, 78.8681], [11.3992, 79.6934], [12.8475, 79.6997]]],
  ["temple-5", "venkateswara|venkateshwara|tirupati balaji|sripuram", "tirumala|tirupati", [[13.6833, 79.3472]]],
  ["temple-6", "meenakshi|sundareswarar|sundareshwarar", "madurai", [[9.9195, 78.1193]]],
  ["temple-7", "brihadeeswarar|brihadeeswara|brihadisvara|brihadeshwara|gangaikonda cholapuram|bhoga nandeeshwara|nandeeshwara", "thanjavur|tanjore|kumbakonam", [[10.7828, 79.1318]]],
  ["temple-8", "ramanathaswamy|ramanatha swamy", "rameswaram|rameshwaram", [[9.2881, 79.3174]]],
  ["temple-9", "ranganathaswamy|ranganatha swamy", "srirangam|trichy|tiruchirappalli", [[10.8625, 78.69]]],
  ["temple-10", "padmanabhaswamy|padmanabha swamy", "guruvayur", [[8.4828, 76.9436]]],
  ["temple-11", "mahanandeeswara|mahanandishwara", "mahanandi|ahobilam", [[15.471, 78.624]]],
  ["temple-12", "srikalahasteeswara|kalahasteeswara|arunachaleswarar|arunachaleshwar|annamalaiyar", "srikalahasti|kalahasti|tiruvannamalai", [[13.7498, 79.6984], [12.2319, 79.0677]]],
  ["temple-13", "kumari amman|kanyakumari amman|devi kanyakumari|bhagavathy amman|shore temple|murudeshwara", "tiruchendur", [[8.078, 77.555], [12.6165, 80.1993]]],
  ["temple-14", "veerabhadra|virupaksha|vittala|chennakesava|hoysaleswara|kodandarama", "lepakshi|belur|halebidu|vontimitta|ontimitta", [[13.803, 77.608], [15.335, 76.4585], [14.39, 79.03]]],
  ["temple-15", "kapaleeshwarar|kapaleeswarar|parthasarathy|sakshi ganapati", "palani|udupi", [[13.0337, 80.2699], [16.083, 78.896]]],
  ["temple-2", "jogulamba|nava brahma|navabrahma", "alampur", [[15.877, 78.133]]],
  // Not of the south, but known by one picture too
  ["temple", "harmandir sahib|hazur sahib", "amritsar|nanded", [[31.62, 74.8765], [19.1527, 77.3189]]],
  ["temple-3", "sai baba", "shirdi|puri|dwarka|somnath", [[19.7668, 74.4773]]],
];
/** A visit pinned this near is a visit to that temple */
const SAME_TEMPLE_KM = 0.6;

/** Sights people name without saying what they are, or whose name says something else */
const SIGHTS: [Sort, string][] = [
  ...TEMPLES.map(([kind, names]): [Sort, string] => [kind, names]),
  ["temple", "kashi vishwanath|vishwanath temple|golden temple|harmandir|siddhivinayak|pashupatinath"],
  ["temple-2", "durga kund|durga temple|kamakhya|dakshineswar"],
  ["temple-3", "birla mandir|birla temple|akshardham|somnath|jagannath|lingaraj|dwarkadhish|dilwara|ranakpur"],
  ["show", "ganga aarti"],
  // The great ones of Varanasi stand side by side in a list: each has its own picture
  ["ghat-2", "dashashwamedh|dasaswamedh|dashashwamedha|har ki pauri"],
  ["ghat-3", "manikarnika|harishchandra ghat|scindia ghat|panchganga"],
  ["ghat", "assi|triveni sangam"],
  ["stupa", "sarnath|dhamek|sanchi|boudhanath|boudha|swayambhunath|borobudur|shwedagon|global vipassana pagoda|namo buddha"],
  ["shrine", "fushimi inari|meiji jingu|itsukushima|heian jingu|yasaka"],
  ["bamboo", "arashiyama"],
  ["pagoda", "sensoji|senso ji|kinkakuji|kinkaku ji|ginkakuji|ginkaku ji|kiyomizudera|kiyomizu dera|todaiji|todai ji|forbidden city|temple of heaven|temple of literature|doi suthep|himeji castle|osaka castle|matsumoto castle"],
  ["island", "tanah lot|uluwatu temple|ulun danu|besakih"],
  ["mosque", "taj mahal|hagia sophia|blue mosque|humayun s tomb|humayuns tomb|bibi ka maqbara|dome of the rock|haji ali"],
  ["columns", "colosseum|roman forum|forum romanum|acropolis|parthenon|pantheon|pompeii|ephesus|karnak|hierapolis|baalbek|temple of zeus|temple of poseidon"],
  ["ruins-2", "angkor wat|angkor thom|bayon|chichen itza"],
  ["desert", "petra|abu simbel|sphinx|great sphinx|giza"],
  ["mountain", "machu picchu"],
  ["monument", "stonehenge"],
  ["tower", "eiffel tower|tour eiffel|tokyo tower"],
  ["clock", "big ben|elizabeth tower"],
  ["spire", "burj khalifa|empire state building|empire state|the shard|shanghai tower|lotte world tower|one world trade center"],
  ["minar", "qutub minar|qutb minar|qutab minar"],
  // Towers of a shape no drawing has: the skyline they stand in is true
  ["city", "cn tower|space needle|skytree|tokyo skytree|petronas|petronas towers|taipei 101|sky tower|oriental pearl tower|berlin tv tower|fernsehturm"],
  // Leaning is what it is known for: a straight one would be a mistake
  ["own-stop", "leaning tower|leaning tower of pisa|tower of pisa"],
  ["statue", "statue of liberty|christ the redeemer|cristo redentor|statue of unity|adiyogi|big buddha|great buddha|giant buddha|thiruvalluvar statue"],
  ["stadium", "camp nou|old trafford|wembley|anfield|bernabeu|santiago bernabeu|san siro|allianz arena|maracana|eden gardens|wankhede|chepauk|chinnaswamy|lord s|narendra modi stadium|melbourne cricket ground|the mcg|yankee stadium|fenway park|madison square garden|wimbledon"],
  ["sea", "agni theertham|agnitheertham|agni teertham"],
  ["bridge", "bandra worli sea link|ponte vecchio|ram jhula|lakshman jhula|laxman jhula|rialto"],
  ["monument", "india gate|gateway of india|charminar|arc de triomphe|brandenburg gate|trevi|jallianwala bagh|lotus temple|victoria memorial|jantar mantar"],
  ["church", "notre dame|sagrada familia|st peter s basilica|st paul s|sistine chapel|westminster abbey|sacre coeur|duomo|bom jesus|santa maria novella"],
  ["museum", "louvre|pantheon|uffizi|prado|hermitage|smithsonian|moma|rijksmuseum|versailles|buckingham palace|alhambra|topkapi|madame tussauds|salar jung"],
  ["palace", "hawa mahal|city palace|umaid bhawan|amber palace|jag mandir"],
  ["fort", "amer|amber fort|red fort|lal qila|mehrangarh|golconda|tower of london|edinburgh castle|neuschwanstein"],
  ["beach", "marine drive|worli sea face|promenade beach|dhanushkodi"],
  ["city", "times square|shibuya|shibuya crossing|marina bay sands|shinjuku|akihabara"],
  ["park", "lodhi garden|hyde park|central park|cubbon park|lalbagh|gardens by the bay|jardin du luxembourg|park guell|villa borghese|disneyland|disney world|universal studios"],
  ["night", "khaosan road|khao san road|bourbon street"],
  ["waterfall", "niagara|iguazu|jog falls|dudhsagar|athirappilly|athirapally|jogini"],
  ["mountain", "mount rushmore|table mountain|arthur s seat|sugarloaf|mount fuji|mt fuji|vesuvius|adams peak|adam s peak"],
  ["street", "la rambla|las ramblas|champs elysees|grafton street|piazza navona|trastevere|montmartre"],
];
let sights: Map<string, Sort> | null = null;
function sight(text: string): Sort | null {
  sights ??= new Map(SIGHTS.flatMap(([kind, names]) => names.split("|").map((n) => [n, kind] as const)));
  const w = plain(text).split(" ");
  for (let i = 0; i < w.length; i++)
    for (let n = Math.min(5, w.length - i); n > 0; n--) {
      const hit = sights.get(w.slice(i, i + n).join(" "));
      if (hit) return hit;
    }
  return null;
}

/** Said outright, whatever else is in the name */
const PLAIN: [RegExp, Sort][] = [
  [/\b(?:check ?in|check ?out|night stay|overnight stay|night halt)\b/, "hotel"],
  [/\b(?:chaat|chat bhandar|pani puri|panipuri|golgappa|gol gappe|bhel puri|bhel|kachori|samosa|samosas|vada pav|pav bhaji|dabeli|jalebi)\b/, "chaat"],
  [/\b(?:thali|biryani|dhaba|bhojanalaya|dosa|dosas|idli|idlis|sadya|prasadam|langar)\b/, "thali"],
  [/\b(?:base camp|camp site|campsite|camping|bonfire)\b/, "trek"],
  [/\bbamboo\b/, "bamboo"],
  [/^(?:sleep|overnight)\b/, "hotel"],
  [/\b(?:sea|ocean) (?:bath|dip|snan)\b/, "sea"],
  [/^(?:long |scenic )?drive (?:to|home|back|from|up|down)\b|^(?:long|scenic|coastal|night|morning|evening) drive$/, "road"],
];

/**
 * What a word makes of a stop. In a name the last such word says what the thing is ("Lake View Hotel" is a hotel,
 * "Church Street" a street, "Train Museum" a museum), and the longest of those that end together ("night market").
 */
const NOUNS: [string, Sort][] = [
  ["hotel|hotels|resort|lodge|homestay|home stay|hostel|inn|guest house|guesthouse|villa|airbnb|cottage|cottages|apartment|motel|marriott|hyatt|hilton|sheraton|novotel|ibis|radisson|zostel|oyo|ryokan|pension|posada|parador|pousada|albergue|albergo|gasthof|ferienwohnung|hospedaje|khach san", "hotel"],
  ["tent|tents|camp|trek|treks|trekking|hike|hiking|trail|climb|summit", "trek"],
  ["breakfast|lunch|dinner|brunch|supper|meal|restaurant|food|snacks|snack|diner|bistro|trattoria|pizzeria|pizza|sushi|ramen|barbecue|bbq|grill|kitchen|canteen|buffet|eatery|ristorante|osteria|tapas|noodles|steakhouse|beach shack|shack|bhandar|food court|desayuno|almuerzo|cena|comida|restaurante|dejeuner|petit dejeuner|brasserie|fruhstuck|mittagessen|abendessen|pranzo|colazione|almoco|jantar|cafe da manha|taverna|nha hang", "meal"],
  ["coffee|cafe|tea|chai|bakery|ice cream|gelato|patisserie|tea stall|tea room|tea house|dessert|desserts|waffles|croissant|croissants|kaffee|cafeteria|gelateria|heladeria|eisdiele|boulangerie|panaderia|konditorei", "cafe"],
  ["lassi|juice|bar|pub|brewery|winery|wine|wines|cocktails|beer|taproom|toddy|distillery|vineyard|vineyards|wine tasting|thandai", "drink"],
  ["night club|nightclub|club|nightlife|night life|disco|party|casino|karaoke|night market|night bazaar|night out|concert|circus|cinema|movie|movies|movie night|bar crawl|pub crawl", "night"],
  ["flight|flights|fly|airport|airlines|plane|indigo|air india|spicejet|akasa air|vistara|vuelo|aeropuerto|aeroport|aeroporto|flughafen|flug|volo|voo|san bay", "flight"],
  ["train|trains|railway station|train station|railway|metro|metro station|tram|vande bharat|rajdhani|shatabdi|eurostar|shinkansen|junction|central station|gare|bahnhof|hauptbahnhof|stazione|estacion|estacao|tren|treno|trem|zug|subway|underground", "train"],
  ["bus|coach|bus stand|bus station|bus stop|shuttle|minibus|autobus|autocar|onibus", "bus"],
  ["car|car pool|cab|taxi|uber|ola|petrol|petrol pump|diesel|fuel|gas station|charging|jeep|scooter|bike|auto|rickshaw|tuk tuk|car rental|bike rental|pickup|pick up from|pick up at|airport pick up|hotel pick up|airport drop|airport transfer|transfer|self drive", "car"],
  ["ferry|cruise|ship|yacht|catamaran|sailing|jetty|pier|harbour|harbor|speedboat|speed boat|boat to|ferry terminal|traghetto|fahre|bateau|crucero|kreuzfahrt|transbordador", "ship"],
  // Errands, and places on the way: no picture says "pharmacy", and the temple or the beach it is near is a wrong one
  ["parking|car park|parking lot|checkpost|check post|checkpoint|toll|toll plaza|toll gate|toll booth|atm|pharmacy|chemist|medical store|hospital|clinic|police station|post office|laundry|embassy|consulate|visa office|pool|pools|swimming pool|swimming pools", "own-stop"],
  ["ghat road|ghat roads|highway|expressway|motorway|autobahn|scenic route|road trip", "road"],
  ["boat|boats|boat ride|boating|kayak|kayaking|canoe|shikara|rowing|rafting|river|riverfront|riverside|sangam", "boat"],
  ["houseboat|house boat|lake|lakes|lagoon|pond|dam|reservoir|backwater|backwaters|kund|sarovar|talab|loch|fjord|lago|lac|laguna", "lake"],
  ["waterfall|waterfalls|falls|cascade|cascades|cascada|cascata|cachoeira|wasserfall|chutes", "waterfall"],
  ["ghat|ghats|snan|holy dip|holy bath", "ghat"],
  ["aarti|arti|deepotsav", "show"],
  ["festival|jatara|mela|carnival|utsav|jatra", "festival"],
  ["stadium|arena|cricket ground|football ground|ballpark|velodrome|estadio|stadion|stadio|stade", "stadium"],
  ["show|theatre|theater|teatro|theater|opera|opera house|dance|performance|puppet show|kathakali|musical|sound and light|light show|laser show", "stage"],
  ["market|markets|bazaar|bazar|shop|shops|shopping|mall|souvenir|souvenirs|souk|store|boutique|haat|outlet|outlets|supermarket|mart|emporium|mercado|mercato|marche|flea market|spice market|flower market|weekend market|markt|mercat|feira|souq", "bazaar"],
  ["weaver|weavers|silk|silks|saree|sarees|sari|saris|textile|textiles|fabric|handloom|looms|carpets|silk shop|silk store|silk house|silk emporium|silk market|saree shop|sari shop|saree store|carpet shop|carpet store", "market-2"],
  ["street|road|lane|lanes|gali|galli|marg|avenue|boulevard|alley|old city|old town|city walk|heritage walk|walking tour|old city walk|square|plaza|piazza|chowk|quarter|rue|calle|rua|strasse|drive|circle|promenade|ghetto|medina|platz|praca|avenida|paseo|gasse|altstadt|barrio|centro historico|vieille ville", "street"],
  ["bridge|setu|viaduct|ponte|pont|puente|brucke|footbridge", "bridge"],
  ["museum|museums|gallery|galleries|planetarium|aquarium|science centre|science center|exhibition|library|art centre|museo|musee|museu|pinacoteca|bao tang|university|observatory|palazzo|town hall|city hall|parliament|train museum|railway museum", "museum"],
  ["temple|temples|mandir|kovil|devasthanam|jyotirlinga|darshan|gurdwara|gurudwara|math|mutt|ashram|theertham|teertham|theertha", "holy"],
  ["shrine|jinja|jingu|torii", "shrine?"],
  ["stupa|chorten|gompa|vihara|vihar", "stupa"],
  ["monastery|convent|lamasery", "monastery"],
  ["pagoda|wat|zen garden|buddhist temple|shinto|zen temple", "pagoda"],
  ["church|cathedral|basilica|chapel|chapelle|abbey|minster|iglesia|eglise|kirche|catedral|kathedrale|cathedrale|igreja|chiesa|kloster|nha tho", "church"],
  ["mosque|masjid|dargah|jama masjid|imambara|madrasa", "mosque"],
  ["fort|fortress|citadel|qila|killa|castle|castillo|castello|schloss|bastion|fortification", "fort"],
  ["palace|mahal|haveli|havelis|rajwada|palacio|palais|palast", "palace?"],
  ["chateau|manor|mansion", "museum"],
  ["ruins|ruin|archaeological site|archaeological park|excavation|amphitheatre|amphitheater|pyramid|pyramids|stepwell|baoli|rock cut temple|ancient city|ancient theatre|ancient temple|ruinas|rovine|ruines", "ruins"],
  ["monument|monuments|memorial|tomb|mausoleum|arch|gate|gateway|obelisk|cenotaph|cenotaphs|chhatri|chhatris|samadhi|fountain|cemetery|war memorial|triumphal arch|mausoleums", "monument"],
  ["statue|statues|idol|colossus|estatua|statua", "statue"],
  // The iron tower of Paris is no picture of a lighthouse, or of any other tower
  ["tower|towers|torre|turm|watchtower|watch tower|bell tower|torreon", "keep"],
  ["clock tower|clocktower|ghanta ghar", "clock"],
  ["minar|minaret|minarets", "minar"],
  ["lighthouse|light house|faro|phare|leuchtturm|farol", "lighthouse"],
  ["skyscraper|skyscrapers", "spire"],
  ["observation tower|television tower|tv tower", "city"],
  ["skyline|downtown|city centre|city center", "city"],
  ["park|gardens|garden|bagh|zoo|picnic|playground|theme park|water park|amusement park|botanical garden|botanic garden|botanic gardens|jardin|giardino|parque|parc|national museum park|deer park|zoological park|rock garden|orchard|zoological garden|garten|tiergarten|jardim|jardines|parco", "park"],
  ["forest|jungle|woods|safari|night safari|national park|wildlife sanctuary|bird sanctuary|sanctuary|tiger reserve|nature reserve|nature walk|mangroves|wildlife", "forest"],
  ["beach|beaches|seashore|bay|cove|sea face|seaface|marina|coast|seaside|plage|playa|praia|spiaggia|snorkeling|snorkelling|scuba|scuba diving|diving|surfing|coral reef|platja|bai bien", "beach"],
  ["island|islands|isle|isla|isola|insel|ilha", "island?"],
  ["snow|ski|skiing|glacier|snow point|ski resort|cable car|ropeway", "snow"],
  ["gondola|gondolas|gondola ride|gondola rides", "gondola"],
  ["desert|dunes|sand dunes|camel ride|camel safari|desert safari|oasis", "desert"],
  ["cave|caves|cavern|caverns|grotto|catacombs|cueva|cuevas|grotte|gruta|hohle", "cave"],
  ["hill|hills|peak|mount|mountain|mountains|valley|pass|ridge|volcano|crater|meadow|meadows|canyon|gorge|cliffs|highlands|natural arch|geological monument|geological site|unconformity|cliff|rock arch|rock formation|rock formations|montana|montagne|monte|cerro|volcan|vulcano", "mountain"],
  ["viewpoint|view point|mirador|miradouro|belvedere|view|lookout|sunset point|sunrise point|observation deck|skywalk|cliff|tea garden|tea gardens|tea estate|tea plantation|coffee estate|coffee plantation|plantation|spice plantation|point", "view"],
];
/** Only when nothing else in the name says more: what one does there, not what it is */
const LOOSE: [RegExp, Sort][] = [
  [/\b(?:sunrise|sunset|stargazing|photo ?shoot)\b/, "view"],
  [/\b(?:walk|stroll|wander|walking)\b/, "street"],
  [/\b(?:swim|swimming|surf)\b/, "beach"],
  [/\b(?:drive|road trip)\b/, "road"],
  [/\bdrop\b/, "car"],
  [/(?<!\b(?:police|fire|power|space|hill) )\bstation\b/, "train"],
];

let nounRules: { re: RegExp; sort: Sort }[] | null = null;
/** The last word that says what a thing is, the longest of those that end together */
function lastNoun(t: string): Sort | null {
  nounRules ??= NOUNS.map(([words, sort]) => ({ re: new RegExp(`\\b(?:${words.split("|").sort((a, b) => b.length - a.length).join("|")})\\b`, "g"), sort }));
  let best: { end: number; len: number; sort: Sort } | null = null;
  for (const { re, sort } of nounRules)
    for (const m of t.matchAll(re)) {
      const end = m.index + m[0].length;
      if (!best || end > best.end || (end === best.end && m[0].length > best.len)) best = { end, len: m[0].length, sort };
    }
  return best?.sort ?? null;
}

/** What comes before "in", "at", "of": "Lunch at Fort Kochi" is lunch, "Basilica of Bom Jesus" a basilica */
const beforeOf = (t: string): string => t.split(/\s(?:of|at|in|near|on|by|with|from|for|behind|opposite|overlooking|to|and|de|del|della|dello|di|du|des|do|dos|da|von|vom)\s/)[0];
const said = (t: string): Sort | null => lastNoun(beforeOf(t)) ?? lastNoun(t);
/** Where a name goes on to say more: "Sarnath, Dhamek Stupa", "Munich: old town" */
const PARTS = /\s[—–-]\s|[,(:·|;]/;
/** "Nazi concentration camp in Germany": the line about a place says it is one of mourning */
const mourned = (about: string): boolean => isMourning(beforeOf(plain(about)));

/** What people go to do or how they get there, rather than a sight: the name is right about these, whatever stands near them */
const SERVICE = new Set<Sort>(["hotel", "meal", "thali", "chaat", "cafe", "drink", "night", "flight", "train", "bus", "car", "road", "ship", "bazaar", "market-2", "stage", "own-stop"]);
/** Something beside a sight that carries its name: the Sarnath Museum is a museum, and Dhamek the stupa */
const BESIDE = new Set<Sort>(["museum", "park", "lake", "waterfall", "beach", "bridge", "street", "cave", "forest", "mountain", "view", "stadium"]);

/** The same number for the same name, on every phone */
function hash(s: string): number {
  let h = 2166136261;
  for (const c of plain(s)) h = Math.imul(h ^ c.codePointAt(0)!, 16777619);
  // The last letters count as much as the first ones
  h ^= h >>> 15;
  return Math.imul(h, 2246822519) >>> 0;
}

/** Words around a temple's name: two visits to one temple are the same place */
const VISIT = /\b(?:sri|shri|shree|sree|lord|darshan|morning|evening|afternoon|night|early|late|sunrise|sunset|visit|temple|temples|mandir|kovil|devasthanam|devi|swamy|swami|the|at|in|to|and|of|for|reach|queue|slot|optional|again|special|entry|ticket|puja|pooja|abhishekam|main|gate|day|\d+)\b/g;
/** Those with a gate tower or a stone pyramid, for a temple of the south that has no picture of its own. The two by the sea are left out. */
const SOUTHERN: StopKind[] = ["temple-4", "temple-5", "temple-6", "temple-7", "temple-9", "temple-10", "temple-11", "temple-12", "temple-14", "temple-15"];
const NORTHERN: StopKind[] = ["temple", "temple-2", "temple-3"];
/** Not Maharashtra: Kolhapur and Pandharpur lie as far south, and build as the north does */
const gateTowers = (at: LatLng): boolean => inAny(at, SOUTH_INDIA) && !(at.lat > 15.7 && at.lng < 76.3);

/** Which of the Hindu temples: its own picture, else one that goes with its name and stays with it */
function temple(name: string, at: LatLng | null): StopKind {
  const t = ` ${plain(name)} `;
  for (const [kind, names, towns] of TEMPLES) if (`${names}|${towns}`.split("|").some((n) => t.includes(` ${n} `))) return kind;
  const here = at && TEMPLES.find(([, , , spots]) => spots.some(([lat, lng]) => haversineKm({ lat, lng }, at) < SAME_TEMPLE_KM));
  if (here) return here[0];
  const own = plain(name).replace(VISIT, " ").replace(/\s+/g, " ").trim();
  const n = hash(own || (at ? `${at.lat.toFixed(3)},${at.lng.toFixed(3)}` : ""));
  const from = at && gateTowers(at) ? SOUTHERN : NORTHERN;
  return from[n % from.length];
}

/** On the coast: the sun rises and sets over the sea there */
const byTheSea = (at: LatLng): boolean => ["coast", "island"].includes(nearScene(at) ?? landOf(at) ?? "");

/** From the sort of thing it is to the picture that is true where it stands */
function settle(sort: Sort, name: string, about: string, at: LatLng | null): StopKind {
  const text = `${plain(name)} ${plain(about)}`;
  const southAsia = !at || inAny(at, SOUTH_ASIA);
  switch (sort) {
    case "holy": {
      if (/\b(?:sikh|gurdwara|gurudwara)\b/.test(text)) return "temple";
      if (/\bjain\b/.test(text)) return "temple-3";
      if (/\b(?:mayan|maya|aztec|khmer)\b/.test(text)) return "ruins-2";
      if (/\b(?:egyptian|greek|roman|ancient temple|zeus|apollo|athena|poseidon|artemis|hera|hathor|horus|isis)\b/.test(text) || (at && !southAsia && inAny(at, ANCIENT))) return "columns";
      if (at && inAny(at, BALI)) return "island";
      if (/\b(?:zen|shinto)\b/.test(text) || (at && !southAsia && (inAny(at, EAST_ASIA) || inAny(at, JAPAN)))) return "pagoda";
      if (at && /\b(?:buddhist|tibetan|burmese)\b/.test(text)) return "stupa";
      if (/\bgopurams?\b/.test(text)) return "temple-4";
      // Anywhere else a temple may be of any faith: one of India only when its name says so
      if (at && !southAsia && !/\b(?:hindu|mandir|swaminarayan|iskcon|balaji|sri|shri|shree|devi|ganesh|shiva|vishnu|krishna|murugan|darshan|venkateswara)\b/.test(text)) return "own-stop";
      return temple(name, at);
    }
    case "shrine?":
      return at && inAny(at, JAPAN) ? "shrine" : /\b(?:shinto|jinja|jingu|torii)\b/.test(text) ? "shrine" : at && inAny(at, EUROPE) ? "church" : settle("holy", name, about, at);
    case "monastery":
      return /\b(?:buddhist|tibetan|gompa)\b/.test(text) || (at && inAny(at, SOUTH_ASIA)) ? "stupa" : at && (inAny(at, EAST_ASIA) || inAny(at, JAPAN)) ? "pagoda" : "church";
    // Jaipur's pink palace is a wrong picture of Versailles: a great house with columns is closer
    case "palace?":
      if (at && inAny(at, BALI)) return "island";
      return southAsia ? "palace" : at && (inAny(at, EAST_ASIA) || inAny(at, JAPAN)) ? "pagoda" : "museum";
    case "fort":
      if (southAsia || (at && inAny(at, ANCIENT) && !inAny(at, EUROPE))) return "fort";
      return at && (inAny(at, EAST_ASIA) || inAny(at, JAPAN)) ? "pagoda" : "castle";
    case "island?":
      return at && nearScene(at) === "island" ? "island" : "beach";
    // An Indian plate only where people eat from one
    case "meal":
      return at && southAsia && !/\b(?:breakfast|pizza|pizzeria|sushi|ramen|bbq|barbecue|grill|tapas|noodles|steakhouse)\b/.test(text) ? "thali" : "food";
    case "boat":
      return "river";
    // A boat in Venice, and a lift where there are mountains to go up
    case "gondola":
      return ["snow", "hills", "lake"].includes((at ? (nearScene(at) ?? landOf(at)) : named(name)?.scene) ?? "") ? "snow" : "river";
    case "stage":
      return "theatre";
    // The lamps of an evening aarti: elsewhere a festival is a night out
    case "festival":
      return southAsia ? "show" : "night";
    case "view":
      return at && /\b(?:sunrise|sunset)\b/.test(text) && byTheSea(at) ? "sea" : "view";
    // Saris and bangles only where they are sold
    case "bazaar": {
      const where = at ?? named(name)?.at;
      return where && inAny(where, SOUTH_ASIA) ? "market" : "shop";
    }
    // The Buddhist temples of Sarnath and Bodh Gaya stand among stupas
    case "pagoda":
      return at && southAsia ? "stupa" : "pagoda";
    case "stupa":
      return at && inAny(at, JAPAN) ? "pagoda" : "stupa";
    case "ruins":
      if (at && inAny(at, ANCIENT)) return "columns";
      return !at && /\b(?:stepwell|baoli)\b/.test(text) ? "ruins" : ruinsOr(at ?? named(name)?.at);
    case "lake":
      return !at && /\b(?:house ?boat|backwaters?|kund|sarovar|talab)\b/.test(text) ? "lake" : lakeOr(at ?? named(name)?.at);
    default:
      return sort;
  }
}

/** The small picture that goes with a scene, for a stop that is known only by where it is */
const SMALL: Record<Scene, StopKind> = { river: "river", coast: "beach", island: "island", temple: "temple-4", ruins: "ruins", "ruins-2": "ruins-2", columns: "columns", hills: "mountain", palace: "palace", city: "city", oldtown: "street", pagoda: "pagoda", mosque: "mosque", desert: "desert", snow: "snow", lake: "lake", "lake-2": "lake-2", forest: "forest", road: "road", tower: "street", clock: "street", canal: "street", castle: "street" };

/** What a group does near a place of mourning, or what stands there in its memory: the picture is right about these */
const BESIDE_MOURNING = new Set<StopKind>(["hotel", "food", "thali", "chaat", "cafe", "drink", "flight", "train", "bus", "car", "road", "ship", "shop", "market", "market-2", "theatre", "stadium", "museum", "monument", "statue", "church", "bridge", "own-stop"]);

/**
 * A place of mourning has the quiet stone arch of a memorial, whatever word is in its name: "Dachau concentration camp"
 * is no tent, "Robben Island" no beach. Null when the stop is something else: "Hotel near the war cemetery".
 */
function mourningKind(parts: string[], about: string, at: LatLng | null): StopKind | null {
  const all = parts.flatMap((part) => part.split(/ (?:and|then) /));
  const i = all.findIndex(isMourning);
  const says = (t: string) => !places().has(t) && (sight(t) ?? said(t));
  if (i < 0 ? !mourned(about) || sight(parts.join(" ")) : all.slice(0, i).some(says)) return null;
  // Known by the line about it only: what its own name says it is still counts ("Museum of …")
  const it = i >= 0 ? all[i] : said(parts[0] ?? "") ? parts[0] : beforeOf(plain(about));
  const head = it.split(/\s(?:at|in|near|on|by|with|from|for|behind|opposite|overlooking|to)\s/)[0];
  if (i >= 0 && !isMourning(head) && says(head)) return null;
  const sort = said(besideMourning(it) ?? it);
  const kind = sort && settle(sort, it, about, at);
  // A cremation ghat is drawn like Manikarnika, with no parasols
  if (kind === "ghat") return "ghat-3";
  return kind && BESIDE_MOURNING.has(kind) ? kind : "monument";
}

/** The small picture of a town */
const townKind = (scene: Scene, name: string, at: LatLng | null): StopKind => (scene === "temple" ? (at ? temple(name, at) : "temple-4") : SMALL[scene]);

/** What something was filed as, when its name says nothing */
const FILED: Record<string, StopKind> = { "hotels & stays": "hotel", stay: "hotel", "car & road": "car", "car/parking": "car", "fuel & fastag": "car", food: "food" };

/**
 * The small picture of a stop: what its name says it is, else the line about it, else the well-known place it is. A
 * name nobody can place ("Meet Ravi", "Pharmacy") gets the map with a pin rather than a guess: the famous temple it
 * happens to stand near is a wrong picture of it.
 */
export function stopKind(stop: StopInput): StopKind {
  const at = (c?: LatLng | null) => (c ? `${c.lat},${c.lng}` : "");
  const key = [stop.name, stop.about, at(stop.coords), at(stop.around), stop.category].join("|");
  let kind = asked.get(key);
  if (!kind) {
    if (asked.size > 1000) asked.clear();
    asked.set(key, (kind = workOut(stop)));
  }
  return kind;
}
/** A list asks again each time it is drawn */
const asked = new Map<string, StopKind>();

/** "Leave for Asifabad", "To Nashik", "After breakfast, to Kochi": the group sets off */
const SETS_OFF = /^(?:(?:after|post) \w+ (?:to|leave|leaving|depart|drive|start)|leave|leaving|depart|departs|departure|set off|setting off|start (?:for|from|to|driving)|salida|abfahrt|partenza|partida)\b/;
const BY: [RegExp, StopKind][] = [[/\bby (?:flight|plane|air)\b/, "flight"], [/\bby (?:train|rail)\b/, "train"], [/\bby (?:bus|coach)\b/, "bus"], [/\bby (?:ferry|boat|ship)\b/, "ship"], [/\bby (?:cab|taxi)\b/, "car"]];
const RIDE = new Set<Sort>(["flight", "train", "bus", "ship"]);
/** The way somewhere: the road, or what the name says the group goes by. Null for a stop that is not one. */
function onTheWay(all: string): Sort | null {
  const by = () => BY.find(([re]) => re.test(all))?.[1];
  if (SETS_OFF.test(all)) {
    // "Departure flight" is a flight; "Leave for the airport" is the road to it
    const what = lastNoun(all.split(/\s(?:for|to)\s/)[0]);
    return by() ?? (what && RIDE.has(what) ? what : "road");
  }
  const to = /^to (?!do\b|be\b)(.+)$/.exec(all)?.[1];
  if (to) {
    const what = said(to);
    return by() ?? (what && SERVICE.has(what) && !RIDE.has(what) ? what : "road");
  }
  // "Reach Tirumala" is the last of the drive there; "Reach the temple" is the temple
  const reach = /^reach (.+)$/.exec(all)?.[1];
  return reach && (places().has(reach) || !(said(reach) ?? sight(reach))) ? "road" : null;
}

function workOut({ name: given, about = "", coords = null, around = null, category = "" }: StopInput): StopKind {
  const name = inEnglish(given);
  // "Sarnath, Dhamek Stupa": the first part is the stop, the rest says more about it
  const parts = name.replace(/&/g, " and ").split(PARTS).map((part) => plain(part).replace(/\bmeeting point\b|\bgate \d+\b/g, "").trim()).filter(Boolean);
  const all = parts.join(" ");
  const out = (sort: Sort) => settle(sort, name, about, coords ?? around);

  const besides = besideMourning(all) ?? all;
  const outright = PLAIN.find(([re]) => re.test(besides));
  if (outright) return out(outright[1]);
  const way = onTheWay(all);
  if (way) return out(way);
  const quiet = mourningKind(parts, about, coords ?? around);
  if (quiet) return quiet;
  const known = sight(all);
  // Named in full it is the sight itself, whatever its name says: Villa Borghese is a park, not a place to stay
  if (known && sights?.has(parts[0])) return out(known);
  // A town whose name has such a word in it is a town: Fort Kochi, Port Blair, Mount Abu. What comes after says more: "Chandrapur — parking"
  const town = parts.length && !known ? (places().get(parts[0]) ?? null) : null;
  const more = () => {
    for (const part of parts.slice(1)) {
      const sort = places().has(part) ? null : said(part);
      if (sort) return sort;
    }
    return null;
  };
  if (town) {
    const sort = more();
    return sort ? out(sort) : townKind(town.scene, parts[0], town.at);
  }
  const first = parts.length ? said(parts[0]) : null;
  if (first && SERVICE.has(first)) return out(first);
  if (known) {
    const itself = lastNoun(beforeOf(parts[0]));
    return out(itself && BESIDE.has(itself) ? itself : known);
  }
  // "Kinkaku-ji", "Hase-dera": temples of Japan carry it at the end of their names
  if (/\p{L}-(?:ji|dera|in)\b/iu.test(name) && coords && inAny(coords, JAPAN)) return "pagoda";
  const article = about ? said(plain(about.replace(EVERY_TOWN, " "))) : null;
  if (article) return out(article);
  if (first) return out(first);
  const rest = more();
  if (rest) return out(rest);
  const filedAs = /^[a-z_]+:[a-z_]+$/.test(category) ? plain(category.split(":")[1]) : "";
  if (isMourning(filedAs)) return "monument";
  const mapClass = said(filedAs);
  if (mapClass) return out(mapClass);
  const loose = LOOSE.find(([re]) => re.test(all));
  if (loose) return out(loose[1]);
  const filed = FILED[category.toLowerCase()];
  if (filed) return filed;
  const place = named(parts[0] ?? "");
  return place ? townKind(place.scene, parts[0], place.at ?? coords) : "own-stop";
}

// ---------- a sight at the size of a card ----------

/** The scene that is true for a kind of stop anywhere its small picture is */
const BIG: Partial<Record<StopKind, Scene>> = {
  ...Object.fromEntries(KINDS.filter((k) => k.startsWith("temple")).map((k) => [k, "temple" as const])), church: "oldtown", mosque: "mosque", pagoda: "pagoda", shrine: "pagoda", palace: "palace", ruins: "ruins", "ruins-2": "ruins-2", columns: "columns", beach: "coast", sea: "coast", road: "road", island: "island", lake: "lake", "lake-2": "lake-2",
  mountain: "hills", trek: "hills", snow: "snow", desert: "desert", forest: "forest", bamboo: "forest", city: "city",
};

/**
 * The big scene for one sight, for a card or a header that is too wide for the small pictures: the one that goes with
 * what the sight is, else the scene of the place it is in.
 */
export function sightScene(stop: StopInput, place?: Scene): Scene {
  const kind = stopKind(stop);
  const at = stop.coords ?? stop.around ?? null;
  // A ghat and a fort have a scene only where the drawing was made
  const south = !at || inAny(at, SOUTH_ASIA);
  const fits = kind.startsWith("ghat") || kind === "river" ? (south ? "river" : undefined) : kind === "fort" || kind === "castle" ? (south ? "palace" : at && inAny(at, EUROPE) ? "castle" : undefined) : BIG[kind];
  return fits ?? place ?? placeScene({ name: "", coords: at });
}
