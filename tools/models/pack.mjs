// 压缩模型：量化加 meshopt。用法：node pack.mjs 装有 gltf-transform 的目录 输入.glb 输出.glb
import { createRequire } from 'node:module'; import { statSync } from 'node:fs'; import { pathToFileURL } from 'node:url';
const [dir, from, to] = process.argv.slice(2), req = createRequire(dir + '/x.js'), get = n => import(pathToFileURL(req.resolve(n)).href);
const { NodeIO } = await get('@gltf-transform/core'), { ALL_EXTENSIONS } = await get('@gltf-transform/extensions'), { dedup, weld, prune, meshopt } = await get('@gltf-transform/functions'), { MeshoptEncoder, MeshoptDecoder } = await get('meshoptimizer');
await MeshoptEncoder.ready; const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder }), doc = await io.read(from);
await doc.transform(dedup({ keepUniqueNames: true }), weld(), prune({ keepAttributes: true, keepLeaves: true }), meshopt({ encoder: MeshoptEncoder, level: 'high', quantizePosition: 15, quantizeNormal: 10, quantizeTexcoord: 15, quantizeColor: 8 })); await io.write(to, doc);
let tri = 0; for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) tri += (p.getIndices()?.getCount() ?? 0) / 3; console.log(to, statSync(from).size >> 10, 'KB →', statSync(to).size >> 10, 'KB，', tri, '个三角形');
