import * as THREE from 'three';
import type { Album, Pressing } from '../catalog/types';
import { DIMS } from '../audio/groove';
import { canvasTex } from './record';
import { obiCanvas, paperMaps, wearTexture } from './extras';
import { canvas, drawBack, drawCover, FONT, lum } from './art';

const paper = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ roughness: 0.62, ...o });

/** 封套：右侧开口，正面朝 +z，中心在原点 */
export function buildSleeve(a: Album, p: Pressing, cover?: CanvasImageSource, back?: CanvasImageSource) {
  const root = new THREE.Group(), w = DIMS[p.size].radius * 2 + (p.packaging === 'paper' ? 0.06 : 0.13), T = 0.012, gap = 0.021;
  const tex = (draw: (g: CanvasRenderingContext2D) => void) => { const [c, g] = canvas(1400); draw(g); return canvasTex(c); };
  const front = tex(g => cover ? g.drawImage(cover, 0, 0, 1400, 1400) : drawCover(g, 1400, a));
  const rear = tex(g => back ? g.drawImage(back, 0, 0, 1400, 1400) : drawBack(g, 1400, a, p));
  const raw = p.packaging === 'paper' ? '#c9ad7d' : '#ece8dd', inner = paper({ color: raw, roughness: 0.9 });
  const die = p.packaging === 'paper' ? DIMS[p.size].label + 0.05 : 0;
  const board = (z: number, outside: THREE.Texture, dir: 1 | -1, insideTex?: THREE.Texture) => {
    const g = new THREE.Group(), s = new THREE.Shape([new THREE.Vector2(-w / 2, -w / 2), new THREE.Vector2(w / 2, -w / 2), new THREE.Vector2(w / 2, w / 2), new THREE.Vector2(-w / 2, w / 2)]);
    if (die) s.holes.push(new THREE.Path().absarc(0, 0, die, 0, Math.PI * 2, true));
    const geo = new THREE.ShapeGeometry(s, 48), uv = geo.attributes.uv, ps = geo.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, ps.getX(i) / w + 0.5, ps.getY(i) / w + 0.5);
    const o = new THREE.Mesh(geo, paper({ map: outside, roughness: p.packaging === 'paper' ? 0.85 : 0.42 })), n = new THREE.Mesh(geo.clone(), insideTex ? paper({ map: insideTex, roughness: 0.5 }) : inner);
    o.position.z = dir * T / 2; n.position.z = -dir * T / 2; if (dir < 0) o.rotation.y = Math.PI; else n.rotation.y = Math.PI;
    o.castShadow = n.castShadow = true; o.receiveShadow = n.receiveShadow = true; g.add(o, n); g.position.z = z; return g;
  };
  const depth = gap * 2 + T, spineHex = (a.art?.palette ?? ['#2b3a3a'])[0], spineTex = (() => { const [c, g] = canvas(1400, 40); g.fillStyle = cover ? '#1c1f1e' : spineHex; g.fillRect(0, 0, 1400, 40); g.fillStyle = cover || lum(spineHex) < 0.5 ? '#f3efe4' : '#171717'; g.font = `700 24px ${FONT}`; g.fillText(`${a.artist}   ${a.title}`, 60, 29); g.textAlign = 'right'; g.fillText(p.catno, 1340, 29); return canvasTex(c); })();
  const spine = new THREE.Mesh(new THREE.PlaneGeometry(w, depth), paper({ map: spineTex })); spine.rotation.set(0, -Math.PI / 2, 0); spine.rotateZ(-Math.PI / 2); spine.position.x = -w / 2;
  const strip = () => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, depth), paper({ color: spineHex, side: THREE.DoubleSide })); return m; };
  const top = strip(); top.rotation.x = -Math.PI / 2; top.position.y = w / 2; const bot = strip(); bot.rotation.x = Math.PI / 2; bot.position.y = -w / 2;
  let flap: THREE.Group | null = null;
  root.add(board(-gap, rear, -1), spine, top, bot);
  if (p.packaging === 'gatefold') {
    const words = tex(g => { drawCover(g, 1400, a, true); }), notes = tex(g => { const pal = a.art?.palette ?? ['#e4e2da', '#24302f']; const s = [...pal].sort((x, y) => lum(y) - lum(x)); g.fillStyle = s[0]; g.fillRect(0, 0, 1400, 1400); g.fillStyle = s[s.length - 1]; g.font = `800 56px ${FONT}`; g.fillText(a.title, 90, 150); g.font = `500 30px ${FONT}`; let y = 240; for (const sd of p.sides) for (const t of sd.tracks) { g.fillText(`${sd.name}　${t.title}`, 90, y); y += 52; } g.font = `500 24px ${FONT}`; g.fillText([p.label, p.catno, p.country, p.year].join('   '), 90, 1310); });
    root.add(board(gap, notes, 1)); flap = new THREE.Group(); const b = board(0, front, 1, words); b.position.x = w / 2; flap.add(b); flap.position.set(-w / 2, 0, gap + T + 0.008); root.add(flap);
  } else root.add(board(gap, front, 1));
  if (p.packaging !== 'paper' && p.look.style !== 'black') {
    // 封面上的胶色贴纸
    const [c, g] = canvas(360); g.fillStyle = '#d6452b'; g.beginPath(); g.arc(180, 180, 176, 0, 7); g.fill(); g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = `800 40px ${FONT}`; const ws = p.look.text.split(/\s+/), ls: string[] = []; for (const x of ws) { const l = ls.length - 1; if (l >= 0 && (ls[l] + ' ' + x).length < 13) ls[l] += ' ' + x; else ls.push(x); } ls.slice(0, 4).forEach((l, i) => g.fillText(l, 180, 196 + (i - (Math.min(4, ls.length) - 1) / 2) * 46));
    const st = new THREE.Mesh(new THREE.CircleGeometry(0.25, 40), paper({ map: canvasTex(c), roughness: 0.3 })); st.position.set(w / 2 - 0.36, 0.36 - w / 2, T / 2 + 0.002); if (flap) flap.children[0].add(st); else { st.position.z += gap; root.add(st); }
  }
  const lid: THREE.Object3D = flap ? flap.children[0] : root, zf = (flap ? 0 : gap) + T / 2;
  const wear = new THREE.MeshBasicMaterial({ map: wearTexture(p.id), transparent: true, opacity: 0, depthWrite: false }); const wp = new THREE.Mesh(new THREE.PlaneGeometry(w, w), wear); wp.position.z = zf + 0.0015; wp.visible = p.packaging !== 'paper'; lid.add(wp);
  if (/日本|japan|^JP$/i.test(p.country) && p.packaging !== 'paper') {
    const ow = 0.46, m = paper({ map: canvasTex(obiCanvas(a, p)), roughness: 0.7 }), f = new THREE.Mesh(new THREE.PlaneGeometry(ow, w), m), b = new THREE.Mesh(new THREE.PlaneGeometry(ow * 0.7, w), paper({ color: '#efece4' })), e = new THREE.Mesh(new THREE.PlaneGeometry(depth + 0.03, w), paper({ color: '#efece4' }));
    f.position.set(-w / 2 + ow / 2 - 0.004, 0, zf + 0.004); b.position.set(-w / 2 + ow * 0.35 - 0.004, 0, -gap - T / 2 - 0.004); b.rotation.y = Math.PI; e.position.x = -w / 2 - 0.006; e.rotation.y = -Math.PI / 2; lid.add(f); root.add(b, e);
  }
  root.userData = { w, flap, wear, depth: depth + (flap ? 0.06 : 0.02) }; return root;
}

