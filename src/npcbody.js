import * as THREE from 'three';

const VERT_DECL = [
  'attribute float aPart;',
  'attribute float aLimb;',
  'attribute vec3 aPants;',
  'attribute vec3 aSkin;',
  'attribute vec3 aHair;',
  'attribute vec4 aPose;',
  'attribute vec4 aPose2;',
  'uniform float uNpcTime;',
  'varying float vNpcFade;',
  'mat3 npcRx( float a ) { float c = cos( a ), s = sin( a ); return mat3( 1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c ); }',
  'mat3 npcRy( float a ) { float c = cos( a ), s = sin( a ); return mat3( c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c ); }',
  'mat3 npcRz( float a ) { float c = cos( a ), s = sin( a ); return mat3( c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0 ); }',
  'vec3 npcPivot() {',
  '  if ( aLimb < 0.5 || aLimb > 6.5 ) return vec3( 0.0 );',
  '  if ( aLimb < 2.5 ) return vec3( aLimb < 1.5 ? 0.09 : -0.09, 0.86, 0.0 );',
  '  if ( aLimb < 4.5 ) return vec3( aLimb < 3.5 ? 0.25 : -0.25, 1.42, 0.0 );',
  '  return vec3( 0.0, 1.5, 0.0 );',
  '}',
  'mat3 npcRot() {',
  '  if ( aLimb < 0.5 || aLimb > 6.5 ) return mat3( 1.0 );',
  '  float sw = sin( aPose.x );',
  '  if ( aLimb < 2.5 ) return npcRx( sw * aPose.y * ( aLimb < 1.5 ? 1.0 : -1.0 ) - aPose.w * 1.45 );',
  '  if ( aLimb < 4.5 ) {',
  '    float a = sw * aPose.z * ( aLimb < 3.5 ? -1.0 : 1.0 ) - aPose.w * 0.35;',
  '    if ( aLimb > 3.5 ) return npcRz( -aPose2.x * ( 2.5 + 0.3 * sin( uNpcTime * 11.0 ) ) ) * npcRx( a * ( 1.0 - aPose2.x ) );',
  '    return npcRx( a );',
  '  }',
  '  return npcRy( aPose2.y );',
  '}',
  'vec3 npcPose( vec3 p ) {',
  '  if ( ( aLimb > 5.5 && aLimb < 6.5 && mod( aPose2.w, 2.0 ) < 0.5 ) || ( aLimb > 6.5 && aPose2.w < 1.5 ) ) return vec3( 0.0, 1.0, 0.0 );',
  '  vec3 pv = npcPivot();',
  '  return npcRot() * ( p - pv ) + pv;',
  '}',
].join('\n');

const FRAG_DECL = [
  'varying float vNpcFade;',
  'float npcHash( vec2 p ) { return fract( sin( dot( floor( p ), vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ); }',
].join('\n');

const FADE = '#include <clipping_planes_fragment>\nif ( vNpcFade < 0.999 && vNpcFade < npcHash( gl_FragCoord.xy ) ) discard;';

const time = { value: 0 };

function patch(shader, colors) {
  shader.uniforms.uNpcTime = time;
  let v = shader.vertexShader
    .replace('#include <common>', '#include <common>\n' + VERT_DECL)
    .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = npcPose( transformed );\nvNpcFade = aPose2.z;');
  if (colors) {
    v = v
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = npcRot() * objectNormal;')
      .replace('#include <color_vertex>', '#include <color_vertex>\nvColor.rgb = aPart < 0.5 ? instanceColor.rgb : aPart < 1.5 ? aPants : aPart < 2.5 ? aSkin : aPart < 3.5 ? aHair : color.rgb;');
  }
  shader.vertexShader = v;
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\n' + FRAG_DECL)
    .replace('#include <clipping_planes_fragment>', FADE);
}

function merge(parts) {
  const pos = [], nor = [], col = [], part = [], limb = [];
  const c = new THREE.Color();
  for (const [g0, p, l, hex = '#ffffff'] of parts) {
    const g = g0.toNonIndexed();
    c.set(hex);
    pos.push(...g.attributes.position.array);
    nor.push(...g.attributes.normal.array);
    for (let i = 0; i < g.attributes.position.count; i++) {
      col.push(c.r, c.g, c.b);
      part.push(p);
      limb.push(l);
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  out.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1));
  out.setAttribute('aLimb', new THREE.Float32BufferAttribute(limb, 1));
  return out;
}

