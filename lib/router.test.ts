import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { backStep, backTarget, belowHash, cardOver, codeFromInput, codeFromLink, historyMove, inviteLink, inviteMessage, navigate, onBoth, parseHash, pictureIn, routeHash, sheetHistory, switchTab, tappedPicture, guardAddress, keptAddress } from "./router";
import { isValidUpi, upiPayUrl } from "./upi";

describe("routes", () => {
  it("parses invite links, case-insensitively", () => {
    expect(parseHash("#join-ORB-HIM42")).toEqual({ name: "join", code: "ORB-HIM42" });
    expect(parseHash("#join-orb-him42")).toEqual({ name: "join", code: "ORB-HIM42" });
    expect(routeHash({ name: "join", code: "ORB-HIM42" })).toBe("#join-ORB-HIM42");
  });
  it("keeps trip and hub routes", () => {
    expect(parseHash("#trip-abc123-photos")).toEqual({ name: "trip", tripId: "abc123", tab: "photos" });
    expect(parseHash("")).toEqual({ name: "hub" });
  });
  it("sends old Polls links to the To-do tab", () => {
    expect(parseHash("#trip-abc123-polls")).toEqual({ name: "trip", tripId: "abc123", tab: "todo" });
    expect(routeHash({ name: "trip", tripId: "abc123", tab: "todo" })).toBe("#trip-abc123-todo");
  });

  it("opens the itinerary by default, including old -dashboard links", () => {
    expect(parseHash("#trip-abc123")).toEqual({ name: "trip", tripId: "abc123", tab: "itinerary" });
    expect(parseHash("#trip-abc123-dashboard")).toEqual({ name: "trip", tripId: "abc123", tab: "itinerary" });
    expect(routeHash({ name: "trip", tripId: "abc123", tab: "itinerary" })).toBe("#trip-abc123");
  });
  it("shares invites as a public link, also from the Android app", () => {
    expect(inviteLink("ORB-KON4QX8")).toBe("https://orbit-7ae96.web.app/join/ORB-KON4QX8");
    const msg = inviteMessage("Konkan Trip", "ORB-KON4QX8", inviteLink("ORB-KON4QX8"));
    // The link sits on its own line so WhatsApp makes it tappable
    expect(msg.split("\n")).toContain("https://orbit-7ae96.web.app/join/ORB-KON4QX8");
    expect(msg).toContain("Invite code: ORB-KON4QX8");
    expect(codeFromInput(msg)).toBe("ORB-KON4QX8");
  });
  it("names the agency in a client trip's invite", () => {
    const link = inviteLink("ORB-NOR6R2X");
    const msg = inviteMessage("Northern Tanzania Safari", "ORB-NOR6R2X", link, "Tembo Trails Safaris Ltd");
    expect(msg.split("\n")[0]).toBe("Tembo Trails Safaris Ltd invites you to “Northern Tanzania Safari” on Orbit, where your plan, tickets and updates for the trip are:");
    expect(msg.split("\n")).toContain(link);
    expect(codeFromInput(msg)).toBe("ORB-NOR6R2X");
    // A trip among friends reads as before
    expect(inviteMessage("Goa", "ORB-GOA7K2M", "L", null)).toBe("Join our private trip circle “Goa” on Orbit:\nL\n\nInvite code: ORB-GOA7K2M");
  });
  it("reads the code from links that open the app", () => {
    expect(codeFromLink("https://orbit-7ae96.web.app/join/ORB-KON4QX8")).toBe("ORB-KON4QX8");
    expect(codeFromLink("https://orbit-7ae96.web.app/join/orb-kon4qx8?utm=wa")).toBe("ORB-KON4QX8");
    expect(codeFromLink("com.minionlabs.orbit://join/ORB-KON4QX8")).toBe("ORB-KON4QX8");
    expect(codeFromLink("https://orbit.example/#join-ORB-HIM42")).toBe("ORB-HIM42");
    expect(codeFromLink("https://orbit-7ae96.web.app/privacy")).toBeNull();
    expect(codeFromLink("https://orbit-7ae96.web.app/join/")).toBeNull();
  });
  it("steps Back from a tab to the Plan, then Home, then out of the app", () => {
    expect(backTarget(parseHash("#trip-abc123-expenses"))).toEqual({ name: "trip", tripId: "abc123", tab: "itinerary" });
    expect(backTarget(parseHash("#trip-abc123"))).toEqual({ name: "hub" });
    expect(backTarget(parseHash("#join-ORB-HIM42"))).toEqual({ name: "hub" });
    expect(backTarget(parseHash("#orbits"))).toBe("exit");
    expect(backTarget(parseHash(""))).toBe("exit");
  });
  it("pulls the code out of a pasted invite link", () => {
    expect(codeFromInput("https://orbit.example/#join-orb-him42")).toBe("ORB-HIM42");
    expect(codeFromInput("Join my orbit on Orbit: https://x.app/#join-ORB-VRN84 ✈️")).toBe("ORB-VRN84");
    expect(codeFromInput(" orb-goa7k ")).toBe("ORB-GOA7K");
    expect(codeFromInput("goa7k")).toBe("ORB-GOA7K");
  });
});

