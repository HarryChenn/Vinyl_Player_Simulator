import * as THREE from 'three';
import type { Album, Pressing } from '../catalog/types';
import { dimsOf } from '../audio/groove';
import { canvasTex, thickOf } from './record';
import { obiCanvas, paperMaps } from './extras';
import { fold, lay, type Lift, lip, panel, rimOf } from './card';
import { rng } from '../rng';
import { bagsOf, LEAF } from './ritual';
import { canvas, drawBack, drawCover, FONT, inkOn, lum, paletteOf } from './art';

const paper = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ roughness: 0.62, ...o }), ease = THREE.MathUtils.smoothstep;
let fine: THREE.Texture | null = null;
/** 卡纸表面的细纤维，全站共用一张 */
function fibre() {
  if (fine) return fine; const [c, g] = canvas(512), R = rng('fibre'); g.fillStyle = '#808080'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 9000; i++) { const x = R() * 512, y = R() * 512, a = R() * 7, l = 2 + R() * 7; g.strokeStyle = R() < 0.5 ? 'rgba(255,255,255,.12)' : 'rgba(0,0,0,.12)'; g.lineWidth = 0.8 + R(); for (const [u, v] of [[0, 0], [x > 500 ? -512 : 0, y > 500 ? -512 : 0]]) { g.beginPath(); g.moveTo(x + u, y + v); g.lineTo(x + u + Math.cos(a) * l, y + v + Math.sin(a) * l); g.stroke(); } }
  fine = new THREE.CanvasTexture(c); fine.wrapS = fine.wrapT = THREE.RepeatWrapping; fine.repeat.set(5, 5); fine.anisotropy = 8; fine.userData.keep = true; return fine;
}

