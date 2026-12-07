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
  if (colorHeadings) return colorizeHeadings(colorizeAfterReadMore(html));
  return withoutHeadings(html, colorizeAfterReadMore);
}

function withoutHeadings(html, transform) {
  const headings = [];
  const masked = html.replace(/<h([1-6])\b[^>]*>[\s\S]*?<\/h\1>/gi, (heading) => {
    headings.push(heading);
    return `<!--heading-${headings.length - 1}-->`;
  });
  return transform(masked).replace(
    /<!--heading-(\d+)-->/g,
    (placeholder, index) => headings[index]
  );
}

function colorizeHeadings(html) {
  const moreMatch = html.match(/<!--\s*more\s*-->/i);
  if (!moreMatch) return html;
  const splitIndex = moreMatch.index + moreMatch[0].length;
  return html.slice(0, splitIndex) + html.slice(splitIndex).replace(
    /(<h([1-6])\b[^>]*>)([\s\S]*?)(<\/h\2>)/gi,
    (heading, open, level, content, close) => {
      const colored = processHeadingContent(content);
      return colored === null ? heading : open + colored + close;
    }
  );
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

function processHeadingContent(content) {
  const { document } = parseHTML(`<html><body>${content}</body></html>`);
  const body = document.body;
  const regex = entityRegex();
  let changed = unwrapEntityFormatting(document, body);
  for (const node of getTextNodes(document, body)) {
    if (colorizeTextNode(document, node, regex)) changed = true;
  }
  return changed ? body.innerHTML : null;
}

function unwrapEntityFormatting(document, root) {
  let changed = false;
  for (const span of [...root.querySelectorAll("span")]) {
    if (!isColorSpan(span) || !getEntityName(span.textContent)) continue;
    span.replaceWith(document.createTextNode(span.textContent));
    changed = true;
  }
  return changed;
}

function entityRegex() {
  const names = entityNames
    .map((name) => escapeRegExp(name).replace(/\x20/g, "[\\x20\\u00a0]+"))
    .join("|");
  return new RegExp(`(?<![A-Za-z0-9])(?:${names})(?![A-Za-z0-9])`, "gi");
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
  const parent = node.parentNode;
  const insert = (child) => parent.insertBefore(child, node);
  let offset = 0;
  for (const match of matches) {
    if (match.index > offset) {
      insert(document.createTextNode(text.slice(offset, match.index)));
    }
    insert(createColoredEntity(document, match[0]));
    offset = match.index + match[0].length;
  }
  if (offset < text.length) {
    insert(document.createTextNode(text.slice(offset)));
  }
  node.remove();
  return true;
}

function createColoredEntity(document, text) {
  const name = getEntityName(text);
  const span = document.createElement("span");
  span.setAttribute("style", `color: ${entities[name]};`);
  const strongEl = document.createElement("strong");
  strongEl.textContent = name;
  span.appendChild(strongEl);
  return span;
}

function getEntityName(text) {
  const lowered = text.replace(/[\x20\u00a0]+/g, " ").toLowerCase();
  return entityNames.find((name) => name.toLowerCase() === lowered);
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
  const pattern = escapeRegExp(name).replace(/\x20/g, "[\\x20\\u00a0]+");
  return new RegExp(`(?<![A-Za-z0-9])${pattern}(?![A-Za-z0-9])`, flags);
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
