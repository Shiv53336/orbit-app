// Money on an agency trip: whoever shared a cost owes whoever paid it. Made-up people only.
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
const bill = async (h) => { await h.tap("Settle up"); await h.wait(3200); await h.shot("bill"); h.data("bill", await h.items()); await h.scroll(500); await h.shot("bill2"); };
// 24 small bills among travellers: more than 20 lines, one that I pay and two that I get
const many = (s) => { tea(s); cost("Cab", 40000, "m4", ["m1", "m4"])(s); for (let i = 5; i < 29; i++) cost(`Snack ${i}`, 20000 + i * 100, `m${i}`, [`m${i}`, `m${i + 1}`])(s); };
export const EXTRA = [
  { id: "money-tea", ...base, seed: tea, go: three },
  { id: "money-tea-bill", ...base, seed: tea, go: bill },
  { id: "money-tea-dark", ...base, seed: tea, dark: true, go: three },
  { id: "money-earlier", ...base, seed: all(tea, pay("m39", "m1", 16097)), go: three },
  { id: "money-settled-before", ...base, seed: all(tea, settledBefore), go: three },
  { id: "money-settled-home", world: "client", hash: "#orbits", seed: all(tea, settledBefore, ended), go: async (h) => { await h.wait(900); await h.shot(); h.data("home", await h.items()); } },
  { id: "money-many", ...base, seed: many, go: async (h) => {
    await three(h); await h.tap("^Show all \\d+ payments", 0, true); await h.wait(700); await h.shot("open"); h.data("open", await h.items()); } },
  { id: "money-big", ...base, w: 320, h: 600, z: 2, seed: tea, go: three },
  { id: "money-big-earlier", ...base, w: 320, h: 600, z: 2, seed: all(tea, pay("m39", "m1", 16097)), go: async (h) => { await h.wait(900); await h.shot("ticket"); h.data("ticket", await h.items()); await h.scroll(300); await h.shot("ticket2"); h.data("ticket2", await h.items()); } },
  { id: "money-home", world: "client", hash: "#orbits", seed: all(tea, ended), go: async (h) => { await h.wait(900); await h.shot(); h.data("home", await h.items()); } },
  { id: "money-friends", world: "desert", hash: "#trip-desert-expenses", go: three },
];