/** 封套：右侧开口，正面朝 +z，中心在原点。前后两片卡纸，上下和书脊是包过去的折边 */
export function buildSleeve(a: Album, p: Pressing, cover?: CanvasImageSource, back?: CanvasImageSource) {
  const raw = p.packaging === 'paper', root = new THREE.Group(), w = dimsOf(p).far * 2 + (raw ? 0.06 : 0.13), h = w / 2, T = raw ? 0.006 : 0.01, /** 碟越多越厚 */ gap = 0.021 + LEAF / 2 * (bagsOf(p.sides.length) - 1), die = raw ? dimsOf(p).label + 0.05 : 0;
  const tex = (draw: (g: CanvasRenderingContext2D) => void) => { const [c, g] = canvas(1400); draw(g); return canvasTex(c); };
  const front = tex(g => cover ? g.drawImage(cover, 0, 0, 1400, 1400) : drawCover(g, 1400, a));
  const rear = tex(g => back ? g.drawImage(back, 0, 0, 1400, 1400) : drawBack(g, 1400, a, p));
  const skin = (map: THREE.Texture) => raw ? paper({ map, roughness: 0.88, bumpMap: fibre(), bumpScale: 2 }) : new THREE.MeshPhysicalMaterial({ map, roughness: 0.55, bumpMap: fibre(), bumpScale: 0.7, clearcoat: 0.35, clearcoatRoughness: 0.32, specularIntensity: 0.7 });
  const bare = paper({ color: raw ? '#b99b6b' : '#dcd6c8', roughness: 0.95, bumpMap: fibre(), bumpScale: 2 }), rim = rimOf(w, [0.012, 0.012, 0.008, 0.008]);
  // 里面有东西，中间微微鼓起；上下和书脊被折边拉住；书脊旁有一道压痕
  const swell: Lift = (x, y) => 0.013 * ease(h - Math.abs(y), 0, 0.5) * (0.3 + 0.7 * ease(x + h, 0.03, 0.7)) * (1 - 0.35 * ease(x, h * 0.4, h)), belly: Lift = (x, y) => swell(x, y) - (raw ? 0 : 0.0045 * Math.exp(-(((x + h - h * 0.034) / 0.009) ** 2)));
  const level: Lift = (x, y) => 0.004 * Math.sin((x / w + 0.5) * Math.PI) * Math.sin((y / w + 0.5) * Math.PI);
  /** 一片卡纸，外面朝 +z */
  const board = (outside: THREE.Texture, z: Lift, hole = 0, inside?: THREE.Texture) => {
    const g = new THREE.Group(), m = skin(outside), put = (geo: THREE.BufferGeometry, mat: THREE.Material) => { const o = new THREE.Mesh(geo, mat); o.castShadow = o.receiveShadow = true; g.add(o); };
    put(panel(rim, w, z, { hole }), m); put(panel(rim, w, z, { hole, back: true, inset: T }), inside ? skin(inside) : bare); put(lip(rim, w, z, T), m); return g;
  };
  const face: Lift = (x, y) => gap + T / 2 + belly(x, y), tail: Lift = (x, y) => gap + T / 2 + belly(-x, y);
  const depth = gap * 2 + T, spineHex = paletteOf(a)[0], spineTex = (() => { const H = Math.round(40 * depth / 0.052), [c, g] = canvas(1400, H); g.fillStyle = spineHex; g.fillRect(0, 0, 1400, H); g.fillStyle = lum(spineHex) < 0.5 ? '#f3efe4' : '#171717'; g.font = `700 ${Math.round(24 * Math.min(1.5, depth / 0.052))}px ${FONT}`; g.fillText(`${a.artist}   ${a.title}`, 60, H / 2 + 9); g.textAlign = 'right'; g.fillText(p.catno, 1340, H / 2 + 9); return canvasTex(c); })();
  const seam = (side: 'left' | 'top' | 'bottom', mat: THREE.Material) => {
    const geo = fold(w, side, (x, y) => -tail(-x, y), face, side === 'left' ? T * 1.5 : T * 1.1, side === 'left' ? -T * 0.8 : 0.002), uv = geo.attributes.uv; if (side !== 'left') for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i), side === 'top' ? 0.9975 : 0.0025); else for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
    const o = new THREE.Mesh(geo, mat); o.castShadow = o.receiveShadow = true; root.add(o);
  };
  const wrap = skin(front); seam('left', raw ? wrap : skin(spineTex)); seam('top', wrap); seam('bottom', wrap);
  let flap: THREE.Group | null = null; const hind = board(rear, tail, die); hind.rotation.y = Math.PI; root.add(hind);
  if (p.packaging === 'gatefold') {
    const words = tex(g => { drawCover(g, 1400, a, true); }), notes = tex(g => { const pal = paletteOf(a); g.fillStyle = pal[0]; g.fillRect(0, 0, 1400, 1400); g.fillStyle = inkOn(pal[0], pal); g.font = `800 56px ${FONT}`; g.fillText(a.title, 90, 150); g.font = `500 30px ${FONT}`; let y = 240; for (const sd of p.sides) for (const t of sd.tracks) { g.fillText(`${sd.name}　${t.title}`, 90, y); y += 52; } g.font = `500 24px ${FONT}`; g.fillText([p.label, p.catno, p.country, p.year].join('   '), 90, 1310); });
    root.add(board(notes, (x, y) => gap + T / 2 + swell(x, y))); flap = new THREE.Group(); const b = board(front, level, 0, words); b.position.x = h; flap.add(b); flap.position.set(-h, 0, gap + T * 1.5 + 0.02); root.add(flap);
  } else root.add(board(front, face, die));
  const lid: THREE.Object3D = flap ? flap.children[0] : root, over: Lift = flap ? level : (x, y) => gap + T / 2 + swell(x, y);
  if (p.packaging !== 'paper' && p.look.style !== 'black') {
    // 封面上的胶色贴纸
    const [c, g] = canvas(360); g.fillStyle = '#d6452b'; g.beginPath(); g.arc(180, 180, 176, 0, 7); g.fill(); g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = `800 40px ${FONT}`; const ws = p.look.text.split(/\s+/), ls: string[] = []; for (const x of ws) { const l = ls.length - 1; if (l >= 0 && (ls[l] + ' ' + x).length < 13) ls[l] += ' ' + x; else ls.push(x); } ls.slice(0, 4).forEach((l, i) => g.fillText(l, 180, 196 + (i - (Math.min(4, ls.length) - 1) / 2) * 46));
    lid.add(new THREE.Mesh(lay(new THREE.CircleGeometry(0.25, 40), over, h - 0.36, 0.36 - h, 0.0022), paper({ map: canvasTex(c), roughness: 0.3 })));
  }
  if (/日本|japan|^JP$/i.test(p.country) && !raw) {
    // 侧标：一条纸绕过书脊
    const ow = 0.46, blank = paper({ color: '#efece4', roughness: 0.75, bumpMap: fibre() }), L = w - 0.004, strip = (z: Lift, x: number, k: number, m: THREE.Material) => new THREE.Mesh(lay(new THREE.PlaneGeometry(ow * k, L, 24, 24), z, x, 0, 0.0035), m);
    const f = strip(over, -h + ow / 2 - 0.004, 1, paper({ map: canvasTex(obiCanvas(a, p)), roughness: 0.7 })), b = strip((x, y) => gap + T / 2 + swell(-x, y), h - ow * 0.35 + 0.004, 0.7, blank), e = new THREE.Mesh(fold(L, 'left', (x, y) => -tail(-x, y) - 0.0035, (x, y) => face(x, y) + 0.0035 + (flap ? 0.02 + T : 0), T * 1.5 + 0.004), blank);
    e.position.x = -h + L / 2; b.rotation.y = Math.PI; for (const o of [f, b, e]) o.castShadow = o.receiveShadow = true; lid.add(f); root.add(b, e);
  }
  root.userData = { w, flap, depth: depth + (flap ? 0.07 : 0.04) }; return root;
}