describe("UPI", () => {
  it("validates VPAs", () => {
    expect(isValidUpi("shiv@okhdfcbank")).toBe(true);
    expect(isValidUpi("9876543210@ybl")).toBe(true);
    expect(isValidUpi(" Shiv.G@okicici ")).toBe(true);
    expect(isValidUpi("shiv")).toBe(false);
    expect(isValidUpi("shiv@")).toBe(false);
    expect(isValidUpi("@ybl")).toBe(false);
  });
  it("builds a pay link with rupee amount", () => {
    expect(upiPayUrl({ upiId: "Shiv@OKHDFCBANK", name: "Shiv G", amountPaise: 1340000, note: "Orbit: Himachal" })).toBe(
      "upi://pay?pa=shiv%40okhdfcbank&pn=Shiv%20G&am=13400.00&cu=INR&tn=Orbit%3A%20Himachal",
    );
  });
});

/**
 * A browser's session history, as far as the router uses it: entries with an address and a state,
 * pushState / replaceState, and back / forward that land a moment later (run with `land`) and then
 * fire popstate, plus hashchange when the address changed.
 */
class FakeBrowser {
  entries: { hash: string; state: unknown }[] = [{ hash: "", state: null }];
  index = 0;
  private waiting: number[] = [];
  private listeners = new Map<string, Set<(e: unknown) => void>>();
  // eslint-disable-next-line @typescript-eslint/no-this-alias
  private self = this;

  location = (() => {
    const b = this.self;
    return {
      get hash() {
        return b.entries[b.index].hash;
      },
      set hash(v: string) {
        b.add({ hash: v, state: null });
        b.dispatchEvent({ type: "hashchange" });
      },
    };
  })();

  history = (() => {
    const b = this.self;
    return {
      get state() {
        return b.entries[b.index].state;
      },
      pushState: (data: unknown, _t: string, url?: string) => b.add({ hash: url ?? b.location.hash, state: structuredClone(data) }),
      replaceState: (data: unknown, _t: string, url?: string) => {
        b.entries[b.index] = { hash: url ?? b.location.hash, state: structuredClone(data) };
      },
      back: () => void b.waiting.push(-1),
      forward: () => void b.waiting.push(1),
    };
  })();

