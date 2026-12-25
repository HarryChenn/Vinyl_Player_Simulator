import * as THREE from 'three';

/** 凑近看针尖时的景深。主画面照常画到屏幕（颜色和抗锯齿不变），再抄一份按远近虚化；离远了完全不运行。 */
const VS = 'varying vec2 u; void main() { u = uv; gl_Position = vec4(position.xy, 0., 1.); }';
/** 弥散圆半径占画面高度的比例：约等于 50 mm 镜头 f/16 贴近拍 */
const APERTURE = 0.015, MAX = 0.014;
const COC = 'uniform float focus, open; float coc(float q) { return min(open * abs(1. - focus * q) / focus, float(' + MAX + ')); }';
export class Focus {
  private far = new THREE.ShaderMaterial({ vertexShader: 'varying float z; void main() { vec4 p = modelViewMatrix * vec4(position, 1.); z = -p.z; gl_Position = projectionMatrix * p; }', fragmentShader: 'varying float z; void main() { gl_FragColor = vec4(1. / z); }' });
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); private flat = new THREE.Scene(); private eye = new THREE.OrthographicCamera(); private ink = new THREE.Color(); private at = new THREE.Vector3();
  private shot?: THREE.FramebufferTexture; private depth = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); private soft = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
  private u = { shot: { value: null as THREE.Texture | null }, depth: { value: this.depth.texture }, soft: { value: this.soft.texture }, focus: { value: 2 }, open: { value: 0 }, asp: { value: 1 }, h: { value: 1 } };
  private gather = this.pass(`uniform sampler2D shot, depth; uniform float asp, h; ${COC}
    void main() {
      float q = texture2D(depth, u).r, c = coc(q), n = 1., near = 0., turn = 6.2832 * fract(52.9829 * fract(dot(gl_FragCoord.xy, vec2(.06711, .00584)))); vec3 sum = texture2D(shot, u).rgb;
      for (int i = 0; i < 44; i++) {
        float r = sqrt((float(i) + .5) / 44.) * float(${MAX}), t = float(i) * 2.39996 + turn; vec2 p = u + vec2(cos(t) / asp, sin(t)) * r;
        float k = texture2D(depth, p).r, s = coc(k); if (k < q) s = min(s, c * 2.); float m = smoothstep(r - .0012, r + .0012, s);
        sum += mix(sum / n, texture2D(shot, p).rgb, m); n += 1.; near += k > q ? m : 0.;
      }
      gl_FragColor = vec4(sum / n, min(1., near / 20.));
    }`);
  private mix = this.pass(`uniform sampler2D shot, depth, soft; uniform float h; ${COC}
    void main() { vec4 s = texture2D(soft, u); gl_FragColor = vec4(mix(texture2D(shot, u).rgb, s.rgb, max(s.a, smoothstep(.6, 2.2, coc(texture2D(depth, u).r) * h))), 1.); }`);
  private pass(fragment: string) { return new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: 'varying vec2 u;' + fragment, uniforms: this.u, depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false }); }
  constructor() { this.flat.add(this.quad); this.quad.frustumCulled = false; }

  /** 主画面画完后调用。tip 是对焦的位置（针尖） */
  apply(r: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.PerspectiveCamera, tip: THREE.Vector3) {
    const d = -this.at.copy(tip).applyMatrix4(cam.matrixWorldInverse).z, k = 1 - THREE.MathUtils.smoothstep(this.at.length(), 2.4, 3.4); if (k <= 0 || d <= 0) return;
    const { x: w, y: h } = r.getDrawingBufferSize(new THREE.Vector2()), hw = Math.max(1, w >> 1), hh = Math.max(1, h >> 1);
    if (this.shot?.image.width !== w || this.shot.image.height !== h) { this.shot?.dispose(); this.shot = new THREE.FramebufferTexture(w, h); this.shot.minFilter = this.shot.magFilter = THREE.LinearFilter; this.u.shot.value = this.shot; this.depth.setSize(hw, hh); this.soft.setSize(hw, hh); }
    Object.assign(this.u.focus, { value: d }); this.u.open.value = APERTURE * k / Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)); this.u.asp.value = w / h; this.u.h.value = h;
    r.copyFramebufferToTexture(this.shot);
    const bg = scene.background, auto = r.shadowMap.autoUpdate, a = r.getClearAlpha(); r.getClearColor(this.ink); scene.background = null; scene.overrideMaterial = this.far; r.shadowMap.autoUpdate = false; r.setClearColor(0, 0);
    r.setRenderTarget(this.depth); r.render(scene, cam); scene.background = bg; scene.overrideMaterial = null; r.setClearColor(this.ink, a);
    this.quad.material = this.gather; r.setRenderTarget(this.soft); r.render(this.flat, this.eye); this.quad.material = this.mix; r.setRenderTarget(null); r.render(this.flat, this.eye); r.shadowMap.autoUpdate = auto;
  }
  dispose() { this.shot?.dispose(); this.depth.dispose(); this.soft.dispose(); this.far.dispose(); this.gather.dispose(); this.mix.dispose(); this.quad.geometry.dispose(); }
}