export function buildInner(p: Pressing, a: Album) {
  const root = new THREE.Group(), w = DIMS[p.size].radius * 2 + (p.packaging === 'paper' ? 0.02 : 0.06), hole = p.inner !== 'printed', lr = DIMS[p.size].label;
  const color = { white: '#f3f1ec', kraft: '#c6a77a', black: '#1b1b1d', printed: '#ffffff' }[p.inner], s = new THREE.Shape();
  const h = w / 2; s.moveTo(-h, -h); s.lineTo(h, -h); s.lineTo(h, h); s.lineTo(-h, h); s.closePath();
  if (hole) s.holes.push(new THREE.Path().absarc(0, 0, lr * 0.98, 0, Math.PI * 2, true));
  const geo = new THREE.ShapeGeometry(s, 48), uv = geo.attributes.uv, ps = geo.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, ps.getX(i) / w + 0.5, ps.getY(i) / w + 0.5);
  const pm = paperMaps(color, p.id, DIMS[p.size].radius / w); let map = pm.map;
  if (!hole) { map.dispose(); const [c, g] = canvas(1024); drawCover(g, 1024, a, true); g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(0, 0, 1024, 1024); g.fillStyle = '#1b1b1b'; g.font = `700 40px ${FONT}`; p.sides.flatMap(x => x.tracks).slice(0, 14).forEach((t, i) => g.fillText(t.title, 80, 130 + i * 62)); map = canvasTex(c); }
  for (const z of [-0.0145, 0.0145]) { const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map, bumpMap: pm.bump, bumpScale: 1.6, roughness: 0.86, side: THREE.DoubleSide })); m.position.z = z; m.castShadow = m.receiveShadow = true; root.add(m); }
  const sp = new THREE.Mesh(new THREE.PlaneGeometry(0.029, w), new THREE.MeshStandardMaterial({ color, side: THREE.DoubleSide })); sp.rotation.y = Math.PI / 2; sp.position.x = -h; root.add(sp); root.userData = { w }; return root;
}
