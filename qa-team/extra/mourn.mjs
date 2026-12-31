// Places of mourning, camps that are for sleeping, and others whose names have the same words: the small pictures on the plan, and New trip's big one
const S = '[aria-label="Search for a place"]', DB = "orbit.v1.db";
const LISTS = [
  ["Dachau concentration camp", "Auschwitz-Birkenau", "Hiroshima Peace Memorial", "Jallianwala Bagh", "Cellular Jail", "Choeung Ek killing fields", "Robben Island", "Omaha Beach", "Kargil War Memorial", "Anne Frank House"],
  ["Sam desert camp", "Everest Base Camp", "Camp Nou", "Camping in Rishikesh", "Night at a tented camp", "Manikarnika Ghat", "Kohima War Cemetery", "Jail Road market", "Prison Island beach", "Hotel near Dachau memorial"],
  ["Bhopal gas tragedy memorial", "Ground Zero", "9/11 Memorial", "Chernobyl", "Elmina Castle", "House of Terror", "Kanchanaburi War Cemetery", "Gettysburg Battlefield", "Pearl Harbor", "Tuol Sleng Genocide Museum"],
];
const seed = (l) => (s) => { const d = s[DB].trips.desert.days[1]; d.title = "Pictures"; d.stops = l.map((place, i) => ({ id: "w" + i, time: `${String(8 + i).padStart(2, "0")}:00`, place, note: "" })); };
const pics = (h) => h.eval(() => [...document.querySelectorAll("img, svg image")].map((e) => { const r = e.getBoundingClientRect(); return [e.getAttribute("src") || e.getAttribute("href"), Math.round(r.left), Math.round(r.top), Math.round(r.width)]; }));
export const EXTRA = [
  ...LISTS.map((l, i) => ({ id: `mourn-plan-${i + 1}`, world: "desert", hash: "#trip-desert", h: 992, seed: seed(l), go: async (h) => { await h.eval((x) => { [...document.querySelectorAll("button")].find((b) => b.textContent.includes(x))?.scrollIntoView({ block: "start" }); }, l[0]); await h.scroll(-140); await h.wait(700); await h.shot("1"); h.data("1", await h.items()); h.data("pics1", await pics(h)); await h.scroll(560); await h.wait(500); await h.shot("2"); h.data("2", await h.items()); h.data("pics2", await pics(h)); } })),
  ...["Dachau", "Robben Island", "Port Blair", "Hiroshima"].map((n) => ({ id: "mourn-new-" + n.toLowerCase().replace(" ", ""), world: "fresh", hash: "#orbits", go: async (h) => { await h.type("input", n); await h.tap("Start this trip"); await h.wait(3500); await h.shot("1"); await h.tap("Next: dates"); await h.wait(1500); await h.shot("2"); h.data("2", await h.items()); await h.tap("^Yes", 0, true).catch(() => {}); await h.wait(1500); await h.tap("Next: sights").catch(() => {}); await h.wait(7000); await h.shot("3"); h.data("3", await h.items()); } })),
];
