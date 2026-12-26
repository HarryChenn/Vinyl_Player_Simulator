import * as THREE from 'three';
import { daylight, hourNow, type Light } from './day';
import type { Stain } from './stain';
import { laid, model, picture, tile } from './models';
import scale from '../models/room.json';

/**
 * 听音室。模型和光照都是提前用 Blender 做好、烤好的（`tools/models/room.py`）：
 * 窗光、吊灯、落地灯各一张光照图，这里只按钟点调三者的亮度和颜色再加起来，手机也跑得动。
 */
/** 镜头能待的范围：墙内、桌面以上 */
export const INSIDE = new THREE.Box3(new THREE.Vector3(-15.6, 0.3, -3.05), new THREE.Vector3(18.3, 18.6, 30.4));
/** 能点的东西：吊灯、落地灯是灯，柜子里的唱片是去选片。只有形状，看不见 */
export function roomSpots(): THREE.Object3D[] {
  const g = new THREE.MeshBasicMaterial({ visible: false }), add = (id: string, geo: THREE.BufferGeometry, x: number, y: number, z: number) => { const m = new THREE.Mesh(geo, g); m.position.set(x, y, z); m.userData.hit = id; m.updateMatrixWorld(); return m; };
  return [add('lamp', new THREE.SphereGeometry(2.3, 16, 12), 4.4, 14.4, 6.8), add('lamp', new THREE.CylinderGeometry(1.8, 2, 3.4, 16), 14.6, 6.7, 22.6), ...[[-5, 3.4], [-1.7, 3], [8.6, 3.3]].map(([x, w]) => add('shelf', new THREE.PlaneGeometry(w, 3.3), x, -2.5, 2.8))];
}
const v3 = () => ({ value: new THREE.Vector3() });
type Look = { map?: string; color?: string; rough?: number; metal?: number; /** 木纹、织物深的地方更粗糙 */ grain?: number; bump?: number; double?: boolean };
const LOOKS: Record<string, Look> = {
  wall: { color: '#eae6dd', rough: 0.95 }, trim: { color: '#f3f1eb', rough: 0.42 }, ceil: { color: '#f4f2ed', rough: 1 }, floor: { map: 'floor', rough: 0.5, grain: 0.7 }, oak: { map: 'oak', rough: 0.46, grain: 0.6 }, inside: { map: 'oak', color: '#cdbfae', rough: 0.7 }, dark: { color: '#1b1c1e', rough: 0.42 }, spine: { map: 'spines', rough: 0.6 },
  wool: { map: 'wool', color: '#f4eee0', rough: 1, double: true }, cloth: { map: 'cloth', color: '#8f9a86', rough: 1 }, linen: { map: 'cloth', color: '#d9cdb6', rough: 1 }, leaf: { color: '#47663c', rough: 0.36, double: true }, clay: { color: '#b9a48c', rough: 0.85 }, soil: { color: '#2b241d', rough: 1 }, art: { map: 'art', rough: 0.75 }, brass: { color: '#c09a5a', metal: 1, rough: 0.28 }, white: { color: '#efece5', rough: 0.45 },
};

export interface Room { root: THREE.Group; /** 给反射环境用的一份：同样的形体，最省的材质，窗按真实亮度 */ mirror: THREE.Group; light(l: Light, on: number, bulb?: number): void; /** 窗和灯比白墙亮多少倍：给眼睛看时压低，给反射用时放开 */ expose(k: number): void }

