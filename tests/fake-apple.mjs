// 测试里顶替 Apple 的接口、封面和试听，不碰外网。COVERS=目录 时用里面的 <Apple 专辑号>.jpg 当封面（只供本机看效果）
import { existsSync, readFileSync } from 'node:fs';
export const PICKS = JSON.parse(readFileSync(new URL('../src/catalog/picks.json', import.meta.url), 'utf8'));
export const ROWS = ['top', 'rest', 'more'].flatMap(n => JSON.parse(readFileSync(new URL(`../public/catalog/${n}.json`, import.meta.url), 'utf8')));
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
  // 按名字找专辑：目录里有的都算找得到，曲目固定四首，每首 15 分钟，正好两张碟
  const name = { collectionId: 777, artistName: '', collectionName: '', collectionViewUrl: 'https://music.apple.com/', artworkUrl100: 'https://is1-ssl.mzstatic.com/777/100x100bb.jpg' };
  await ctx.route('**/find/**', r => r.fulfill({ contentType: 'text/html', body: '' }));
  await ctx.route('https://itunes.apple.com/search**', r => { const t = new URL(r.request().url()).searchParams, term = t.get('term'), x = t.get('entity') === 'album' && ROWS.find(x => `${x[2].split(' = ')[0]} ${x[1].split(' = ')[0]}` === term); return r.fulfill({ headers, json: { results: x ? [{ ...name, wrapperType: 'collection', artistName: x[2], collectionName: x[1] }] : [] } }); });
  await ctx.route('https://itunes.apple.com/lookup?id=777&entity=song**', r => r.fulfill({ headers, json: { results: [1, 2, 3, 4].map(i => ({ ...name, wrapperType: 'track', trackName: 'Apple Song ' + i, trackTimeMillis: 900000, previewUrl: 'https://audio-ssl.itunes.apple.com/test.wav' })) } }));
  // 和真的一样能从中间取，不然播放器一跳就回到开头
  await ctx.route('https://audio-ssl.itunes.apple.com/**', r => { const m = /bytes=(\d+)-(\d*)/.exec(r.request().headers().range ?? ''), a = +(m?.[1] ?? 0), z = m?.[2] ? +m[2] : wav.length - 1; return r.fulfill({ status: m ? 206 : 200, body: wav.subarray(a, z + 1), contentType: 'audio/wav', headers: { ...headers, 'accept-ranges': 'bytes', ...(m ? { 'content-range': `bytes ${a}-${z}/${wav.length}` } : {}) } }); });
  await ctx.route('https://is1-ssl.mzstatic.com/**', r => { const id = new URL(r.request().url()).pathname.split('/')[1], f = `${process.env.COVERS}/${id}.jpg`; if (process.env.COVERS && existsSync(f)) return r.fulfill({ path: f, contentType: 'image/jpeg', headers }); const p = PICKS.find(a => String(a.apple) === id)?.palette ?? ['#888', '#222', '#c33', '#eee']; return r.fulfill({ contentType: 'image/svg+xml', headers, body: `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600"><rect width="600" height="600" fill="${p[0]}"/><circle cx="300" cy="300" r="190" fill="${p[1]}"/><rect y="420" width="600" height="60" fill="${p[2]}"/></svg>` }); });
  // Internet Archive：每个条目都有一份录音和一张标芯照片。COVERS 里有 <条目>.jpg 时用真照片（只供本机看效果）
  const label = h => `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600"><rect width="600" height="600" fill="#191817"/><circle cx="300" cy="300" r="225" fill="hsl(${h} 55% 32%)"/><circle cx="300" cy="300" r="205" fill="none" stroke="#d9bd7c" stroke-width="6"/><rect x="150" y="170" width="300" height="60" fill="#d9bd7c"/><circle cx="300" cy="300" r="20" fill="#ccc"/></svg>`;
  await ctx.route('https://archive.org/**', r => {
    const [, what, a, b] = new URL(r.request().url()).pathname.split('/'), item = what === 'services' ? b : a;
    if (what === 'metadata') return r.fulfill({ headers, json: { result: [{ name: `${item}_itemimage.jpg`, format: 'Item Image' }, { name: `_78_${item}_a.mp3`, format: 'VBR MP3', length: '99', size: '9' }, { name: 'Test Song - Test Band.mp3', format: 'VBR MP3', length: '30.0', size: String(wav.length) }, { name: 'x_spectrogram.png', format: 'Spectrogram' }] } });
    if (what === 'download' && b.endsWith('.mp3')) return process.env.NOARCHIVE ? r.abort() : r.fulfill({ body: wav, contentType: 'audio/mpeg', headers });
    const f = `${process.env.COVERS}/${item}.jpg`; if (process.env.COVERS && existsSync(f)) return r.fulfill({ path: f, contentType: 'image/jpeg', headers }); return r.fulfill({ contentType: 'image/svg+xml', headers, body: label([...item].reduce((n, c) => n + c.charCodeAt(0), 0) % 360) });
  });
  await fakeData(ctx, headers);
}
/** 顶替 MusicBrainz、封面库和 Discogs：任何专辑都有同样三个版本；Discogs 没带 token 就返回 401，和真的一样 */
async function fakeData(ctx, headers) {
  const credit = [{ name: 'Test Artist' }], group = id => ({ id, title: 'Test Album', 'first-release-date': '1971-05-01', 'artist-credit': credit }), track = (n, t) => ({ id: n, number: n, title: t, length: 200000 });
  await ctx.route('https://coverartarchive.org/**', r => { const id = new URL(r.request().url()).pathname.split('/')[2], h = parseInt(id.slice(0, 4), 16) % 360; return r.fulfill({ contentType: 'image/svg+xml', headers, body: `<svg xmlns="http://www.w3.org/2000/svg" width="500" height="500"><rect width="500" height="500" fill="hsl(${h} 45% 45%)"/><circle cx="250" cy="250" r="140" fill="hsl(${(h + 40) % 360} 60% 78%)"/></svg>` }); });
  await ctx.route('https://musicbrainz.org/ws/2/**', r => {
    const u = new URL(r.request().url()), rg = u.searchParams.get('release-group'), q = u.searchParams.get('query'), one = /release\/([\w-]+)$/.exec(u.pathname)?.[1];
    // 一位有别名的歌手：两张专辑，一张出过黑胶，一张只登记了 CD
    if (u.pathname.endsWith('/artist')) return r.fulfill({ headers, json: { artists: /ceshi|测试/i.test(q) ? [{ id: 'who-1', name: '測試歌手', 'sort-name': 'Ceshi, Geshou', country: 'JP', aliases: [{ name: 'Geshou Ceshi' }] }] : [] } });
    if (u.searchParams.get('artist') === 'who-1') return r.fulfill({ headers, json: { 'release-group-count': 3, 'release-groups': [['abcd0000-0000-4000-8000-00000000000a', '黑膠專輯', 'Album', '1996'], ['abcd0000-0000-4000-8000-0000000000cd', '只有 CD', 'Album', '1999'], ['abcd0000-0000-4000-8000-00000000000b', '數位單曲', 'Single', '2020']].map(([id, title, t, d]) => ({ id, title, 'primary-type': t, 'secondary-types': [], 'first-release-date': d, 'artist-credit': [{ name: '測試歌手' }] })) } });
    if (q && /arid:who-1/.test(q)) return r.fulfill({ headers, json: { releases: [] } }); if (rg?.endsWith('0cd')) return r.fulfill({ headers, json: { 'release-count': 1, releases: [{ id: 'cd-1', title: '只有 CD', status: 'Official', date: '1999', 'release-group': { ...group(rg), title: '只有 CD', 'artist-credit': [{ name: '測試歌手' }] }, media: [{ format: 'CD' }] }] } });
    if (one === 'cd-1') return r.fulfill({ headers, json: { id: one, title: '只有 CD', media: [{ format: 'CD', tracks: [1, 2, 3, 4].map(n => track(String(n), 'CD Song ' + n)) }] } });
    if (q) return r.fulfill({ headers, json: { releases: [{ id: 'on-1', score: 100, title: 'Found Online', 'artist-credit': credit, 'release-group': { id: 'abcd0000-0000-4000-8000-000000000001', title: 'Found Online' } }] } });
    if (one) return r.fulfill({ headers, json: { id: one, title: 'Test Album', media: [{ format: '12" Vinyl', tracks: [track('A1', 'First Song'), track('A2', 'Second Song'), track('B1', 'Third Song')] }] } });
    const v = (n, date, note) => ({ id: `${rg}-${n}`, title: 'Test Album', date, country: 'GB', disambiguation: note, 'artist-credit': credit, 'release-group': group(rg), 'label-info': [{ 'catalog-number': 'T ' + n, label: { name: 'Test Label' } }], media: [{ format: '12" Vinyl' }] });
    return r.fulfill({ headers, json: { 'release-count': 4, releases: [v(1, '1971', ''), v(2, '2015', 'red vinyl'), v(3, '2020', '180 gram, blue translucent vinyl'), { ...v(4, '1990', ''), media: [{ format: 'CD' }] }] } });
  });
  await ctx.route('https://api.discogs.com/**', r => {
    if (!/token=\w/.test(r.request().headers().authorization ?? '')) return r.fulfill({ status: 401, headers, json: { message: 'You must authenticate to access this resource.' } });
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: { ...headers, 'access-control-allow-headers': '*' } });
    const u = new URL(r.request().url()), id = u.pathname.split('/').pop(), m = u.searchParams.get('master_id'), fmt = text => [{ name: 'Vinyl', qty: '1', text, descriptions: ['LP', 'Album'] }], json = u.pathname.includes('/masters/') ? { title: 'Discogs Album', year: 1971, artists: [{ name: 'Test Artist (2)' }], genres: ['Jazz'] } : u.pathname.includes('/releases/') ? { title: 'Loose Release', year: 2023, country: 'Japan', artists: [{ name: 'Test Artist (2)' }], labels: [{ name: 'Test Label', catno: 'L 1' }], formats: fmt('Green'), tracklist: [{ position: 'A1', type_: 'track', title: 'Discogs Song', duration: '3:00' }, { position: 'B1', type_: 'track', title: 'Other Side', duration: '' }] } : m ? { pagination: { pages: 1 }, results: ['Green', 'Orange Marble', '', 'Pink'].map((t, i) => ({ id: 900 + i, master_id: +m, year: String(1980 + i), country: 'US', label: ['Test Label'], catno: 'D' + i, formats: fmt(t) })) } : { results: u.searchParams.get('type') === 'release' ? [{ id: 5, master_id: 999999999, title: 'Test Artist - Found on Discogs', year: '2015', genre: ['Rock'] }, { id: 6, master_id: 0, title: 'Test Artist - Loose Release', year: '2023', genre: ['Rock'] }] : [{ id: 999999999, title: 'Test Artist - Found on Discogs', year: '1980', genre: ['Rock'] }] };
    return r.fulfill({ headers, json, status: id ? 200 : 404 });
  });
}
/** 顶替 YouTube 的播放器接口：会缓冲，时间每四分之一秒才报一次，和真的差不多。window.TUBE 是它本人，TUBE.go() 等于在小窗里按播放 */
const TUBE = `window.YT={Player:class{constructor(el,o){window.TUBE=this;this.ev=o.events;this.log=[];this.id='';this.s=-1;this.base=0;this.t0=0;this.said=0;const f=document.createElement('iframe');f.srcdoc='<body style="margin:0;background:linear-gradient(135deg,#345,#a64)"></body>';el.replaceWith(f);this.f=f;setInterval(()=>{this.said=this.real();if(this.s===1&&this.said>=window.LEN(this.id)){this.base=window.LEN(this.id);this.set(0)}},250);setTimeout(()=>this.ev.onReady({target:this}),200)}
real(){return this.s===1?this.base+(performance.now()-this.t0)/1000:this.base}
set(s){if(s!==1)this.base=this.real();this.s=s;if(s===1)this.t0=performance.now();this.ev.onStateChange({data:s})}
go(){clearTimeout(this.w);this.set(3);this.w=setTimeout(()=>window.BAD===this.id?this.ev.onError({data:150}):this.set(1),window.LAG??500)}
loadVideoById(o){this.log.push('load '+o.videoId+' '+Math.round(o.startSeconds));this.id=o.videoId;this.s=-1;this.base=o.startSeconds;this.go()}cueVideoById(o){clearTimeout(this.w);this.log.push('cue '+o.videoId+' '+Math.round(o.startSeconds));this.id=o.videoId;this.s=-1;this.base=o.startSeconds;this.w=setTimeout(()=>window.BAD===this.id?this.ev.onError({data:150}):this.set(5),80)}
playVideo(){this.log.push('play');if(this.s!==1)this.go()}pauseVideo(){this.log.push('pause');clearTimeout(this.w);setTimeout(()=>this.set(2),60)}seekTo(t){this.log.push('seek '+Math.round(t));this.s=2;this.base=t;this.go()}
getCurrentTime(){return this.said}getDuration(){return window.LEN(this.id)}setVolume(v){this.vol=v}destroy(){this.f.remove();window.TUBE=null}}};window.LEN=id=>({videoAAAAAA:216.4,videoBBBBBB:283.2})[id]??200;setTimeout(()=>window.onYouTubeIframeAPIReady(),50)`;
/** 这张精选里前两首有整首的视频 */
export async function fakeTube(ctx, id) {
  const { gzipSync } = await import('node:zlib'), t = PICKS.find(a => a.id === id).sets[0].flat().map(x => x[0]), hits = { n: 0 };
  const cols = [[id], [1], [1], [1], [''], [''], [''], [''], ['1||LP'], [0], [''], [t.length], t.map(() => ''), t, t.map(() => ''), t.map(() => ''), [2], ['videoAAAAAA', 'videoBBBBBB'], [216, 283], t.map((_, i) => i < 2 ? i : '')];
  await ctx.route('**/find/**', r => { const f = r.request().url().split('/find/')[1]; return f === 'meta.json' ? r.fulfill({ json: { rows: 0, total: 1, per: 512, bins: 1, ids: 1, albums: 1 } }) : f === 'a/0.z' ? r.fulfill({ contentType: 'application/octet-stream', body: gzipSync(cols.map(c => c.join('\n')).join('\x02')) }) : r.fulfill({ status: 404, body: '' }); });
  await ctx.route('https://www.youtube.com/**', r => { hits.n++; return hits.dead ? r.abort() : r.fulfill({ contentType: 'text/javascript', body: TUBE }); }); return hits;
}
