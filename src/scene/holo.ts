import * as THREE from 'three';
import type { FullDims, GrooveMap } from '../audio/groove';
import type { Holo } from '../catalog/types';
import { rng } from '../rng';
import { canvas } from './art';

/**
 * 盘面上的光学图案，全在胶面自己的着色器里算，所以会跟着唱盘转、跟着主光变，也会被唱臂挡住。
 * hologram：在空白环上刻弧线，灯光下看见的亮点浮在盘面上方。这里直接算视线离线框多近。
 * laser / foil：一块块方向不同的细光栅，光和视线的夹角决定那一块是什么颜色。
 * etched：空白面上磨砂的花纹，没有彩虹。
 * 图案都是自己画的几何形，不是原唱片上的图案。
 */
export interface HoloSpec { kind: Holo['kind']; map: { value: THREE.Texture | null }; box: { value: THREE.Vector4 }; edges: { value: THREE.Vector3[] }; far: { value: number } }

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** 线框：八面晶体、方块、六棱锥，都是 12 条边 */
function wire(seed: string): THREE.Vector3[] {
  const k = Math.floor(rng(seed + 'w')() * 3), at = (n: number, i: number, r: number, y: number) => V(Math.cos(i / n * Math.PI * 2) * r, y, Math.sin(i / n * Math.PI * 2) * r), o: THREE.Vector3[] = [];
  if (k === 0) for (let i = 0; i < 4; i++) o.push(at(4, i, 0.72, 0), at(4, i + 1, 0.72, 0), at(4, i, 0.72, 0), V(0, 1, 0), at(4, i, 0.72, 0), V(0, -1, 0));
  else if (k === 1) for (let i = 0; i < 4; i++) o.push(at(4, i, 0.82, -0.6), at(4, i + 1, 0.82, -0.6), at(4, i, 0.82, 0.6), at(4, i + 1, 0.82, 0.6), at(4, i, 0.82, -0.6), at(4, i, 0.82, 0.6));
  else for (let i = 0; i < 6; i++) o.push(at(6, i, 0.85, -0.5), at(6, i + 1, 0.85, -0.5), at(6, i, 0.85, -0.5), V(0, 1, 0));
  return o;
}
/** 红：有没有刻；绿、蓝：光栅方向的两倍角（这样 0° 和 180° 接得上） */
function pattern(kind: Holo['kind'], seed: string, d: FullDims): THREE.Texture {
  const S = 1536, [c, g] = canvas(S), h = S / 2, k = h / d.far, R = rng(seed + kind), ink = (m: number, a: number) => `rgb(${[m, 0.5 + Math.cos(a * 2) / 2, 0.5 + Math.sin(a * 2) / 2].map(v => Math.round(v * 255)).join()})`; g.fillStyle = '#000'; g.fillRect(0, 0, S, S); g.translate(h, h);
  if (kind === 'foil') for (let i = 0; i < 900; i++) { const a = R() * 7, r = Math.sqrt(R()) * h, x = Math.cos(a) * r, y = Math.sin(a) * r, s = (0.03 + R() ** 2 * 0.13) * h, t = R() * 7; g.fillStyle = ink(0.35 + R() * 0.65, R() * Math.PI); g.beginPath(); for (let j = 0; j < 4; j++) g.lineTo(x + Math.cos(t + j * 1.57 + R()) * s, y + Math.sin(t + j * 1.57 + R()) * s); g.fill(); }
  else if (kind === 'laser') {
    // 一层压一层的扇贝纹，每片几道同心弧；光栅垂直于弧线，转起来亮处沿着弧走
    const n = 16; g.beginPath(); g.arc(0, 0, d.outer * k, 0, 7); g.clip(); for (let q = 0, r = d.outer * 0.98; r > d.label * 0.8; q++) { const s = r * Math.PI / n * 1.16; for (let i = 0; i < n; i++) { const a = (i + q % 2 / 2) / n * Math.PI * 2, x = Math.cos(a) * r * k, y = Math.sin(a) * r * k; g.fillStyle = '#000'; g.beginPath(); g.arc(x, y, s * k, 0, 7); g.fill(); for (const [f, w] of [[0.94, 0.05], [0.76, 0.022], [0.68, 0.022], [0.46, 0.09], [0.2, 0.035]]) for (let j = 0; j < 40; j++) { const t = j / 40 * Math.PI * 2; g.strokeStyle = ink(1, -t); g.lineWidth = w * s * k; g.beginPath(); g.arc(x, y, f * s * k, t - 0.09, t + 0.09); g.stroke(); } } r -= s * 0.78; }
  } else {
    // 玫瑰线：一根线绕着空白面来回走
    const p = 7 + Math.floor(R() * 5) * 2, m = (d.label + d.outer) / 2, w = (d.outer - d.label) * 0.44; g.strokeStyle = ink(1, 0); g.lineWidth = S * 0.0016; for (const f of [1, 0.72, 0.44]) for (let v = 0; v < 3; v++) { g.beginPath(); for (let i = 0; i <= 1440; i++) { const a = i / 1440 * Math.PI * 2, r = m + w * f * Math.sin(p * a + v * 2.09); g.lineTo(Math.cos(a) * r * k, Math.sin(a) * r * k); } g.stroke(); }
  }
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8; return t;
}
export function holoSpec(h: Holo, seed: string, map: GrooveMap, d: FullDims): HoloSpec {
  const flat = h.kind !== 'hologram', blank = !map.bands.length, r0 = d.label + 0.012, r1 = (blank ? d.outer : map.end) - 0.012, w = r1 - r0, size = Math.min(0.32, w * 0.58), n = blank ? 5 : 4;
  return { kind: h.kind, map: { value: flat ? pattern(h.kind, seed, d) : null }, box: { value: new THREE.Vector4(r0, r1, size, n) }, edges: { value: flat ? [] : wire(seed) }, far: { value: d.far } };
}

