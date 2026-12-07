// A WebGL2 context that draws nothing, for running three.js's WebGLRenderer in Node (tools/unlock-check.mjs): every
// call succeeds, and `calls` counts each GL function by name and `bytes` the bytes handed to uploads.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './browserish.mjs';

const GL = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/glconst.json'), 'utf8'));
const PARAMS = {
  [GL.VERSION]: 'WebGL 2.0', [GL.SHADING_LANGUAGE_VERSION]: 'WebGL GLSL ES 3.00', [GL.VENDOR]: 'stub', [GL.RENDERER]: 'stub',
  [GL.MAX_TEXTURE_IMAGE_UNITS]: 32, [GL.MAX_VERTEX_TEXTURE_IMAGE_UNITS]: 16, [GL.MAX_COMBINED_TEXTURE_IMAGE_UNITS]: 32,
  [GL.MAX_TEXTURE_SIZE]: 8192, [GL.MAX_CUBE_MAP_TEXTURE_SIZE]: 8192, [GL.MAX_3D_TEXTURE_SIZE]: 2048, [GL.MAX_ARRAY_TEXTURE_LAYERS]: 2048,
  [GL.MAX_VERTEX_ATTRIBS]: 16, [GL.MAX_VERTEX_UNIFORM_VECTORS]: 4096, [GL.MAX_VARYING_VECTORS]: 30, [GL.MAX_FRAGMENT_UNIFORM_VECTORS]: 1024,
  [GL.MAX_SAMPLES]: 4, [GL.MAX_RENDERBUFFER_SIZE]: 8192, [GL.MAX_UNIFORM_BUFFER_BINDINGS]: 72, [GL.MAX_DRAW_BUFFERS]: 8, [GL.MAX_COLOR_ATTACHMENTS]: 8,
  [GL.UNIFORM_BUFFER_OFFSET_ALIGNMENT]: 256, [GL.MAX_VIEWPORT_DIMS]: new Int32Array([8192, 8192]),
};
const BYTES = { bufferData: 1, bufferSubData: 2, texImage2D: -1, texSubImage2D: -1, texImage3D: -1, texSubImage3D: -1, compressedTexImage2D: -1, compressedTexSubImage2D: -1 };

/** Size in bytes of an upload call's source: an ArrayBufferView, a canvas or image (4 bytes a pixel), or a storage's width x height x 4. */
function sizeOf(name, args) {
  if (name === 'bufferSubData' && ArrayBuffer.isView(args[2])) return args[4] ? args[4] * args[2].BYTES_PER_ELEMENT : args[2].byteLength - (args[3] || 0) * args[2].BYTES_PER_ELEMENT;
  if (name === 'texSubImage2D' && args.length >= 9) return args[4] * args[5] * 4;
  const view = args.find((a) => ArrayBuffer.isView(a));
  if (view) return view.byteLength;
  const img = args.find((a) => a && typeof a === 'object' && 'width' in a && 'height' in a);
  if (img) return img.width * img.height * 4;
  if (name === 'texStorage2D') return args[3] * args[4] * 4;
  if (name === 'texImage2D' && typeof args[3] === 'number' && typeof args[4] === 'number') return args[3] * args[4] * 4;
  return 0;
}

const SAMPLERS = { sampler2D: GL.SAMPLER_2D, samplerCube: GL.SAMPLER_CUBE, sampler3D: GL.SAMPLER_3D, sampler2DShadow: GL.SAMPLER_2D_SHADOW, sampler2DArray: GL.SAMPLER_2D_ARRAY, usampler2D: GL.UNSIGNED_INT_SAMPLER_2D, isampler2D: GL.INT_SAMPLER_2D };

/** Drops the lines a GLSL preprocessor would (#if, #ifdef, #else and friends over the source's own #defines). */
function preprocess(src) {
  const defs = new Map(), out = [], stack = [];
  const live = () => stack.every((f) => f.on);
  const test = (expr) => {
    const js = expr
      .replace(/defined\s*\(\s*(\w+)\s*\)|defined\s+(\w+)/g, (_, a, b) => (defs.has(a || b) ? '1' : '0'))
      .replace(/\b[A-Za-z_]\w*\b/g, (k) => { const v = defs.get(k); return v === undefined || v === '' ? '0' : /^[-\d.]+$/.test(v) ? v : '0'; });
    try {
      return !!Function('return (' + js + ')')();
    } catch {
      return false;
    }
  };
  for (const line of src.split('\n')) {
    const m = line.match(/^\s*#\s*(\w+)\s*(.*)$/);
    if (!m) {
      if (live()) out.push(line);
      continue;
    }
    const [, d, rest] = m;
    if (d === 'ifdef' || d === 'ifndef' || d === 'if') {
      const on = d === 'if' ? test(rest) : defs.has(rest.trim().split(/\s/)[0]) === (d === 'ifdef');
      stack.push({ on, done: on });
    } else if (d === 'elif') {
      const f = stack.at(-1);
      f.on = !f.done && test(rest);
      f.done ||= f.on;
    } else if (d === 'else') {
      const f = stack.at(-1);
      f.on = !f.done;
      f.done = true;
    } else if (d === 'endif') stack.pop();
    else if (live() && d === 'define') {
      const [, k, v = ''] = rest.match(/^(\w+)(?:\([^)]*\))?\s*(.*)$/) || [];
      if (k) defs.set(k, v.trim());
    } else if (live() && d === 'undef') defs.delete(rest.trim());
  }
  return { text: out.join('\n'), defs };
}