  private add(entry: { hash: string; state: unknown }) {
    this.entries = [...this.entries.slice(0, this.index + 1), entry];
    this.index++;
  }
  addEventListener(type: string, fn: (e: unknown) => void) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type)!.add(fn);
  }
  removeEventListener(type: string, fn: (e: unknown) => void) {
    this.listeners.get(type)?.delete(fn);
  }
  dispatchEvent(e: { type: string }) {
    for (const fn of [...(this.listeners.get(e.type) ?? [])]) fn(e);
    return true;
  }
  /** Carry out the back / forward steps asked for so far, and any they set off */
  land() {
    while (this.waiting.length) {
      const to = this.index + this.waiting.shift()!;
      if (to < 0 || to >= this.entries.length) continue; // nothing there: a real browser does nothing
      const was = this.location.hash;
      this.index = to;
      this.dispatchEvent({ type: "popstate" });
      if (this.location.hash !== was) this.dispatchEvent({ type: "hashchange" });
    }
  }
  /** The addresses in the history, with * on the current one and (sheet) on a sheet's own entry */
  trail() {
    return this.entries.map((e, i) => `${e.hash || "(start)"}${(e.state as { orbit?: { sheet?: boolean } } | null)?.orbit?.sheet ? "(sheet)" : ""}${i === this.index ? "*" : ""}`).join(" ");
  }
}

