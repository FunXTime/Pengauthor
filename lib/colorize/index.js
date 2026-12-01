import { parseHTML } from "linkedom";
import armies from "@/config/colors/armies.json";
import organizations from "@/config/colors/organizations.json";
import departments from "@/config/colors/departments.json";

const entities = {
  ...armies,
  ...organizations,
  ...departments
};
const entityNames = Object.keys(entities).sort((a, b) => b.length - a.length);

export function colorizeEntities(html, { colorHeadings = false } = {}) {
  const colored = colorizeAfterReadMore(html);
  return processHeadings(colored, colorHeadings);
}

function colorizeAfterReadMore(html) {
  const moreMatch = html.match(/<!--\s*more\s*-->/i);
  if (!moreMatch) return html;
  const splitIndex = moreMatch.index + moreMatch[0].length;
  const before = html.slice(0, splitIndex);
  const after = html.slice(splitIndex);
  const { document } = parseHTML(`<html><body>${after}</body></html>`);
  const body = document.body;
  for (const name of entityNames) fixCapitalization(document, body, name);
  for (const name of entityNames) colorizeEntity(document, body, name, entities[name]);
  return before + body.innerHTML;
}

function processHeadings(html, shouldColor) {
  const moreMatch = html.match(/<!--\s*more\s*-->/i);
  if (!moreMatch) return html;
  const splitIndex = moreMatch.index + moreMatch[0].length;
  const headings = /(<h([1-6])\b[^>]*>)([\s\S]*?)(<\/h\2>)/gi;
  return html.slice(0, splitIndex) + html.slice(splitIndex).replace(
    headings,
    (heading, open, level, content, close) => {
      const updated = processHeadingContent(content, shouldColor);
      return updated === null ? heading : open + updated + close;
    }
  );
}

function processHeadingContent(content, shouldColor) {
  const { document } = parseHTML(`<html><body>${content}</body></html>`);
  const body = document.body;
  const initialHTML = body.innerHTML;
  for (const name of entityNames) {
    fixHeadingCapitalization(document, body, name);
  }
  if (shouldColor) {
    const regex = entityRegex();
    for (const node of getTextNodes(document, body)) {
      if (findAncestor(node, isProtectedSpan)) continue;
      colorizeTextNode(document, node, regex);
    }
  } else {
    decolorizeHeading(document, body);
  }
  ensureHeadingBold(document, body);
  return body.innerHTML !== initialHTML ? body.innerHTML : null;
}

function ensureHeadingBold(document, root) {
  const textNodes = getTextNodes(document, root).filter((n) => n.nodeValue.trim().length > 0);
  if (!textNodes.length) return;
  if (textNodes.every((node) => findAncestor(node, isBold))) return;
  root.querySelectorAll("strong, b").forEach(unwrap);
  const strongEl = document.createElement("strong");
  strongEl.append(...root.childNodes);
  root.appendChild(strongEl);
}

function entityRegex() {
  const names = entityNames.map(escapeRegExp).join("|");
  return new RegExp(`(?<![A-Za-z0-9])(?:${names})(?![A-Za-z0-9])`, "g");
}

function getTextNodes(document, root) {
  const walker = document.createTreeWalker(root, 4);
  const nodes = [];
  let node;
  while ((node = walker.nextNode())) nodes.push(node);
  return nodes;
}

function colorizeTextNode(document, node, regex) {
  const text = node.nodeValue;
  const matches = [...text.matchAll(regex)];
  if (!matches.length) return false;
  const fragment = document.createDocumentFragment();
  let offset = 0;
  for (const match of matches) {
    if (match.index > offset) fragment.appendChild(
      document.createTextNode(text.slice(offset, match.index))
    );
    fragment.appendChild(createColoredEntity(document, match[0]));
    offset = match.index + match[0].length;
  }
  if (offset < text.length) fragment.appendChild(
    document.createTextNode(text.slice(offset))
  );
  node.replaceWith(fragment);
  return true;
}

function createColoredEntity(document, name) {
  const span = document.createElement("span");
  span.setAttribute("style", `color: ${entities[name]};`);
  const strongEl = document.createElement("strong");
  strongEl.textContent = name;
  span.appendChild(strongEl);
  return span;
}

function fixCapitalization(document, root, name) {
  const regex = boundaryRegex(name, "gi");
  const walker = document.createTreeWalker(root, 4);
  let node;
  while ((node = walker.nextNode())) {
    if (findAncestor(node, isHeading)) continue;
    node.nodeValue = node.nodeValue.replace(regex, name);
  }
}

function fixHeadingCapitalization(document, root, name) {
  const regex = boundaryRegex(name, "gi");
  const walker = document.createTreeWalker(root, 4);
  let node;
  while ((node = walker.nextNode())) {
    node.nodeValue = node.nodeValue.replace(regex, name);
  }
}