/** The sampler uniforms a program's shaders declare, so three.js binds (and so uploads) the textures it draws with. */
function samplersOf(sources) {
  const out = new Map();
  for (const raw of sources) {
    const { text, defs } = preprocess(raw);
    for (const [, type, name, len] of text.matchAll(/uniform\s+(?:(?:lowp|mediump|highp)\s+)?(\w*sampler\w+)\s+(\w+)\s*(?:\[\s*(\w+)\s*\])?\s*;/g)) {
      if (!(type in SAMPLERS) || out.has(name)) continue;
      const size = len === undefined ? 1 : /^\d+$/.test(len) ? +len : +(defs.get(len) || 0);
      if (size > 0) out.set(name, { name: len === undefined ? name : name + '[0]', size, type: SAMPLERS[type] });
    }
  }
  return [...out.values()];
}

/** A WebGL2 context that draws nothing: `bytes` counts what each upload call sends, `alloc.bytes` what gl.bufferData(target, size) allocates without sending. */
export function stubGL() {
  const calls = new Map(), bytes = new Map(), alloc = { bytes: 0 };
  let id = 0;
  const obj = (kind) => ({ kind, id: ++id, src: '', shaders: [], uniforms: [] });
  const own = {
    canvas: null,
    drawingBufferWidth: 1280,
    drawingBufferHeight: 720,
    drawingBufferColorSpace: 'srgb',
    getContextAttributes: () => ({ alpha: true, antialias: false, depth: true, stencil: false, premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: false }),
    isContextLost: () => false,
    getParameter: (p) => (p in PARAMS ? PARAMS[p] : p === GL.SCISSOR_BOX || p === GL.VIEWPORT ? new Int32Array([0, 0, 1280, 720]) : 0),
    getExtension: (name) => (name === 'KHR_parallel_shader_compile' ? { COMPLETION_STATUS_KHR: 0x91b1 } : name === 'EXT_color_buffer_float' || name === 'OES_texture_float_linear' || name === 'EXT_texture_filter_anisotropic' ? { MAX_TEXTURE_MAX_ANISOTROPY_EXT: 0x84ff, TEXTURE_MAX_ANISOTROPY_EXT: 0x84fe } : null),
    getSupportedExtensions: () => ['EXT_color_buffer_float', 'OES_texture_float_linear', 'EXT_texture_filter_anisotropic', 'KHR_parallel_shader_compile'],
    getShaderPrecisionFormat: () => ({ precision: 23, rangeMin: 127, rangeMax: 127 }),
    getShaderParameter: () => true,
    getProgramParameter: (p, k) => (k === GL.ACTIVE_UNIFORMS ? p.uniforms.length : k === GL.ACTIVE_ATTRIBUTES ? 0 : true),
    shaderSource: (sh, src) => { sh.src = src; },
    attachShader: (p, sh) => { p.shaders.push(sh); },
    linkProgram: (p) => { p.uniforms = samplersOf(p.shaders.map((sh) => sh.src)); },
    getShaderInfoLog: () => '',
    getProgramInfoLog: () => '',
    getShaderSource: () => '',
    getAttribLocation: () => -1,
    getUniformLocation: (p, name) => ({ name }),
    getUniformBlockIndex: () => 0,
    getActiveAttrib: () => null,
    getActiveUniform: (p, i) => p.uniforms[i] || null,
    checkFramebufferStatus: () => GL.FRAMEBUFFER_COMPLETE,
    getError: () => 0,
    fenceSync: () => obj('sync'),
    clientWaitSync: () => GL.ALREADY_SIGNALED,
    getSyncParameter: () => GL.SIGNALED,
    createBuffer: () => obj('buffer'), createTexture: () => obj('texture'), createFramebuffer: () => obj('framebuffer'), createRenderbuffer: () => obj('renderbuffer'),
    createProgram: () => obj('program'), createShader: () => obj('shader'), createVertexArray: () => obj('vao'), createQuery: () => obj('query'), createSampler: () => obj('sampler'),
  };
  const gl = new Proxy(own, {
    get(t, k) {
      if (typeof k !== 'string') return t[k];
      if (k in GL) return GL[k];
      const f = k in t ? t[k] : () => {};
      if (typeof f !== 'function') return f;
      return (...args) => {
        calls.set(k, (calls.get(k) || 0) + 1);
        if (k === 'bufferData' && typeof args[1] === 'number') alloc.bytes += args[1];
        else if (k in BYTES) bytes.set(k, (bytes.get(k) || 0) + sizeOf(k, args));
        return f(...args);
      };
    },
  });
  const canvas = { width: 1280, height: 720, style: {}, addEventListener() {}, removeEventListener() {}, getContext: () => gl, getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }) };
  own.canvas = canvas;
  return { gl, canvas, calls, bytes, alloc };
}
