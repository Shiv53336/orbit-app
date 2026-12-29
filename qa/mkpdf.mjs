// A small PDF made here, with words at given places: [x, y, size, text] per page. Made-up plans only.
export function mkpdf(pages) {
  const objs = []; const add = (s) => (objs.push(s), objs.length);
  const font = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"); const kids = []; const parent = pages.length * 2 + 2;
  for (const p of pages) { const body = "BT\n" + p.map(([x, y, z, t]) => `/F1 ${z} Tf 1 0 0 1 ${x} ${y} Tm (${t.replace(/[\\()]/g, "\\$&").replace(/–/g, "\\226").replace(/—/g, "\\227")}) Tj`).join("\n") + "\nET"; const c = add(`<< /Length ${Buffer.byteLength(body)} >>\nstream\n${body}\nendstream`); kids.push(add(`<< /Type /Page /Parent ${parent} 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${font} 0 R >> >> /Contents ${c} 0 R >>`)); }
  add(`<< /Type /Pages /Kids [${kids.map((k) => k + " 0 R").join(" ")}] /Count ${kids.length} >>`); const root = add(`<< /Type /Catalog /Pages ${parent} 0 R >>`);
  let out = "%PDF-1.4\n"; const at = []; objs.forEach((o, i) => { at.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; }); const x = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map((a) => String(a).padStart(10, "0") + " 00000 n \n").join("")}trailer\n<< /Size ${objs.length + 1} /Root ${root} 0 R >>\nstartxref\n${x}\n%%EOF`;
  return Buffer.from(out, "latin1");
}
/** A plan laid out as an agency's: day label beside date and title, tables, two boxes side by side */
export const HILLS = mkpdf([[
  [50, 790, 9, "4 March 2027, Thursday"], [50, 772, 16, "Aravi to Corva by the forest road"], [500, 780, 20, "Day 1"],
  [50, 740, 9, "Distance"], [200, 740, 9, "Driving"], [350, 740, 9, "Night stay"], [50, 726, 10, "180 km"], [200, 726, 10, "4 h 20 min"], [350, 726, 10, "Corva"],
  [50, 700, 12, "Driving legs"], [50, 680, 9, "From"], [200, 680, 9, "To"], [350, 680, 9, "km"], [450, 680, 9, "Driving"],
  [50, 660, 10, "Aravi"], [200, 660, 10, "Belur Hills"], [350, 660, 10, "120"], [450, 660, 10, "2 h 50 min"], [50, 640, 10, "Belur Hills"], [200, 640, 10, "Corva"], [350, 640, 10, "60"], [450, 640, 10, "1 h 30 min"],
  [50, 610, 12, "Detailed schedule"], [50, 590, 10, "5:00 AM"], [170, 590, 10, "Leave Aravi"], [50, 570, 10, "7:00 AM"], [170, 570, 10, "Forest checkpost — the road opens at 6 AM; keep to 30 km/h inside"], [50, 550, 10, "9:30 AM – 12:00 PM"], [170, 550, 10, "Belur Swamy darshan; 1–2 hours on weekends"], [50, 530, 10, "1:00 PM"], [170, 530, 10, "Leave for Corva"], [50, 510, 10, "3:00 PM"], [170, 510, 10, "Corva — check-in"],
  [50, 480, 12, "Temple information"], [50, 460, 9, "Temple"], [200, 460, 9, "Hours"], [400, 460, 9, "Tickets and notes"], [50, 440, 10, "Belur Swamy"], [200, 440, 10, "4:30 AM – 3:30 PM; 6 PM – 9 PM"], [400, 440, 10, "Quick line 150"],
  [50, 400, 11, "Night stay"], [310, 400, 11, "If you leave late"], [50, 384, 9, "Hill View Lodge near the bus stand has parking"], [50, 372, 9, "and meals for the whole group. It is a Saturday,"], [50, 360, 9, "so book the rooms well ahead of the long"], [50, 348, 9, "weekend."], [310, 384.5, 9, "Leaving as late as six does not change the plan."], [310, 373, 9, "If you leave at seven or eight, see the temple"], [310, 361.5, 9, "early tomorrow morning. If you leave after nine,"], [310, 350, 9, "stay the night at Belur Hills."],
  [50, 310, 11, "Remember"], [50, 294, 9, "The forest road is closed from 9 PM to 6 AM."],
]]);
export const LONGPDF = mkpdf(Array.from({ length: 40 }, (_, i) => [[50, 780, 14, `Day ${i + 1}: Town ${i + 1}`], [50, 750, 10, `9:00 AM Old gate ${i + 1}`], [50, 730, 10, "1:00 PM Lunch by the river"]]));
