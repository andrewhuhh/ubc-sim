const wave = (y, x0 = 0, x1 = 240, a = 3) => { let d = 'M' + x0 + ' ' + y; for (let x = x0; x < x1; x += 20) d += ' q5 ' + -a + ' 10 0 t10 0'; return '<path d="' + d + '"/>'; };
const ground = '<path d="M6 104 Q60 100 120 104 T234 102"/>';
const svg = (body) => '<svg viewBox="0 0 240 120" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + body + '</svg>';

export const SKETCH = {
  fishing: svg(wave(96) + '<path d="M18 86h70M22 86v20M44 86v20M66 86v20M86 86v20M60 86l-2-26m0 0-5-12h10zM62 50Q118 0 178 22M178 22l6 70" /><path d="M176 92q10-8 22 0q-12 8-22 0zm22 0 8-6v12z"/><circle cx="214" cy="26" r="10" opacity=".5"/>'),
  foraging: svg(ground + '<path d="M40 104V40M40 60l-14-12M40 52l12-10M40 74l-16-8M196 104V30M196 50l14-10M196 66l-16-10"/><path d="M80 104q0-14-2-20M70 84q10-18 20 0z"/><path d="M118 104q1-20-3-28M98 76q17-26 36 0z"/><path d="M150 104q0-10 2-14M142 90q10-12 20 0z"/><circle cx="110" cy="70" r="2"/><circle cx="122" cy="66" r="2"/>'),
  farm: svg(ground + '<path d="M20 104l10-30h50l10 30M30 74l25-22 25 22M48 104V88h14v16"/><path d="M110 96h110M110 86h110M110 76h110" stroke-dasharray="2 7"/><path d="M130 76v-8M150 76v-10M170 76v-7M190 76v-9M140 86v-7M160 86v-9M180 86v-6M200 86v-8"/>'),
  paintball: svg(ground + '<path d="M50 60h70l10 8H70l-6 18H52l4-18h-6zM120 60v-8h-30v8M70 68v8"/><circle cx="160" cy="56" r="5"/><circle cx="182" cy="50" r="5"/><path d="M196 34q14 6 6 20q14 0 10 14q-12 2-14-6q-10 6-14-6q8-6 12-22z"/>'),
  archery: svg(ground + '<circle cx="180" cy="58" r="30"/><circle cx="180" cy="58" r="20"/><circle cx="180" cy="58" r="10"/><path d="M180 88l-10 16M180 88l10 16M30 30q30 30 0 60M30 30v60M30 60h120M150 60l-8-4M150 60l-8 4M32 60l-6-5M32 60l-6 5"/>'),
  cairn: svg(ground + '<path d="M90 104l8-56h44l8 56M98 48l6-14h32l6 14M112 34v-10h16v10"/><path d="M104 64h32M102 80h36" stroke-dasharray="4 4"/><path d="M180 60l18 30M198 90l6 4M176 56l8-4"/><path d="M40 104V80l12-6 12 6v24"/>'),
  pong: svg(ground + '<path d="M50 70h140l-10 12H60zM120 70v12M70 82v22M170 82v22"/><path d="M120 60v10" stroke-dasharray="2 3"/><circle cx="32" cy="58" r="10"/><path d="M38 66l10 10"/><circle cx="208" cy="58" r="10"/><path d="M202 66l-10 10"/><circle cx="140" cy="40" r="3"/><path d="M60 50q40-30 80-10" stroke-dasharray="3 5"/>'),
  wall: svg(ground + '<path d="M120 104V44h70v60M120 44h70"/><path d="M120 60h70M120 76h70M120 92h70M150 44v16M170 60v16M140 76v16M160 92v12" opacity=".6"/><circle cx="108" cy="54" r="6"/><path d="M108 60l4 18-6 26M110 66l10-8M112 78l8 12"/><path d="M30 100l20-10 20 10" />'),
  stairs: svg(wave(108, 0, 240, 2) + '<path d="M20 100h20v-10h20v-10h20v-10h20v-10h20v-10h20v-10h20v-10h20"/><path d="M200 30l14-16M206 34l20-22M190 28l-4-18" opacity=".7"/>'),
  cards: svg('<path d="M60 30l40-8 14 64-40 8zM104 26h40v66h-40zM150 26l40 8-14 64-40-8"/><path d="M118 40l6 8-6 8-6-8zM78 46q0-8 8-4q8-4 8 4l-8 10z"/><path d="M168 48l6-8 6 8q-6 10-12 0z"/><path d="M30 104h180"/>'),
  stall: svg(ground + '<path d="M40 104V50M200 104V50M30 50l20-24h140l20 24zM30 50q15 12 30 0q15 12 30 0q15 12 30 0q15 12 30 0q15 12 30 0q15 12 30 0"/><path d="M52 80h136v24M70 80v-8h20v8M110 80v-12h18v12M146 80v-6h24v6"/>'),
  bike: svg(ground + '<circle cx="70" cy="80" r="22"/><circle cx="170" cy="80" r="22"/><path d="M70 80l30-36h50l20 36M100 44l20 36h50M120 80l-14-44M96 36h20M150 44l-4-12h14"/>'),
  car: svg(ground + '<path d="M30 88V70l20-6 24-22h80l26 22h22l8 8v16z"/><circle cx="70" cy="90" r="12"/><circle cx="176" cy="90" r="12"/><path d="M82 64l14-16h28v16zM132 64V48h20l16 16z"/>'),
  bus: svg(ground + '<path d="M24 94V36h180l12 20v38z"/><path d="M36 48h28v18H36zM74 48h28v18H74zM112 48h28v18h-28zM150 48h28v18h-28zM186 48h18l8 18h-26z"/><circle cx="62" cy="96" r="10"/><circle cx="172" cy="96" r="10"/><path d="M110 40h40" opacity=".5"/>'),
  swim: svg(wave(70) + wave(86, 0, 240, 2) + '<circle cx="110" cy="58" r="8"/><path d="M118 62q20-20 40-4M102 64q-14 8-26 2"/><path d="M190 30a14 14 0 1 1 .1 0" opacity=".5"/>'),
  dance: svg(ground + '<circle cx="90" cy="40" r="7"/><path d="M90 47l-2 26-10 30M88 73l12 30M90 54l-18-16M90 54l20 6"/><circle cx="160" cy="44" r="7"/><path d="M160 51v24l-12 28M160 75l8 28M160 58l18-14M160 58l-16 8"/><path d="M30 30l6 6M210 26l-6 6M30 70h8M204 64h8" opacity=".6"/>'),
  choir: svg(ground + '<path d="M30 58q90-30 180 0M24 76q96-34 192 0"/><circle cx="55" cy="43" r="6"/><circle cx="85" cy="37" r="6"/><circle cx="115" cy="35" r="6"/><circle cx="145" cy="36" r="6"/><circle cx="175" cy="41" r="6"/><circle cx="200" cy="47" r="6"/><circle cx="45" cy="61" r="6"/><circle cx="72" cy="55" r="6"/><circle cx="168" cy="55" r="6"/><circle cx="195" cy="61" r="6"/><path d="M96 104h48v-10H96zM120 94V80M112 72a8 8 0 1 1 16 0 8 8 0 1 1-16 0M120 82l-14-6M120 82l18-14M138 68l12-12"/>'),
  line: svg('<path d="M10 104V60h40v44M60 104V36h50v68M124 104V50h36v54M172 104V70h48v34"/><path d="M30 60q20-30 45-24M90 36q25-20 52 14M146 50q20-4 40 20" stroke-dasharray="3 5"/><circle cx="196" cy="58" r="6"/><path d="M196 64l-4 10M196 66l8 4"/>'),
  ball: svg(ground + '<circle cx="80" cy="84" r="18"/><path d="M80 66l-8 10 4 12h8l4-12z"/><path d="M150 104V30M150 30h40v26h-40M164 56h26M168 56l4 14h14l4-14" /><circle cx="176" cy="88" r="12"/><path d="M164 88h24M176 76v24"/>'),
  camera: svg(ground + '<path d="M70 40h100a6 6 0 0 1 6 6v44a6 6 0 0 1-6 6H70a6 6 0 0 1-6-6V46a6 6 0 0 1 6-6zM96 40l8-12h32l8 12"/><circle cx="120" cy="68" r="18"/><circle cx="120" cy="68" r="9"/><path d="M156 50h8M30 30l10 10M210 30l-10 10M24 60h12M204 60h12" opacity=".6"/>'),
  hotpot: svg('<path d="M52 62h136q-6 40-44 42H96Q58 102 52 62z"/><path d="M46 62h148M96 104v6h48v-6"/><path d="M78 62q4-14 16-10t18-4 20 2 16 6 12 6"/><path d="M96 38q-8-8 0-16M120 34q-8-8 0-16M144 38q-8-8 0-16" stroke-dasharray="4 4"/><path d="M160 56l34-40M168 58l34-36"/>'),
  cookie: svg('<circle cx="100" cy="64" r="34"/><circle cx="88" cy="52" r="4"/><circle cx="110" cy="58" r="4"/><circle cx="96" cy="76" r="4"/><circle cx="116" cy="80" r="3"/><path d="M160 98V44h40v54M160 56h40"/><path d="M150 98h60"/>'),
};

