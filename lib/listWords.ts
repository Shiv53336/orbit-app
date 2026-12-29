/**
 * What stands in a pasted list of travellers beside the names: the words of a heading row ("Name, Phone, Email"), and
 * details of a person that are not another person ("Female", "Veg", "34 yrs", a city). Pure, compared without accents.
 */
import { fold } from "./names";

export type Column = "name" | "first" | "last" | "phone" | "email" | "other";

const set = (words: string) => new Set(words.split("|"));
/** Heading words by what is under them: English, Spanish, Portuguese, French, German, Italian, Indonesian and Hindi */
const HEADS: [Column, Set<string>][] = [
  ["name", set("name|names|full name|fullname|traveller|travellers|traveler|travelers|traveller name|traveler name|passenger|passengers|passenger name|guest|guests|guest name|client|client name|participant|participants|nombre completo|nombre y apellidos|nome completo|nom complet|vollstandiger name|nama|nama lengkap|नाम|पूरा नाम|यात्री")],
  ["first", set("first name|firstname|given name|given names|forename|nombre|nombres|nome|prenom|vorname|nama depan")],
  ["last", set("last name|lastname|surname|family name|apellido|apellidos|sobrenome|cognome|nom|nom de famille|nachname|familienname|nama belakang|उपनाम")],
  ["phone", set("phone|phones|phone no|phone number|mobile|mobiles|mobile no|mobile number|cell|cell phone|contact|contact no|contact number|number|tel|telephone|whatsapp|whatsapp no|whatsapp number|telefono|telefone|telefon|movil|celular|handy|handynummer|telephone portable|portable|no hp|nomor hp|फोन|मोबाइल|मोबाइल नंबर|फ़ोन")],
  ["email", set("email|e-mail|email id|email address|e-mail address|mail|mail id|correo|correo electronico|courriel|ईमेल")],
  ["other", set("#|no|nos|sr|sr no|s no|sl no|sno|srno|serial|serial no|n|nr|id|age|ages|gender|sex|dob|date of birth|birthday|city|town|place|address|country|state|nationality|food|meal|meals|diet|food preference|veg/non veg|room|room no|room type|sharing|seat|seat no|bus|group|remark|remarks|note|notes|comments|status|paid|amount|balance|passport|passport no|aadhaar|aadhar|id proof|blood group|emergency|emergency contact|edad|sexo|genero|ciudad|comida|idade|cidade|alter|geschlecht|stadt|ort|ville|उम्र|शहर|लिंग")],
];