describe("Back and Forward", () => {
  let browser: FakeBrowser;
  /** Let every pending step land and every short wait run out */
  const settle = () => {
    for (let i = 0; i < 6; i++) {
      browser.land();
      vi.advanceTimersByTime(600);
    }
  };
  /** The browser's own buttons */
  const back = () => (browser.history.back(), settle());
  const forward = () => (browser.history.forward(), settle());
  const screen = () => parseHash(browser.location.hash);
  type Tab = "itinerary" | "manage" | "photos" | "todo" | "expenses";
  const trip = (tab: Tab = "itinerary") => ({ name: "trip" as const, tripId: "abc123", tab });
  const openTrip = () => (navigate(trip()), settle());
  const tab = (t: Tab) => (switchTab("abc123", t), settle());

  beforeEach(() => {
    vi.useFakeTimers();
    browser = new FakeBrowser();
    vi.stubGlobal("window", browser);
    vi.stubGlobal("document", { querySelector: () => null });
    vi.stubGlobal(
      "HashChangeEvent",
      class {
        constructor(public type: string) {}
      },
    );
  });
  afterEach(() => {
    settle();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("knows the picture that was tapped on Home, for the trip it opens and no other", () => {
    vi.stubGlobal("document", { querySelector: (what: string) => (what.startsWith('[data-trip-photo="abc123"] img') ? { getAttribute: () => "/art/temple.jpg" } : null) });
    openTrip();
    expect(tappedPicture("abc123")).toBe("/art/temple.jpg");
    expect(tappedPicture("other")).toBeNull();
    // A tab inside the trip changes nothing about it
    tab("todo");
    expect(tappedPicture("abc123")).toBe("/art/temple.jpg");
  });

  it("goes Back from Manage to the trip's Plan, not Home (the laptop gap), then Home; Forward retraces", () => {
    openTrip();
    tab("manage");
    expect(browser.trail()).toBe("(start) #trip-abc123 #trip-abc123-manage*");
    back();
    expect(screen()).toEqual(trip());
    back();
    expect(screen()).toEqual({ name: "hub" });
    forward();
    expect(screen()).toEqual(trip());
    forward();
    expect(screen()).toEqual(trip("manage"));
  });

  it("with the start-up guard on, Orbit's own moves still change the screen and only a stranger's write is held (UI-1)", () => {
    guardAddress({
      history: browser.history as unknown as Pick<History, "replaceState">,
      location: {
        get href() {
          return `https://orbit.example/index.html${browser.location.hash}`;
        },
      },
    });
    openTrip();
    tab("photos");
    tab("todo"); // Orbit's own replace, to another hash
    expect(screen()).toEqual(trip("todo"));
    // The framework writes back the address it noted at start: the screen on show stays
    browser.history.replaceState({ __NA: true }, "", "/index.html");
    expect(browser.entries[browser.index].hash).toBe("/index.html#trip-abc123-todo");
    browser.entries[browser.index].hash = "#trip-abc123-todo";
    // Orbit's own replace to Home does clear the hash
    navigate({ name: "hub" }, { replace: true });
    settle();
    expect(screen()).toEqual({ name: "hub" });
  });

  it("keeps one entry over the Plan however many tabs are visited", () => {
    openTrip();
    tab("manage");
    tab("photos");
    tab("todo");
    expect(browser.trail()).toBe("(start) #trip-abc123 #trip-abc123-todo*");
    back();
    expect(screen()).toEqual(trip());
    back();
    expect(screen()).toEqual({ name: "hub" });
  });

  it("steps back to the Plan when its tab is tapped, so the next Back is Home at once", () => {
    openTrip();
    tab("expenses");
    tab("itinerary");
    expect(browser.trail()).toBe("(start) #trip-abc123* #trip-abc123-expenses");
    back();
    expect(screen()).toEqual({ name: "hub" });
  });

  it("goes Back to where a trip was opened from when it opened on Manage (an agency's trip)", () => {
    navigate(trip("manage"));
    settle();
    back();
    expect(screen()).toEqual({ name: "hub" });
    forward();
    // The Plan takes Manage's place: there is no Plan underneath to step back to
    tab("itinerary");
    expect(browser.trail()).toBe("(start) #trip-abc123*");
    tab("manage");
    back();
    expect(screen()).toEqual(trip());
  });

  it("takes the trip off the history when its own Back to Home is tapped", () => {
    openTrip();
    navigate({ name: "hub" });
    settle();
    expect(browser.trail()).toBe("(start)* #trip-abc123");
    expect(screen()).toEqual({ name: "hub" });
    forward();
    expect(screen()).toEqual(trip());
  });

  it("goes there the plain way when the entry underneath is no longer the one it was", () => {
    openTrip();
    back();
    browser.history.replaceState(null, "", "#join-ORB-HIM42"); // Home's entry became an invite
    forward();
    navigate({ name: "hub" });
    settle();
    expect(screen()).toEqual({ name: "hub" });
    expect(browser.trail()).toBe("#join-ORB-HIM42 #orbits*");
  });

  describe("with a sheet open (browser)", () => {
    let open = 0;
    let closes = 0;
    let stubborn = false;
    let sheets: ReturnType<typeof sheetHistory>;
    const show = () => (open++, sheets.changed(), settle());
    /** The sheet's own X, or a tap outside it */
    const dismiss = () => (open--, sheets.changed(), settle());

    beforeEach(() => {
      open = 0;
      closes = 0;
      stubborn = false;
      sheets = sheetHistory({
        overlays: () => open,
        closeTop: () => {
          closes++;
          if (stubborn) return;
          open--;
          sheets.changed();
        },
      });
    });
    afterEach(() => sheets.off());

    it("closes the sheet on Back and stays on the screen; the next Back leaves the screen", () => {
      openTrip();
      tab("manage");
      show();
      expect(browser.trail()).toBe("(start) #trip-abc123 #trip-abc123-manage #trip-abc123-manage(sheet)*");
      back();
      expect([closes, open]).toEqual([1, 0]);
      expect(screen()).toEqual(trip("manage"));
      back();
      expect(closes).toBe(1);
      expect(screen()).toEqual(trip());
    });

    it("takes the sheet's entry off when the sheet is closed by hand", () => {
      openTrip();
      show();
      dismiss();
      expect(browser.trail()).toBe("(start) #trip-abc123* #trip-abc123(sheet)");
      back();
      expect(closes).toBe(0);
      expect(screen()).toEqual({ name: "hub" });
    });

    it("closes one sheet per Back when one is open over another", () => {
      openTrip();
      show();
      show();
      back();
      expect([closes, open]).toEqual([1, 1]);
      expect(screen()).toEqual(trip());
      back();
      expect([closes, open]).toEqual([2, 0]);
      expect(screen()).toEqual(trip());
      back();
      expect(screen()).toEqual({ name: "hub" });
    });

    it("keeps a sheet that will not close (unsaved changes) one Back away from the screen", () => {
      openTrip();
      show();
      stubborn = true;
      back();
      back();
      expect([closes, open]).toEqual([2, 1]);
      expect(screen()).toEqual(trip());
    });

    it("does not stop on a closed sheet's entry when going Forward", () => {
      openTrip();
      show();
      back();
      forward();
      expect(open).toBe(0);
      expect(browser.trail()).toBe("(start) #trip-abc123* #trip-abc123(sheet)");
      back();
      expect(screen()).toEqual({ name: "hub" });
    });

    it("puts a screen opened from inside a sheet in place of the sheet's entry", () => {
      show(); // "New trip" on Home
      navigate(trip());
      open--; // the sheet goes with its screen
      sheets.changed();
      settle();
      expect(browser.trail()).toBe("(start) #trip-abc123*");
      back();
      expect(screen()).toEqual({ name: "hub" });
    });

    it("switches tab from inside a sheet without leaving the old tab behind", () => {
      openTrip();
      tab("manage");
      show();
      switchTab("abc123", "todo");
      dismiss();
      expect(browser.trail()).toBe("(start) #trip-abc123 #trip-abc123-todo* #trip-abc123-manage(sheet)");
      back();
      expect(screen()).toEqual(trip());
    });

    it("never flashes an old tab when Forward passes a closed sheet's entry", () => {
      openTrip();
      tab("manage");
      show();
      back(); // closes the sheet; its entry stays ahead
      tab("photos");
      const seen: string[] = [];
      browser.addEventListener("hashchange", () => seen.push(browser.location.hash));
      forward();
      expect(seen.filter((h) => h !== "#trip-abc123-photos")).toEqual([]);
      expect(browser.trail()).toBe("(start) #trip-abc123 #trip-abc123-photos* #trip-abc123-photos(sheet)");
    });

    it("steps off a sheet's entry found after a reload", () => {
      openTrip();
      show();
      sheets.off();
      open = 0; // the page was reloaded: no sheet any more
      sheets = sheetHistory({ overlays: () => open, closeTop: () => void closes++ });
      settle();
      expect(browser.trail()).toBe("(start) #trip-abc123* #trip-abc123(sheet)");
    });
  });

  it("keeps what else is stored on a history entry", () => {
    browser.history.replaceState({ framework: 1 }, "");
    openTrip();
    tab("manage");
    expect(browser.history.state).toEqual({ framework: 1, orbit: { below: "#trip-abc123" } });
    expect(belowHash()).toBe("#trip-abc123");
  });
});

describe("how a move lands in the history", () => {
  const hub = { name: "hub" } as const;
  const plan = { name: "trip", tripId: "abc123", tab: "itinerary" } as const;
  const manage = { name: "trip", tripId: "abc123", tab: "manage" } as const;
  const photos = { name: "trip", tripId: "abc123", tab: "photos" } as const;

  it("pushes a tab over the Plan, swaps tab for tab, and pops back to the Plan", () => {
    expect(historyMove(hub, plan, null)).toBe("push");
    expect(historyMove(plan, manage, "#orbits", { tab: true })).toBe("push");
    expect(historyMove(manage, photos, "#trip-abc123", { tab: true })).toBe("replace");
    expect(historyMove(photos, plan, "#trip-abc123", { tab: true })).toBe("pop");
    // Opened straight on a tab: no Plan underneath
    expect(historyMove(manage, plan, "#orbits", { tab: true })).toBe("replace");
    expect(historyMove(manage, plan, null, { tab: true })).toBe("replace");
  });
  it("pops to the screen underneath, also when Home is the address with nothing after it", () => {
    expect(historyMove(plan, hub, "#orbits")).toBe("pop");
    expect(historyMove(plan, hub, "")).toBe("pop");
    expect(historyMove(plan, hub, "#trip-zzz")).toBe("push");
    expect(historyMove(plan, hub, null)).toBe("push");
  });
  it("replaces when asked, and for the same screen under another spelling", () => {
    expect(historyMove(plan, hub, "#orbits", { replace: true })).toBe("replace");
    expect(historyMove(parseHash("#trip-abc123-dashboard"), plan, null)).toBe("replace");
  });
  it("moving to another trip's tab is a new entry", () => {
    expect(historyMove(manage, { name: "trip", tripId: "zzz", tab: "photos" }, "#trip-abc123", { tab: true })).toBe("push");
  });
});

describe("Android's back button", () => {
  it("closes an open sheet before anything else", () => {
    expect(backStep(true, parseHash("#trip-abc123-manage"), "#trip-abc123")).toBe("close");
    expect(backStep(true, parseHash("#orbits"), null)).toBe("close");
  });
  it("steps back to the Plan under a tab, or puts the Plan in the tab's place when it was opened directly", () => {
    const plan = { name: "trip", tripId: "abc123", tab: "itinerary" };
    expect(backStep(false, parseHash("#trip-abc123-manage"), "#trip-abc123")).toEqual({ to: plan, pop: true });
    expect(backStep(false, parseHash("#trip-abc123-manage"), "#orbits")).toEqual({ to: plan, pop: false });
    expect(backStep(false, parseHash("#trip-abc123-manage"), null)).toEqual({ to: plan, pop: false });
  });
  it("goes from the Plan to Home, and from Home out of the app", () => {
    expect(backStep(false, parseHash("#trip-abc123"), "#orbits")).toEqual({ to: { name: "hub" }, pop: true });
    expect(backStep(false, parseHash("#trip-abc123"), null)).toEqual({ to: { name: "hub" }, pop: false });
    expect(backStep(false, parseHash("#orbits"), null)).toBe("exit");
  });
});

describe("a link that arrives as the app starts (UI-1)", () => {
  const at = "https://orbit.example/index.html#trip-abc";

  it("keeps the hash on show when the same page is written without it", () => {
    expect(keptAddress("/index.html", at)).toBe("/index.html#trip-abc");
    expect(keptAddress("https://orbit.example/index.html", at)).toBe("/index.html#trip-abc");
    expect(keptAddress(new URL("https://orbit.example/index.html#join-ORB-OLD"), at)).toBe("/index.html#trip-abc");
    expect(keptAddress("/index.html?x=1", "https://orbit.example/index.html?x=1#join-ORB-GOA7K")).toBe("/index.html?x=1#join-ORB-GOA7K");
  });

  it("leaves another page, another query, the same address and no address alone", () => {
    expect(keptAddress("/privacy", at)).toBeNull();
    expect(keptAddress("/index.html?apiKey=1", at)).toBeNull();
    expect(keptAddress("https://elsewhere.example/index.html", at)).toBeNull();
    expect(keptAddress("/index.html#trip-abc", at)).toBeNull();
    expect(keptAddress(null, at)).toBeNull();
    expect(keptAddress(undefined, at)).toBeNull();
    expect(keptAddress("/index.html", "not an address")).toBeNull();
  });

  function fakeWindow(href: string) {
    const written: (string | URL | null | undefined)[] = [];
    const win = {
      location: { href },
      history: {
        replaceState(_data: unknown, _unused: string, url?: string | URL | null) {
          written.push(url);
        },
      } as Pick<History, "replaceState">,
    };
    return { win, written };
  }

  it("the framework's late write of the starting address no longer wipes the link", () => {
    const { win, written } = fakeWindow("https://orbit.example/index.html");
    guardAddress(win);
    // The link lands, then the framework writes the address it noted before
    win.location.href = "https://orbit.example/index.html#trip-abc-photos";
    win.history.replaceState({ __NA: true }, "", "/index.html");
    expect(written).toEqual(["/index.html#trip-abc-photos"]);
  });

  it("writes that change nothing about the screen pass through as they are", () => {
    const { win, written } = fakeWindow("https://orbit.example/index.html");
    guardAddress(win);
    win.history.replaceState({}, "", "/index.html");
    win.history.replaceState({}, "", "/index.html?oobCode=1");
    win.history.replaceState({}, "");
    expect(written).toEqual(["/index.html", "/index.html?oobCode=1", undefined]);
  });

  it("is put on once, however often it is asked for", () => {
    const { win, written } = fakeWindow("https://orbit.example/index.html#join-ORB-GOA7K");
    guardAddress(win);
    const first = win.history.replaceState;
    guardAddress(win);
    expect(win.history.replaceState).toBe(first);
    win.history.replaceState({}, "", "/index.html");
    expect(written).toEqual(["/index.html#join-ORB-GOA7K"]);
  });
});

describe("the picture a trip opens with", () => {
  const page = (decode?: () => Promise<void>) => ({ querySelector: () => (decode ? { decode, loading: "eager" as const } : null) });
  const took = async (wait: Promise<void>) => {
    const from = performance.now();
    await wait;
    return performance.now() - from;
  };
  it("is waited for, but not for long", async () => {
    let shown = false;
    await pictureIn(page(() => new Promise((r) => setTimeout(() => ((shown = true), r()), 20))), 5000);
    expect(shown).toBe(true);
    expect(await took(pictureIn(page(() => new Promise(() => {})), 30))).toBeGreaterThanOrEqual(25);
  });
  it("holds nothing up when there is none, or it can't be had", async () => {
    expect(await took(pictureIn(page(), 5000))).toBeLessThan(1000);
    expect(await took(pictureIn(page(() => Promise.reject(new Error("broken"))), 5000))).toBeLessThan(1000);
  });
});

describe("the ticket at a trip photo's foot", () => {
  const box = (top: number, bottom: number) => ({ getBoundingClientRect: () => ({ top, bottom }) });
  it("is the one its lower edge runs through", () => {
    const [far, over, hidden] = [box(700, 860), box(228, 420), box(0, 0)];
    expect(cardOver({ top: 0, bottom: 268 }, [hidden, far, over])).toBe(over);
  });
  it("is none for a small picture in a list", () => {
    expect(cardOver({ top: 500, bottom: 556 }, [box(332, 480), box(700, 860)])).toBeNull();
    expect(cardOver({ top: 0, bottom: 268 }, [])).toBeNull();
  });
});

describe("a trip opens from its card", () => {
  it("keeps the paper of a ticket that is on both screens, not of one that only comes or goes", () => {
    expect(onBoth(["trip-photo", "trip-hello", "trip-words", "trip-card"], ["trip-photo", "trip-words", "trip-card", "trip-bar", "trip-tabs"])).toBe("trip-photo trip-words trip-card");
    expect(onBoth(["trip-photo"], ["trip-photo", "trip-card"])).toBe("trip-photo");
  });
  it("has everything of the old screen gone before the new one is read over it", () => {
    const css = readFileSync("app/globals.css", "utf8");
    /** The rule that names this one last wins; every one of them is in the same list */
    const list = (kind: "old" | "new") => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1].includes(`[data-morph="trip-photo"]::view-transition-${kind}(root)`));
    const seconds = (body: string, what: string) => Number(new RegExp(`${what}: ([\\d.]+)s`).exec(body)?.[1]);
    const [out, into] = [list("old"), list("new")];
    expect([out.length, into.length]).toEqual([1, 1]);
    for (const name of ["trip-words", "trip-card", "trip-bar", "trip-tabs"]) {
      expect(out[0][1]).toContain(`old(${name})`);
      expect(into[0][1]).toContain(`new(${name})`);
    }
    // A moment of overlap at the ends of the two fades is not seen
    expect(seconds(out[0][2], "animation-duration") - seconds(into[0][2], "animation-delay")).toBeLessThanOrEqual(0.03);
  });
});
