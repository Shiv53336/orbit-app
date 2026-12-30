import { beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ users: {} as Record<string, string[]>, answers: {} as Record<string, string>, asked: [] as { tokens: string[]; android: unknown }[], removed: [] as string[] }));
vi.mock("./db", () => ({
  db: () => ({
    collection: () => ({ doc: (id: string) => ({ id, update: async (d: { pushTokens: { gone: string } }) => void h.removed.push(`${id}:${d.pushTokens.gone}`) }) }),
    getAll: async (...refs: { id: string }[]) => refs.map((r) => ({ id: r.id, data: () => (h.users[r.id] ? { pushTokens: h.users[r.id] } : undefined) })),
  }),
}));
vi.mock("firebase-admin/firestore", () => ({ FieldValue: { arrayRemove: (v: string) => ({ gone: v }) } }));
vi.mock("firebase-admin/messaging", () => ({
  getMessaging: () => ({
    sendEachForMulticast: async (m: { tokens: string[]; android: unknown }) => {
      h.asked.push(m);
      const responses = m.tokens.map((t) => (h.answers[t] ? { success: false, error: { code: h.answers[t] } } : { success: true }));
      return { responses, successCount: responses.filter((r) => r.success).length };
    },
  }),
}));
const { pushTo, whyNone } = await import("./push");
const msg = { title: "Goa", body: "Asha added an expense: Lunch", data: { tripId: "t1", tab: "expenses" }, tag: "t1-expense" };

beforeEach(() => {
  Object.assign(h, { users: { ravi: ["r1", "r2"], meera: ["m1"] }, answers: {}, asked: [], removed: [] });
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

it("goes to every phone of these people", async () => {
  expect(await pushTo(["ravi", "meera"], msg)).toEqual({ sent: 3, phones: 3, refused: [] });
  expect(h.asked[0].tokens).toEqual(["r1", "r2", "m1"]);
});

it("nobody registered a phone: the log says that", async () => {
  h.users = {};
  expect(whyNone(await pushTo(["ravi"], msg), 1)).toMatch(/none of 1 people has a phone registered/);
});

it("the messaging service refuses the server: the log gives its reason, not that alerts are off, and no phone is forgotten", async () => {
  h.answers = { r1: "messaging/mismatched-credential", r2: "messaging/mismatched-credential", m1: "messaging/mismatched-credential" };
  const res = await pushTo(["ravi", "meera"], msg);
  expect(whyNone(res, 2)).toBe("the messaging service refused all 3 phones: messaging/mismatched-credential x3");
  expect(h.removed).toEqual([]);
});

it("forgets a phone that is gone, and only that one: a message it calls invalid says nothing about the phone", async () => {
  h.answers = { r1: "messaging/registration-token-not-registered", m1: "messaging/invalid-argument" };
  expect(await pushTo(["ravi", "meera"], msg)).toMatchObject({ sent: 1, refused: ["messaging/registration-token-not-registered x1", "messaging/invalid-argument x1"] });
  expect(h.removed).toEqual(["ravi:r1"]);
});
