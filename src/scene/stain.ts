import * as THREE from 'three';
import type { Light } from './day';

/**
 * 主光一路上碰到的东西，都在着色器里直接算，不靠阴影贴图：
 * 半透明唱片——光路穿过它就乘上那一处的胶色（阴影贴图只有明暗，没有颜色）；
 * 窗格和灯罩——白天的窗影、晚上灯下的光圈，边缘是柔的。
 */
export class Stain {
  private round = Object.assign(new THREE.DataTexture(new Uint8Array([255]), 1, 1, THREE.RedFormat), { needsUpdate: true });
  private u = { stainEdge: { value: this.round as THREE.Texture }, stainMap: { value: null as THREE.Texture | null }, stainC: { value: new THREE.Vector3() }, stainN: { value: new THREE.Vector3() }, stainX: { value: new THREE.Vector3() }, stainZ: { value: new THREE.Vector3() }, stainR: { value: new THREE.Vector2() },
    paneO: { value: new THREE.Vector3() }, paneU: { value: new THREE.Vector3() }, paneV: { value: new THREE.Vector3() }, paneK: { value: new THREE.Vector3() } };
  private static HEAD = `#include <common>
    uniform sampler2D stainMap, stainEdge; uniform vec3 stainC, stainN, stainX, stainZ; uniform vec2 stainR; uniform vec3 paneO, paneU, paneV, paneK;
    // 镜头坐标 → 世界坐标：后面全按世界坐标算，反射环境换机位拍的时候也对
    vec3 toWorld(vec3 p) { return cameraPosition + p * mat3(viewMatrix); }
    vec3 stain(vec3 P, vec3 L) {
      float F = stainR.x, nl = dot(L, stainN); if (stainR.y < .5 || abs(nl) < .02) return vec3(1.);
      float t = dot(stainC - P, stainN) / nl; if (t < .004) return vec3(1.);
      vec3 h = P + L * t - stainC; vec2 q = vec2(dot(h, stainX), -dot(h, stainZ)); float r = length(h), R = F * textureLod(stainEdge, vec2(atan(q.y, q.x) / 6.2831853, .5), 0.).r, soft = .004 + t * .025, k = 1. - smoothstep(R - soft, R + soft, r); if (k <= 0.) return vec3(1.);
      vec4 c = textureLod(stainMap, .5 + .5 * q / F, max(0., log2(soft / F * 300.)));
      vec3 d = pow(c.rgb, vec3(1. / 2.2)); float m = max(d.r, max(d.g, d.b)); d = mix(d, d / max(m, .01) * .96, .65 * smoothstep(.1, .4, m));
      // 直射光比环境光强得多，胶的本色几乎全透过来；烟黑色的胶照旧暗
      d = pow(d, vec3(2.2)); d *= mix(1., .92 / max(max(d.r, max(d.g, d.b)), .01), .8 * smoothstep(.1, .4, m));
      return mix(vec3(1.), d * (1. - smoothstep(.85, 1., c.a)) * (1. - .55 * smoothstep(R - .05 - soft, R - .01, r)), k);
    }
    // paneK：窗影浓度、横移、灯圈浓度
    float pane(vec3 P) {
      vec2 q = vec2(dot(P - paneO, paneU), dot(P - paneO, paneV)), s = vec2(3.1, 2.7), d = abs(mod(q + vec2(paneK.y, 1.5) + s * .5, s) - s * .5), b = smoothstep(vec2(.02), vec2(.2), d), w = 1. - smoothstep(vec2(6.4, 3.9), vec2(7., 4.4), abs(q));
      return (1. - paneK.x * (1. - b.x * b.y * w.x * w.y)) * mix(1., .07 + .93 * exp(-dot(q, q) / 15.), paneK.z);
    }`;
  /** 金属台面、黑胶几乎只有反光，投影落上去看不见，唱臂就像飘着：朝上的面被挡住主光时，反光和不带影子的补光都压暗一截 */
  private static CONTACT = `#if defined( RE_IndirectSpecular )
      { float k = 1. - .5 * hid * smoothstep(.6, .95, dot(geometryNormal, (viewMatrix * vec4(0., 1., 0., 0.)).xyz)); radiance *= k; clearcoatRadiance *= k; reflectedLight.directDiffuse *= k; reflectedLight.directSpecular *= k; }
    #endif
    #include <lights_fragment_end>`;
  /** 让这组物体接住窗影和彩色影子。唱片自己（film）不算自己的影子 */
  on(root: THREE.Object3D, film = false) {
    root.traverse(o => { for (const m of [(o as THREE.Mesh).material].flat()) {
      if (!(m instanceof THREE.MeshStandardMaterial) || m.userData.stain) continue; m.userData.stain = true; const was = m.onBeforeCompile, key = m.customProgramCacheKey();
      m.onBeforeCompile = (s, r) => { was.call(m, s, r); Object.assign(s.uniforms, this.u); s.fragmentShader = s.fragmentShader.replace('#include <common>', Stain.HEAD).replace('#include <lights_fragment_begin>', 'float hid = 0.;\n' + THREE.ShaderChunk.lights_fragment_begin.replace(/directLight\.color \*= ([^;]*getShadow\( directionalShadowMap[^;]*);/, `float open = $1;\n\t\thid = 1. - open; directLight.color *= open;\n\t\tdirectLight.color *= pane( toWorld( geometryPosition ) )${film ? '' : ' * stain( toWorld( geometryPosition ), directLight.direction * mat3( viewMatrix ) )'};`)).replace('#include <lights_fragment_end>', Stain.CONTACT); };
      m.customProgramCacheKey = () => key + 'stain' + film;
    } });
  }
  /**
   * 房间的材质：漫反射已经烤好，这里只留主光。near 是唱片柜和它背后的墙，跟唱机共用窗影和灯圈；
   * 其余地方按光线是不是真从窗洞进来算，唱片柜挡住的地方没有太阳；晚上灯光也已经烤进去了。
   */
  room(s: { uniforms: object; fragmentShader: string }, near: boolean) {
    Object.assign(s.uniforms, this.u);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', Stain.HEAD + `
    uniform float sun;
    float sunny(vec3 P, vec3 L) {
      if (sun < .01 || L.x > -.05) return 0.; float t = (-17. - P.x) / L.x, y = P.y + L.y * t, z = P.z + L.z * t, a = .06 + t * .008, bar = max(max(smoothstep(.2 + a, .2 - a, abs(z - 9.8)), smoothstep(.13 + a, .13 - a, abs(y - 4.2))), smoothstep(.13 + a, .13 - a, abs(y - 9.9)));
      float k = smoothstep(-1.4 - a, -1.4 + a, y) * smoothstep(15.6 + a, 15.6 - a, y) * smoothstep(2.2 - a, 2.2 + a, z) * smoothstep(17.4 + a, 17.4 - a, z) * (1. - bar) * mix(1., .3, max(smoothstep(8.4, 7.9, z), smoothstep(12., 12.5, z)));
      vec3 lo = (vec3(-6.9, -4.35, -3.4) - P) / L, hi = (vec3(10.4, 0., 2.9) - P) / L, n = min(lo, hi), f = max(lo, hi); float e = max(max(n.x, n.y), max(n.z, 0.)), q = min(f.x, min(f.y, f.z)); return k * smoothstep(.25, -.05, q - e) * sun;
    }`).replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace(/(directLight\.color \*= [^;]*getShadow\( directionalShadowMap[^;]*;)/, `$1\n\t\tdirectLight.color *= ${near ? 'pane( toWorld( geometryPosition ) ) * stain( toWorld( geometryPosition ), directLight.direction * mat3( viewMatrix ) )' : 'sunny( toWorld( geometryPosition ), directLight.direction * mat3( viewMatrix ) )'};`)
      // 补光和射灯是给唱机打的，房间不吃
      .replace(/(getDirectionalLightInfo\([^;]*;[\s\S]*?)(\n\t\tRE_Direct)/, '$1\n\t\t#if ( UNROLLED_LOOP_INDEX >= NUM_DIR_LIGHT_SHADOWS )\n\t\tdirectLight.color = vec3( 0. );\n\t\t#endif$2').replace(/(getSpotLightInfo\([^;]*;)/, '$1 directLight.color = vec3( 0. );'));
  }
  /** 画之前调用：唱片和窗此刻的位置 */
  follow(record: THREE.Object3D | undefined, l: Light) {
    const u = this.u; u.paneO.value.set(0.3, 1, 0); u.paneK.value.set(l.pane, l.drift, l.lamp);
    u.paneU.value.set(0, 1, 0).cross(l.dir).normalize(); u.paneV.value.copy(l.dir).cross(u.paneU.value).normalize();
    const d = (record?.visible ? record.userData.film : undefined) as { map: THREE.Texture; R: number; edge?: THREE.Texture } | undefined; u.stainR.value.set(d?.R ?? 1, d ? 1 : 0); if (!d || !record) return;
    record.updateMatrixWorld(); u.stainMap.value = d.map; u.stainEdge.value = d.edge ?? this.round; u.stainC.value.setFromMatrixPosition(record.matrixWorld);
    [u.stainX, u.stainN, u.stainZ].forEach((a, i) => a.value.setFromMatrixColumn(record.matrixWorld, i).normalize());
  }
}
