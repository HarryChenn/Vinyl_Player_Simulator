/** Discogs 图床不带跨域头，不能当 3D 贴图；由本站转发。只认 i.discogs.com 的图片。开发、预览和正式服务共用。 */
export async function discogsImage(path, res) {
  try {
    const u = new URL('https://i.discogs.com' + path); if (u.host !== 'i.discogs.com') throw 0;
    const r = await fetch(u, { redirect: 'error', signal: AbortSignal.timeout(15000), headers: { 'User-Agent': 'VinylPlayerSimulator/0.1' } }), type = r.headers.get('content-type') ?? '';
    if (!r.ok || !/^image\/(jpeg|png|webp|gif)/.test(type) || Number(r.headers.get('content-length') ?? 0) > 8e6) throw 0;
    res.setHeader('content-type', type); res.setHeader('x-content-type-options', 'nosniff'); res.setHeader('cache-control', 'private, max-age=3600'); res.end(new Uint8Array(await r.arrayBuffer()));
  } catch { res.statusCode = 502; res.end(); }
}
