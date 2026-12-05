// The first-visit tier, before any world or shader work: the GPU's name from the page's one WebGL context (created
// here on the game's canvas with the attributes three.js asks for, so the renderer reuses it). Auto's benchmark
// (core/framebench.js) refines it for the next load.

/** Renderer-string patterns, first match wins. Integrated and mobile GPUs go low, mid laptop GPUs medium, known discrete GPUs high. */
const RULES = [
  [/swiftshader|llvmpipe|softpipe|basic render|software/i, 'low'],
  [/mali|adreno|powervr|videocore|apple a\d+/i, 'low'],
  [/intel.*\barc\b/i, 'medium'],
  [/intel|\buhd\b|\biris\b|\bhd graphics\b/i, 'low'],
  [/geforce (mx|gt) ?\d|geforce \d{3}m\b/i, 'low'],
  [/max-q/i, 'medium'],
  [/\brtx\b|radeon (rx|pro) ?\d|radeon vii|titan|gtx (1070|1080)|apple m\d+ (pro|max|ultra)/i, 'high'],
  [/\bgtx\b|apple m\d+\b/i, 'medium'],
  [/radeon|vega/i, 'low'],
];

/** The tier for a renderer string. A name it doesn't know (or Safari's masked "Apple GPU") gets medium, or low on touch. */
export function tierFor(name, touch) {
  for (const [re, tier] of RULES) if (re.test(name)) return tier;
  return touch ? 'low' : 'medium';
}

/** Creates the game canvas's WebGL2 context and returns { gpu, tier }, or null without WebGL2. */
export function probeGpu(canvas, touch) {
  const gl = canvas.getContext('webgl2', { alpha: true, depth: true, stencil: false, antialias: false, premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: false });
  if (!gl) return null;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const gpu = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || '');
  return { gpu, tier: tierFor(gpu, touch) };
}
