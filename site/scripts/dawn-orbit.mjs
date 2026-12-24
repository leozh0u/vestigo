// Render from site/scripts or project root with Node, Chrome for Testing and FFmpeg.
// Inputs are the local Blue Marble / Black Marble maps, Solar System Scope
// clouds and the Manhattan aerial camera response. No movie frames are inputs.
// node site/scripts/dawn-orbit.mjs --full produces frames [0,108) at 24 fps.
// Concatenate descent-0001.png at frame 108, without repeating the join pose.
import { readFile, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { once } from "node:events";
import path from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer";
import { PLATE_LUT } from "../src/globe/plate-lut.js";
import { build } from "esbuild";
const site = fileURLToPath(new URL("../", import.meta.url));
const output = path.resolve(site, "../output");
const full = process.argv.includes("--full");
const w = full || process.argv.includes("--hi") ? 1280 : 768,
  h = (w * 9) / 16;
const inputs = {
  day: "public/textures/earth-day.jpg",
  night: "public/textures/earth-night.jpg",
  glow: "public/textures/earth-glow.jpg",
  land: "public/textures/globe-land.png",
  clouds: "public/clouds.jpg",
};
const textures = Object.fromEntries(
  await Promise.all(
    Object.entries(inputs).map(async ([key, name]) => {
      const file = await readFile(path.join(site, name));
      return [
        key,
        "data:image/" +
          (name.endsWith("png") ? "png" : "jpeg") +
          ";base64," +
          file.toString("base64"),
      ];
    }),
  ),
);
const module = await build({
  stdin: { contents: 'export * from "three";', resolveDir: site },
  bundle: true,
  write: false,
  format: "iife",
  globalName: "THREE",
  minify: true,
});
const shader = `
uniform sampler2D day,night,glow,land,clouds,lut;
uniform mat3 viewFrame;
uniform vec3 eye,sun;
uniform float t, lens, sampleWeight;
uniform vec2 size;

const float aspect=16./9.;
const float pi=3.14159265;
const vec3 ellipse=vec3(1.,1.,1.00336409);
float hash(vec2 p){
  vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
  p3+=dot(p3,p3.yzx+33.33);
  return fract((p3.x+p3.y)*p3.z);
}

float sat(float x){return clamp(x,0.,1.);}
vec2 spherical(vec3 p){
  vec3 n=normalize(p*ellipse*ellipse);
  return vec2(.5+atan(n.y,n.x)/(2.*pi),.5+asin(clamp(n.z,-1.,1.))/pi);
}
float noise(vec2 p){
  vec2 cell=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hash(cell),hash(cell+vec2(1,0)),f.x),
             mix(hash(cell+vec2(0,1)),hash(cell+1.),f.x),f.y);
}
float vapor(vec2 uv){
  vec2 q=uv*vec2(2,1);
  float base=texture2D(clouds,uv).r;
  float m=texture2D(clouds,vec2(uv.x*6.,uv.y*4.-2.15)).r;
  float grain=noise(q*940.)+.48*noise(q*2146.)+.25*noise(q*4096.);
  return sat(base*.97 + (.14*m+grain*.14-.13)*smoothstep(.01,.5,base));
}
vec3 stars(vec3 d){
  vec2 loc=spherical(d)*vec2(4300.,2150.);
  float s=hash(floor(loc));
  float core=dot(fract(loc)-.5,fract(loc)-.5);
  return vec3(.76,.86,1.)*step(.9975,s)*exp(-core*13.)*(.01+.46*pow(s,1500.));
}
void main(){
  vec2 uv=gl_FragCoord.xy/size;
  vec2 ndc=uv*2.-1.;
  vec3 rd=normalize(viewFrame*vec3(ndc*vec2(aspect,1.)*lens,-1.));
  vec3 r=normalize(rd*ellipse),o=eye*ellipse;
  float reach=-dot(r,o);
  float b2=max(0.,dot(o,o)-reach*reach);
  float tangent=sqrt(b2)-1.;
  float dist=length(rd-sun);
  float solar=1.-smoothstep(.04,.64,t);

  float settle=smoothstep(.6,.99,t);
  float transition=smoothstep(.64,.95,t);
  vec3 color=vec3(.006,.011,.022)+stars(rd);
  vec3 tint=vec3(.052,.32,.78);
  vec3 gold=vec3(1.,.56,.19);
  float grain=hash(gl_FragCoord.xy+77.*t)-.5;
  float blue=exp(-abs(tangent)*50.);
  if(tangent<0.){
    float depth=sqrt(1.-b2);
    vec3 p=(o+r*(reach-depth))/ellipse;
    vec3 n=normalize(p*ellipse*ellipse);
    float mu=sat(dot(-rd,n));
    float sl=dot(n,sun);
    float daylit=smoothstep(-.15,.09,sl);

    vec2 map=spherical(p);
    vec3 tex=texture2D(day,map).rgb;
    float sea=1.-texture2D(land,map).r;
    float town=texture2D(night,map).r;
    float halo=texture2D(glow,map).r;
    float glint=pow(sat(dot(reflect(rd,n),sun)),99.);
    float sunup=sat(sl);
    vec3 ocean=vec3(.025,.116,.23)+tex*.42+glint*vec3(.27,.29,.29);
    vec3 surface=mix(tex,ocean,sea*.91);
    vec3 nightcol=vec3(.008,.022,.049)+tex*vec3(.065,.092,.132);
    vec3 lights=vec3(1.,.62,.24)*(town*2.25+halo*.53);
    lights+=vec3(.23,.39,.49)*smoothstep(.28,.95,town);
    vec3 shade=nightcol+lights*(1.-smoothstep(-.28,.08,sl));
    vec3 daylight=surface*(.43+.82*pow(sunup,.58))*mix(vec3(1.1,.68,.55),vec3(1.),smoothstep(.0,.43,sl));
    color=mix(shade,daylight,daylit);
    float cloudDepth=sqrt(1.0032-b2);
    vec3 cloudPoint=(o+r*(reach-cloudDepth))/ellipse;
    vec2 cloudMap=spherical(cloudPoint);
    float mist=vapor(cloudMap);
    float contour=vapor(spherical(cloudPoint+.002*sun));
    float shadow=vapor(spherical(p+.004*sun));
    color*=1.-(.29*shadow*daylit);
    vec3 cloudDay=mix(vec3(.99,.53,.28),vec3(.98,.98,1.),smoothstep(-.06,.30,sl))*(.43+.57*sqrt(sunup));
    cloudDay*=1.+.78*(mist-contour);
    vec3 cloudNight=vec3(.084,.16,.27)+lights*.28;
    vec3 cloud=mix(cloudNight,cloudDay,smoothstep(-.16,.095,sl));
    color=mix(color,cloud,smoothstep(.03,.94,mist)*(1.-transition));
    float air=pow(1.-mu,2.3);
    color=mix(color,vec3(.093,.30,.56),air*.67);
    color+=tint*pow(1.-mu,5.)*.72;

    color+=vec3(.95,.4,.08)*exp(-abs(sl+.02)*27.)*.17*(.4+mist)*(1.-transition);
    // Match the incident haze, absorption and per-channel response of the
    // aerial camera as we converge on its nadir. No second image or dissolve.
    vec3 linear=mix(tex/12.92,pow((tex+.055)/1.055,vec3(2.4)),step(.04045,tex));
    vec3 c=pow(linear,vec3(.78))*1.62;
    float fog=1.-exp(-length(eye-p)/(20.*(length(eye)-.9985)));
    c=mix(c,vec3(.3467,.4564,.5841),.97*fog)+vec3(.004,.006,.011);
    vec3 match=vec3(texture2D(lut,vec2(c.r,.5)).r,texture2D(lut,vec2(c.g,.5)).g,texture2D(lut,vec2(c.b,.5)).b);
    color=mix(color,match-vec3(.0064,.0065,.0056),settle);
  }
  float height=max(0.,tangent);
  float edge=exp(-abs(tangent)*165.);
  float sunset=exp(-dist*9.)*solar;
  if(tangent>=0.){
    color+=tint*(.86*edge+.24*blue+.109*exp(-height*18.));
    color+=vec3(.44,.71,1.)*exp(-height*430.);
    color+=gold*sunset*exp(-height*35.)*2.;
    color+=vec3(1.,.93,.76)*solar*(1.-smoothstep(.0041,.0055,dist));
  }
  color+=vec3(.53,.66,.91)*exp(-abs(tangent)*545.)*.41;

  float streak=exp(-abs(dot(rd-sun,viewFrame[1]))*720.)*exp(-dist*8.);
  color+=solar*vec3(1.,.6,.24)*(1.5*exp(-dist*18.)+2.5*exp(-dist*71.)+.10*streak+.12*exp(-dist*3.));
  color*=1.-(1.-settle)*dot(ndc,ndc)*.094;
  color+=(1.-settle)*grain*.009;
  gl_FragColor=vec4(clamp(color,0.,1.)*sampleWeight,1.);
}
`;
const browser = await puppeteer.launch({
  headless: true,
  executablePath: process.env.CHROME || (await puppeteer.executablePath()),
  args: [
    "--disable-sync",
    "--disable-background-networking",
    "--use-gl=angle",
    "--use-angle=metal",
    "--enable-gpu",
    "--enable-unsafe-swiftshader",
  ],
});
let encoder;
try {
  const page = await browser.newPage();
  page.on("console", (m) => {
    if (m.type() === "error") console.error(m.text().slice(0, 2000));
  });
  await page.setContent('<body style="margin:0"><canvas></canvas></body>');
  await page.addScriptTag({ content: module.outputFiles[0].text });
  await page.evaluate(
    async (textures, shader, w, h, lut) => {
      const T = window.THREE;
      const V = (...v) => new T.Vector3(...v),
        rad = Math.PI / 180;
      const canvas = document.querySelector("canvas");
      const renderer = new T.WebGLRenderer({
        canvas,
        preserveDrawingBuffer: true,
      });
      renderer.setSize(w, h);
      renderer.autoClear = false;
      renderer.setClearColor(0x000000);
      const camera = new T.PerspectiveCamera(42, 16 / 9, 0.001, 8);
      const uniforms = {
        size: { value: new T.Vector2(w, h) },
        sampleWeight: { value: 1 },
        t: { value: 0 },
        lens: { value: 0.38 },
        eye: { value: V() },
        sun: { value: V() },
        viewFrame: { value: new T.Matrix3() },
      };
      await Promise.all(
        Object.entries(textures).map(async ([key, url]) => {
          const tex = await new T.TextureLoader().loadAsync(url);
          tex.wrapS = tex.wrapT = T.RepeatWrapping;
          tex.anisotropy = Math.min(
            4,
            renderer.capabilities.getMaxAnisotropy(),
          );
          uniforms[key] = { value: tex };
        }),
      );
      const values = Uint8Array.from(
        lut.r.flatMap((v, i) =>
          [v, lut.g[i], lut.b[i], 1].map((c) => Math.round(255 * c)),
        ),
      );
      const curve = new T.DataTexture(values, lut.r.length, 1, T.RGBAFormat);
      curve.minFilter = curve.magFilter = T.LinearFilter;
      curve.needsUpdate = true;
      uniforms.lut = { value: curve };
      const scene = new T.Scene();
      scene.add(
        new T.Mesh(
          new T.PlaneGeometry(2, 2),
          new T.ShaderMaterial({
            uniforms,
            transparent: true,
            depthWrite: false,
            depthTest: false,
            blending: T.CustomBlending,
            blendSrc: T.OneFactor,
            blendDst: T.OneFactor,
            vertexShader: "void main(){gl_Position=vec4(position.xy,0.,1.);}",
            fragmentShader: shader,
          }),
        ),
      );
      const smooth = (x) => {
        x = Math.max(0, Math.min(1, x));
        return x * x * (3 - 2 * x);
      };
      const basis = (lat, lon) => {
        const n = V(
          Math.cos(lat) * Math.cos(lon),
          Math.cos(lat) * Math.sin(lon),
          Math.sin(lat),
        );
        const e = V(-Math.sin(lon), Math.cos(lon), 0);
        return [n, e, n.clone().cross(e)];
      };
      function pose(t) {
        const glide = smooth((t + 0.09) / 1.04),
          dive = smooth((t - 0.08) / 0.88);
        const [n, e, up] = basis(
          rad * (-7 + 47.72466 * glide),
          rad * (-113 + 39.01904 * glide),
        );
        // Match the logarithmic derivative of the existing descent at t=1.
        const D = ((1.25 * Math.log(3e6 / 150)) / 9.4) * 4.5;
        const logH = Math.log(5 / 3);
        const H = 3e6 * Math.exp(logH * (1 - Math.pow(t, D / logH)));
        const ell = 1 / Math.sqrt(1 - 0.00669438 * n.z * n.z);
        const ground = n.clone().multiplyScalar(ell);
        ground.z *= 0.99330562;
        camera.position.copy(ground).addScaledVector(n, H / 6378137);
        const tilt = rad * 29.45 * (1 - dive);
        uniforms.lens.value = 1 / camera.projectionMatrix.elements[5];
        camera.up.copy(up);
        camera.lookAt(
          camera.position
            .clone()
            .addScaledVector(n, -Math.cos(tilt))
            .addScaledVector(up, Math.sin(tilt)),
        );
        camera.rotateZ(-rad * 33 * (1 - smooth((t - 0.12) / 0.81)));
        camera.updateMatrixWorld();
        const spin = smooth((t - 0.06) / 0.94);
        const pos = startSun
          .clone()
          .applyAxisAngle(
            startSun.clone().cross(endSun).normalize(),
            startSun.angleTo(endSun) * spin,
          );
        uniforms.sun.value.copy(pos);
        uniforms.eye.value.copy(camera.position);
        uniforms.viewFrame.value.setFromMatrix4(camera.matrixWorld);
      }
      const [n, e, up] = basis(-6 * rad, -112.15 * rad);
      const startSun = n
        .clone()
        .multiplyScalar(-0.826)
        .addScaledVector(up, 0.502)
        .addScaledVector(e, 0.256)
        .normalize();
      const endSun = basis(rad * 35, rad * -61)[0];

      window.render = (index, samples) => {
        renderer.clear();
        // Integrate a half-frame shutter at each true camera pose. At rest
        // leave the first exposure intact for its use as the launch poster.
        samples = index === 0 ? 1 : samples;
        uniforms.sampleWeight.value = 1 / samples;
        for (let k = 0; k < samples; k++) {
          const t = (index + 0.5 * ((k + 0.5) / samples - 0.5)) / 108;
          pose(t);
          uniforms.t.value = t;
          renderer.render(scene, camera);
        }
        return canvas.toDataURL("image/jpeg", 0.99).split(",")[1];
      };
    },
    textures,
    shader,
    w,
    h,
    PLATE_LUT,
  );
  encoder = full
    ? spawn(
        "ffmpeg",
        [
          "-y",
          "-v",
          "error",
          "-f",
          "image2pipe",
          "-framerate",
          "24",
          "-c:v",
          "mjpeg",
          "-i",
          "-",
          "-an",
          "-c:v",
          "libx264",
          "-preset",
          "medium",
          "-threads",
          "3",
          "-crf",
          "14",
          "-vf",
          "scale=in_range=full:out_range=tv:out_color_matrix=bt601,format=yuv420p",
          "-color_range",
          "tv",
          "-pix_fmt",
          "yuv420p",
          "-movflags",
          "+faststart",
          path.join(output, "orbit.mp4"),
        ],
        { stdio: ["pipe", "ignore", "inherit"] },
      )
    : null;
  const selected = [0, 12, 24, 36, 48, 60, 72, 84, 96, 102, 107, 108];
  for (const i of full ? Array.from({ length: 108 }, (_, i) => i) : selected) {
    const bytes = Buffer.from(
      await page.evaluate(
        (i, samples) => window.render(i, samples),
        i,
        full ? 3 : 1,
      ),
      "base64",
    );
    if (selected.includes(i))
      await writeFile(path.join(output, "orbit-" + i + ".jpg"), bytes);
    if (encoder && !encoder.stdin.write(bytes))
      await once(encoder.stdin, "drain");
    if (i % 12 === 0) console.log("orbit", i, bytes.length);
  }
  if (encoder) {
    encoder.stdin.end();
    const [code] = await once(encoder, "exit");
    if (code) throw Error("encode failed");
  }
} finally {
  if (encoder && encoder.exitCode === null) encoder.kill();
  await browser.close();
}
