import { describe, expect, it } from "vitest";
import {
  cleanLink,
  coordsFromLink,
  findDuplicate,
  ideaSource,
  ideasInPoll,
  parseShared,
  pollDraft,
  promoteIdea,
  promotedDay,
  retitlePromoted,
  sortIdeas,
  sourceLabel,
  titleFromLink,
  toggleUpvote,
} from "./ideas";
import type { Day, Idea } from "./types";

const days: Day[] = [
  { title: "Day 1", stay: "Srirangam", stops: [{ id: "a", time: "09:00", place: "Thanjavur", note: "" }] },
  {
    title: "Day 2",
    stay: "Rameswaram",
    stops: [
      { id: "b", time: "06:00", place: "Srirangam Darshan", note: "" },
      { id: "c", time: "16:00", place: "Pamban Bridge", note: "" },
    ],
  },
  { title: "Day 3", stops: [] },
];

function idea(p: Partial<Idea> = {}): Idea {
  return {
    id: "i1",
    tripId: "t",
    title: "Dhanushkodi Sunrise Point",
    category: "Sightseeing",
    link: null,
    memberId: "priya",
    votes: [],
    promoted: null,
    pollId: null,
    createdAt: 0,
    createdBy: "u",
    ...p,
  };
}

describe("links", () => {
  it("pulls the link and the leftover name out of a share", () => {
    expect(parseShared("Murugan Idli Shop\nhttps://maps.app.goo.gl/AbC123")).toEqual({ link: "https://maps.app.goo.gl/AbC123", rest: "Murugan Idli Shop" });
    expect(parseShared("https://www.instagram.com/reel/C9xYz/?igsh=MTFr")).toEqual({ link: "https://www.instagram.com/reel/C9xYz/", rest: "" });
    expect(parseShared("maps.app.goo.gl/xyz").link).toBe("https://maps.app.goo.gl/xyz");
    expect(parseShared("Dhanushkodi")).toEqual({ link: null, rest: "Dhanushkodi" });
    expect(parseShared("see (https://youtu.be/abc).").link).toBe("https://youtu.be/abc");
  });

  it("drops share tracking but keeps the real query", () => {
    expect(cleanLink("https://youtube.com/shorts/x?si=abc&t=10")).toBe("https://youtube.com/shorts/x?t=10");
    expect(cleanLink("not a url")).toBe("not a url");
  });

  it("tags Maps, reels, Instagram, YouTube and other links", () => {
    expect(ideaSource("https://maps.app.goo.gl/AbC")).toBe("maps");
    expect(ideaSource("https://www.google.com/maps/place/X/@9.2,79.3,15z")).toBe("maps");
    expect(ideaSource("https://www.google.co.in/maps/search/idli")).toBe("maps");
    expect(ideaSource("https://www.google.com/search?q=maps")).toBe("link");
    expect(ideaSource("https://www.instagram.com/reel/C9x/")).toBe("reel");
    expect(ideaSource("https://www.instagram.com/travel.tn/reel/C9x/")).toBe("reel");
    expect(ideaSource("https://www.instagram.com/explore/tags/dhanushkodi/")).toBe("instagram");
    expect(ideaSource("https://youtu.be/abc")).toBe("youtube");
    expect(sourceLabel("https://m.youtube.com/shorts/abc")).toBe("▶️ YT Short");
    expect(sourceLabel("https://www.tripadvisor.in/Hotel")).toBe("🔗 tripadvisor.in");
    expect(sourceLabel("https://maps.app.goo.gl/x")).toBe("📍 Maps");
  });

  it("reads the place name from a full Maps link", () => {
    expect(titleFromLink("https://www.google.com/maps/place/Murugan+Idli+Shop/@9.91,78.11,17z")).toBe("Murugan Idli Shop");
    expect(titleFromLink("https://www.google.com/maps/place/Caf%C3%A9+Mocha/@1,2,3z")).toBe("Café Mocha");
    expect(titleFromLink("https://www.google.com/maps/search/?api=1&query=Pamban+Bridge")).toBe("Pamban Bridge");
    expect(titleFromLink("https://maps.google.com/?q=9.28,79.31")).toBeNull();
    expect(titleFromLink("https://maps.app.goo.gl/AbC")).toBeNull();
    expect(titleFromLink("https://www.instagram.com/reel/x/")).toBeNull();
  });

  it("reads the pin from a Maps link, preferring the place over the map centre", () => {
    expect(coordsFromLink("https://www.google.com/maps/place/X/@9.1,79.1,15z/data=!3m1!4b1!4m6!3m5!3d9.2876!4d79.3129")).toEqual({ lat: 9.2876, lng: 79.3129 });
    expect(coordsFromLink("https://maps.google.com/?q=9.28,79.31")).toEqual({ lat: 9.28, lng: 79.31 });
    expect(coordsFromLink("https://www.google.com/maps/search/?api=1&query=9.28%2C79.31")).toEqual({ lat: 9.28, lng: 79.31 });
    expect(coordsFromLink("https://www.google.com/maps/@9.5,79.5,12z")).toEqual({ lat: 9.5, lng: 79.5 });
    expect(coordsFromLink("https://maps.app.goo.gl/AbC")).toBeNull();
    expect(coordsFromLink("https://www.instagram.com/p/@9.5,79.5")).toBeNull();
  });
});

