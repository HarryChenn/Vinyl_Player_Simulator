import * as THREE from 'three';
import type { Album, Pressing } from '../catalog/types';
import { dimsOf, type GrooveMap } from '../audio/groove';
import { outline, SEG, type Rim } from '../catalog/shape';
import { etch, holoSpec, type HoloSpec } from './holo';
import { scratchTexture } from './extras';
import { drawVinyl, grooveProfile } from './art';
import { drawLabel, press } from './label';
import { cropLabel } from './photo';

export const HALF = 0.011;
/** 半个胶厚：越重越厚 */
export const thickOf = (p: Pressing) => p.thick ? p.thick / 200 : HALF * (0.75 + Math.min(200, p.weight || 140) / 560);
const HOLE_45 = 0.191;

function polarRing(r0: number, r1: number, y0: number, y1: number, R: number, seg = SEG): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], uv1: number[] = [], nor: number[] = [], tan: number[] = [], idx: number[] = [];
  for (let i = 0; i <= seg; i++) for (const k of [0, 1]) { const a = i / seg * Math.PI * 2, r = k ? r1 : r0, x = Math.cos(a) * r, z = Math.sin(a) * r; pos.push(x, k ? y1 : y0, z); nor.push(0, 1, 0); tan.push(-Math.sin(a), 0, Math.cos(a), 1); uv.push(i / seg, k); uv1.push(0.5 + x / R / 2, 0.5 - z / R / 2); }
  for (let i = 0; i < seg; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('tangent', new THREE.Float32BufferAttribute(tan, 4)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('uv1', new THREE.Float32BufferAttribute(uv1, 2)); g.setIndex(idx); return g;
}
/** 一圈盘边：位置和朝外的法线，绕 +y 从 +x 向 +z 走 */
interface Edge { x: number; z: number; nx: number; nz: number }
const circle = (R: number): Edge[] => Array.from({ length: SEG }, (_, i) => { const a = i / SEG * Math.PI * 2, x = Math.cos(a), z = Math.sin(a); return { x: x * R, z: z * R, nx: x, nz: z }; });
/** 背面是绕 z 轴翻过去的，左右要对调，两面的边才重合 */
const cut = (rim: Rim[], R: number, back: boolean): Edge[] => { const m = back ? -1 : 1, l = rim.map(p => ({ x: m * Math.cos(p.a) * p.r * R, z: -Math.sin(p.a) * p.r * R, nx: m * p.nx, nz: -p.ny })); return back ? l : l.reverse(); };
/** 异形唱片声槽圆以外的平胶 */
function landRing(edge: Edge[], r0: number, e: number, y: number, R: number): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [], n = edge.length, st = Math.PI * 2 / SEG;
  for (const p of edge) { const a = Math.atan2(p.z, p.x), f = ((a % st) + st) % st, r = r0 * Math.cos(st / 2) / Math.cos(f - st / 2); for (const [x, z] of [[Math.cos(a) * r, Math.sin(a) * r], [p.x - p.nx * e, p.z - p.nz * e]]) { pos.push(x, y, z); nor.push(0, 1, 0); uv.push(0.5 + x / R / 2, 0.5 - z / R / 2); } }
  for (let i = 0; i < n; i++) { const a = i * 2, b = (i + 1) % n * 2; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  return flat(pos, nor, uv, idx);
}
function flat(pos: number[], nor: number[], uv: number[], idx: number[]) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('uv1', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g; }
/** 盘边的圆角，法线跟着弧面走，才接得住光 */
function rimRing(edge: Edge[], R: number, e: number, y: number, arc = 6): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [], w = arc + 1;
  for (const p of edge) for (let j = 0; j < w; j++) { const t = j / arc * Math.PI / 2, d = e * (1 - Math.sin(t)), x = p.x - p.nx * d, z = p.z - p.nz * d, nr = Math.sin(t) / e, ny = Math.cos(t) / y, l = Math.hypot(nr, ny); pos.push(x, y * Math.cos(t), z); nor.push(p.nx * nr / l, ny / l, p.nz * nr / l); uv.push(0.5 + x / R / 2, 0.5 - z / R / 2); }
  for (let i = 0; i < edge.length; i++) for (let j = 0; j < arc; j++) { const a = i * w + j, b = (i + 1) % edge.length * w + j; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  return flat(pos, nor, uv, idx);
}
/** 胶面：V 形声槽里光来回反射，颜色比平面处更深更浓。see：透光的胶只有一部分光在胶里散开，表面高光不受影响；反光越强，透过来的越少 */
function grooveShader(mat: THREE.MeshPhysicalMaterial, see: boolean, holo?: HoloSpec) {
  const smooth = !mat.roughnessMap;
  mat.onBeforeCompile = s => {
    s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      float cut = ${smooth ? '0.' : 'texture2D(roughnessMap, vRoughnessMapUv).a'}, deep = .5 * cut; diffuseColor.rgb = diffuseColor.rgb * (1. - deep) / (1. - diffuseColor.rgb * deep);`);
    if (see) s.fragmentShader = s.fragmentShader.replace('vec3 outgoingLight = totalDiffuse + totalSpecular', `diffuseColor.a = mix(diffuseColor.a * .45 + .1 * cut, 1., smoothstep(.85, 1., diffuseColor.a));
      vec3 outgoingLight = totalDiffuse * diffuseColor.a + totalSpecular * 1.4`).replace('#include <premultiplied_alpha_fragment>', 'gl_FragColor.a = mix(gl_FragColor.a, 1., .9 * dot(gl_FragColor.rgb, vec3(.3, .6, .1)));');
    if (holo) etch(s, holo);
  };
  mat.customProgramCacheKey = () => 'groove' + see + smooth + (holo?.kind ?? ''); mat.premultipliedAlpha = see;
}
/** 光穿过胶体：背后的画面乘上胶色 */
const tintMat = (map: THREE.Texture) => new THREE.ShaderMaterial({ uniforms: { map: { value: map } }, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  vertexShader: 'attribute vec2 uv1; varying vec2 u; void main() { u = uv1; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: 'uniform sampler2D map; varying vec2 u; void main() { vec3 c = linearToOutputTexel(vec4(texture2D(map, u).rgb, 1.)).rgb; float m = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(mix(c, c / max(m, .01) * .96, .65 * smoothstep(.1, .4, m)), 1.); }' });
const data1D = (d: Uint8Array, n: number) => { const t = new THREE.DataTexture(d as Uint8Array<ArrayBuffer>, 1, n); t.wrapS = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 16; t.needsUpdate = true; return t; };
export const canvasTex = (c: HTMLCanvasElement) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; return t; };

/** 原点在碟片中心，+y 为奇数面（A/C…），-y 为背面 */
export function buildRecord(a: Album, p: Pressing, discIndex: number, grooves: [GrooveMap, GrooveMap], cover?: CanvasImageSource, photos: (HTMLImageElement | undefined)[] = []): THREE.Group {
  const root = new THREE.Group(), D = dimsOf(p), thick = thickOf(p), L = p.looks?.[discIndex] ?? p.look;
  const see = L.opacity < 1 || L.colors.includes('#dfe6e4'), hole = p.largeHole ? HOLE_45 : D.hole;
  const vinyl = canvasTex(drawVinyl(1536, L, p.id, a, cover)); vinyl.channel = 1;
  // 两面各一种颜色的，背面另画一张
  const under = L.style === 'sides' ? canvasTex(drawVinyl(256, { ...L, colors: L.colors.slice(1) }, p.id)) : vinyl; under.channel = 1;
  const scr = scratchTexture(p.id); scr.channel = 1; const scratch = new THREE.MeshBasicMaterial({ map: scr, transparent: true, opacity: 0.11, depthWrite: false }), glows: THREE.MeshPhysicalMaterial[] = [], rims: THREE.MeshPhysicalMaterial[] = [], tinted = L.style !== 'black', tint = see ? tintMat(vinyl) : null;
  const shape = p.shape && outline(p.shape), n = discIndex * 2;
  for (const k of [0, 1] as const) {
    const side = p.sides[n + k], face = new THREE.Group(), prof = grooveProfile(grooves[k], p.id + k), skin = k ? under : vinyl;
    const mat = new THREE.MeshPhysicalMaterial({ map: skin, roughness: tinted ? 1 : 0.8, specularIntensity: tinted ? 1 : 0.7, roughnessMap: data1D(prof.rough, prof.n), normalMap: data1D(prof.normal, prof.n), anisotropy: 0.92, anisotropyRotation: Math.PI / 2, ior: 1.54, clearcoat: tinted ? 0.25 : 0.1, clearcoatRoughness: 0.18, transparent: see, depthWrite: !see || k === 0, envMapIntensity: tinted ? 1.35 : 1.1 }); // 资料没写在哪一面时，立体图像放在这张碟的最后一面，激光花纹和镭射两面都有
    const h = p.holo, on = h && (h.side === undefined ? h.kind === 'foil' || (h.kind === 'etched' ? !side?.tracks.length : k === 1) : h.side === n + k), spec = on ? holoSpec(h, p.id + k, grooves[k], D) : undefined;
    grooveShader(mat, see, spec); if (spec?.map.value) mat.userData.holo = spec.map.value;
    if (L.style === 'glow') { mat.emissive.set('#8dff7a'); mat.emissiveMap = mat.roughnessMap; mat.emissiveIntensity = 0.12; glows.push(mat); }
    const line = shape ? cut(shape.rim, D.far, k === 1) : circle(D.radius), ring = new THREE.Mesh(polarRing(D.label, shape ? D.radius : D.radius - 0.012, thick, thick, D.far), mat), edge = new THREE.MeshPhysicalMaterial({ map: skin, roughness: 0.16, ior: 1.54, clearcoat: 0.6, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 2 }), bead = new THREE.Mesh(rimRing(line, D.far, 0.012, thick), edge);
    // 透光的胶像光纤：盘面收进来的光从边缘漏出来，所以边比盘面亮
    if (see) { edge.emissive.set('#fff'); edge.emissiveMap = skin; rims.push(edge); const t = new THREE.Mesh(ring.geometry, tint!); t.renderOrder = 1; face.add(t); }
    if (shape) {
      const lm = new THREE.MeshPhysicalMaterial({ map: skin, roughness: 0.14, ior: 1.54, clearcoat: 0.35, clearcoatRoughness: 0.1, transparent: see, depthWrite: !see || k === 0, envMapIntensity: mat.envMapIntensity }); grooveShader(lm, see);
      if (L.style === 'glow') { lm.emissive.set('#8dff7a'); lm.emissiveIntensity = 0.12; glows.push(lm); }
      const land = new THREE.Mesh(landRing(line, D.radius, 0.012, thick, D.far), lm); land.castShadow = !see; land.receiveShadow = true; land.renderOrder = 2; face.add(land); if (tint) { const t = new THREE.Mesh(land.geometry, tint); t.renderOrder = 1; face.add(t); }
    }
    ring.castShadow = !see; ring.receiveShadow = true; ring.renderOrder = 2;
    // 画胶整面印图，一直印到中心孔，没有纸标芯
    const pic = L.style === 'picture', lab = new THREE.Mesh(polarRing(hole, pic ? D.label + 0.02 : D.label, thick + 0.0012, thick + 0.0012, pic ? D.far : D.label, 96), new THREE.MeshStandardMaterial(pic ? { map: skin, roughness: 0.3 } : { roughness: 0.78 }));
    if (side && !pic) { const shot = photos[n + k], t = canvasTex(shot && cropLabel(shot, 1024) || drawLabel(a, p, side)), m = lab.material as THREE.MeshStandardMaterial; t.channel = 1; m.map = t; m.bumpMap = press(p); m.bumpScale = 7; }
    lab.receiveShadow = true; lab.castShadow = true; lab.renderOrder = 3; const sm = new THREE.Mesh(polarRing(D.label, D.radius - 0.02, thick + 0.0008, thick + 0.0008, D.radius), scratch); sm.renderOrder = 4; face.add(ring, bead, lab, sm); if (k) face.rotation.z = Math.PI; root.add(face);
  }
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(hole, hole, thick * 2, 48, 1, true), new THREE.MeshStandardMaterial({ color: '#222', side: THREE.BackSide })); root.add(wall);
  Object.assign(root.userData, { glows, rims });
  if (see) root.userData.film = { map: vinyl, R: D.far, edge: shape && edgeMap(shape.rim) };
  root.userData.half = thick; return root;
}
/** 沿角度的一圈半径，彩色影子靠它认出外形 */
function edgeMap(rim: Rim[]) {
  const n = 1024, d = new Uint16Array(n), l = rim.length; let j = 0;
  for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * Math.PI * 2; while (j < l - 1 && rim[j + 1].a <= a) j++; const p = rim[j], q = rim[(j + 1) % l], w = q.a > p.a ? q.a - p.a : q.a + Math.PI * 2 - p.a; d[i] = THREE.DataUtils.toHalfFloat(p.r + (q.r - p.r) * (a - p.a) / w); }
  const t = new THREE.DataTexture(d, n, 1, THREE.RedFormat, THREE.HalfFloatType); t.wrapS = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}
export function disposeTree(o: THREE.Object3D) {
  (o.userData.film as { edge?: THREE.Texture } | undefined)?.edge?.dispose(); o.traverse(n => { const m = n as THREE.Mesh; (([m.material].flat()[0]?.userData.holo) as THREE.Texture | undefined)?.dispose(); m.geometry?.dispose(); for (const x of [m.material].flat()) if (x) { for (const v of Object.values(x)) if (v instanceof THREE.Texture && !v.userData.keep) v.dispose(); x.dispose(); } }); o.removeFromParent();
}
