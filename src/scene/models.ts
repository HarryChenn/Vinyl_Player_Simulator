import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { again } from '../again';

/** 用 Blender 做好的模型和配套贴图。文件名带内容哈希，下载一次就一直用缓存 */
const GLB = import.meta.glob('../models/*.glb', { eager: true, query: '?url', import: 'default' }) as Record<string, string>, IMG = import.meta.glob(['../models/*.webp', '../models/tex/*.webp'], { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const url = (o: Record<string, string>, n: string) => { const u = o[`../models/${n}`]; if (!u) throw new Error('没有这个文件：' + n); return u; };
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), pics = new THREE.TextureLoader(), shared: Record<string, THREE.Texture> = {}, laying = new Set<Promise<unknown>>();
/** 开场要搬的东西搬到了几成：一个模型算四份，一张贴图算一份 */
let all = 0, here = 0, most = 0;
const count = <T>(w: number, p: Promise<T>) => { const add = () => { here += w; }; all += w; p.then(add, add); return p; };
export const carry = () => { all = here = most = 0; }, carried = () => most = Math.max(most, all ? Math.min(1, here / all) : 0);
/** 贴图。平铺的那种全站共用一份。later：不挡开场的，不算进度 */
export async function picture(n: string, color = true, later = false): Promise<THREE.Texture> { const p = again(() => pics.loadAsync(url(IMG, n + '.webp'))), t = await (later ? p : count(1, p)); if (color) t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; return t; }
export function tile(n: string, color = true): THREE.Texture { if (shared[n]) return shared[n]; const u = url(IMG, `tex/${n}.webp`), t = shared[n] = new THREE.Texture(), job = count(1, again(() => pics.loadAsync(u))).then(x => { t.image = x.image; t.needsUpdate = true; }, () => {}).finally(() => laying.delete(job)); laying.add(job); if (color) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.flipY = false; t.userData.keep = true; return t; }
/** 用到的平铺贴图都到了 */
export const laid = () => Promise.all(laying);
/** 形体，可选配一张环境光遮蔽图（`同名.webp`，用第二套坐标） */
export async function model(n: string, withAo = true): Promise<{ scene: THREE.Group; ao: THREE.Texture | null }> {
  const [g, ao] = await Promise.all([count(4, again(() => loader.loadAsync(url(GLB, n + '.glb')))), withAo ? picture(n, false) : null]); if (ao) { ao.channel = 1; /* 贴图留白是黑的，缩小的那几级会把黑混进边缘，远看就是一圈虚线 */ ao.generateMipmaps = false; ao.minFilter = THREE.LinearFilter; } return { scene: g.scene as THREE.Group, ao };
}

/** 趁空闲先下载：房间、音响和选好的那台唱机，进唱机页时就在缓存里了 */
export const fetchModels = (tt: string) => Promise.all([...['room', 'hifi', 'clock', 'tt-' + tt].map(n => url(GLB, n + '.glb')), ...['room-day', 'hifi', 'clock', 'tt-' + tt, ...['floor', 'oak', 'spines', 'wool', 'cloth', 'art', 'outside', 'brush', 'walnut'].map(n => 'tex/' + n), 'room-lamp', 'room-floor'].map(n => url(IMG, n + '.webp'))].map(u => fetch(u, { priority: 'low' } as RequestInit).then(r => r.blob()).catch(() => null)));

export type Look = THREE.MeshPhysicalMaterialParameters & { /** 拉丝 */ brush?: boolean };
/** 材质按名字配。同一种材质，会亮的键各用各的一份 */
export function surface(LOOKS: Record<string, Look>) {
  const made = new Map<string, THREE.MeshPhysicalMaterial>();
  return {
    get(n: string, own: string, ao: THREE.Texture | null, lit: boolean) {
      const key = `${n}|${own}|${lit}`, got = made.get(key); if (got) return got; const { brush, ...k } = LOOKS[n] ?? (console.warn('没有这种材质', n), {} as Look), m = new THREE.MeshPhysicalMaterial(k); m.name = n;
      // 拉丝只动粗糙度：贴图均值 0.5，所以基数翻倍
      if (brush) { m.roughnessMap = tile('brush', false); m.roughness = Math.min(1, m.roughness * 2); m.anisotropy = 0.55; m.anisotropyRotation = Math.PI / 2; } if (ao && lit) { m.aoMap = ao; m.aoMapIntensity = 1; } made.set(key, m); return m;
    },
    /** 把模型里的网格都换上材质。own 是会跟着手亮起来的那一样东西的名字 */
    dress(o: THREE.Object3D, own: string, ao: THREE.Texture | null) {
      const lit = !o.name.includes('~'), out: THREE.MeshPhysicalMaterial[] = [];
      o.traverse(n => { const m = n as THREE.Mesh; if (!m.isMesh) return; const k = (m.material as THREE.Material).name; m.material = this.get(k, own, ao, lit); m.castShadow = lit && !/^(lamp|led|glass|clear)/.test(k); m.receiveShadow = true; out.push(m.material as THREE.MeshPhysicalMaterial); }); return out;
    },
    lamp(n: string, k: number) { for (const [key, m] of made) if (key.startsWith(n + '|')) m.emissiveIntensity = k; },
  };
}
