"""For the Trip info checks: three moments that this device's own storage never has, switched on by the test page only. window.__linkUnknown: whether the view-only link is on was never heard. window.__slowCode: the server takes a second and a half to give the invite code. window.__slowSave: a change to the trip takes as long."""
import pathlib
def sub(p, a, b):
    f = pathlib.Path(p); s = f.read_text(); assert a in s, (p, a); f.write_text(s.replace(a, b, 1))
sub("lib/shareLocal.ts", "  const run = () => cb(localShare(tripId));", "  if ((window as any).__linkUnknown) return () => undefined;\n  const run = () => cb(localShare(tripId));")
sub("components/trip/actions.ts", '  if (repo().kind !== "firebase") return trip.code;', '  if ((window as any).__slowCode) await new Promise((r) => setTimeout(r, 1500));\n  if (repo().kind !== "firebase") return trip.code;')
sub("lib/repo/local.ts", "  async updateTrip(tripId: string, patch: TripPatch): Promise<void> {", "  async updateTrip(tripId: string, patch: TripPatch): Promise<void> {\n    if ((window as any).__slowSave) await new Promise((r) => setTimeout(r, 1500));")
