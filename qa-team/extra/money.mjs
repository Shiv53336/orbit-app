// Money on an agency trip, the same made-up books opened by the first version and by the fixed one
const DB = "orbit.v1.db", V = (s) => s[DB].items.varan;
let k = 0;
const cost = (title, amt, by, among, x = {}) => (s) => { const id = `z${++k}`; V(s).expenses[id] = { id, tripId: "varan", title, amountPaise: amt, currency: "INR", category: "Food", paidBy: by, splitAmong: among, splitMode: "equal", day: 1, createdAt: 1798500000000 + k * 1000, createdBy: "ume", ...x }; };
const pay = (from, to, amt) => (s) => { const id = `q${++k}`; V(s).payments[id] = { id, tripId: "varan", from, to, amountPaise: amt, currency: "INR", createdAt: 1798510000000 + k, createdBy: "ume" }; };
const all = (...f) => (s) => f.forEach((x) => x(s));
const tea = cost("Tea", 90000, "m1", ["m1", "m2", "m3"]);
// Every payment the version before this change asked for, recorded: the trip was all square there
const settledBefore = (s) => { for (let i = 2; i <= 38; i++) pay(`m${i}`, "m0", (i < 9 ? 21952 : 21951) + (i < 4 ? 30000 : 0))(s); pay("m39", "m0", 5854)(s); pay("m39", "m1", 16097)(s); pay("m40", "m1", 21951)(s); };
const ended = (s) => { s[DB].trips.varan.startDate = "2026-12-20"; };
const at = "#trip-varan-expenses", base = { world: "client", hash: at };
const three = async (h) => {
  await h.wait(900); await h.shot("ticket"); h.data("ticket", await h.items());
  await h.tap("Balances"); await h.wait(700); await h.shot("balances"); h.data("balances", await h.items()); await h.scroll(420); await h.wait(300); await h.shot("balances2"); h.data("balances2", await h.items());
};
const bill = async (h) => { await h.tap("Settle up|See receipt", 0, true); await h.wait(3200); await h.shot("bill"); h.data("bill", await h.items()); await h.scroll(500); await h.shot("bill2"); };
// 24 small bills among travellers: more than 20 lines, one that I pay and two that I get
const many = (s) => { tea(s); cost("Cab", 40000, "m4", ["m1", "m4"])(s); for (let i = 5; i < 29; i++) cost(`Snack ${i}`, 20000 + i * 100, `m${i}`, [`m${i}`, `m${i + 1}`])(s); };
const BOOKS = {"several":{"costs":[{"title":"Tea","amt":90000,"by":"m1","among":["m1","m2","m3"]},{"title":"Lunch","amt":60000,"by":"m2","among":["m1","m2","m5"]},{"title":"Cab","amt":50000,"by":"m3","among":["m1","m2","m3","m4"]}],"old":[["m5","m0",41952],["m4","m0",34452],["m2","m0",24452],["m6","m0",21952],["m7","m0",21952],["m8","m0",21952],["m9","m0",21951],["m10","m0",21951],["m11","m0",21951],["m12","m0",21951],["m13","m0",21951],["m14","m0",21951],["m15","m0",21951],["m16","m0",21951],["m17","m0",21951],["m18","m0",21951],["m19","m0",21951],["m20","m0",21951],["m21","m0",21951],["m22","m0",21951],["m23","m0",21951],["m24","m0",21951],["m25","m0",21951],["m26","m0",21951],["m27","m0",21951],["m28","m0",21951],["m29","m0",21951],["m30","m0",21951],["m31","m0",21951],["m32","m0",21951],["m33","m0",21951],["m34","m0",21951],["m35","m0",21951],["m36","m0",21951],["m37","m0",21951],["m38","m0",21951],["m39","m0",21951],["m40","m0",21951],["m3","m0",8904],["m3","m1",5548]]},"real":{"costs":[{"title":"Tea","amt":90000,"by":"m1","among":["m1","m2","m3"]},{"title":"Tea 1","amt":205000,"by":"m8","among":["m8","m9","m10","m11","m12","m13","m14","m15","m16"]},{"title":"Lunch 2","amt":20000,"by":"m18","among":["m12","m13","m14","m15","m16","m17","m18","m19","m20"]},{"title":"Dinner 3","amt":155000,"by":"m37","among":["m37","m38","m39","m40"]},{"title":"Auto 4","amt":50000,"by":"m29","among":["m25","m26","m27","m28","m29"]},{"title":"Cab 5","amt":35000,"by":"m1","among":["m1","m2","m3","m4"]},{"title":"Snacks 6","amt":180000,"by":"m34","among":["m30","m31","m32","m33","m34"]},{"title":"Tickets 7","amt":15000,"by":"m35","among":["m35","m36"]},{"title":"Boat 8","amt":85000,"by":"m5","among":["m5","m6","m7"]},{"title":"Flowers 9","amt":180000,"by":"m32","among":["m30","m31","m32","m33","m34"]},{"title":"Lassi 10","amt":120000,"by":"m9","among":["m8","m9","m10","m11"]},{"title":"Tea 11","amt":130000,"by":"m9","among":["m8","m9","m10","m11"]},{"title":"Lunch 12","amt":85000,"by":"m32","among":["m30","m31","m32","m33","m34"]},{"title":"Dinner 13","amt":125000,"by":"m12","among":["m8","m9","m10","m11","m12","m13","m14","m15","m16"]},{"title":"Auto 14","amt":100000,"by":"m17","among":["m17","m18","m19","m20"]},{"title":"Cab 15","amt":30000,"by":"m35","among":["m30","m31","m32","m33","m34","m35","m36"]},{"title":"Snacks 16","amt":195000,"by":"m26","among":["m25","m26","m27","m28","m29"]},{"title":"Tickets 17","amt":135000,"by":"m19","among":["m17","m18","m19","m20"]},{"title":"Boat 18","amt":130000,"by":"m8","among":["m8","m9","m10","m11","m12","m13","m14","m15","m16"]},{"title":"Flowers 19","amt":160000,"by":"m9","among":["m8","m9","m10","m11"]},{"title":"Lassi 20","amt":60000,"by":"m13","among":["m12","m13","m14","m15","m16"]},{"title":"Tea 21","amt":125000,"by":"m35","among":["m35","m36"]},{"title":"Lunch 22","amt":95000,"by":"m35","among":["m35","m36"]},{"title":"Dinner 23","amt":50000,"by":"m35","among":["m35","m36"]},{"title":"Auto 24","amt":10000,"by":"m32","among":["m30","m31","m32","m33","m34"]}],"old":[["m10","m0",175563],["m11","m0",175563],["m36","m0",168736],["m30","m0",117237],["m31","m0",117237],["m33","m0",117237],["m14","m0",6475],["m14","m9",80809],["m15","m9",87283],["m16","m9",66345],["m16","m8",20937],["m20","m8",82923],["m25","m8",55576],["m25","m32",15375],["m27","m32",70951],["m28","m32",70951],["m18","m32",486],["m18","m35",62437],["m2","m35",60702],["m3","m35",23125],["m3","m26",37577],["m38","m26",60701],["m39","m26",25771],["m39","m37",34930],["m40","m37",59369],["m40","m1",1332],["m6","m1",50285],["m7","m1",12681],["m7","m34",37604],["m4","m34",25159],["m4","m19",5543],["m13","m19",27285],["m21","m19",19249],["m21","m12",2702],["m22","m12",21951],["m23","m12",13062],["m23","m5",8889],["m24","m5",21951],["m29","m5",3874],["m29","m17",17077]]}};
const books = (n) => all(...BOOKS[n].costs.map((c) => cost(c.title, c.amt, c.by, c.among)));
/** What the first version told people to pay, recorded: every one of them, or the first `share` of them */
const paid = (n, share = 1) => all(...BOOKS[n].old.slice(0, Math.ceil(BOOKS[n].old.length * share)).map(([f, t, a]) => pay(f, t, a)));
const home = { world: "client", hash: "#orbits", go: async (h) => { await h.wait(900); await h.shot("top"); h.data("home", await h.items()); await h.scroll(420); await h.wait(500); await h.shot("card"); h.data("card", await h.items()); } };
const open = async (h) => { await three(h); const all = await h.eval(() => { const b = window.__qa.all().filter((e) => /^Show (all )?\d+/.test(window.__qa.label(e))); b.forEach((e) => e.click()); return b.length; }); await h.wait(600); h.data("text", await h.eval(() => document.body.innerText)); await h.scroll(700); await h.wait(300); await h.shot("balances3"); };
export const EXTRA = [
  { id: "money-none", ...base, seed: tea, go: open },
  { id: "money-part", ...base, seed: all(tea, pay("m39", "m1", 16097)), go: open },
  { id: "money-allpaid", ...base, seed: all(tea, settledBefore), go: open },
  { id: "money-allpaid-bill", ...base, seed: all(tea, settledBefore), go: bill },
  { id: "money-allpaid-home", ...home, seed: all(tea, settledBefore, ended) },
  { id: "money-none-home", ...home, seed: all(tea, ended) },
  { id: "money-several", ...base, seed: books("several"), go: open },
  { id: "money-several-allpaid", ...base, seed: all(books("several"), paid("several")), go: open },
  { id: "money-several-half", ...base, seed: all(books("several"), paid("several", 0.5)), go: open },
  // Kiran sends 300 to the agency instead of 219.51
  { id: "money-over", ...base, seed: all(tea, pay("m6", "m0", 30000)), go: open },
  // All paid, and then one pays 100 too much
  { id: "money-allpaid-over", ...base, seed: all(tea, settledBefore, pay("m6", "m0", 10000)), go: open },
  { id: "money-real", ...base, seed: books("real"), go: open },
  { id: "money-real-half", ...base, seed: all(books("real"), paid("real", 0.5)), go: open },
  { id: "money-real-allpaid", ...base, seed: all(books("real"), paid("real")), go: open },
  { id: "money-none-dark", ...base, dark: true, seed: tea, go: three },
  { id: "money-none-320", ...base, w: 320, h: 600, z: 2, seed: tea, go: three },
  { id: "money-allpaid-320", ...base, w: 320, h: 600, z: 2, seed: all(tea, settledBefore), go: three },
  { id: "money-friends", world: "desert", hash: "#trip-desert-expenses", go: open },
];
