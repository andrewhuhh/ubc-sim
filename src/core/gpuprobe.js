// The first-visit tier and whether the browser renders in software, before any world or shader work: the GPU's name
// and a fill-rate measure from the page's one WebGL context (created here on the game's canvas with the attributes
// three.js asks for, so the renderer reuses it). Auto's benchmark (core/framebench.js) refines the tier for the next load.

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

const ATTRS = { alpha: true, depth: true, stencil: false, antialias: false, premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: 'high-performance' };
const SOFTWARE = /swiftshader|llvmpipe|softpipe|basic render|software|microsoft basic/i;
/**
 * Filling FILL_PX squared pixels FILL_PASSES times (8 Mpx) takes an M4 Max 0.3-0.5 ms and SwiftShader on four cloud cores
 * 21-23 ms. The slowest phone GPUs players use (Mali-T760, Mali-G57 MC2, Adreno 613, around 0.5 Gpx/s of flat fill)
 * should need up to about 16 ms. Over SLOW_FILL_MS is only tagged (slowFill); over SOFTWARE_FILL_MS, beyond any of
 * those, counts as software.
 */
const FILL_PX = 1024, FILL_PASSES = 8, SLOW_FILL_MS = 12, SOFTWARE_FILL_MS = 60;

let last = null;
/** What probeGpu found on this page: { gpu, tier, software, slowFill, fill }, or null before it ran or without WebGL2. */
export const gpuProbe = () => last;

/** Milliseconds to fill FILL_PX squared pixels FILL_PASSES times with a flat shader, after one warm-up pass. */
function fillMs(gl) {
  const shader = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  };
  const vs = shader(gl.VERTEX_SHADER, '#version 300 es\nvoid main() { vec2 v = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0; gl_Position = vec4(v, 0.0, 1.0); }');
  const fs = shader(gl.FRAGMENT_SHADER, '#version 300 es\nprecision mediump float; out vec4 o; void main() { o = vec4(fract(gl_FragCoord.xy * 0.01), 0.5, 1.0); }');
  const program = gl.createProgram(), tex = gl.createTexture(), fb = gl.createFramebuffer(), px = new Uint8Array(4);
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.useProgram(program);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, FILL_PX, FILL_PX);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.viewport(0, 0, FILL_PX, FILL_PX);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const t = performance.now();
  for (let i = 0; i < FILL_PASSES; i++) gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const ms = performance.now() - t;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.bindTexture(gl.TEXTURE_2D, null);
  gl.useProgram(null);
  for (const [del, o] of [[gl.deleteFramebuffer, fb], [gl.deleteTexture, tex], [gl.deleteProgram, program], [gl.deleteShader, vs], [gl.deleteShader, fs]]) del.call(gl, o);
  return ms;
}

/**
 * Creates the game canvas's WebGL2 context (with the attributes three.js asks for, so the renderer reuses it) and returns
 * { gpu, tier, software, slowFill, fill }, or null without WebGL2. software: the browser draws on the CPU (hardware
 * acceleration off or a blocked GPU), told by the browser's performance caveat, the renderer's name or a fill (ms) far
 * slower than any GPU's, since some browsers (Brave) mask the name. A software renderer gets the low tier.
 */
export function probeGpu(canvas, touch) {
  const strict = canvas.getContext('webgl2', { ...ATTRS, failIfMajorPerformanceCaveat: true });
  const gl = strict || canvas.getContext('webgl2', { ...ATTRS, failIfMajorPerformanceCaveat: false });
  if (!gl) return null;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const gpu = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || '');
  const fill = Math.round(fillMs(gl) * 10) / 10, software = !strict || SOFTWARE.test(gpu) || fill > SOFTWARE_FILL_MS;
  last = { gpu, tier: software ? 'low' : tierFor(gpu, touch), software, slowFill: fill > SLOW_FILL_MS, fill };
  return last;
}
