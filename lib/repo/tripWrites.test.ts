import { beforeEach, describe, expect, it } from "vitest";
import type { Day, Stop, Trip } from "../types";
import { TripWrites, forServer, type TripWritesDeps } from "./tripWrites";

const S = (id: string, time = "09:00", extra: Partial<Stop> = {}): Stop => ({ id, time, place: id, note: "", ...extra });
const trip = (...stops: Stop[]): Trip => ({ id: "t", name: "Goa", startDate: "2027-01-01", days: [{ title: "One", stops }] as Day[], members: [], memberUserIds: ["asha", "ravi"], ownerId: "asha" }) as unknown as Trip;

/** One server and any number of phones, each of which can lose its signal. */
class Server {
  doc: Trip | null = trip(S("fort"));
  commits = 0;
}
class Phone {
  online = true;
  stored: string = "[]";
  lost: unknown[] = [];
  refuse: string | null = null;
  gate: Promise<void> | null = null;
  w: TripWrites;
  constructor(
    readonly server: Server,
    readonly uid: string,
  ) {
    this.w = new TripWrites(this.deps());
  }
  deps(): TripWritesDeps {
    let n = 0;
    return {
      uid: () => this.uid,
      commit: async (_id, merge) => {
        if (this.gate) await this.gate;
        if (!this.online) throw Object.assign(new Error("offline"), { code: "unavailable" });
        if (this.refuse) throw Object.assign(new Error("no"), { code: this.refuse });
        if (!this.server.doc) throw Object.assign(new Error("gone"), { code: "not-found" });
        this.server.doc = { ...this.server.doc, ...structuredClone(merge(structuredClone(this.server.doc))) };
        this.server.commits++;
      },
      load: () => JSON.parse(this.stored),
      save: (l) => (this.stored = JSON.stringify(l)),
      changed: () => undefined,
      lost: (e) => this.lost.push(e),
      ready: () => this.online,
      newId: () => `${this.uid}${++n}`,
    };
  }
  /** What this phone shows, from the last trip it received */
  seen: Trip | null = null;
  sync() {
    this.seen = structuredClone(this.server.doc);
    if (this.seen) this.w.seen(this.seen);
  }
  get shown() {
    return this.w.overlay(this.seen!);
  }
  edit(fn: (stops: Stop[]) => Stop[]) {
    const base = this.shown;
    return this.w.write("t", base, { days: base.days.map((d, i) => (i ? d : { ...d, stops: fn(d.stops) })) });
  }
}
const ids = (t: Trip | null) => t!.days[0].stops.map((s) => s.id);

let server: Server;
let asha: Phone;
let ravi: Phone;
beforeEach(() => {
  server = new Server();
  asha = new Phone(server, "asha");
  ravi = new Phone(server, "ravi");
  asha.sync();
  ravi.sync();
});

describe("TripWrites", () => {
  it("an offline tick doesn't erase three stops added meanwhile", async () => {
    asha.online = false;
    void asha.edit((s) => s.map((x) => ({ ...x, done: true })));
    expect(asha.shown.days[0].stops[0].done).toBe(true); // shown at once, with no signal
    for (const p of ["lunch", "museum", "dinner"]) {
      await ravi.edit((s) => [...s, S(p, "12:00")]);
      ravi.sync();
    }
    asha.online = true;
    await asha.w.flushAll();
    expect(ids(server.doc)).toEqual(["fort", "lunch", "museum", "dinner"]);
    expect(server.doc!.days[0].stops[0].done).toBe(true);
  });

  it("waiting changes survive an app restart", async () => {
    asha.online = false;
    void asha.edit((s) => [...s, S("tea", "16:00")]);
    const again = new Phone(server, "asha");
    again.stored = asha.stored;
    again.w = new TripWrites(again.deps());
    again.sync();
    expect(ids(again.shown)).toEqual(["fort", "tea"]);
    await again.w.flushAll();
    expect(ids(server.doc)).toEqual(["fort", "tea"]);
    expect(again.stored).toBe("[]");
  });

  it("folds quick edits together and sends them once", async () => {
    asha.online = false;
    void asha.edit((s) => [...s, S("a", "10:00")]);
    void asha.edit((s) => [...s, S("b", "11:00")]);
    const last = asha.edit((s) => s.filter((x) => x.id !== "a"));
    expect(asha.w.waiting("t")).toBe(1);
    asha.online = true;
    await asha.w.flushAll();
    await last;
    expect(server.commits).toBe(1);
    expect(ids(server.doc)).toEqual(["fort", "b"]);
  });

  it("an edit made while another is being sent goes after it", async () => {
    let open!: () => void;
    asha.gate = new Promise((r) => (open = r));
    const one = asha.edit((s) => [...s, S("a", "10:00")]);
    const two = asha.edit((s) => s.map((x) => (x.id === "a" ? { ...x, note: "bring water" } : x)));
    open();
    await Promise.all([one, two]);
    expect(server.commits).toBe(2);
    expect(server.doc!.days[0].stops[1].note).toBe("bring water");
  });

  it("deleting, then undoing, brings the stop back", async () => {
    await asha.edit(() => []);
    expect(ids(asha.shown)).toEqual([]);
    await asha.edit(() => [S("fort")]);
    expect(ids(asha.shown)).toEqual(["fort"]);
    expect(ids(server.doc)).toEqual(["fort"]);
  });

  it("tells the form when the server refuses, and stops showing the change", async () => {
    asha.refuse = "permission-denied";
    await expect(asha.edit((s) => [...s, S("a")])).rejects.toMatchObject({ code: "permission-denied" });
    expect(ids(asha.shown)).toEqual(["fort"]);
    expect(asha.w.waiting()).toBe(0);
  });

  it("keeps each person's changes apart on a shared phone", () => {
    asha.online = false;
    void asha.edit((s) => [...s, S("a")]);
    const next = new Phone(server, "ravi");
    next.stored = asha.stored;
    next.w = new TripWrites(next.deps());
    next.sync();
    expect(ids(next.shown)).toEqual(["fort"]);
    expect(next.w.waiting()).toBe(0);
  });

  it("nothing changed: nothing is sent", async () => {
    await asha.w.write("t", asha.shown, { days: structuredClone(asha.shown.days) });
    expect(server.commits).toBe(0);
  });
});

it("a field that was emptied is removed on the server, not left out of the save (AGR-5)", () => {
  const remove = { gone: true };
  const clean = <T,>(v: T): T => v;
  expect(forServer({ stays: undefined, name: "Goa" }, clean, remove)).toEqual({ stays: remove, name: "Goa" });
});
