/**
 * A small XML reader for GPX and KML files. It is not the browser's DOMParser on purpose: the same
 * code then runs on the phone and in the unit tests (which have no browser), so the tests check
 * what ships. It reads elements, attributes, text, CDATA and the standard entities, drops
 * namespace prefixes ("gx:coord" reads as "coord"), skips comments, processing instructions and
 * DOCTYPE, and gives back what it has when a file is cut short.
 */

export interface XmlNode {
  /** Tag name without its namespace prefix */
  name: string;
  attrs: Record<string, string>;
  kids: XmlNode[];
  /** The element's own text (not its children's), entities decoded */
  text: string;
}

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

export function decodeEntities(s: string): string {
  if (!s.includes("&")) return s;
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (whole, body: string) => {
    if (body[0] === "#") {
      const code = body[1] === "x" || body[1] === "X" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
    return NAMED[body] ?? whole;
  });
}

const local = (name: string) => name.slice(name.indexOf(":") + 1);

const TOKEN = /<!--[\s\S]*?(?:-->|$)|<!\[CDATA\[([\s\S]*?)(?:\]\]>|$)|<\?[\s\S]*?(?:\?>|$)|<![^>\[]*(?:\[[\s\S]*?\])?[^>]*>|<\/\s*([^\s>]+)\s*>|<([^\s/>!?]+)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)|</g;
const ATTR = /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

/** The root element. Throws when the text holds no element at all. */
export function parseXml(src: string): XmlNode {
  const top: XmlNode = { name: "", attrs: {}, kids: [], text: "" };
  const stack: XmlNode[] = [top];
  TOKEN.lastIndex = 0;
  const text = src.charCodeAt(0) === 0xfeff ? src.slice(1) : src;
  let m: RegExpExecArray | null;
  while ((m = TOKEN.exec(text))) {
    const here = stack[stack.length - 1];
    if (m[1] !== undefined) here.text += m[1];
    else if (m[2] !== undefined) {
      // Close the nearest open element of that name; a stray close tag is ignored
      const name = local(m[2]);
      for (let i = stack.length - 1; i > 0; i--)
        if (stack[i].name === name) {
          stack.length = i;
          break;
        }
    } else if (m[3] !== undefined) {
      const node: XmlNode = { name: local(m[3]), attrs: {}, kids: [], text: "" };
      if (m[4]) {
        ATTR.lastIndex = 0;
        let a: RegExpExecArray | null;
        while ((a = ATTR.exec(m[4]))) node.attrs[local(a[1])] = decodeEntities(a[2] ?? a[3] ?? "");
      }
      here.kids.push(node);
      if (!m[5]) stack.push(node);
    } else if (m[6] !== undefined && stack.length > 1) here.text += decodeEntities(m[6]);
  }
  const root = top.kids[0];
  if (!root) throw new Error("No XML element found");
  return root;
}

/** Direct children with that name */
export function kids(node: XmlNode, name: string): XmlNode[] {
  return node.kids.filter((k) => k.name === name);
}

export function kid(node: XmlNode, name: string): XmlNode | undefined {
  return node.kids.find((k) => k.name === name);
}

/** Every descendant with that name, in document order */
export function all(node: XmlNode, name: string, out: XmlNode[] = []): XmlNode[] {
  for (const k of node.kids) {
    if (k.name === name) out.push(k);
    all(k, name, out);
  }
  return out;
}

export function textOf(node: XmlNode | undefined): string {
  return node ? node.text.trim() : "";
}