const RAINBOW = `vec3 rainbow(float x) { vec3 c = 1. - pow(abs((x - vec3(.62, .54, .455)) / vec3(.085, .07, .06)), vec3(2.)); return clamp(c, 0., 1.) + vec3(.25, 0., .35) * clamp(1. - pow(abs((x - .42) / .035), 2.), 0., 1.); }`;
/** 接进胶面的着色器。要在 grooveShader 换掉 map_fragment 之后调用 */
export function etch(s: THREE.WebGLProgramParametersWithUniforms, h: HoloSpec) {
  const img = h.kind === 'hologram', plain = h.kind === 'etched'; Object.assign(s.uniforms, { hBox: h.box, hFar: h.far, ...(img ? { hEdge: h.edges } : { hMap: h.map }) });
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 hP, hEye, hX, hY, hZ;').replace('#include <begin_vertex>', `#include <begin_vertex>
    { mat3 m = mat3(modelViewMatrix); hP = position; hX = m[0]; hY = m[1]; hZ = m[2]; hEye = -transpose(m) * modelViewMatrix[3].xyz; }`);
  const image = `
    float hNear(vec3 o, vec3 d, vec3 a, vec3 b) { vec3 u = b - a, w = o - a; float B = dot(d, u), C = dot(u, u), D = dot(d, w), E = dot(u, w), k = clamp((E - B * D) / max(C - B * B, 1e-5), 0., 1.); vec3 p = a + u * k - o; return length(p - d * dot(p, d)); }
    vec3 hImage(vec3 L) {
      float r = length(hP.xz), win = smoothstep(hBox.x, hBox.x + .015, r) * (1. - smoothstep(hBox.y - .015, hBox.y, r)); if (win <= 0.) return vec3(0.);
      float n = hBox.w, S = hBox.z, a = 6.2831853 / n, f = atan(hP.z, hP.x), i = floor(f / a + .5), c = cos(i * a), s = sin(i * a), px = max(.0016, .5 * length(fwidth(hP))); mat2 turn = mat2(c, -s, s, c);
      vec3 d = normalize(hP - hEye), o = hP; d.xz = turn * d.xz; o.xz = turn * o.xz; o -= vec3((hBox.x + hBox.y) * .5, S * .35, 0.);
      // 弧线刻的像会随光的方位转身
      float g = atan(L.z, L.x) * 2. + i * 1.3; c = cos(g); s = sin(g); mat2 spin = mat2(c, -s, s, c); d.xz = spin * d.xz; o.xz = spin * o.xz; d.xy = mat2(.95, -.31, .31, .95) * d.xy; o.xy = mat2(.95, -.31, .31, .95) * o.xy;
      float m = 0., halo = 0.; for (int j = 0; j < 12; j++) { float q = hNear(o / S, d, hEdge[j * 2], hEdge[j * 2 + 1]) * S; m = max(m, 1. - smoothstep(px * .5, px * 1.5, q)); halo += exp(-q * q / (S * S * .003)); }
      return win * vec3(m * min(1., .0022 / px + .3), halo * .05, 1.);
    }`;
  s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
    varying vec3 hP, hEye, hX, hY, hZ; uniform vec4 hBox; uniform float hFar; ${img ? 'uniform vec3 hEdge[24];' : 'uniform sampler2D hMap;'} vec3 hG; ${RAINBOW}
    vec3 hLocal(vec3 v) { return vec3(dot(v, hX), dot(v, hY), dot(v, hZ)); }`)
    .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>${img ? image : ''}
    #undef RE_Direct
    #define RE_Direct( l, P, N, V, C, M, R ) { RE_Direct_Physical( l, P, N, V, C, M, R ); R.directSpecular += hLight( l, V ); }
    vec3 hLight(IncidentLight l, vec3 v) {
      vec3 L = hLocal(l.direction), E = hLocal(v); if (L.y <= .02 || E.y <= .02) return vec3(0.); vec2 q = L.xz + E.xz; float up = L.y + E.y;
      ${plain ? 'return vec3(0.);' : img ? `float tilt = dot(q, q) / (up * up), at = dot(normalize(hP.xz), normalize(q + 1e-4)), run = length(q) * 1.9 + dot(hP.xz, normalize(q + 1e-4)) * .55; vec3 c = mix(vec3(.9), 1.7 * rainbow(fract(run) * .3 + .38), .38);
      return l.color * exp(-tilt * .55) * smoothstep(.02, .2, L.y) * (c * (hG.x * 1.3 + hG.y) + rainbow(fract(length(hP.xz) * 2.4 + run) * .3 + .38) * hG.z * .06 * pow(abs(at), 20.));` : `float a = .5 * atan(hG.z - .5, hG.y - .5), along = abs(dot(q, vec2(cos(a), -sin(a)))), off = dot(q, vec2(sin(a), cos(a))), w = along * 1.45; vec3 c = rainbow(w) + rainbow(w * .5) * .8 + rainbow(w / 3.) * .5;
      return l.color * hG.x * c * exp(-off * off * 9.) * smoothstep(.02, .3, L.y) * .34;`}
    }`)
    .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
    ${img ? 'hG = hImage(hLocal(directionalLights[0].direction));' : `hG = texture2D(hMap, .5 + .5 * vec2(hP.x, -hP.z) / hFar).rgb; ${plain ? 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.42), hG.x * .6); roughnessFactor = mix(roughnessFactor, .55, hG.x);' : ''}`}`);
}
