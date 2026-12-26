// 唱机预览图：npm run build && node tests/thumbs.mjs（改了唱机造型后重跑，再 build 一次）
import { createRequire } from 'node:module'; import { execSync } from 'node:child_process'; import { preview } from 'vite';
import { fakeApple, play } from './fake-apple.mjs';
const pw = createRequire(import.meta.url)(execSync('npm root -g').toString().trim() + '/playwright');
const srv = await preview({ preview: { port: 4390 } }), b = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), page = await b.newPage({ viewport: { width: 640, height: 440 } });
await fakeApple(page.context()); await page.goto(srv.resolvedUrls.local[0] + '?debug#' + play(5460)); await page.waitForFunction(() => !!window.stage?.record);
for (const id of ['direct', 'walnut', 'glass', 'case', 'auto', 'horn']) {
  const u = await page.evaluate(async id => {
    const s = window.stage; cancelAnimationFrame(s.raf); s.raf = 0; await s.setTurntable(id); await s.rig.ready; s.scene.background = null; s.r.setClearColor('#f5f5f3', 1); for (const o of s.scene.children) if (o.isMesh || o === s.sleeve || o === s.inner || o === s.record || o === s.hifi?.root || o === s.clock.root || o === s.space.root || s.blobs.includes(o)) o.visible = false;
    s.rig.root.getObjectByName('cables').visible = false; s.rig.update(s.deck, true, false, 0, 1); const tall = id === 'horn' || id === 'case'; s.cam.fov = 24; s.cam.updateProjectionMatrix(); s.cam.position.set(-2.6, tall ? 7.2 : 7.4, 11.5); s.cam.lookAt(0.5, id === 'horn' ? 1.75 : id === 'case' ? 1.55 : 0.6, 0); if (tall) { s.cam.fov = id === 'horn' ? 32 : 30; s.cam.updateProjectionMatrix(); }
    s.stain.follow(undefined, { ...s.light, pane: 0 }); s.r.shadowMap.needsUpdate = true; s.r.render(s.scene, s.cam); return s.r.domElement.toDataURL('image/webp', 0.86);
  }, id);
  (await import('node:fs')).writeFileSync(`src/ui/tt/${id}.webp`, Buffer.from(u.split(',')[1], 'base64'));
}
await b.close(); await srv.close();
