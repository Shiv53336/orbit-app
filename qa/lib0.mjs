import { writeSync as wr } from "node:fs";
const put = (l) => { let b = Buffer.from(l); while (b.length) { try { b = b.subarray(wr(1, b)); } catch (e) { if (e.code !== "EAGAIN") throw e; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5); } } };
export const b64 = (kind, id, buf) => { const s = buf.toString("base64"); const n = Math.ceil(s.length / 7600); for (let i = 0; i < n; i++) put(`@@${kind}|${id}|${i}|${n}|${s.slice(i * 7600, (i + 1) * 7600)}\n`); };
export const out = (kind, o) => b64("J", kind, Buffer.from(JSON.stringify(o)));