const plain = (cell: string) =>
  fold(cell)
    .replace(/["“”*:?()]/g, " ")
    .replace(/\.(?=\s|$|\p{L})/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

function columnOf(cell: string): Column | null {
  const word = plain(cell);
  return HEADS.find(([, words]) => words.has(word))?.[0] ?? null;
}

/** What is under each heading when this line is the heading row of a sheet, else null. An empty heading is "other". */
export function headingRow(cells: string[]): Column[] | null {
  const said = cells.filter((c) => c.trim());
  const cols = cells.map((c) => (c.trim() ? columnOf(c) : "other"));
  if (!said.length || cols.some((c) => !c)) return null;
  const names = cols.some((c) => c === "name" || c === "first" || c === "last");
  // One word alone is a heading only when nobody is called that
  return names && (said.length > 1 || cols.includes("name")) ? (cols as Column[]) : null;
}

const DETAILS = set(
  [
    "m|f|male|female|man|woman|boy|girl|other|others|transgender|non-binary|gents|ladies|gent|lady|hombre|mujer|masculino|femenino|feminino|homme|femme|mannlich|weiblich|पुरुष|महिला|स्त्री",
    "veg|vegetarian|vegeterian|non veg|non-veg|nonveg|non vegetarian|non-vegetarian|pure veg|vegan|eggetarian|jain|jain food|jain meal|halal|kosher|pescatarian|gluten free|gluten-free|no egg|no onion|no onion no garlic|vegetariano|vegetariana|vegano|vegana|vegetarisch|शाकाहारी|मांसाहारी|जैन",
    "adult|adults|child|children|infant|senior|senior citizen|kid|student|yes|no|na|n/a|nil|none|paid|unpaid|pending|confirmed|joined|single|double|twin|triple|quad|double sharing|twin sharing|triple sharing|single room|double room|a+|a-|b+|b-|o+|o-|ab+|ab-",
    "india|usa|uk|uae|indian|british|american|spain|france|germany|italy|portugal|nepal|singapore|malaysia|australia|canada",
  ].join("|"),
);
/** Large cities people write beside a name. Those that are also given names (Paris, Florence, Sydney) are left out. */
const CITIES = set(
  "pune|mumbai|navi mumbai|delhi|new delhi|noida|gurgaon|gurugram|ghaziabad|faridabad|nagpur|nashik|nasik|thane|kolhapur|satara|sangli|solapur|aurangabad|nanded|hyderabad|secunderabad|bengaluru|bangalore|mysuru|mysore|chennai|madurai|coimbatore|kolkata|howrah|ahmedabad|surat|vadodara|baroda|rajkot|jaipur|jodhpur|udaipur|lucknow|kanpur|varanasi|prayagraj|allahabad|patna|ranchi|bhopal|indore|gwalior|raipur|bhubaneswar|visakhapatnam|vijayawada|kochi|thiruvananthapuram|trivandrum|goa|panaji|guwahati|amritsar|ludhiana|chandigarh|dehradun|jammu|srinagar|kathmandu|pokhara|dhaka|colombo|karachi|lahore|dubai|abu dhabi|sharjah|doha|muscat|riyadh|jeddah|kuwait|london|manchester|birmingham|leeds|glasgow|edinburgh|dublin|new york|los angeles|san francisco|chicago|houston|dallas|boston|seattle|toronto|vancouver|montreal|mexico city|ciudad de mexico|guadalajara|monterrey|bogota|medellin|lima|quito|buenos aires|sao paulo|rio de janeiro|brasilia|lisbon|lisboa|porto|madrid|barcelona|sevilla|seville|berlin|munich|munchen|hamburg|frankfurt|koln|cologne|vienna|wien|zurich|geneva|amsterdam|rotterdam|brussels|rome|roma|milan|milano|stockholm|oslo|copenhagen|helsinki|warsaw|warszawa|krakow|prague|budapest|athens|istanbul|ankara|moscow|cairo|nairobi|lagos|accra|johannesburg|cape town|bangkok|phuket|chiang mai|hanoi|ho chi minh city|saigon|jakarta|bandung|surabaya|denpasar|kuala lumpur|penang|johor bahru|manila|cebu|hong kong|taipei|seoul|busan|tokyo|osaka|kyoto|beijing|shanghai|melbourne|brisbane|perth|auckland|wellington",
);
/** "34 yrs", "34F", "F/34", "Age 34", "₹5,000 paid" has no name in it either */
const AGE = /^(?:age\s*)?\d{1,3}\s*(?:y|yr|yrs|year|years|years old|yo|m|f|male|female|ans|anos|jahre)?$|^(?:m|f|male|female)\s*[/-]?\s*\d{1,3}$/;

/** A detail of the person beside it, never a person of its own */
export function isDetail(cell: string): boolean {
  const word = plain(cell);
  return DETAILS.has(word) || DETAILS.has(fold(cell).trim()) || CITIES.has(word) || AGE.test(word);
}

/** Given names in Spanish and Portuguese, where "Martinez Garcia, Ana Maria" is one person with two surnames */
const IBERIAN = set("maria|jose|juan|ana|luis|carlos|miguel|angel|antonio|francisco|javier|manuel|pedro|pablo|jorge|alejandro|alejandra|fernando|fernanda|daniela|sofia|isabel|carmen|rosa|lucia|elena|teresa|guadalupe|andres|diego|ricardo|eduardo|roberto|enrique|rafael|sergio|gabriela|patricia|claudia|beatriz|paula|mariana|camila|valentina|catalina|joao|paulo|thiago|bruno|rodrigo|gustavo|leticia|juliana|adriana|luisa|marta|pilar|dolores|concepcion|mercedes|raquel|silvia|cristina|laura|jesus|joaquin|ignacio|santiago|sebastian|mateo|martin|felipe|esteban|hector|raul|ramon|alberto|alfonso|arturo|gerardo|marcos|victor|hugo|ivan|oscar|ruben|monica|veronica|natalia|carolina|marcela|liliana|gloria|martha|margarita|leonor|ines|rocio|yolanda");
export const isIberianFirstName = (word: string): boolean => IBERIAN.has(fold(word));

/** "van Dijk", "De Souza", "bin Ahmad": a part that starts so is a family name */
const PARTICLES = set("van|von|de|del|della|di|da|dos|das|do|la|le|el|al|ter|ten|den|mac|mc|st|san|santa|bin|ben|ibn");
export const startsAsSurname = (words: string[]): boolean => words.length > 1 && PARTICLES.has(fold(words[0]).replace(/[.'’]/g, ""));
