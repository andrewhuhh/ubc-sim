import { splitTerms } from './termdata.js';

/** Text under these is left plain: key caps, links, headings, spans that already carry a colour. */
const SKIP = 'kbd, button, a, svg, h1, h2, h3, h4, .ui-term, .ui-int';

/**
 * Marks the game terms (kit/termdata.js) in the text under `root` as `<span class="ui-term" data-term="tier|grade|mech">`
 * (a tier also takes `data-tier`, its index). Built from text nodes only, so copy never becomes markup. Call it once a
 * surface's copy is in the DOM (tips, guidebook steps, toasts); a surface's own spans and key caps stay as they are.
 */
export function markTerms(root) {
  if (typeof root?.nodeType !== 'number') return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), nodes = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) if (!n.parentElement?.closest(SKIP)) nodes.push(n);
  for (const node of nodes) {
    const parts = splitTerms(node.data);
    if (parts.length === 1 && typeof parts[0] === 'string') continue;
    node.replaceWith(...parts.map((p) => {
      if (typeof p === 'string') return document.createTextNode(p);
      const span = document.createElement('span');
      span.className = 'ui-term';
      span.dataset.term = p.kind;
      if (p.kind === 'tier') span.dataset.tier = p.tier;
      span.textContent = p.text;
      return span;
    }));
  }
}
