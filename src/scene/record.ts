import * as THREE from 'three';
import type { Album, Pressing } from '../catalog/types';
import { DIMS, type GrooveMap } from '../audio/groove';
import { buildDust, scratchTexture } from './extras';
import { drawLabel, drawVinyl, grooveProfile } from './art';

export const HALF = 0.011;
const HOLE_45 = 0.191;

function polarRing(r0: number, r1: number, y0: number, y1: number, R: number, seg = 256): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], uv1: number[] = [], nor: number[] = [], tan: number[] = [], idx: number[] = [];
  for (let i = 0; i <= seg; i++) for (const k of [0, 1]) { const a = i / seg * Math.PI * 2, r = k ? r1 : r0, x = Math.cos(a) * r, z = Math.sin(a) * r; pos.push(x, k ? y1 : y0, z); nor.push(0, 1, 0); tan.push(-Math.sin(a), 0, Math.cos(a), 1); uv.push(i / seg, k); uv1.push(0.5 + x / R / 2, 0.5 - z / R / 2); }
  for (let i = 0; i < seg; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('tangent', new THREE.Float32BufferAttribute(tan, 4)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('uv1', new THREE.Float32BufferAttribute(uv1, 2)); g.setIndex(idx); return g;
}
const data1D = (d: Uint8Array, n: number) => { const t = new THREE.DataTexture(d as Uint8Array<ArrayBuffer>, 1, n); t.wrapS = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 16; t.needsUpdate = true; return t; };
export const canvasTex = (c: HTMLCanvasElement) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; return t; };

/** 原点在碟片中心，+y 为奇数面（A/C…），-y 为背面 */
export function buildRecord(a: Album, p: Pressing, discIndex: number, grooves: [GrooveMap, GrooveMap], cover?: CanvasImageSource): THREE.Group {
  const root = new THREE.Group(), D = DIMS[p.size], thick = HALF * (0.75 + Math.min(200, p.weight || 140) / 560), L = p.look;
  const see = L.opacity < 1 || L.colors.includes('#dfe6e4'), hole = p.largeHole ? HOLE_45 : D.hole;
  const vinyl = canvasTex(drawVinyl(1536, L, p.id, a, cover)); vinyl.channel = 1;
  const scr = scratchTexture(p.id); scr.channel = 1; const scratch = new THREE.MeshBasicMaterial({ map: scr, transparent: true, opacity: 0, depthWrite: false }), glows: THREE.MeshPhysicalMaterial[] = [];
  for (const k of [0, 1] as const) {
    const side = p.sides[discIndex * 2 + k], face = new THREE.Group(), prof = grooveProfile(grooves[k], p.id + k);
    const mat = new THREE.MeshPhysicalMaterial({ map: vinyl, roughness: 1, roughnessMap: data1D(prof.rough, prof.n), normalMap: data1D(prof.normal, prof.n), anisotropy: 0.92, anisotropyRotation: Math.PI / 2, clearcoat: 0.25, clearcoatRoughness: 0.18, transparent: see, depthWrite: !see || k === 0, envMapIntensity: 1.1 });
    if (L.style === 'glow') { mat.emissive.set('#8dff7a'); mat.emissiveMap = mat.roughnessMap; mat.emissiveIntensity = 0.12; glows.push(mat); }
    const ring = new THREE.Mesh(polarRing(D.label, D.radius - 0.012, thick, thick, D.radius), mat), bead = new THREE.Mesh(polarRing(D.radius - 0.012, D.radius, thick, 0, D.radius), new THREE.MeshPhysicalMaterial({ map: vinyl, roughness: 0.2, clearcoat: 0.6, transparent: see, side: THREE.DoubleSide }));
    ring.castShadow = !see || L.opacity > 0.5; ring.receiveShadow = true; ring.renderOrder = 2;
    const lab = new THREE.Mesh(polarRing(hole, D.label, thick + 0.0012, thick + 0.0012, D.label, 96), new THREE.MeshStandardMaterial({ roughness: 0.78 }));
    if (side) { const t = canvasTex(drawLabel(a, p, side, discIndex * 2 + k)); t.channel = 1; (lab.material as THREE.MeshStandardMaterial).map = t; }
    lab.receiveShadow = true; lab.castShadow = true; lab.renderOrder = 3; const sm = new THREE.Mesh(polarRing(D.label, D.radius - 0.02, thick + 0.0008, thick + 0.0008, D.radius), scratch); sm.renderOrder = 4; face.add(ring, bead, lab, sm); if (k) face.rotation.z = Math.PI; root.add(face);
  }
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(hole, hole, thick * 2, 48, 1, true), new THREE.MeshStandardMaterial({ color: '#222', side: THREE.BackSide })); root.add(wall);
  const dust = buildDust(D.radius - 0.03, D.label, thick, p.id); root.add(dust);
  Object.assign(root.userData, { scratch, glows, dust });
  root.userData.half = thick; return root;
}
export function disposeTree(o: THREE.Object3D) {
  o.traverse(n => { const m = n as THREE.Mesh; m.geometry?.dispose(); for (const x of [m.material].flat()) if (x) { for (const v of Object.values(x)) if (v instanceof THREE.Texture) v.dispose(); x.dispose(); } }); o.removeFromParent();
}
