"""Before a stand-in build: the phone's own parts (alerts, Back button) and the server are replaced by window.__push, __app and __call, so the app's code around them runs as it is. A signal can be taken away with window.__noSignal."""
import re, pathlib
def sub(p, pairs):
    f = pathlib.Path(p); s = f.read_text()
    for a, b in pairs: s, n = re.subn(a, b, s); print(p, n, a[:60])
    f.write_text(s)
W = "(window as any)"
sub("lib/push.ts", [
    (r'import\("@capacitor/push-notifications"\)', f"Promise.resolve({W}.__push)"),
    (r'(\w+\(\) && )?repo\(\)\.kind === "firebase"', f"(!!{W}.__push)"), (r'repo\(\)\.kind !== "firebase"', f"(!{W}.__call)"), (r'!isNative\(\)', f"!{W}.__push"),
    (r'await callFunction\(', f"await {W}.__call("), (r'(?<![.\w])callFunction\(', f"{W}.__call("),
    (r'(async function saveToken\([^)]*\) \{)', r'\1 ' + f"({W}.__tokens ??= []).push((add ? '+' : '-') + value);"),
])
s = pathlib.Path("lib/native.ts"); t = s.read_text()
i = t.index("export async function installBackButton"); t = t[:i] + t[i:].replace("if (!isNative()) return () => {};", "", 1).replace('await import("@capacitor/app")', f"({W}.__app ?? {{ App: {{ addListener: async () => ({{ remove() {{}} }}) }} }})", 1); s.write_text(t)
sub("lib/repo/local.ts", [(r'(async findTripByCode\([^{]*\{)', r'\1 ' + f'if ({W}.__noSignal) throw new Error("no signal");'), (r'(async removeJoinRequest\([^{]*\{)', r'\1 ' + f'if ({W}.__noSignal) throw new Error("no signal");')])