export function fishSketch(it) {
  if (it.kind !== 'fish') return '<svg viewBox="0 0 120 60" aria-hidden="true"><ellipse class="ink" cx="60" cy="34" rx="30" ry="14"/><path class="line" d="M34 40l-12 10M86 40l12 10M40 28l-10-12M80 28l10-12"/></svg>';
  if (it.model?.t === 'squid') return '<svg viewBox="0 0 120 60" aria-hidden="true"><path class="ink" d="M96 30l14-10-4 10 4 10zM100 30q-8-9-36-7l-6 7 6 7q28 2 36-7zM58 30q-4-6-10-5v10q6 1 10-5z"/><circle class="eye" cx="54" cy="28" r="1.6"/><path class="line" d="M48 27q-14-4-30-2M48 30h-34M48 33q-14 4-30 2M48 28q-18-8-38-6M48 32q-18 8-38 6"/></svg>';
  const m = it.model || {}, h = 10 + Math.min(0.7, m.W || 0.36) * 34, len = 60 + Math.min(4.5, m.len || 3) * 10, x0 = 54 - len / 2, x1 = x0 + len, t = h * 0.5;
  const tail = m.tail === 'round' ? 'q14 ' + -t + ' 16 0q-2 ' + t + ' -16 0z' : 'l14 ' + -t + 'l-5 ' + t + 'l5 ' + t + 'z';
  return '<svg viewBox="0 0 120 60" aria-hidden="true"><path class="ink" d="M' + x0 + ' 30q' + len * 0.45 + ' ' + -h + ' ' + len + ' 0q' + -len * 0.55 + ' ' + h + ' ' + -len + ' 0zM' + x1 + ' 30' + tail + '"/><circle class="eye" cx="' + (x0 + 9) + '" cy="27" r="1.6"/><path class="line" d="M' + (x0 + 18) + ' 23q4 7 0 14"/></svg>';
}

export function fungusSketch(f) {
  const shape = {
    cap: '<path class="ink" d="M10 40q30-40 60 0zM30 40q-2 16-4 24h24q-2-10-4-24"/>',
    shelf: '<path class="ink" d="M14 64V10M14 22q36 0 44 10q-20 8-44 4zM14 42q30 0 36 8q-16 6-36 4z"/>',
    puff: '<path class="ink" d="M18 60q-6-34 22-34t22 34z"/>',
    mane: '<path class="ink" d="M14 30q26-22 52 0v12l-4 14-4-12-4 14-4-14-4 14-4-14-4 14-4-14-4 12z"/>',
    coral: '<path class="ink" d="M40 64V44M40 44l-14-14M40 44l14-16M26 30l-6-10M26 30l6-12M54 28l-6-10M54 28l8-8M40 44V24"/>',
    nest: '<path class="ink" d="M10 52q30 20 60 0q-8-20-30-20t-30 20z"/><circle class="ink" cx="32" cy="44" r="5"/><circle class="ink" cx="46" cy="42" r="5"/>',
  }[f.family] || '';
  return '<svg viewBox="0 0 80 70" aria-hidden="true" style="--wash:' + (f.cap || '#ccc') + '">' + shape + '</svg>';
}
