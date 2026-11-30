export const key = (k) => '<kbd class="ui-key">' + k + '</kbd>';

export function card(html, cls = '') {
  const el = document.createElement('div');
  el.className = ('ui-card ' + cls).trim();
  el.innerHTML = html;
  return el;
}

export function meter(cls = '') {
  const el = document.createElement('div');
  el.className = ('ui-meter ' + cls).trim();
  el.append(document.createElement('i'));
  return el;
}

export function setMeter(el, v) {
  el.firstElementChild.style.width = (Math.max(0, Math.min(1, v)) * 100).toFixed(1) + '%';
}
