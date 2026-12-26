// UI: small helpers for building the page without HTML strings.

export function el(tag, options = {}, children = []) {
  const node = document.createElement(tag);
  if (options.className) node.className = options.className;
  if (options.text !== undefined) node.textContent = options.text;
  for (const [name, value] of Object.entries(options.attrs || {})) node.setAttribute(name, String(value));
  for (const child of children) node.append(child);
  return node;
}

export const byId = (id) => document.getElementById(id);
export const clear = (node) => node.replaceChildren();