describe("board", () => {
  it("sorts by upvotes, newest first on a tie", () => {
    const list = [idea({ id: "x", votes: ["a"], createdAt: 1 }), idea({ id: "y", votes: ["a", "b"], createdAt: 0 }), idea({ id: "z", votes: ["c"], createdAt: 5 })];
    expect(sortIdeas(list).map((i) => i.id)).toEqual(["y", "z", "x"]);
  });

  it("toggles an upvote", () => {
    expect(toggleUpvote({ votes: ["a"] }, "b")).toEqual(["a", "b"]);
    expect(toggleUpvote({ votes: ["a", "b"] }, "a")).toEqual(["b"]);
  });

  it("spots the same place pasted twice", () => {
    const list = [idea({ id: "x", title: "Murugan Idli Shop, Madurai", link: "https://maps.app.goo.gl/AbC" })];
    expect(findDuplicate(list, "murugan idli shop  madurai", null)?.id).toBe("x");
    expect(findDuplicate(list, "Something else", "https://maps.app.goo.gl/AbC/?g_st=iw")?.id).toBe("x");
    expect(findDuplicate(list, "Something else", "https://maps.app.goo.gl/Other")).toBeUndefined();
    expect(findDuplicate(list, "Murugan Idli Shop, Madurai", null, "x")).toBeUndefined();
  });
});

describe("Promote to Day", () => {
  it("adds a stop at the chosen time, with the pin from a Maps link", () => {
    const i = idea({ title: "Pamban Photo Stop", link: "https://maps.google.com/?q=9.28,79.31" });
    const r = promoteIdea(days, i, 2, "15:30", "Priya");
    expect(r.days[1].stops.map((s) => s.place)).toEqual(["Srirangam Darshan", "Pamban Photo Stop", "Pamban Bridge"]);
    const stop = r.days[1].stops[1];
    expect(stop).toMatchObject({ time: "15:30", note: "Suggested by Priya", coords: { lat: 9.28, lng: 79.31 } });
    expect(stop.chips?.[0].text).toBe("💡 Group idea");
    expect(r.pin).toEqual({ kind: "stop", day: 2, stopId: stop.id });
    expect(promotedDay(r.days, { promoted: r.pin })).toBe(2);
    expect(days[1].stops).toHaveLength(2);
  });

  it("moves the same stop when promoted again", () => {
    const first = promoteIdea(days, idea(), 2, "05:30");
    const moved = promoteIdea(first.days, idea({ promoted: first.pin }), 3, "bad");
    expect(moved.pin.kind === "stop" && moved.pin.stopId).toBe(first.pin.kind === "stop" && first.pin.stopId);
    expect(moved.days[1].stops).toHaveLength(2);
    expect(moved.days[2].stops[0]).toMatchObject({ place: "Dhanushkodi Sunrise Point", time: "10:00" });
  });

  it("makes a Stay idea the day's stay and gives the old day its stay back on a move", () => {
    const stay = idea({ title: "Sea-View Homestay", category: "Stay" });
    const r = promoteIdea(days, stay, 2, "");
    expect(r.days[1].stay).toBe("Sea-View Homestay");
    expect(r.pin).toEqual({ kind: "stay", day: 2, prev: "Rameswaram", value: "Sea-View Homestay" });
    const moved = promoteIdea(r.days, { ...stay, promoted: r.pin }, 3, "");
    expect(moved.days[1].stay).toBe("Rameswaram");
    expect(moved.days[2].stay).toBe("Sea-View Homestay");
    expect(moved.pin).toMatchObject({ day: 3, prev: null });
  });

  it("knows when the schedule no longer shows it", () => {
    const r = promoteIdea(days, idea(), 2, "05:30");
    const gone = r.days.map((d) => ({ ...d, stops: d.stops.filter((s) => s.place !== "Dhanushkodi Sunrise Point") }));
    expect(promotedDay(gone, { promoted: r.pin })).toBeNull();
    expect(promotedDay(days, { promoted: { kind: "stay", day: 2, prev: null, value: "Other" } })).toBeNull();
    expect(promotedDay(days, { promoted: null })).toBeNull();
  });

  it("renames what it put on the schedule unless someone changed it", () => {
    const r = promoteIdea(days, idea(), 2, "05:30");
    const promoted = idea({ promoted: r.pin });
    const renamed = retitlePromoted(r.days, promoted, "Dhanushkodi Beach");
    expect(renamed?.days[1].stops.some((s) => s.place === "Dhanushkodi Beach")).toBe(true);
    const edited = r.days.map((d) => ({ ...d, stops: d.stops.map((s) => (s.place === "Dhanushkodi Sunrise Point" ? { ...s, place: "Ghost town" } : s)) }));
    expect(retitlePromoted(edited, promoted, "Dhanushkodi Beach")).toBeNull();
    const stay = promoteIdea(days, idea({ category: "Stay", title: "Homestay" }), 1, "");
    expect(retitlePromoted(stay.days, idea({ category: "Stay", title: "Homestay", promoted: stay.pin }), "Sea Homestay")?.pin).toMatchObject({ value: "Sea Homestay" });
  });
});

