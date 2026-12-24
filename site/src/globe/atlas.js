import * as T from "three";

const rad = Math.PI / 180;
const clamp = T.MathUtils.clamp;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const ease = (t) => t * t * t * (10 + t * (-15 + 6 * t));
const vertexShader = `
  varying vec2 coord;
  varying vec3 n,eye;
  void main(){
    coord=uv;
    vec4 view=modelViewMatrix*vec4(position,1.);
    n=normalMatrix*normal;
    eye=-view.xyz;
    gl_Position=projectionMatrix*view;
  }`;
const fragmentShader = `
  varying vec2 coord;
  varying vec3 n,eye;
  uniform sampler2D day,night,clouds,land,glow;
  uniform float drift,focus;
  void main(){
    vec3 N=normalize(n),V=normalize(eye);
    vec3 L=normalize(mix(vec3(-.88,.53,.19),vec3(-.61,.42,.67),focus));
    float sun=dot(N,L);
    float daylight=smoothstep(-.19,.24,sun);
    float rim=1.-max(0.,dot(N,V));
    vec2 uv=coord+vec2(drift,0.);
    float vapor=texture2D(clouds,uv).r;
    float shadow=texture2D(clouds,uv+vec2(-.002,.002)).r;
    float sea=1.-texture2D(land,coord).r;
    vec3 terrain=texture2D(day,coord).rgb;
    terrain=mix(terrain,vec3(.025,.12,.23)+terrain*.48,sea*.78);
    vec3 color=terrain*(vec3(.06,.11,.19)+daylight*(.4+.69*max(0.,sun)));
    color*=1.-.31*shadow;
    float sparkle=pow(max(dot(reflect(-L,N),V),0.),52.);
    color+=sea*daylight*sparkle*vec3(.4,.49,.55);
    vec3 city=texture2D(night,coord).rgb;
    vec3 bloom=texture2D(glow,coord).rgb;
    color+=(city*1.48+bloom*.39)*vec3(1.,.75,.46)*(1.-daylight);
    color=mix(color,vec3(.045,.079,.13)+vec3(.91,.94,.98)*daylight*(.45+.55*max(sun,0.)),smoothstep(.03,.94,vapor)*.89);
    color+=vec3(.13,.42,.8)*pow(rim,2.3)*(.18+.96*daylight);
    color+=vec3(.46,.72,.98)*pow(rim,6.)*daylight;
    gl_FragColor=vec4(color,1.);
  }`;

