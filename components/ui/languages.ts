"use client";

import { hasOtherScript, textLanguage } from "@/lib/script";

/**
 * Marks text in other scripts on the page with its language (lib/script.ts), so TalkBack reads it with the right voice,
 * and lays Arabic, Urdu and Hebrew lines out from the right. One place for the whole app: names, notes, lists and
 * messages come from people and plans, on every screen.
 */

const MARK = "data-script";
let hint: string | undefined;
let root: HTMLElement | null = null;

/** The language of the plan that is open (Trip.planLanguage): मराठी and हिंदी share their letters */
export function hintLanguage(name: string | undefined) {
  if (hint === name) return;
  hint = name;
  if (root) for (const el of root.querySelectorAll<HTMLElement>(`[${MARK}]`)) mark(el);
}

const SKIP = "svg, script, style, textarea, [contenteditable], [lang]:not([data-script])";

/** The words written straight into this element, not those of the elements in it */
function ownText(el: HTMLElement): string {
  let s = "";
  for (const n of el.childNodes) if (n.nodeType === Node.TEXT_NODE) s += n.nodeValue;
  return s;
}

/** What the direction belongs on: a word inside a line of the same words gives it to the whole line */
function lineOf(el: HTMLElement): HTMLElement {
  let at = el;
  while (getComputedStyle(at).display === "inline" && at.parentElement && at.parentElement !== root && at.parentElement.textContent === el.textContent && !/flex|grid/.test(getComputedStyle(at.parentElement).display)) at = at.parentElement;
  return at;
}

const lines = new WeakMap<HTMLElement, HTMLElement>();

function clear(el: HTMLElement) {
  if (el.hasAttribute(MARK)) {
    el.removeAttribute(MARK);
    el.removeAttribute("lang");
  }
  const line = lines.get(el);
  if (!line) return;
  lines.delete(el);
  line.removeAttribute("dir");
  line.removeAttribute("data-rtl");
}

function mark(el: HTMLElement) {
  // The page itself says English: only what stands inside the app counts
  const kept = el.closest(SKIP);
  if (kept && root?.contains(kept)) return;
  const text = ownText(el);
  const found = hasOtherScript(text) ? textLanguage(text, hint) : null;
  clear(el);
  if (!found) return;
  el.lang = found.lang;
  el.setAttribute(MARK, "");
  if (!found.rtl) return;
  const line = lineOf(el);
  const { display, textAlign } = getComputedStyle(line);
  // A row's direction is the order of its parts, which stays the app's
  if (line.dir || /flex|grid/.test(display)) return;
  line.dir = "rtl";
  // Set on the left by the row it is in: from the right, as it is read (paper.css). In the middle stays in the middle
  if (textAlign === "left") line.setAttribute("data-rtl", "");
  lines.set(el, line);
}

const TYPED = 'input:not([type]), input[type="text"], input[type="search"], textarea';

function look(node: Node, seen: Set<HTMLElement>) {
  if (node.nodeType === Node.TEXT_NODE) {
    const el = node.parentElement;
    if (el && (hasOtherScript(node.nodeValue ?? "") || el.hasAttribute(MARK))) seen.add(el);
    return;
  }
  if (!(node instanceof HTMLElement)) return;
  // What someone types starts on the side it is read from
  if (node.matches(TYPED) && !node.dir) node.dir = "auto";
  for (const f of node.querySelectorAll<HTMLElement>(TYPED)) if (!f.dir) f.dir = "auto";
  if (!hasOtherScript(node.textContent ?? "")) return;
  const texts = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
  while (texts.nextNode()) if (hasOtherScript(texts.currentNode.nodeValue ?? "")) seen.add(texts.currentNode.parentElement!);
}

export function installLanguages(shell: HTMLElement | null): () => void {
  if (!shell || typeof MutationObserver === "undefined") return () => {};
  root = shell;
  const todo = (from: Iterable<Node>, also: HTMLElement[] = []) => {
    const seen = new Set(also);
    for (const n of from) look(n, seen);
    seen.forEach(mark);
  };
  const watch = new MutationObserver((changes) => {
    const nodes = new Set<Node>();
    const changed: HTMLElement[] = [];
    for (const c of changes) {
      if (c.type === "characterData") nodes.add(c.target);
      else {
        c.addedNodes.forEach((n) => nodes.add(n));
        // Its words were replaced by others, or taken away
        if (c.target instanceof HTMLElement && c.target.hasAttribute(MARK)) changed.push(c.target);
      }
    }
    todo(nodes, changed);
  });
  watch.observe(shell, { subtree: true, childList: true, characterData: true });
  todo([shell]);
  return () => {
    watch.disconnect();
    root = null;
  };
}
