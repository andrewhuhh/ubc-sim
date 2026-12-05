// Baked world chunks (tools/bake-chunks.mjs, docs/STREAMING.md): the meshes one builder made in one tile, stored
// losslessly. Each mesh's float32 attributes are interleaved, identical vertices are merged into an index, and both
// streams go through meshoptimizer's lossless codecs; the bake gzips the result (decodeChunk inflates it). Layout:
// 'UBCK', u32 header length, header JSON, padding to 4, then the encoded streams. Free of three.js and the DOM, so the
// boot worker can decode.
import { MeshoptDecoder } from '../core/meshopt_decoder.js';

const MAGIC = 0x4b434255;

/**
 * meshes: [{ name, attrs: { name: Float32Array }, sizes: { name: itemSize } }], non-indexed triangle lists.
 * encoder: meshoptimizer's MeshoptEncoder (Node only). Returns the chunk bytes.
 */
export function encodeChunk(meshes, encoder) {
  const head = { v: 1, meshes: [] }, blobs = [];
  let at = 0;
  for (const m of meshes) {
    const names = Object.keys(m.attrs), sizes = names.map((n) => m.sizes[n]), width = sizes.reduce((a, b) => a + b, 0);
    const n = m.attrs[names[0]].length / sizes[0], row = new Float32Array(width), rows = new Map();
    const verts = [], index = new Uint32Array(n);
    for (let v = 0; v < n; v++) {
      let o = 0;
      names.forEach((a, k) => { row.set(m.attrs[a].subarray(v * sizes[k], v * sizes[k] + sizes[k]), o); o += sizes[k]; });
      const key = new Uint32Array(row.buffer).join(',');
      let j = rows.get(key);
      if (j === undefined) { rows.set(key, (j = verts.length)); verts.push(row.slice()); }
      index[v] = j;
    }
    const vb = new Float32Array(verts.length * width);
    verts.forEach((r, j) => vb.set(r, j * width));
    const ev = encoder.encodeVertexBuffer(new Uint8Array(vb.buffer), verts.length, width * 4);
    const ei = encoder.encodeIndexSequence(new Uint8Array(index.buffer), n, 4);
    head.meshes.push({ name: m.name, attrs: names, sizes, verts: verts.length, count: n, vb: [at, ev.length], ib: [at + ev.length, ei.length] });
    blobs.push(ev, ei);
    at += ev.length + ei.length;
  }
  const json = new TextEncoder().encode(JSON.stringify(head)), pad = (4 - ((8 + json.length) % 4)) % 4;
  const out = new Uint8Array(8 + json.length + pad + at), dv = new DataView(out.buffer);
  dv.setUint32(0, MAGIC, true);
  dv.setUint32(4, json.length + pad, true);
  out.set(json, 8);
  out.fill(32, 8 + json.length, 8 + json.length + pad);
  let o = 8 + json.length + pad;
  for (const b of blobs) { out.set(b, o); o += b.length; }
  return out;
}

/** Decode chunk bytes, gzipped or not, into [{ name, index: Uint32Array, attrs: { name: Float32Array }, sizes }]. */
export async function decodeChunk(bytes) {
  await MeshoptDecoder.ready;
  let buf = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (buf[0] === 0x1f && buf[1] === 0x8b) buf = new Uint8Array(await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (dv.getUint32(0, true) !== MAGIC) throw new Error('not a world chunk');
  const len = dv.getUint32(4, true), head = JSON.parse(new TextDecoder().decode(buf.subarray(8, 8 + len))), base = 8 + len;
  if (head.v !== 1) throw new Error('world chunk v' + head.v);
  return head.meshes.map((m) => {
    const width = m.sizes.reduce((a, b) => a + b, 0);
    const vb = new Uint8Array(m.verts * width * 4), ib = new Uint8Array(m.count * 4);
    MeshoptDecoder.decodeVertexBuffer(vb, m.verts, width * 4, buf.subarray(base + m.vb[0], base + m.vb[0] + m.vb[1]));
    MeshoptDecoder.decodeIndexSequence(ib, m.count, 4, buf.subarray(base + m.ib[0], base + m.ib[0] + m.ib[1]));
    const all = new Float32Array(vb.buffer), attrs = {};
    let o = 0;
    m.attrs.forEach((a, k) => {
      const s = m.sizes[k], out = new Float32Array(m.verts * s);
      for (let v = 0; v < m.verts; v++) for (let c = 0; c < s; c++) out[v * s + c] = all[v * width + o + c];
      attrs[a] = out;
      o += s;
    });
    return { name: m.name, index: new Uint32Array(ib.buffer), attrs, sizes: Object.fromEntries(m.attrs.map((a, k) => [a, m.sizes[k]])) };
  });
}
