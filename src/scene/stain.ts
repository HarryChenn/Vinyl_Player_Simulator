import * as THREE from 'three';

/** 半透明唱片投下的彩色影子。阴影贴图只有明暗，所以这里直接算：从物体表面朝主光看，光路穿过唱片就乘上那一处的胶色。 */
export class Stain {
  private u = { stainMap: { value: null as THREE.Texture | null }, stainC: { value: new THREE.Vector3() }, stainN: { value: new THREE.Vector3() }, stainX: { value: new THREE.Vector3() }, stainZ: { value: new THREE.Vector3() }, stainR: { value: new THREE.Vector2() } };
  private static HEAD = `#include <common>
    uniform sampler2D stainMap; uniform vec3 stainC, stainN, stainX, stainZ; uniform vec2 stainR;
    vec3 stain(vec3 P, vec3 L) {
      float R = stainR.x, nl = dot(L, stainN); if (stainR.y < .5 || abs(nl) < .02) return vec3(1.);
      float t = dot(stainC - P, stainN) / nl; if (t < .004) return vec3(1.);
      vec3 h = P + L * t - stainC; float r = length(h), soft = .004 + t * .025, k = 1. - smoothstep(R - soft, R + soft, r); if (k <= 0.) return vec3(1.);
      vec4 c = textureLod(stainMap, .5 + .5 * vec2(dot(h, stainX), -dot(h, stainZ)) / R, max(0., log2(soft / R * 300.)));
      vec3 d = pow(c.rgb, vec3(1. / 2.2)); float m = max(d.r, max(d.g, d.b)); d = mix(d, d / max(m, .01) * .96, .65 * smoothstep(.1, .4, m));
      // 直射光比环境光强得多，胶的本色几乎全透过来；烟黑色的胶照旧暗
      d = pow(d, vec3(2.2)); d *= mix(1., .92 / max(max(d.r, max(d.g, d.b)), .01), .8 * smoothstep(.1, .4, m));
      return mix(vec3(1.), d * (1. - smoothstep(.85, 1., c.a)) * (1. - .55 * smoothstep(R - .05 - soft, R - .01, r)), k);
    }`;
  /** 让这组物体能接住彩色影子 */
  on(root: THREE.Object3D) {
    root.traverse(o => { for (const m of [(o as THREE.Mesh).material].flat()) {
      if (!(m instanceof THREE.MeshStandardMaterial) || m.userData.stain) continue; m.userData.stain = true;
      m.onBeforeCompile = s => { Object.assign(s.uniforms, this.u); s.fragmentShader = s.fragmentShader.replace('#include <common>', Stain.HEAD).replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace(/(directLight\.color \*= [^;]*getShadow\( directionalShadowMap[^;]*;)/, '$1\n\t\tdirectLight.color *= stain( geometryPosition, directLight.direction );')); };
      m.customProgramCacheKey = () => 'stain';
    } });
  }
  /** 画之前调用：唱片此刻的位置换算到镜头坐标 */
  follow(record: THREE.Object3D | undefined, cam: THREE.Camera) {
    const d = (record?.visible ? record.userData.film : undefined) as { map: THREE.Texture; R: number } | undefined, u = this.u; u.stainR.value.set(d?.R ?? 1, d ? 1 : 0); if (!d || !record) return;
    record.updateMatrixWorld(); cam.updateMatrixWorld(); const v = cam.matrixWorldInverse; u.stainMap.value = d.map; u.stainC.value.setFromMatrixPosition(record.matrixWorld).applyMatrix4(v);
    [u.stainX, u.stainN, u.stainZ].forEach((a, i) => a.value.setFromMatrixColumn(record.matrixWorld, i).transformDirection(v));
  }
}