export function vector(lat, lon) {
  const r = Math.cos(lat * rad);
  return new T.Vector3(
    r * Math.cos(lon * rad),
    Math.sin(lat * rad),
    -r * Math.sin(lon * rad),
  );
}
export class Atlas {
  constructor(canvas, motion) {
    this.canvas = canvas;
    this.motion = motion;
    this.renderer = new T.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: "low-power",
    });
    this.camera = new T.PerspectiveCamera(38, 1, 0.1, 30);
    this.scene = new T.Scene();
    this.planet = new T.Group();
    this.scene.add(this.planet);
    this.planet.rotation.set(0.34, -1.92, 0);
    this.zoom = 1;
    this.focus = 0;
    this.paused = false;
    this.marks = new T.Group();
    this.planet.add(this.marks);
    const loader = new T.TextureLoader();
    const uniforms = (this.uniforms = {
      drift: { value: 0 },
      focus: { value: 0 },
    });
    this.ready = Promise.all(
      Object.entries({
        day: "/textures/earth-day.jpg",
        night: "/textures/earth-night.jpg",
        glow: "/textures/earth-glow.jpg",
        clouds: "/clouds.jpg",
        land: "/textures/globe-land.png",
      }).map(async ([key, path]) => {
        const map = await loader.loadAsync(path);
        map.wrapS = T.RepeatWrapping;
        map.anisotropy = Math.min(
          4,
          this.renderer.capabilities.getMaxAnisotropy(),
        );
        uniforms[key] = { value: map };
      }),
    ).then(() => {
      const surface = new T.Mesh(
        new T.SphereGeometry(1, 160, 100),
        new T.ShaderMaterial({ vertexShader, fragmentShader, uniforms }),
      );
      this.planet.add(surface);
      const halo = new T.Mesh(
        new T.SphereGeometry(1.054, 128, 80),
        new T.ShaderMaterial({
          side: T.BackSide,
          transparent: true,
          depthWrite: false,
          blending: T.AdditiveBlending,
          vertexShader,
          fragmentShader: `varying vec3 n,eye;
        void main(){
          float d=abs(dot(normalize(eye),normalize(n)));
          float light=smoothstep(-.7,.8,dot(normalize(n),normalize(vec3(-.9,.58,0.))));
          gl_FragColor=vec4(.16,.49,1.,pow(min(1.,d/.315),4.)*(.08+.72*light));
        }`,
        }),
      );
      this.planet.add(halo);
      this.resize();
      this.update(0);
      canvas.classList.add("ready");
    });
    this.input();
    this.resize();
  }
  resize() {
    const w = innerWidth,
      h = innerHeight;
    this.renderer.setPixelRatio(
      Math.min(devicePixelRatio, 2, Math.sqrt(3200000 / (w * h))),
    );
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
  input() {
    const el = this.canvas;
    let drag;
    el.onpointerdown = (e) => {
      if (e.button !== 0 || !e.isPrimary) return;
      el.setPointerCapture(e.pointerId);
      drag = e;
      this.flight = null;
      this.velocity = 0;
    };
    el.onpointermove = (e) => {
      if (!drag || drag.pointerId !== e.pointerId) return;
      const factor = 3.2 / Math.min(innerWidth, innerHeight) / this.zoom;
      const delta = (e.clientX - drag.clientX) * factor;
      this.planet.rotation.y += delta;
      this.planet.rotation.x = clamp(
        this.planet.rotation.x + (e.clientY - drag.clientY) * factor,
        -1.56,
        1.56,
      );
      this.velocity = clamp(
        (delta * 1000) / Math.max(12, e.timeStamp - drag.timeStamp),
        -2,
        2,
      );
      drag = e;
    };
    el.onlostpointercapture = () => {
      drag = null;
    };
    el.onwheel = (e) => {
      e.preventDefault();
      this.scale(Math.exp(-clamp(e.deltaY, -100, 100) * 0.002));
    };
    el.onkeydown = (e) => {
      if (e.key === "+" || e.key === "=") this.scale(1.18);
      else if (e.key === "-") this.scale(1 / 1.18);
      else if (e.key.startsWith("Arrow")) {
        this.flight = null;
        this.planet.rotation.y +=
          { ArrowLeft: -0.14, ArrowRight: 0.14 }[e.key] || 0;
        this.planet.rotation.x = clamp(
          this.planet.rotation.x +
            ({ ArrowUp: -0.14, ArrowDown: 0.14 }[e.key] || 0),
          -1.56,
          1.56,
        );
      } else return;
      e.preventDefault();
    };
    this.dragging = () => !!drag;
  }
  scale(by) {
    this.flight = null;
    this.zoom = clamp(this.zoom * by, 0.72, 3);
  }
  clear() {
    this.flight = null;
    this.velocity = 0;
    for (const m of this.marks.children) {
      m.geometry.dispose();
      m.material.dispose();
    }
    this.marks.clear();
  }
  fly(point, zoom = 1.26) {
    const r = this.planet.rotation;
    this.velocity = 0;
    this.flight = {
      t: 0,
      x: r.x,
      y: r.y,
      z: this.zoom,
      zoom,
      dx: point ? point.lat * rad - r.x : 0,
      dy: point ? wrap(-Math.PI / 2 - point.lon * rad - r.y) : 0,
    };
  }
  mark(point, color, broad = false) {
    const p = vector(point.lat, point.lon);
    const ring = new T.Mesh(
      new T.RingGeometry(broad ? 0.086 : 0.018, broad ? 0.091 : 0.022, 80),
      new T.MeshBasicMaterial({
        color,
        side: T.DoubleSide,
        transparent: true,
        opacity: 0.95,
      }),
    );
    ring.position.copy(p).multiplyScalar(1.004);
    ring.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), p);
    this.marks.add(ring);
    const dot = new T.Mesh(
      new T.CircleGeometry(broad ? 0.086 : 0.009, 48),
      new T.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: broad ? 0.2 : 1,
      }),
    );
    dot.position.copy(ring.position);
    dot.quaternion.copy(ring.quaternion);
    this.marks.add(dot);
  }
  update(dt) {
    const r = this.planet.rotation,
      reduced = this.motion.matches;
    const target = Number(this.selected || false);
    this.focus += (target - this.focus) * (reduced ? 1 : 1 - Math.exp(-dt * 6));
    this.uniforms.focus.value = this.focus;
    if (!reduced && !this.paused) this.uniforms.drift.value += dt * 0.00055;
    const f = this.flight;
    if (f) {
      f.t = reduced ? 1 : Math.min(1, f.t + dt / 1.58);
      const k = ease(f.t);
      r.x = f.x + f.dx * k;
      r.y = f.y + f.dy * k;
      this.zoom = f.z + (f.zoom - f.z) * k - 0.12 * Math.sin(Math.PI * k);
      if (f.t === 1) this.flight = null;
    } else if (!reduced && !this.dragging() && !this.paused) {
      r.y += dt * ((this.velocity || 0) + (this.selected ? 0 : 0.038));
      this.velocity = (this.velocity || 0) * Math.exp(-dt * 4);
    }
    const w = innerWidth,
      h = innerHeight,
      mobile = w <= 760 && h > w;
    const radius =
      (mobile
        ? Math.min(w * 0.49, h * 0.215)
        : Math.min(w * 0.269, h * 0.344)) * this.zoom;
    const focal = h / (2 * Math.tan(19 * rad));
    this.camera.position.z = Math.sqrt(1 + (focal / radius) ** 2);
    const x = mobile ? 0.5 : 0.694 + 0.032 * this.focus,
      y = mobile ? 0.322 - 0.075 * this.focus : 0.426;
    this.camera.setViewOffset(w, h, w * (0.5 - x), h * (0.5 - y), w, h);
    this.renderer.render(this.scene, this.camera);
    return [r.x / rad, wrap(-Math.PI / 2 - r.y) / rad];
  }
}
