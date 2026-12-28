export const b64 = (kind, id, buf) => { const s = buf.toString("base64"); const n = Math.ceil(s.length / 7600); for (let i = 0; i < n; i++) console.log(`@@${kind}|${id}|${i}|${n}|${s.slice(i * 7600, (i + 1) * 7600)}`); };
export const out = (kind, o) => b64("J", kind, Buffer.from(JSON.stringify(o)));