function decolorizeHeading(document, root) {
  const regex = entityRegex();
  for (const node of getTextNodes(document, root)) {
    regex.lastIndex = 0;
    if (!regex.test(node.nodeValue)) continue;
    const strongEl = findAncestor(node, isBold);
    if (strongEl && !isAkiraSpan(strongEl)) unwrap(strongEl);
    const colorSpan = findAncestor(node, (el) => isColorSpan(el) && !isAkiraSpan(el));
    if (colorSpan) {
      unwrap(colorSpan);
    } else {
      const akiraColorSpan = findAncestor(node, (el) => isColorSpan(el) && isAkiraSpan(el));
      if (akiraColorSpan) {
        const cleanedStyle = (akiraColorSpan.getAttribute("style") || "")
          .replace(/(?:^|;)\s*color\s*:[^;]+;?/gi, "")
          .trim();
        if (cleanedStyle) akiraColorSpan.setAttribute("style", cleanedStyle);
        else akiraColorSpan.removeAttribute("style");
      }
    }
  }
}

function colorizeEntity(document, root, name, color) {
  const regex = boundaryRegex(name, "g");
  const processed = new Set();
  let isFirst = true;
  let node = findNextMatch(document, root, regex, processed);
  while (node) {
    processed.add(node);
    if (isFirst) applyFirstMention(document, node, color);
    else stripFormatting(node);
    isFirst = false;
    node = findNextMatch(document, root, regex, processed);
  }
}

function findNextMatch(document, root, regex, processed) {
  const walker = document.createTreeWalker(root, 4);
  let node;
  while ((node = walker.nextNode())) {
    if (processed.has(node) || findAncestor(node, isSkippedContainer)) continue;
    regex.lastIndex = 0;
    const match = regex.exec(node.nodeValue);
    if (match) return isolateMatch(document, node, match);
  }
  return null;
}

function isolateMatch(document, node, match) {
  const value = node.nodeValue;
  const start = match.index;
  const end = start + match[0].length;
  const before = value.slice(0, start);
  const after = value.slice(end);
  const entityNode = document.createTextNode(value.slice(start, end));
  const parent = node.parentNode;
  parent.replaceChild(entityNode, node);
  if (after) parent.insertBefore(document.createTextNode(after), entityNode.nextSibling);
  if (before) parent.insertBefore(document.createTextNode(before), entityNode);
  return entityNode;
}

function applyFirstMention(document, node, color) {
  stripFormatting(node);
  const strongEl = document.createElement("strong");
  node.replaceWith(strongEl);
  strongEl.appendChild(node);
  const span = document.createElement("span");
  span.setAttribute("style", `color: ${color};`);
  strongEl.replaceWith(span);
  span.appendChild(strongEl);
}

function stripFormatting(node) {
  const strongEl = findAncestor(node, isBold);
  if (strongEl && strongEl.textContent.trim() === node.nodeValue.trim()) {
    unwrap(strongEl);
  }
  const colorSpan = findAncestor(node, isColorSpan);
  if (colorSpan && colorSpan.textContent.trim() === node.nodeValue.trim()) {
    unwrap(colorSpan);
  }
}

function findAncestor(node, predicate) {
  let el = node.parentElement;
  while (el) {
    if (predicate(el)) return el;
    el = el.parentElement;
  }
  return null;
}

function isHeading(el) {
  return /^h[1-6]$/i.test(el.tagName);
}

function isSkippedContainer(el) {
  const tag = el.tagName.toLowerCase();
  return /^h[1-6]$/.test(tag) || tag === "blockquote";
}

function isAkiraSpan(el) {
  if (el.tagName.toLowerCase() !== "span") return false;
  if (el.classList?.contains("font-akira") || el.classList?.contains("text-akira")) return true;
  return /font-family\s*:\s*['"]?Akira/i.test(el.getAttribute("style") || "");
}

function isProtectedSpan(el) {
  return isColorSpan(el) || isAkiraSpan(el);
}

function isColorSpan(el) {
  return el.tagName.toLowerCase() === "span" && hasTextColor(el);
}

function isBold(el) {
  const tag = el.tagName.toLowerCase();
  return tag === "strong" || tag === "b";
}

function hasTextColor(el) {
  return /(?:^|;)\s*color\s*:/i.test(el.getAttribute("style") || "");
}

function unwrap(el) {
  if (!el.parentNode) return;
  el.replaceWith(...el.childNodes);
}

function boundaryRegex(name, flags) {
  return new RegExp(`(?<![A-Za-z0-9])${escapeRegExp(name)}(?![A-Za-z0-9])`, flags);
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