export async function loadRoom(stain: Stain): Promise<Room> {
  const files: Record<string, THREE.Texture> = {}; for (const n of ['floor', 'oak', 'spines', 'wool', 'cloth', 'art', 'outside']) files[n] = tile(n);
  const bake = async (n: string, later = false) => { const t = await picture(`room-${n}`, false, later); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t; }, none = Object.assign(new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1), { needsUpdate: true });
  // 白天不开灯，灯光那两张开场后再取
  const night = daylight(hourNow()).lamp > 0, lit = (later: boolean) => Promise.all([bake('lamp', later), bake('floor', later)]);
  const [{ scene }, day, lamps] = await Promise.all([model('room', false), bake('day'), night ? lit(false) : [none, none]]);
  const u = { bakeDay: { value: day }, bakeLamp: { value: lamps[0] as THREE.Texture }, bakeFloor: { value: lamps[1] as THREE.Texture }, dayC: v3(), lampC: v3(), floorC: v3(), sun: { value: 0 }, dusk: { value: 0 }, win: v3(), ambient: v3(), glowA: v3(), glowB: v3(), boost: { value: 1 } };
  const BAKED = `uniform sampler2D bakeDay, bakeLamp, bakeFloor; uniform vec3 dayC, lampC, floorC; varying vec2 vBake;
    // 压缩过的光照图在平滑的墙上有一格格的色阶：平的地方读模糊几级的，有明暗边界的地方读原图
    vec3 tap(sampler2D t) { vec3 a = textureLod(t, vBake, 0.).rgb, b = textureLod(t, vBake, 3.6).rgb, d = abs(a - b); return mix(b, a, smoothstep(.007, .018, max(d.r, max(d.g, d.b)))); }
    vec3 baked() { vec3 a = tap(bakeDay), b = tap(bakeLamp), c = tap(bakeFloor); return a * a * dayC + b * b * lampC + c * c * floorC; }`;
  const VERT = `attribute vec2 uv1; varying vec2 vBake;`;
  // 普通材质：漫反射全用烤好的光，主光只管影子和日光；高光仍取自反射环境，暗角里的高光压掉
  const make = (name: string, k: Look, near: boolean) => {
    const m = new THREE.MeshStandardMaterial({ color: k.color ?? '#ffffff', map: k.map ? files[k.map] : null, roughness: k.rough ?? 0.8, metalness: k.metal ?? 0, vertexColors: true, dithering: true, side: k.double ? THREE.DoubleSide : THREE.FrontSide }); m.name = name; m.userData.stain = true;
    // 柜子的隔板和里面唱片的侧面正好和视线平行时，深度算不准，会从桌面里透出一条线：越斜的面越往后推
    if (near || name.startsWith('spine')) { m.polygonOffset = true; m.polygonOffsetFactor = 2; m.polygonOffsetUnits = 1; }
    // 墙的上沿和窗台面齐平，不让一步会互相抢像素，窗台上多出一排小点
    if (name === 'wall') { m.polygonOffset = true; m.polygonOffsetFactor = m.polygonOffsetUnits = 1; }
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, u); stain.room(s, near); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VERT).replace('#include <uv_vertex>', '#include <uv_vertex>\nvBake = uv1;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + BAKED).replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\nvec3 bk = baked(); irradiance = bk * PI; radiance *= smoothstep(0., .22, dot(bk, vec3(.33)));').replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>' + (k.grain ? `\nroughnessFactor = clamp(roughnessFactor + (.42 - dot(sampledDiffuseColor.rgb, vec3(.33))) * ${k.grain.toFixed(2)}, .2, 1.);` : ''));
    };
    m.customProgramCacheKey = () => `room${near}${k.grain ?? ''}`; return m;
  };
  const flat = (frag: string, side: THREE.Side = THREE.FrontSide) => new THREE.ShaderMaterial({ uniforms: u, side, vertexShader: 'varying vec3 vP, vN; varying vec2 vUv2; void main() { vP = position; vN = normal; vUv2 = uv; vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `uniform vec3 win, ambient, glowA, glowB; uniform float boost; varying vec3 vP, vN; varying vec2 vUv2; ${frag} gl_FragColor = vec4(c, 1.); #include <tonemapping_fragment>\n#include <colorspace_fragment>\n }`.replace('; #include', ';\n#include') });
  // 纱帘：背后有窗的地方透光，窗框是淡淡的影子；褶子朝哪边决定透多少
  const curtain = flat(`void main() { vec3 n = normalize(vN); float fold = .4 + .6 * abs(n.x), in1 = smoothstep(-3.4, .4, vP.y) * smoothstep(16.2, 15.2, vP.y) * smoothstep(1.4, 3., vP.z) * smoothstep(18.2, 16.8, vP.z);
    float bar = 1. - .34 * (smoothstep(.55, .15, abs(vP.z - 9.8)) + smoothstep(.45, .1, abs(vP.y - 4.2)) + smoothstep(.45, .1, abs(vP.y - 9.9))); vec3 c = vec3(.93, .90, .84) * (win * boost * fold * (.13 + .87 * in1 * bar) * .5 + ambient * vec3(1.12, 1.02, .9) * (.75 + .35 * n.x) * fold);`, THREE.DoubleSide);
  // 纸灯笼、灯罩：关着是纸，开着从里面亮
  const paper = flat(`void main() { vec3 n = normalize(vN); float rib = .9 + .1 * sin(vP.y * 32.), f = pow(max(0., abs(dot(n, normalize(cameraPosition - vP)))), .6); vec3 c = vec3(.95, .92, .86) * (ambient * (.75 + .25 * n.x) + glowA * boost * (.55 + .5 * f)) * rib;`), shade = flat(`void main() { float y = (vP.y - 5.2) / 3.; vec3 c = vec3(.92, .87, .76) * (ambient * .8 + glowB * boost * (.35 + .9 * exp(-pow((y - .45) * 2., 2.))));`);
  // 窗外的楼在 20 米开外：顺着视线再往外走 20 米取图，换个角度看，窗框和对面的楼会错开。图上 2 像素一格，第 330 行是窗里 5 格高的地方；下面三分之一是夜里亮着的窗
  const outside = flat(`uniform sampler2D pic; uniform float dusk; void main() { vec3 d = vP - cameraPosition, p = cameraPosition + d * (1. + 200. / max(.5, -d.x)); float row = clamp(340. - p.y * 2., 2., 506.), x = -p.z / 512.;
    vec3 c = texture2D(pic, vec2(x, row / 768.)).rgb * win * boost * 1.1 + texture2D(pic, vec2(x, (513. + row * .5) / 768.)).r * vec3(1., .62, .27) * dusk * .8;`); outside.uniforms = { ...u, pic: { value: files.outside } };
  const mats: Record<string, THREE.Material> = { curtain, paper, shade, outside }, root = scene, mirror = new THREE.Group(), cheap: Record<string, THREE.Material> = {};
  const soft = (name: string, k: Look) => new THREE.ShaderMaterial({ uniforms: { ...u, map: { value: k.map ? files[k.map] : null }, tint: { value: new THREE.Color(k.color ?? '#ffffff') } }, side: k.double ? THREE.DoubleSide : THREE.FrontSide, vertexColors: true, defines: k.map ? { USE_PIC: 1 } : {},
    vertexShader: `${VERT} varying vec2 vU; varying vec3 vC; void main() { vBake = uv1; vU = uv; vC = color.rgb; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`, fragmentShader: `${BAKED} uniform sampler2D map; uniform vec3 tint; varying vec2 vU; varying vec3 vC; void main() { vec3 a = tint * vC;\n#ifdef USE_PIC\na *= texture2D(map, vU).rgb;\n#endif\ngl_FragColor = vec4(a * baked(), 1.); }`, name });
  root.traverse(o => {
    const m = o as THREE.Mesh; if (!m.isMesh) return; const id = (m.material as THREE.Material).name, near = id.endsWith('-n'), base = id.replace(/-n$/, ''), k = LOOKS[base]; if (!k && !mats[id]) throw new Error('没有这种材质：' + id);
    const n = new THREE.Mesh(m.geometry, k ? cheap[base] ??= soft(base, k) : mats[id]); m.updateWorldMatrix(true, false); n.matrixAutoUpdate = false; n.matrix.copy(m.matrixWorld); mirror.add(n);
    m.material = mats[id] ??= make(id, k, near); m.receiveShadow = !!k; m.castShadow = near && base === 'oak'; m.matrixAutoUpdate = false; m.updateMatrix(); m.userData.room = true;
  });
  if (!night) void laid().then(() => lit(true)).then(([a, b]) => { u.bakeLamp.value = a; u.bakeFloor.value = b; }, () => {});
  const set = (t: { value: THREE.Vector3 }, c: THREE.Color, k: number) => t.value.set(c.r, c.g, c.b).multiplyScalar(k), warm = new THREE.Color('#ffddb6'), warmer = new THREE.Color('#ffcd98'), tmp = new THREE.Color();
  return { root, mirror, expose(k) { u.boost.value = k; }, light(l, on, bulb = 0) {
    // 关灯：夜里只灭灯，留着窗外的月光；白天等于拉上窗帘
    const out = on + (1 - on) * l.lamp, day = l.winI / 9 * out, lamp = Math.max(l.lamp, bulb * 0.75) * Math.max(0, (on - 0.035) / 0.965), moon = 1 + l.lamp * 0.6; tmp.copy(l.win).lerp(new THREE.Color('#ffffff'), 0.4);
    set(u.dayC, tmp, scale.day * day * 1.04 * moon); set(u.lampC, warm, scale.lamp * lamp * 0.78); set(u.floorC, warmer, scale.floor * lamp * 1.25); u.sun.value = (1 - l.lamp) * on; u.dusk.value = l.lamp;
    set(u.win, l.win, day * 1.5); set(u.ambient, tmp, day * 0.85); u.ambient.value.addScaledVector(new THREE.Vector3(warm.r, warm.g, warm.b), lamp * 0.28); set(u.glowA, warm, lamp * 2.2); set(u.glowB, warmer, lamp * 1.9);
  } };
}
