const svg = (body, box = '0 0 48 48', extra = '') =>
  `<svg aria-hidden="true" viewBox="${box}" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" ${extra}>${body}</svg>`;
const line = (d, more = '') => `<path d="${d}" ${more}/>`;
const solid = (d, c = 'currentColor') => line(d, `fill="${c}" stroke="none"`);
const tint = (d) => line(d, 'fill="currentColor" fill-opacity=".19"');
const dot = (cx, cy, r, c = 'currentColor') => `<circle cx="${cx}" cy="${cy}" r="${r}" stroke="none" fill="${c}"/>`;
const ring = (cx, cy, r, more = '') => `<circle cx="${cx}" cy="${cy}" r="${r}" ${more}/>`;
const fine = (d) => line(d, 'stroke-width="1.5"');
const cuts = (d) => line(d, 'stroke="var(--tile)"');
const fish = [
  tint('M11 25Q17 12 36 16Q38 27 23 32L13 31 6 39 6 24Z') +
    line('M22 17Q21 8 28 7L29 12M26 18Q23 26 31 28M36 18Q40 16 42 11M15 27L20 24') +
    dot(31.4, 20.5, 1.9) +
    fine('M18 32L16 36 23 33'),
  ring(25, 8, 3) +
    tint('M20 14H30L40 36Q40 40 36 40H12Q8 40 9 36Z') +
    solid('M11 30H37L40 37 37 40H12L9 36Z') +
    line('M19 27L24 21M25 27L28 24M7 15L7 24M4 21L7 24 10 21'),
  solid('M3 29Q9 16 16 16L15 10Q21 10 26 15Q38 15 44 22L29 27 43 30Q37 39 18 36Q8 38 3 33Q12 31 17 26Z') +
    cuts('M18 20Q13 25 19 32M21 33L25 31') +
    dot(32, 21, 2, 'var(--tile)') +
    line('M24 26L28 23M33 12L38 7M40 14L44 12') +
    fine('M8 39Q15 44 23 40T40 40'),
  tint('M20 6H29Q32 6 32 10V38Q32 42 29 42H20Q17 42 17 38V10Q17 6 20 6Z') +
    line('M9 13V35M5 17L9 13 13 17M5 31L9 35 13 31M37 13V35M22 10H27M22 38H27') +
    solid('M19 24Q24 17 28 22L31 20V27L28 25Q24 30 19 24Z'),
  line('M12 40L18 7M12 9L17 10M6 30H9M5 35H8') +
    tint('M18 9Q23 6 30 11Q35 15 42 12L39 27Q33 30 27 26Q22 23 15 24Z') +
    solid('M17 10L24 9 23 17 16 17ZM23 17L30 19 28 26 22 24ZM30 11L36 13 35 20 29 19ZM35 20L41 19 39 27 34 28Z') +
    line('M18 36H38M33 32L38 36 33 40'),
  tint('M6 24L11 22 14 25 12 11Q12 8 16 9L20 21 19 6Q22 3 24 7L26 20 28 8Q31 5 33 10L32 23 37 15Q41 14 41 18L36 32Q35 35 30 38H18Q16 38 12 33Z') +
    line('M18 42H30M14 25L21 29M36 6L40 3M6 9L4 6') +
    fine('M25 28Q32 30 35 26'),
  line('M7 34A19 19 0 1 1 41 34M10 27H14M14 17L17 20M24 13V17M37 27H39') +
    solid('M21 28L36 14 27 32Q22 37 21 28Z') +
    dot(24, 30, 4) +
    line('M13 38H16M21 38H24M29 38H32', 'stroke-width="4"'),
  line('M21 6H30M25 6V11M34 15L38 11M36 9L40 13M13 16Q26 5 37 17T35 38Q25 46 13 38M5 20H16M3 27H13M8 34H15') + solid('M29 15L17 29H24L21 38 34 24H27Z'),
  solid('M32 2L9 26H21L14 46 39 20H27Z') + line('M6 21L13 14M6 28H12M35 31L42 24M31 37L37 37', 'stroke-width="3"') + fine('M18 6L10 13M41 14H34M6 33H11'),
];
const rim = ['M36 3 62 16 66 46 36 69 6 46 10 16Z', 'M36 6A30 30 0 1 1 35.99 6Z', 'M36 2 69 35 57 48 56 52 36 70 3 37 15 24 16 20Z'];
const ornament = [
  'M6 28L2 11 21 9 29 3M66 28L70 11 51 9 43 3M6 50L14 60 20 60 28 67M66 50L58 60 52 60 44 67',
  'M20 7Q29 7 36 1Q43 7 52 7M8 20Q2 23 3 34T13 57M64 20Q70 23 69 34T59 57M20 63Q29 65 36 71Q43 65 52 63',
  'M9 23L22 5 28 5M63 49L50 67 44 67M50 10L67 18 66 26M22 62L5 54 6 46',
];
const glyphs = {
  ready: line('M6 12H18M12 6V18'),
  owned: line('M5 12L10 17 19 7', 'stroke-width="3.2"'),
  locked:
    '<rect x="5.5" y="10" width="13" height="10" rx="2" fill="currentColor" stroke="none"/>' +
    line('M8 10V8a4 4 0 0 1 8 0v2') +
    dot(12, 14.7, 1.45, 'var(--flag)'),
  other: line('M6 18L18 6', 'stroke-width="3"'),
  back: line('M15 5L8 12 15 19'),
  reset: line('M5 6V12H11M5 12A8 8 0 1 1 7 18', 'stroke-width="2"'),
  rod: line('M3 21Q9 4 21 4V12M19 11Q19 15 21 12', 'stroke-width="2"') + ring(10, 15, 3, 'stroke-width="2"'),
  account:
    line('M3 6L12 2 21 6V12Q21 17 12 22Q3 17 3 12Z', 'stroke-width="2"') + line('M10 11V9a2 2 0 1 1 4 0v2', 'stroke-width="1.75"') + solid('M8 11H16V16H8Z'),
  close: line('M6 6L18 18M6 18L18 6'),
};
export const glyph = (k) => svg(glyphs[k], '0 0 24 24');
export function nodeArt(n, state) {
  const k = Math.floor(n / 3),
    final = n % 3 === 2;
  const border = final ? line(ornament[k], 'stroke-width="2"') : '';
  return (
    svg(
      border +
        line(rim[k], `fill="var(--tile)" stroke="var(--rim)" stroke-width="${final ? 3 : 2.5}"`) +
        `<g transform="translate(36,36) scale(.88) translate(-36,-36)">${line(rim[k], 'stroke="var(--rim)" stroke-opacity=".56" stroke-width="1.35"')}</g>` +
        `<g transform="translate(12,12)">${fish[n]}</g>`,
      '0 0 72 72',
      'class="mt-icon"',
    ) + `<span class="mt-flag">${glyph(state)}</span>`
  );
}
export function rod() {
  return svg(
    `<g stroke="var(--ui-brass)">
    ${line('M12 93Q45 2 90 9', 'stroke-width="3.2"')}
    ${line('M12 94L24 65M30 54L35 45', 'stroke-width="8"')}
    ${line('M12 94L24 65M30 54L35 45', 'stroke="var(--ui-tide-grip)" stroke-width="4"')}
    ${line('M18 72L23 74M16 78L21 80M14 84L19 86M24 61L32 64M33 45L38 48M44 33L49 36M60 18L63 21M77 10L79 13', 'stroke-width="2"')}
    ${ring(36, 65, 10, 'fill="var(--ui-tide-reel)" stroke-width="2.4"')}${ring(36, 65, 6, 'stroke="var(--ui-brass)" stroke-width="2"')}${line('M36 65L43 72H50', 'stroke="var(--ui-tide-grip)" stroke-width="3.5"')}
    ${fine('M33 57L49 36 63 21 79 13 90 9')}${ring(90, 9, 4, 'fill="var(--base)" stroke-width="2"')}</g>`,
    '0 0 100 100',
    'class="mt-rod"',
  );
}
export function scene() {
  const trees = Array.from({ length: 42 }, (_, i) => {
    const x = i < 21 ? i * 4 : 400 - (i - 21) * 5,
      y = Math.cos(i * 13.3) * 7;
    const h = 8 + Math.abs(Math.sin(i * 315.26)) * (42 - Math.min(x, 400 - x) * 0.32);
    return `<g transform="translate(${x} ${127 + y}) scale(${h / 30})">${solid('M0 -34L-5 -18 -2 -20 -8 -9 -5 -11 -10 0 9 0 4 -11 8 -9 2 -20 5 -18Z')}</g>`;
  }).join('');
  const waves = Array.from({ length: 66 }, (_, i) => {
    const x = 200 + Math.sin(i * 5.736) * 199,
      y = 136 + ((i * 23) % 57),
      w = 3 + (i % 6) * 3;
    return fine(`M${x} ${y}q${w * 0.5} -1 ${w} 0`);
  }).join('');
  const moon = dot(118, 83, 21, 'var(--ui-brass)') + dot(126, 77, 20, 'var(--base)');
  const salmon = `
  <g transform="translate(151,38) rotate(-7)" stroke-width="1.9">
    ${solid('M-14 103Q1 64 27 43L28 25L41 33Q66 18 88 26L77 32 86 34Q80 43 56 46L50 57 43 50Q20 56 0 88L5 103 -3 98 -19 113Z')}
    ${line('M-2 82Q29 29 79 30M67 29Q61 37 68 40M45 45L36 42 29 46M23 51L18 57M48 40L57 37', 'stroke="var(--base)" stroke-width="2"')}
    ${dot(73, 29, 1.8, 'var(--base)')}${fine('M1 88Q31 67 39 63M3 87Q14 66 7 46M-15 90Q-8 78 -13 65M-9 92L-25 80M-6 45L-4 52M0 32L2 36M17 24L19 32')}
    ${dot(11, 39, 2)}${dot(0, 57, 1.5)}${dot(-16, 51, 2)}${dot(-19, 71, 1.25)}
    </g>`;
  return svg(
    `${moon}
    <g opacity=".16">${solid('M0 70L30 84 51 78 98 109 134 90 152 98 181 114 211 101 222 104 263 65 268 70 277 65 325 105 354 86 400 74V133H0Z')}</g>
    <g opacity=".54">${fine('M0 70L30 84 51 78 98 109 134 90 152 98 181 114 211 101 222 104 263 65 268 70 277 65 325 105 354 86 400 74M241 86L263 65 252 83 259 79 251 93 269 75 274 80 277 65 281 77 289 80M30 100L51 78 46 90 53 85 58 90M339 110L354 86 359 93')}</g>
    <g opacity=".42">${solid('M0 93L59 99 83 111 105 112 136 124 155 131 222 131 255 119 297 112 344 103 400 87V132H0Z')}</g>
    <g opacity=".76">${trees}${solid('M0 112L33 109 60 117 99 131 128 135H0ZM400 104L356 113 334 114 278 132 400 139Z')}</g>
    ${line('M2 132H125M150 135H238M259 132H399M109 138Q120 136 140 138M104 143H129M125 148H139M113 154H127M119 159H126M211 11q6 -2 9 5q2 -5 8 -5M240 24q6 0 8 4q2 -5 6 -5', 'stroke-width="1.55"')}
    <g opacity=".42">${waves}</g>${salmon}
    ${fine('M126 137Q147 131 189 138M133 141Q148 139 161 143T194 141M138 148H183')}
    `,
    '0 0 400 192',
    'class="mt-coast" preserveAspectRatio="xMidYMax slice"',
  );
}
export function sky() {
  return svg(
    Array.from({ length: 112 }, (_, i) => dot(3 + ((i * 79.21) % 312), 4 + ((i * i * 9.8) % 334), (i % 3) * 0.37 + 0.35)).join('') +
      fine('M28 280h9m-4.5 -4v8M260 307h8m-4 -4v8M232 23h8m-4 -4v8M86 113h7m-3.5 -3v6M57 26h10m-5 -5v10'),
    '0 0 320 340',
    'class="mt-sky" preserveAspectRatio="none"',
  );
}
