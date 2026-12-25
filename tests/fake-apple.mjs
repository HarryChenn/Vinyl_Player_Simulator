// 测试里顶替 Apple 的接口、封面和试听，不碰外网。COVERS=目录 时用里面的 <Apple 专辑号>.jpg 当封面（只供本机看效果）
import { existsSync, readFileSync } from 'node:fs';
export const PICKS = JSON.parse(readFileSync(new URL('../src/catalog/picks.json', import.meta.url), 'utf8'));
/** 第几张专辑里第一个满足条件的版本 → 播放页地址 */
export const play = (master, f = () => true) => { const a = PICKS.find(x => x.id === String(master)), p = a.ps.find(f); return `/play/picks/${a.id}/${p.id}`; };
const wav = (() => { const sr = 11025, n = sr * 30, b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40); for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(7000 * (Math.sin(i / sr * 1382) + Math.sin(i / sr * 1741))), 44 + i * 2); return b; })();
/** 默认的钟点：上午 10:30，截图和取色才稳定；要看别的时间设 HOUR */
const hour = +(process.env.HOUR ?? 10.5);
export async function fakeApple(ctx) {
  await ctx.clock.setFixedTime(new Date(2026, 5, 1, Math.floor(hour), Math.round(hour % 1 * 60)));
  const headers = { 'access-control-allow-origin': '*' };
  await ctx.route('https://itunes.apple.com/**', r => {
    const q = new URL(r.request().url()).searchParams, ids = (q.get('id') ?? '').split(','), song = q.get('entity') === 'song', results = PICKS.filter(a => ids.includes(String(a.apple))).flatMap(a => { const c = { collectionId: a.apple, collectionName: a.title, artistName: a.artist, collectionViewUrl: 'https://music.apple.com/' }; return song ? a.sets[0].flat().map(([t]) => ({ ...c, wrapperType: 'track', trackName: t, previewUrl: 'https://audio-ssl.itunes.apple.com/test.wav' })) : [{ ...c, wrapperType: 'collection', artworkUrl100: `https://is1-ssl.mzstatic.com/${a.apple}/100x100bb.jpg` }]; });
    return r.fulfill({ json: { results }, headers });
  });
  await ctx.route('https://audio-ssl.itunes.apple.com/**', r => r.fulfill({ body: wav, contentType: 'audio/wav', headers }));
  await ctx.route('https://is1-ssl.mzstatic.com/**', r => { const id = new URL(r.request().url()).pathname.split('/')[1], f = `${process.env.COVERS}/${id}.jpg`; if (process.env.COVERS && existsSync(f)) return r.fulfill({ path: f, contentType: 'image/jpeg', headers }); const p = PICKS.find(a => String(a.apple) === id)?.palette ?? ['#888', '#222', '#c33', '#eee']; return r.fulfill({ contentType: 'image/svg+xml', headers, body: `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600"><rect width="600" height="600" fill="${p[0]}"/><circle cx="300" cy="300" r="190" fill="${p[1]}"/><rect y="420" width="600" height="60" fill="${p[2]}"/></svg>` }); });
}
