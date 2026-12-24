import{W as C,A as z,S as G,P as D,D as b,a as N,T as W,M as _,V as L,b as c,c as d,d as T,e as A,B as f,C as y,G as x,f as P,E as B,g as S,h as w,i as v}from"./three-CSW8yUeA.js";const m=new w(-2.35,.62,-1.85).normalize(),n={metal:"/textures/globe-metal.png",natural:"/textures/earth-day.jpg",land:"/textures/globe-land.png",growth:"/textures/globe-growth.png",relief:"/textures/globe-relief.png",lights:"/textures/earth-night.jpg",glow:"/textures/earth-glow.jpg",rough:"/textures/globe-rough.png",normal:"/textures/globe-normal.png"};class M{constructor(t){this.canvas=t,this.progress=0,this.targetProgress=0,this.spin=.045,this.held=!1,this.spinning=!0,this.renderer=new C({canvas:t,antialias:!0,alpha:!0}),this.renderer.setPixelRatio(Math.min(window.devicePixelRatio,2)),this.renderer.toneMapping=z,this.renderer.toneMappingExposure=1.45,this.scene=new G,this.camera=new D(42,1,.1,100),this.baseDistance=3.55,this.fit=1,this.camera.position.set(0,0,this.baseDistance),this.safeBottom=0,this.lift=0,this.exposureLift=1,this.sun=m.clone(),this.scene.environment=this.buildEnvironment(),this.rim=new b(14477823,1.55),this.rim.position.set(-3.2,1.4,-1.8),this.scene.add(this.rim),this.key=new b(16774370,.85),this.key.position.copy(m).multiplyScalar(4),this.scene.add(this.key),this.ambient=new N(6056832,.95),this.scene.add(this.ambient);const e=new W,a=(i,s=!0)=>{const o=e.load(i);return s&&(o.colorSpace=S),o.anisotropy=this.renderer.capabilities.getMaxAnisotropy(),o};this.uniforms={uGrowth:{value:0},uNatural:{value:a(n.natural)},uGrowthMap:{value:a(n.growth,!1)},uLand:{value:a(n.land,!1)},uLights:{value:a(n.lights,!1)},uGlow:{value:a(n.glow,!1)},uNight:{value:0},uSun:{value:m.clone()}},this.material=new _({map:a(n.metal),roughnessMap:a(n.rough,!1),normalMap:a(n.normal,!1),normalScale:new L(.055,.055),displacementMap:a(n.relief,!1),displacementScale:0,displacementBias:0,metalness:.98,roughness:1,envMapIntensity:1.35}),this.material.onBeforeCompile=i=>{Object.assign(i.uniforms,this.uniforms),i.fragmentShader=i.fragmentShader.replace("#include <common>",`
          #include <common>
          uniform float uGrowth;
          uniform sampler2D uNatural;
          uniform sampler2D uGrowthMap;
          uniform sampler2D uLand;
          uniform sampler2D uLights;
          uniform sampler2D uGlow;
          uniform float uNight;
          uniform vec3 uSun;
          varying vec2 vGlobeUv;
          varying vec3 vGlobeNormal;
        `).replace("#include <map_fragment>",`
          #include <map_fragment>
          /*
            Chrome, and only faintly engraved.

            At metalness 0.98 there is no diffuse term: diffuseColor stops
            being a colour the surface *has* and becomes F0, the colour the
            surface reflects *with*. Polished steel reflects at about 0.95
            across the spectrum, near white.

            globe-metal.png runs from 111 to 238 and puts most of its mass near
            128, so more than half the sphere was reflecting at roughly half
            strength in soft irregular patches. That is what read as blurry and
            fake: not a blurred reflection but a reflection tinted down by a
            cloud map. Twenty-two per cent of the map over near-white keeps the
            coastlines as an etch and stops the blotches dimming the mirror.

            Only while it is metal. Once the world is alive the same variable is
            an ordinary albedo again and the satellite photograph replaces it.
          */
          diffuseColor.rgb = mix(vec3(0.95, 0.96, 0.98),
                                 clamp(diffuseColor.rgb * 1.45, 0.0, 1.0), 0.22);

          float vMoment = texture2D(uGrowthMap, vGlobeUv).r;
          float vLand = texture2D(uLand, vGlobeUv).r;
          // The clock runs slightly past 1, so the last pixels finish rather
          // than being left one frame short of alive.
          float vClock = uGrowth * 1.12;
          // A soft band at the advancing front: narrow enough to read as a
          // front, wide enough not to alias into a jagged line.
          float vAlive = smoothstep(vMoment - 0.09, vMoment + 0.09, vClock);
          float vWet = (1.0 - vLand) * vAlive;
          vec4 vLiving = texture2D(uNatural, vGlobeUv);
          /*
            Blue Marble is a daylight photograph of every part of the planet at
            once, which is convenient and is not a thing you can ever see. The
            lighting handles most of the correction — the sun is behind, so the
            face you are looking at gets almost no direct light — but the
            daytime albedo is still there underneath, and a fully dark ocean
            that is nonetheless the colour of a lit ocean reads as grey plastic.

            So the night side loses most of its colour and keeps a little, cold.
            The little that is kept is not decoration: cloud and ice do pick up
            moonlight, and a night side at zero is a hole rather than a planet.
          */
          float vDark = smoothstep(0.26, -0.34, dot(normalize(vGlobeNormal), uSun)) * uNight;
          vec3 vNightAlbedo = mix(vLiving.rgb, vec3(0.026, 0.034, 0.052),
                                  0.94 * vDark);
          diffuseColor.rgb = mix(diffuseColor.rgb, vNightAlbedo, vAlive);
        `).replace("#include <roughnessmap_fragment>",`
          #include <roughnessmap_fragment>
          /*
            Polished, not brushed.

            The roughness map runs the full 0 to 1, and a surface that is
            rough over most of its area is not a mirror anywhere: it was a
            grey ball with a soft sheen sliding over it. Compressed into a
            narrow band near zero it stays a mirror everywhere and the map
            only decides *how* clean the reflection is, which is the
            difference between polished steel and a matte one.
          */
          roughnessFactor = 0.028 + roughnessFactor * 0.10;
          // Until a pixel is alive, roughnessFactor is the polished band above. Only once it comes
          // alive does it become land or water.
          // 0.34 for water, not 0.14. At 0.14 the sea was a mirror and the
          // anisotropic grain from the metal's roughness map showed straight
          // through it as bright streaks running around the globe: the planet
          // came alive still wearing its machining. Ocean seen from orbit is
          // not a mirror at this scale.
          // 0.58 for water, up from 0.46. Rougher water spreads the sun's
          // reflection over more of the surface and so makes it dimmer
          // everywhere, which is what stops the grazing light along the
          // terminator collecting into a single hard sheet.
          roughnessFactor = mix(roughnessFactor, mix(0.92, 0.58, vWet), vAlive);
        `).replace("#include <metalnessmap_fragment>",`
          #include <metalnessmap_fragment>
          metalnessFactor = mix(metalnessFactor, mix(0.02, 0.12, vWet), vAlive);
        `).replace("#include <tonemapping_fragment>",`
          /*
            The night side.

            The night term is one where the surface faces away from the sun. The
            smoothstep either side of zero makes a terminator with width to it
            rather than a hard line drawn across the planet: the real one is a
            band a few hundred kilometres across where the sun is setting, and
            a hard edge is the first thing that gives away a sphere with a
            texture on it.
          */
          float night = smoothstep(0.26, -0.34, dot(normalize(vGlobeNormal), uSun));

          /*
            Two samples of the same mosaic, and the second one is the whole
            trick.

            The first, lamps, is Black Marble as it ships: pin-sharp points, one per
            settlement. On its own that reads as pixels rather than as light,
            because light seen through fifty kilometres of air does not stop at
            the edge of the city. It scatters into a halo, and the halo is what
            your eye reads as brightness.

            The usual way to get that is a bloom pass over the finished frame.
            This canvas has to stay transparent — the drifting field of
            readings sits behind it — and every screen-space bloom writes an
            opaque alpha over the whole rectangle, so the planet would arrive
            with a black box around it.

            uGlow is the same mosaic blurred once, offline, by
            scripts/fetch_earth_imagery.py. Sharp core plus soft halo, no post
            pass, nothing to fight with the alpha, and it costs one texture
            read.
          */
          float lamps = texture2D(uLights, vGlobeUv).r;
          float halo  = texture2D(uGlow, vGlobeUv).r;
          // No squaring any more. It was there to suppress the mosaic's
          // land-and-ocean base layer, which put a tan wash over the Sahara and
          // the Amazon, and that layer is now cut away in
          // scripts/fetch_earth_imagery.py where it can be cut cleanly. Holding
          // the curve down as well took out every town below a capital city.
          float cores = lamps;
          // Sodium, not white. Street lighting is warm and satellite mosaics
          // record it that way; a white city is the tell of a synthetic map.
          vec3 warm = vec3(1.00, 0.86, 0.60);
          vec3 lit  = warm * cores * 3.1 + warm * halo * halo * 1.15;
          gl_FragColor.rgb += lit * night * vAlive;
          #include <tonemapping_fragment>
        `),i.vertexShader=i.vertexShader.replace("#include <common>",`
          #include <common>
          varying vec2 vGlobeUv;
          varying vec3 vGlobeNormal;
        `).replace("#include <uv_vertex>",`
          #include <uv_vertex>
          vGlobeUv = uv;
        `).replace("#include <defaultnormal_vertex>",`
          #include <defaultnormal_vertex>
          vGlobeNormal = normalize(mat3(modelMatrix) * objectNormal);
        `)},this.earth=new c(new d(1,200,200),this.material),this.scene.add(this.earth),this.metal=this.earth,this.halo=new c(new d(1.015,96,96),new T({uniforms:{uOpacity:{value:0},uColor:{value:new y(7320808)},uDawn:{value:new y(16751189)},uSun:{value:m.clone()}},vertexShader:`
          varying vec3 vNormalW;
          varying vec3 vViewW;
          void main() {
            vec4 world = modelMatrix * vec4(position, 1.0);
            vNormalW = normalize(mat3(modelMatrix) * normal);
            vViewW = normalize(cameraPosition - world.xyz);
            gl_Position = projectionMatrix * viewMatrix * world;
          }`,fragmentShader:`
          uniform float uOpacity;
          uniform vec3 uColor;
          uniform vec3 uDawn;
          uniform vec3 uSun;
          varying vec3 vNormalW;
          varying vec3 vViewW;
          void main() {
            vec3 n = normalize(vNormalW);
            // Zero looking straight down, one at the limb. The seventh power
            // keeps it off the disc: a lower exponent hazes the whole planet,
            // which is what the ring around the globe was.
            float rim = 1.0 - abs(dot(n, normalize(vViewW)));
            float glow = pow(clamp(rim, 0.0, 1.0), 7.0);
            // Air is lit by the sun, so the band exists where the sun does.
            // A floor of 0.06 rather than zero, because scattering carries a
            // little light around the limb and a band that stops dead looks
            // like a shape rather than like atmosphere.
            float sun = dot(n, normalize(uSun));
            float facing = max(smoothstep(-0.45, 0.35, sun), 0.06);
            // Sunrise orange only in the few degrees either side of the
            // terminator, blue everywhere the sun is properly up.
            vec3 tint = mix(uDawn, uColor, smoothstep(-0.05, 0.45, sun));
            gl_FragColor = vec4(tint, glow * facing * uOpacity);
          }`,transparent:!0,side:f,blending:A,depthWrite:!1})),this.scene.add(this.halo),this.markers=new x,this.earth.add(this.markers),this.resize(),this._onResize=()=>this.resize(),window.addEventListener("resize",this._onResize)}buildEnvironment(){const a=document.createElement("canvas");a.width=1024,a.height=512;const i=a.getContext("2d"),s=i.createLinearGradient(0,0,0,512);s.addColorStop(0,"#eaf0f8"),s.addColorStop(.16,"#d2dbe8"),s.addColorStop(.3,"#a9b6c7"),s.addColorStop(.42,"#788495"),s.addColorStop(.53,"#4d5766"),s.addColorStop(.64,"#2d3540"),s.addColorStop(.75,"#191e26"),s.addColorStop(.87,"#0d1117"),s.addColorStop(.95,"#252d38"),s.addColorStop(1,"#5f6b7b"),i.fillStyle=s,i.fillRect(0,0,1024,512);const o=(h,l,u,p,k)=>{const g=i.createRadialGradient(h,l,0,h,l,Math.max(u,p));g.addColorStop(0,`rgba(228,238,255,${k})`),g.addColorStop(1,"rgba(228,238,255,0)"),i.fillStyle=g,i.fillRect(h-u,l-p,u*2,p*2)};o(1024*.22,512*.22,1024*.24,512*.3,1),o(1024*.29,512*.17,1024*.045,512*.055,1),o(1024*.74,512*.34,1024*.09,512*.12,.4);const r=new P(a);return r.mapping=B,r.colorSpace=S,r}setProgress(t){this.targetProgress=Math.min(1,Math.max(0,t))}ease(t){const e=this.targetProgress-this.progress;Math.abs(e)<5e-4?this.progress=this.targetProgress:this.progress+=e*(1-Math.pow(.06,t)),this.apply(this.progress)}apply(t){const e=t*t*(3-2*t);this.uniforms.uGrowth.value=e,this.uniforms.uNight.value=e,this.halo.material.uniforms.uOpacity.value=.34*e,this.ambient.intensity=.95*(1-e)+.05*e,this.rim.intensity=1.55*(1-e)+.12*e,this.key.intensity=.85+.7*e,this.material.envMapIntensity=1.35*(1-e)+.02*e,this.material.normalScale.setScalar(.055*(1-e));const a=Math.min(1,Math.max(0,(this.camera.position.z-1.5)/.34)),i=.028*e*(a*a*(3-2*a));this.material.displacementScale=i,this.material.displacementBias=-.36*i,this.renderer.toneMappingExposure=(1.05-.19*e)*this.exposureLift,this.held||(this.spin=.045+.03*e)}static toVector(t,e,a=1){const i=(90-t)*(Math.PI/180),s=(e+180)*(Math.PI/180);return new w(-a*Math.sin(i)*Math.cos(s),a*Math.cos(i),a*Math.sin(i)*Math.sin(s))}mark(t,e,{color:a=7268264,size:i=.014}={}){const s=M.toVector(t,e,1.02),o=new x;o.position.copy(s);const r=new c(new d(i*1.7,14,14),new v({color:263946,transparent:!0,opacity:.86,side:f,depthWrite:!1})),h=new c(new d(i,14,14),new v({color:a})),l=new c(new d(i*2.3,16,16),new v({color:a,transparent:!0,opacity:.22,side:f,depthWrite:!1}));return o.add(l,r,h),this.markers.add(o),o}markerOnScreen(){const t=this.markers.children[0];if(!t)return null;this.earth.updateMatrixWorld(!0);const e=t.getWorldPosition(new w),a=this.camera.position.clone().sub(e);if(e.dot(a)<0)return null;const i=e.clone().project(this.camera);return{x:i.x,y:i.y}}clearMarkers(){for(const t of[...this.markers.children])t.traverse(e=>{e.geometry?.dispose(),e.material?.dispose()}),this.markers.remove(t)}setSun(t,e,a){this.sun.set(t,e,a).normalize(),this.uniforms.uSun.value.copy(this.sun),this.halo.material.uniforms.uSun.value.copy(this.sun),this.key.position.copy(this.sun).multiplyScalar(4)}hold(t){this.spin=t,this.held=!0}release(){this.held=!1}get idleDistance(){return this.baseDistance*this.fit}setSafeBottom(t){t!==this.safeBottom&&(this.safeBottom=t,this.resize())}pose({rotY:t,rotX:e,distance:a,lift:i,safeBottom:s,exposure:o}){const r=h=>h!==void 0&&Number.isFinite(h);r(t)&&(this.metal.rotation.y=t),r(e)&&(this.metal.rotation.x=e),r(a)&&(this.camera.position.z=a),r(i)&&(this.lift=i),r(s)&&(this.safeBottom=s),r(o)&&(this.exposureLift=o),this.resize()}resize(){const t=this.canvas.clientWidth||window.innerWidth,e=this.canvas.clientHeight||window.innerHeight;if(!(t>0&&e>0))return;this.camera.aspect=t/e;const a=Math.tan(this.camera.fov*Math.PI/360),i=1/.92/(a*this.camera.aspect);this.fit=Math.max(1,i/this.baseDistance);const s=a*this.camera.position.z,o=e>0?s/(e/2):0;this.camera.position.y=-(this.safeBottom/2)*o+this.lift,this.spinning&&(this.camera.position.z=this.idleDistance),this.camera.updateProjectionMatrix(),this.renderer.setSize(t,e,!1)}render(t){this.ease(t),this.spinning&&(this.metal.rotation.y+=t*this.spin),this.halo.rotation.copy(this.earth.rotation),this.renderer.render(this.scene,this.camera)}dispose(){window.removeEventListener("resize",this._onResize),this.clearMarkers(),this.earth.geometry.dispose(),this.material.dispose(),this.halo.geometry.dispose(),this.halo.material.dispose(),this.renderer.dispose()}}export{M as Globe};