function bodyGeometry() {
  const parts = [
    [new THREE.CylinderGeometry(0.19, 0.16, 0.6, 8).translate(0, 1.17, 0), 0, 0],
    [new THREE.CylinderGeometry(0.165, 0.16, 0.14, 8).translate(0, 0.87, 0), 1, 0],
    [new THREE.SphereGeometry(0.135, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55).translate(0, 1.655, -0.012), 3, 5],
    [new THREE.BoxGeometry(0.25, 0.32, 0.07).translate(0, 1.5, -0.1), 3, 6],
    [new THREE.BoxGeometry(0.3, 0.38, 0.14).translate(0, 1.2, -0.22), 4, 7, '#4a4f58'],
    [new THREE.CylinderGeometry(0.05, 0.05, 0.1, 6).translate(0, 1.5, 0), 2, 5],
    [new THREE.SphereGeometry(0.125, 10, 7).translate(0, 1.64, 0), 2, 5],
  ];
  for (const s of [1, -1]) {
    const leg = s > 0 ? 1 : 2, arm = s > 0 ? 3 : 4;
    parts.push(
      [new THREE.CylinderGeometry(0.075, 0.065, 0.78, 6).translate(0.09 * s, 0.47, 0), 1, leg],
      [new THREE.BoxGeometry(0.12, 0.08, 0.25).translate(0.09 * s, 0.04, 0.04), 5, leg, '#2a2b30'],
      [new THREE.CylinderGeometry(0.055, 0.048, 0.5, 6).translate(0.25 * s, 1.17, 0), 0, arm],
      [new THREE.SphereGeometry(0.055, 6, 4).translate(0.25 * s, 0.89, 0), 2, arm],
    );
  }
  return merge(parts);
}

function umbrellaGeometry() {
  return merge([
    [new THREE.ConeGeometry(0.62, 0.32, 8, 1, true).translate(0, 2.1, 0), 0, 0],
    [new THREE.CylinderGeometry(0.015, 0.015, 0.75, 4).translate(0, 1.75, 0), 0, 0],
  ]);
}

export function makeBodies(paint, max) {
  const geo = bodyGeometry();
  const attrs = {};
  for (const [name, size] of [['aPants', 3], ['aSkin', 3], ['aHair', 3], ['aPose', 4], ['aPose2', 4]]) {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(max * size), size);
    a.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute(name, a);
    attrs[name] = a;
  }
  const mat = paint(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }));
  const paintCompile = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    paintCompile(shader, renderer);
    patch(shader, true);
  };
  mat.customProgramCacheKey = () => 'paint-npc';
  const people = new THREE.InstancedMesh(geo, mat, max);
  const depth = new THREE.MeshDepthMaterial();
  depth.onBeforeCompile = (shader) => patch(shader, false);
  depth.customProgramCacheKey = () => 'npc-depth';
  people.customDepthMaterial = depth;
  const col = new THREE.Color();
  for (let i = 0; i < max; i++) people.setColorAt(i, col.set('#ffffff'));
  people.instanceColor.setUsage(THREE.DynamicDrawUsage);
  const umbrellas = new THREE.InstancedMesh(umbrellaGeometry(), paint(new THREE.MeshStandardMaterial({ roughness: 0.6, side: THREE.DoubleSide })), max);
  for (let i = 0; i < max; i++) umbrellas.setColorAt(i, col.set('#ffffff'));
  umbrellas.instanceColor.setUsage(THREE.DynamicDrawUsage);
  for (const m of [people, umbrellas]) {
    m.castShadow = true;
    m.frustumCulled = false;
    m.count = 0;
  }
  const m4 = new THREE.Matrix4();
  let n = 0, u = 0;
  return {
    people,
    umbrellas,
    begin(t) {
      time.value = t;
      n = 0;
      u = 0;
    },
    add(matrix, look, pose, umbrella) {
      if (n >= max) return;
      people.setMatrixAt(n, matrix);
      people.instanceColor.setXYZ(n, look.shirt.r, look.shirt.g, look.shirt.b);
      attrs.aPants.setXYZ(n, look.pants.r, look.pants.g, look.pants.b);
      attrs.aSkin.setXYZ(n, look.skin.r, look.skin.g, look.skin.b);
      attrs.aHair.setXYZ(n, look.hair.r, look.hair.g, look.hair.b);
      attrs.aPose.setXYZW(n, pose[0], pose[1], pose[2], pose[3]);
      attrs.aPose2.setXYZW(n, pose[4], pose[5], pose[6], look.flags);
      n++;
      if (umbrella) {
        umbrellas.setMatrixAt(u, m4.copy(matrix));
        umbrellas.instanceColor.setXYZ(u, look.umbrella.r, look.umbrella.g, look.umbrella.b);
        u++;
      }
    },
    end() {
      people.count = n;
      umbrellas.count = u;
      people.instanceMatrix.needsUpdate = true;
      people.instanceColor.needsUpdate = true;
      umbrellas.instanceMatrix.needsUpdate = true;
      umbrellas.instanceColor.needsUpdate = true;
      for (const a of Object.values(attrs)) a.needsUpdate = true;
    },
  };
}