describe("Make Poll", () => {
  const ideas = [
    idea({ id: "me", title: "Rameswaram Sea-View Homestay", category: "Stay", memberId: "aarav", votes: ["aarav"] }),
    idea({ id: "r1", title: "Daiwik Hotel", category: "Stay", memberId: "rohan", votes: ["rohan", "priya"] }),
    idea({ id: "r2", title: "Brindavan Residency", category: "Stay", memberId: "priya" }),
    idea({ id: "r3", title: "In a poll", category: "Stay", pollId: "p1" }),
    idea({ id: "r4", title: "Old poll", category: "Stay", pollId: "gone", createdAt: -1 }),
    idea({ id: "f", title: "Murugan Idli", category: "Food" }),
  ];
  const name = (id: string) => id[0].toUpperCase() + id.slice(1);

  it("drafts this idea plus same-category rivals by upvotes", () => {
    const d = pollDraft(ideas[0], ideas, days, name, ["p1"]);
    expect(d.question).toBe("Which stay should we book?");
    expect(d.category).toBe("Stay");
    expect(d.options.map((o) => o.text)).toEqual(["Rameswaram Sea-View Homestay", "Daiwik Hotel", "Brindavan Residency", "Old poll"]);
    expect(d.options[1].note).toBe("Idea from Rohan · 2 upvotes");
    expect(d.options[2].note).toBe("Idea from Priya");
    expect(d.ideaIds).toEqual(["me", "r1", "r2", "r4"]);
  });

  it("leaves a blank option when the idea has no rivals and maps Sightseeing to Activity", () => {
    const d = pollDraft(idea({ id: "s" }), [idea({ id: "s" })], days, name);
    expect(d.category).toBe("Activity");
    expect(d.options).toHaveLength(2);
    expect(d.options[1]).toEqual({ text: "", note: "" });
  });

  it("skips ideas already on the schedule", () => {
    const r = promoteIdea(days, ideas[1], 1, "");
    const d = pollDraft(ideas[0], [ideas[0], { ...ideas[1], promoted: r.pin }, ideas[2]], r.days, name);
    expect(d.ideaIds).toEqual(["me", "r2"]);
  });

  it("marks only ideas whose name survived as an option", () => {
    const poll = { options: [{ id: "1", text: "rameswaram sea-view homestay" }, { id: "2", text: "Something new" }] };
    expect(ideasInPoll(poll, ideas, ["me", "r1"]).map((i) => i.id)).toEqual(["me"]);
  });
});
