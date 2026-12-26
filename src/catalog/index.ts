import type { Album, Pressing, Side } from './types';
import { picks } from './picks';
import { fillMusicBrainz, findMusicBrainz, loadMusicBrainz, searchMusicBrainz } from './musicbrainz';
import { discogsToken, fillDiscogs, fitSides, fromDump, loadDiscogs, searchDiscogs } from './discogs';
import { adopt, type Entry, fold, loadAll, peekRow, state } from './all';
import { deepAlbum, deepRow } from './deep';
import { albumFromApple, artistCovers, limited, storesOf } from './apple';
import { blank, splitSides } from './guess';
import { fillOld, oldRecords } from './old';
import { readShelf } from './shelf';
import { tongues } from './words';

export type Source = Album['source'];
/** Discogs 的接口都要登录。填了 token 就用它（版本和胶色最全），没填就用不用登录的 MusicBrainz。 */
const key = (src: Source, id: string) => `${src}/${id}/${src === 'discogs' && discogsToken.get() ? 't' : ''}`;
const cache = new Map<string, Album>();
/** 到数据库里搜目录以外的唱片，每找到一批交给 put 一次；put 返回 false 就停 */
export async function searchOnline(q: string, put: (l: Album[]) => boolean, known: Entry[] = []): Promise<void> {
  // 黑胶在自己的名单里已经全了：对不上的单曲就是没出过黑胶的，不列
  const whole = known.length > 0, adopted = (l: Album[]) => adopt(l, [...state.list, ...known]).filter(a => !(whole && a.source === 'musicbrainz' && a.kind === 's'));
  if (discogsToken.get()) return void await searchDiscogs(q, l => put(adopted(l))); let fill: ((l: Album[]) => void) | undefined, asked = false, last: Album[] = [];
  await searchMusicBrainz(q, (l, who, names) => { last = adopted(l); fill?.(last); if (who && !asked) { asked = true; const home = /^[A-W][A-Z]$/.test(who.country ?? '') ? who.country!.toLowerCase() : 'us'; void artistCovers(who.name, names ?? [], [...new Set([home, 'us'])]).then(f => { fill = f; f(last); put([...last]); }, () => {}); } return put(last); }, whole);
}
/** 排在前面还没有备用封面的，按艺人归到一起去 Apple 问，一次搜索最多问三位；补上了返回 true */
export async function spareCovers(l: Album[]): Promise<boolean> {
  const by = new Map<string, Album[]>(); for (const a of l) if (!a.spareUrl && a.source !== 'picks' && a.source !== 'archive' && !/^(various|群星)/i.test(a.artist)) { const k = tongues(a.artist)[0].split(/ \+ | feat(?:\.|uring)? | & |, /i)[0]; by.set(k, [...by.get(k) ?? [], a]); }
  const top = [...by].sort((x, y) => y[1].length - x[1].length).slice(0, 3); let got = false;
  await Promise.all(top.map(async ([who, as]) => { const names = [who, ...tongues(as[0].artist)].map(fold).filter(Boolean); (await artistCovers(who, names, storesOf(as)))(as); if (as.some(a => !a.spareUrl)) (await artistCovers(who, names, storesOf(as), true))(as); got ||= as.some(a => a.spareUrl); }));
  return got;
}
/** 列表里看得见、又没有封面的，排着队慢慢问：Apple 一分钟只让问二十来次，还要给试听留着。返回的函数用来退出排队 */
const queue = new Map<Album, () => void>(); let asking = false;
export function queueCover(a: Album, done: () => void): () => void { queue.set(a, done); void ask(); return () => { queue.delete(a); }; }
async function ask() {
  if (asking) return; asking = true;
  while (queue.size) {
    const [a, done] = [...queue].at(-1)!, t = performance.now(), wait = (ms: number) => new Promise(r => setTimeout(r, ms)); await spareCovers([a]).catch(() => {}); if (a.spareUrl) done();
    // 问得太勤就歇一会儿再问同一位；手上已经有答案的不用等
    if (limited > t) { await wait(12000); continue; } if (queue.get(a) === done) queue.delete(a); if (performance.now() - t > 30) await wait(3500);
  }
  asking = false;
}
/** 版本还没读到时，先拿手上有的名字、封面和收藏过的那一版显示 */
export function peekAlbum(src: Source, id: string, pid?: string): Album | undefined {
  const c = cache.get(key(src, id)); if (c) return c; const s = [...readShelf('saved'), ...readShelf('recent')].find(x => x.src === src && x.id === id && (!pid || x.pid === pid));
  return (src === 'discogs' ? peekRow(id) : undefined) ?? (s && { id, source: src, title: s.title, artist: s.artist, year: '', genre: '', coverUrl: s.coverUrl, palette: s.palette, plain: s.plain, pressings: [s.pressing] });
}
/** 目录里的名字和编号；不在目录里的去分片名单里找。是没取到、不是没有的，把错误交出去 */
const rowOf = async (id: string) => { const near = peekRow(id); if (near) return near; let bad: unknown; const r = await deepRow(id).catch(e => { bad = e; }); if (r) return r; await loadAll(); const row = peekRow(id); if (!row && bad) throw bad; return row; };
/** 有一家数据库没问到的：先用着，专辑页下次打开时（fresh）再问 */
const partial = new Set<string>();
/** 从目录里点开的唱片，没有 token 时返回的是 MusicBrainz 上的同一张（source 和 id 跟着变） */
export async function getAlbum(src: Source, id: string, fresh = false): Promise<Album> {
  if (src === 'archive') { const a = (await oldRecords()).find(x => x.id === id); if (!a) throw new Error('没有这张专辑'); cache.set(key(src, id), a); return a; }
  if (src !== 'discogs' && src !== 'musicbrainz') { const a = (await picks()).find(x => x.id === id); if (!a) throw new Error('没有这张专辑'); return a; }
  const k = key(src, id), c = cache.get(k); if (c && !(fresh && partial.has(k))) return c; let a: Album; partial.delete(k);
  if (src === 'musicbrainz') a = await loadMusicBrainz(id);
  else { const pick = (await picks()).find(x => x.id === id), row = await rowOf(id).catch(e => { if (!pick && !discogsToken.get()) throw e; }) ?? pick; if (discogsToken.get()) a = { ...await loadDiscogs(id), mb: row?.mb }; else {
    if (!row) throw new Error('要 token'); let lost = false, x = await fromList(row).catch(() => { lost = true; return undefined; });
    if (!x) { const m = await fromMusicBrainz(row).catch(() => null), p = m ? undefined : await albumFromApple(row).catch(() => null); x = m ?? p ?? undefined; lost ||= m === null || p === null; }
    a = x ?? { ...row, guess: lost ? 'missed' : 'none', pressings: [blank(row)] }; if (lost) partial.add(k);
  } }
  cache.set(k, a); return a;
}
/** Discogs 整份数据里的版本和曲目，不用登录 */
async function fromList(row: Album): Promise<Album | undefined> { const d = await deepAlbum(row.id); if (d?.rows.length) return { ...row, pressings: d.rows.map(v => { const p = fromDump(v, d.lists[+v[6]]); for (const s of p.sides) for (const t of s.tracks) if (t.by === row.artist) delete t.by; return p; }) }; }
const discsOf = (p: Pressing) => Number(/^(\d+) ?×/.exec(p.notes ?? '')?.[1] ?? 1), code = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const lent = new Map<string, Promise<Album | undefined>>();
/** 同一张专辑只问一次；没问到（网络不通、对方忙）的给 null，下次再问 */
const lend = (k: string, f: () => Promise<Album | undefined>): Promise<Album | undefined | null> => { let l = lent.get(k); if (!l) { lent.set(k, l = f()); l.catch(() => lent.delete(k)); } return l.catch(() => null); };
/** 这一版没登记曲目：借同一张专辑在 MusicBrainz 上最接近的那一版，再不行用 Apple 的，都没有就每面一整段 */
async function borrow(a: Album, p: Pressing): Promise<Pressing> {
  const discs = discsOf(p), done = (sides: Side[], borrowed: Pressing['borrowed']): Pressing => ({ ...p, borrowed, sides: fitSides(sides.length === discs * 2 ? sides : splitSides(sides.flatMap(s => s.tracks), discs), p.size) });
  const near = (x: Pressing) => (code(x.catno) && code(x.catno) === code(p.catno) ? 8 : 0) + (discsOf(x) === discs ? 4 : 0) + (x.size === p.size ? 4 : 0) + (x.year === p.year ? 2 : 0) + (x.country && x.country === p.country ? 1 : 0);
  const fromMb = async () => { const mb = await lend(`m${a.id}`, () => fromMusicBrainz(a)); if (!mb) return mb; const best = [...mb.pressings].sort((x, y) => near(y) - near(x))[0], f = await getPressing(mb, best.id).catch(() => null); return f && (f.sides.some(s => s.tracks.length) ? done(f.sides, 'MusicBrainz') : undefined); };
  const fromApple = async () => { const ap = await lend(`a${a.id}`, () => albumFromApple(a, p)); if (ap) a.apple ??= ap.apple; return ap && done(ap.pressings[0].sides, 'Apple Music'); };
  // MusicBrainz 五秒还没回话，就同时去问 Apple，谁先有就用谁的
  const wait = <T,>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<null>(ok => setTimeout(() => ok(null), ms))]), one = wait(fromMb(), 20000), soon = await Promise.race([one, new Promise<'慢'>(ok => setTimeout(() => ok('慢'), 5000))]); if (soon && soon !== '慢') return soon;
  const two = fromApple(), got = await Promise.any([one, two].map(x => x.then(p => p ?? Promise.reject(new Error('没有'))))).catch(() => undefined); if (got) return got;
  return done(blank({ ...a, kind: p.size === 7 ? 's' : a.kind }).sides, (await one) === null || (await two) === null ? 'missed' : 'none');
}
async function fromMusicBrainz(row: Album): Promise<Album | undefined> {
  const mb = row.mb ?? await findMusicBrainz(row); if (!mb) return; const a = await loadMusicBrainz(mb); if (!a.pressings.length) return;
  const x = { ...a, year: a.year || row.year, genre: row.genre }; cache.set(key('musicbrainz', a.id), x); return x;
}
export async function getPressing(a: Album, id: string): Promise<Pressing> {
  const p = a.pressings.find(x => x.id === id); if (!p) throw new Error('没有这个版本'); if (p.sides.length) return p;
  const f = await (a.source === 'archive' ? fillOld(a, p) : a.source === 'musicbrainz' ? fillMusicBrainz(p) : discogsToken.get() ? fillDiscogs(p) : borrow(a, p)), i = a.pressings.findIndex(x => x.id === id); if (f.borrowed !== 'missed') a.pressings[i] = f; return f;
}
/** 精选连厂牌、编号、胶色一起搜 */
export const matchPick = (a: Album, q: string) => [a.title, a.artist, a.alias, a.genre, a.year, ...a.pressings.flatMap(p => [p.label, p.catno, p.look.text])].join(' ').toLowerCase().includes(q.trim().toLowerCase());
