import * as THREE from 'three';

/** 白平衡：木头、米色墙把光染黄了，像相机那样往回调；再加一点对比 */
const WHITE = [0.9, 1, 1.18], CONTRAST = 0.16;
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }', `vec3 CustomToneMapping( vec3 color ) {
  color = clamp(NeutralToneMapping(color * vec3(${WHITE.map(v => v.toFixed(3)).join(', ')})), 0., 1.); return mix(color, color * color * (3. - 2. * color), ${CONTRAST.toFixed(2)}); }`);
export const GRADE = THREE.CustomToneMapping;
