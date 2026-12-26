import * as THREE from 'three';

/** 白平衡：木头、米色墙把光染黄了，像相机那样往回调；再加一点对比 */
const WHITE = [0.9, 1, 1.18], CONTRAST = 0.16;
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }', `vec3 CustomToneMapping( vec3 color ) {
  color = clamp(NeutralToneMapping(color * vec3(${WHITE.map(v => v.toFixed(3)).join(', ')})), 0., 1.); return mix(color, color * color * (3. - 2. * color), ${CONTRAST.toFixed(2)}); }`);
export const GRADE = THREE.CustomToneMapping;

/** 影子的柔边：原来每点只取 5 个样，靠噪点遮掩，浅色机身上看得出一粒一粒的。改成 8 个，噪点只留一点 */
{
  const c = THREE.ShaderChunk, was = c.shadowmap_pars_fragment;
  c.shadowmap_pars_fragment = was.replace(/float phi = interleavedGradientNoise\( gl_FragCoord\.xy \) \* PI2;\s*shadow = \([\s\S]*?\) \* 0\.2;/, `float phi = interleavedGradientNoise( gl_FragCoord.xy ) * 1.2; shadow = 0.;
				for ( int i = 0; i < 8; i ++ ) shadow += texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( i, 8, phi ) * radius, shadowCoord.z ) );
				shadow /= 8.;`);
  if (c.shadowmap_pars_fragment === was) console.warn('影子的取样没改上，three 的着色器变了');
}