export function buildInner(p: Pressing, a: Album) {
  const root = new THREE.Group(), w = dimsOf(p).far * 2 + (p.packaging === 'paper' ? 0.02 : 0.06), hole = p.inner !== 'printed', lr = dimsOf(p).label;
  const color = { white: '#f3f1ec', kraft: '#c6a77a', black: '#1b1b1d', printed: '#ffffff' }[p.inner], h = w / 2;
  const pm = paperMaps(color, p.id, p.shape ? 0 : dimsOf(p).far / w); let map = pm.map;
  if (!hole) { map.dispose(); const [c, g] = canvas(1024); drawCover(g, 1024, a, true); g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(0, 0, 1024, 1024); g.fillStyle = '#1b1b1b'; g.font = `700 40px ${FONT}`; p.sides.flatMap(x => x.tracks).slice(0, 14).forEach((t, i) => g.fillText(t.title, 80, 130 + i * 62)); map = canvasTex(c); }
  // 薄纸贴着唱片：盘面处顶起来，边上塌下去，封底一侧两角剪圆
  const R = dimsOf(p).far, round = 0.075, rims = [rimOf(w, [0.012, 0.012, round, round]), rimOf(w, [round, round, 0.012, 0.012])], wave = (y: number, q: number) => 0.0016 * Math.sin(y * 5 + q) * Math.sin(y * 2.3 + q * 2), lid = thickOf(p) + 0.0022, skin = (q: number): Lift => (x, y) => lid + 0.003 * (1 - ease(Math.hypot(x, y), R, R + 0.06)) + wave(y, q) * ease(x, h * 0.5, h);
  const m = new THREE.MeshStandardMaterial({ map, bumpMap: pm.bump, bumpScale: 1.6, roughness: 0.86 }), dim = new THREE.MeshStandardMaterial({ map: pm.map, roughness: 0.92, color: '#e2ded6' });
  for (const [q, turn, rim] of [[0.4, 0, rims[0]], [2.1, Math.PI, rims[1]]] as const) { const z = skin(q), g = new THREE.Group(); for (const o of [new THREE.Mesh(panel(rim, w, z, { hole: hole ? lr * 0.98 : 0 }), m), new THREE.Mesh(panel(rim, w, z, { hole: hole ? lr * 0.98 : 0, back: true, inset: 0.0012 }), hole ? dim : m), new THREE.Mesh(lip(rim, w, z, 0.0012), m)]) { o.castShadow = o.receiveShadow = true; g.add(o); } g.rotation.y = turn; root.add(g); }
  for (const side of ['left', 'top', 'bottom'] as const) { const o = new THREE.Mesh(fold(w, side, (x, y) => -skin(2.1)(-x, y), skin(0.4), 0.002, round), m), uv = o.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5, 0.01); root.add(o); }
  root.userData = { w }; return root;
}
