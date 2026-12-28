export default [
 { id: "lead-1", hash: "#trip-tirth-todo", steps: async (p, h) => { await h.tap("Mark booked"); }, mark: ["css:[aria-label='Back']", "Tirth Yatra"] },
 { id: "lead-2", hash: "#trip-tirth", steps: async (p, h) => { await h.see("Sleep early"); return h.pics(); }, mark: ["Sleep early"] },
 { id: "lead-map", hash: "#trip-tirth", steps: async (p, h) => { await h.tap("Map"); await h.wait(7000); }, mark: [[100, 300, 50, 50]] },
];
