// Linear-light rendering for Ashen Oath. Shared numerical work is also used by the CPU path.
const RenderKit = (() => {
  const flags = [
    "reflections",
    "fog",
    "bloom",
    "occlusion",
    "scattering",
    "rim",
    "caustics",
    "shadows",
  ];
  const enabled = (key) => settings[key] !== false;
  const ford = (x) =>
    4.7 + 1.25 * Math.sin(0.173 * x) + 0.39 * Math.sin(0.59 * x);
  const width = (x) => 3.25 + 0.49 * Math.sin(0.38 * x + 1.7);
  const level = 0.045;

  // Periodic value noise. All octaves wrap exactly at the texture boundary.
  let cached;
  function tile() {
    if (cached) return cached;
    const n = 256,
      len = n * n,
      h = new Float32Array(len),
      norm = new Uint8Array(len * 4),
      surface = new Uint8Array(len * 4);
    let seed = 93271;
    for (let size = 4; size <= 256; size *= 2) {
      const lattice = Float32Array.from(
        { length: size * size },
        () =>
          (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296 -
          0.5,
      );
      const value = (x, y) => lattice[(x % size) + (y % size) * size],
        weight = 0.46 * Math.pow(4 / size, 0.65);
      for (let y = 0; y < n; y++)
        for (let x = 0; x < n; x++) {
          const u = (x * size) / n,
            v = (y * size) / n,
            a = Math.floor(u),
            b = Math.floor(v);
          let s = u - a,
            t = v - b;
          s *= s * (3 - 2 * s);
          t *= t * (3 - 2 * t);
          h[y * n + x] +=
            weight *
            ((1 - t) * ((1 - s) * value(a, b) + s * value(a + 1, b)) +
              t * ((1 - s) * value(a, b + 1) + s * value(a + 1, b + 1)));
        }
    }
    const at = (x, y) => h[(x & 255) + ((y & 255) << 8)];
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const i = y * n + x,
          k = i * 4,
          dx = (at(x - 1, y) - at(x + 1, y)) * 12,
          dy = (at(x, y - 1) - at(x, y + 1)) * 12,
          inv = 127 / Math.sqrt(1 + dx * dx + dy * dy);
        norm[k] = 128 + dx * inv;
        norm[k + 1] = 128 + dy * inv;
        norm[k + 2] = 128 + inv;
        norm[k + 3] = 255;
        let valley =
          (at(x + 3, y) + at(x - 3, y) + at(x, y - 3) + at(x, y + 3)) * 0.25 -
          h[i];
        surface[k] = Math.max(86, 255 - 1900 * Math.max(0, valley));
        surface[k + 1] = Math.min(
          255,
          Math.max(65, 187 + 175 * h[i] + (dx + dy) * 12),
        );
        surface[k + 2] = Math.max(0, Math.min(255, 128 + 260 * h[i]));
        surface[k + 3] = 255;
      }
    return (cached = { norm, surface, h });
  }
  function texture(data) {
    let m = new T.DataTexture(data, 256, 256, T.RGBAFormat);
    m.wrapS = m.wrapT = T.RepeatWrapping;
    m.magFilter = T.LinearFilter;
    m.generateMipmaps = true;
    m.minFilter = T.LinearMipMapLinearFilter;
    m.repeat.set(25, 25);
    m.anisotropy = 4;
    m.needsUpdate = true;
    return m;
  }
  const riverGLSL = `
    float riverDist(vec2 p){
      float c=4.7+1.25*sin(.173*p.x)+.39*sin(.59*p.x);
      return abs(p.y-c)-(3.25+.49*sin(.38*p.x+1.7));
    }
    // Edge of two advected, warped cellular fields gives a moving caustic network.
    float caustic(vec2 p,float t){
      p+=.19*sin(p.yx*2.4+t*1.35);
      vec2 f=fract(p);vec2 id=floor(p);
      float d=5.,s=5.;
      for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){
        vec2 o=vec2(float(i),float(j));
        vec2 g=vec2(dot(id+o,vec2(97.5,31.1)),dot(id+o,vec2(13.1,81.3)));
        vec2 q=o+.5+.32*sin(g+t)-f;
        float a=dot(q,q);s=min(s,max(a,d));d=min(d,a);
      }
      return exp(-18.*(s-d));
    }`;
  function groundMaterial(tex, cold, u) {
    let maps = tile(),
      normal = texture(maps.norm),
      orm = texture(maps.surface);
    const mat = new T.MeshStandardMaterial({
      map: tex,
      normalMap: normal,
      normalScale: new T.Vector2(0.95, 0.95),
      roughnessMap: orm,
      roughness: 1,
      aoMap: orm,
      aoMapIntensity: 1,
      vertexColors: true,
    });
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, u);
      shader.vertexShader =
        "varying vec3 vSoil;\n" +
        shader.vertexShader.replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\nvSoil=position;",
        );
      shader.fragmentShader =
        "varying vec3 vSoil;uniform float uTime,uCold,uCaustics;\n" +
        riverGLSL +
        "\n" +
        shader.fragmentShader
          .replace(
            "#include <roughnessmap_fragment>",
            `#include <roughnessmap_fragment>
          float wetness=(1.-uCold)*(1.-smoothstep(-.1,1.1,riverDist(vSoil.xz)));
          roughnessFactor*=mix(1.,.36,wetness);
          diffuseColor.rgb*=mix(vec3(1.),vec3(.33,.55,.64),wetness);
          diffuseColor.rgb*=.79+.42*texture2D(roughnessMap,vRoughnessMapUv).b;`,
          )
          .replace(
            "#include <opaque_fragment>",
            `
          if(wetness>.6 && uCaustics>.5){
            vec2 q=vSoil.xz;float pattern=caustic(q*1.9+vec2(uTime*.36,0.),uTime*.78);
            float under=1.-smoothstep(-.6,0.,riverDist(q));
            outgoingLight+=vec3(.37,.69,.63)*under*pattern*(.37+.63*reflectedLight.directDiffuse.g);
          }
          #include <opaque_fragment>`,
          );
    };
    return mat;
  }
  // Metalness, thin tissue weight and emissive strength survive geometry batching.
  const metal = new Set([
    0x777069, 0x414347, 0x394859, 0x473c39, 0x7f8892, 0xcc9a4d, 0xd6dce5,
    0xfdf5db, 0x8dc3da,
  ]);
  const glowing = new Set([0xff5c17, 0x7bdfff, 0xcf98ff, 0x71ffff, 0x75eaff]);
  function properties(c, membrane = false) {
    return [
      metal.has(c) ? 0.68 : 0.025,
      membrane ? 1 : c === 0x9f6243 ? 0.56 : 0,
      glowing.has(c) ? 3.6 : 0,
    ];
  }
  function modelMaterial(u) {
    let m = new T.MeshStandardMaterial({
      vertexColors: true,
      side: T.DoubleSide,
    });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, u);
      s.vertexShader =
        "attribute vec3 response;varying vec3 vResponse,vObject;\n" +
        s.vertexShader.replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\nvResponse=response;vObject=position;",
        );
      s.fragmentShader =
        "varying vec3 vResponse,vObject;uniform float uRim,uScatter;uniform sampler2D uNoise;\n" +
        s.fragmentShader
          .replace(
            "#include <metalnessmap_fragment>",
            `#include <metalnessmap_fragment>
         vec2 grainUv=vObject.xy*.74+vObject.z*vec2(.41,-.61);
         vec3 grain=texture2D(uNoise,grainUv).rgb;
         metalnessFactor=vResponse.x;
         roughnessFactor=clamp(.83-.77*metalnessFactor+.34*(grain.g-.65),.18,.93);
         diffuseColor.rgb*=.75+.48*grain.b;
         totalEmissiveRadiance+=diffuseColor.rgb*vResponse.z;`,
          )
          .replace(
            "#include <opaque_fragment>",
            `
         vec3 eyeDir=normalize(vViewPosition);
         float rim=pow(1.-clamp(dot(eyeDir,normal),0.,1.),3.);
         #if NUM_DIR_LIGHTS > 0
           vec3 L=directionalLights[0].direction;
           vec3 key=directionalLights[0].color;
           // Thin-surface scattering approximation. Thickness changes across each membrane.
           float thickness=.28+.9*grain.b;
           vec3 transmission=exp(-thickness*vec3(.62,1.25,1.7));
           float wrap=max(0.,(.42-dot(L,normal))/1.42);
           float forward=pow(max(0.,dot(eyeDir,normalize(-L-.27*normal))),4.);
           outgoingLight+=uScatter*vResponse.y*key*sqrt(diffuseColor.rgb)*transmission*(wrap*.78+forward*.42);
           outgoingLight+=uRim*rim*key*(.047+.16*metalnessFactor)*(.38+.62*max(0.,dot(L,normal)));
           // Approximate the distant sky reflected in burnished metal.
           outgoingLight+=metalnessFactor*diffuseColor.rgb*(.16+.39*max(0.,(vec4(reflect(-eyeDir,normal),0.)*viewMatrix).y));
         #endif
         #include <opaque_fragment>`,
          );
    };
    return m;
  }
  const quadVertex =
    "varying vec2 st;void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}";
  const blurFragment = `
    varying vec2 st;
    uniform sampler2D image;
    uniform vec2 delta;
    uniform float cutoff;
    vec3 tap(vec2 uv){
      vec3 c=texture2D(image,uv).rgb;
      float l=max(c.r,max(c.g,c.b));
      return cutoff>0.?c*smoothstep(cutoff,cutoff+.74,l):c;
    }
    void main(){
      vec3 c=.227027*tap(st);
      c+=.316216*(tap(st+1.384615*delta)+tap(st-1.384615*delta));
      c+=.070270*(tap(st+3.230769*delta)+tap(st-3.230769*delta));
      gl_FragColor=vec4(c,1.);
    }`;
  const compositeFragment = `
    #include <common>
    #include <packing>
    varying vec2 st;
    uniform sampler2D sceneColor,sceneDepth,softGlow,uNoise,sunDepth;
    uniform mat4 invProjection,worldFromView,shadowMatrix;
    uniform vec3 skyTint,sunDir;
    uniform float uTime,uCold,uFog,uShadows,uAO,uBloom;
    vec3 eyeAt(vec2 p){
      vec4 h=invProjection*vec4(p*2.-1.,texture2D(sceneDepth,p).r*2.-1.,1.);
      return h.xyz/h.w;
    }
    float occlusion(vec3 pos){
      vec3 n=normalize(cross(dFdx(pos),dFdy(pos)));
      if(uAO<.5||-pos.z>51.)return 1.;
      float block=0.;
      for(int i=0;i<10;i++){
        float a=2.39996*float(i);
        vec2 v=vec2(cos(a),sin(a));
        vec2 uv=st+v*vec2(1./invProjection[0][0],1./invProjection[1][1])*(.017+.021*float(i))/max(1.,-pos.z);
        vec3 d=eyeAt(uv)-pos;float len=length(d);
        block+=max(0.,dot(d,n)/max(.001,len)-.10)*(1.-smoothstep(.15,1.02,len));
      }
      return max(.53,1.-.13*block);
    }
    float lit(vec3 p){
      if(uShadows<.5)return 1.;
      vec4 s=shadowMatrix*vec4(p,1.);
      vec3 uv=s.xyz/s.w;
      if(any(lessThan(uv,vec3(0.)))||any(greaterThan(uv,vec3(1.))))return 1.;
      return step(uv.z-.001,unpackRGBAToDepth(texture2D(sunDepth,uv.xy)));
    }
    void main(){
      vec3 eye=eyeAt(st);
      float ao=occlusion(eye);
      vec3 c=texture2D(sceneColor,st).rgb*ao;
      if(uFog>.5){
        vec3 ray=normalize(mat3(worldFromView)*eye);
        vec3 origin=worldFromView[3].xyz;
        float stride=min(length(eye),87.)/10.;
        float phase=pow(max(0.,dot(ray,sunDir)),7.);
        float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
        float tr=1.;vec3 scatter=vec3(0.);
        for(int i=0;i<10;i++){
          vec3 q=origin+ray*((float(i)+jitter)*stride);
          vec2 uv=q.xz*.029+q.y*vec2(.011,-.031)+vec2(.009,.003)*uTime;
          float cloud=texture2D(uNoise,uv).b;
          float rho=(.0022+(.003+.013*cloud*cloud)*exp(-max(q.y,0.)*.26))*(1.+.53*uCold);
          float alpha=1.-exp(-rho*stride);
          vec3 ins=skyTint*(.42+lit(q)*(.55+phase*2.2));
          scatter+=alpha*ins*tr;tr*=1.-alpha;
        }
        c=tr*c+scatter;
      }
      if(uBloom>.5)c+=texture2D(softGlow,st).rgb*.30;
      gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`;

  function water(scene, u) {
    const m = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: u,
      vertexShader: `varying vec3 wp;
        void main(){vec4 p=modelMatrix*vec4(position,1.);wp=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}`,
      fragmentShader: `
        varying vec3 wp;
        uniform sampler2D reflection,waterNormal;
        uniform mat4 mirrorPV;
        uniform vec3 sunDir;
        uniform float uTime,uReflect;
        ${riverGLSL}
        void main(){
          vec2 p=wp.xz;
          float bank=riverDist(p);
          if(bank>.04)discard;
          vec2 a=texture2D(waterNormal,p*vec2(.085,.26)+uTime*vec2(.039,.004)).rg-.5;
          vec2 b=texture2D(waterNormal,p.yx*vec2(.28,.11)+uTime*vec2(-.008,.055)).rg-.5;
          vec2 wave=a+b*.62;
          vec3 N=normalize(vec3(wave.x*.41,1.,wave.y*.51));
          vec3 E=normalize(cameraPosition-wp);
          float fres=.08+.92*pow(1.-max(0.,dot(N,E)),4.);
          vec4 pos=mirrorPV*vec4(wp,1.);
          vec2 uv=pos.xy/max(.001,pos.w)*.5+.5;
          vec3 reflected=vec3(.51,.53,.48);
          if(uReflect>.5)reflected=texture2D(reflection,clamp(uv+wave*.034,.002,.998)).rgb;
          float glint=pow(max(0.,dot(reflect(-sunDir,N),E)),126.);
          vec3 c=mix(vec3(.023,.133,.145),reflected,.24+.73*fres)+vec3(4.,2.9,1.7)*glint;
          float foam=smoothstep(-.34,-.045,bank+wave.y*.31);
          c+=foam*.26;
          gl_FragColor=vec4(c,(.52+.45*fres)*(1.-smoothstep(-.22,.04,bank)));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    let plane = mesh(scene, new T.PlaneGeometry(84, 12), m, 0, level, 4.7);
    plane.rotation.x = -Math.PI * 0.5;
    plane.castShadow = plane.receiveShadow = false;
    plane.renderOrder = -1;
    return plane;
  }
  const uniform = (value) => ({ value });
  class Pipeline {
    constructor(game) {
      const { renderer: r, env, ch, scene } = game;
      this.game = game;
      this.hdr = !!r.extensions.has("EXT_color_buffer_float");
      const type = this.hdr ? T.HalfFloatType : T.UnsignedByteType;
      let target = (depthBuffer = false) =>
        new T.WebGLRenderTarget(1, 1, { type, depthBuffer });
      this.frame = target(true);
      this.frame.depthTexture = new T.DepthTexture(1, 1, T.UnsignedIntType);
      this.mirror = target(true);
      this.ping = target();
      this.pong = target();
      this.mirrorCam = new T.PerspectiveCamera();
      this.u = {
        uTime: uniform(0),
        uCold: uniform(ch),
        uRim: uniform(1),
        uScatter: uniform(1),
        uCaustics: uniform(1),
        uNoise: uniform(texture(tile().surface)),
        reflection: uniform(this.mirror.texture),
        waterNormal: uniform(texture(tile().norm)),
        mirrorPV: uniform(new T.Matrix4()),
        uReflect: uniform(1),
        sunDir: uniform(env.sun.position.clone().normalize()),
      };
      const u = this.u;
      this.rock = modelMaterial(u);
      env.land.material = groundMaterial(env.land.material.map, ch, u);
      env.sky.material.toneMapped = true;
      if (!ch) this.water = water(scene, u);
      for (let sprite of env.flames) sprite.material.color.multiplyScalar(2.5);
      // The mirror excludes opaque ground, 2D markers, and the water itself.
      this.quad = new T.Mesh(new T.PlaneGeometry(2, 2), null);
      this.quad.frustumCulled = false;
      this.flatCam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 2);
      this.blur = new T.ShaderMaterial({
        vertexShader: quadVertex,
        fragmentShader: blurFragment,
        depthTest: false,
        depthWrite: false,
        uniforms: {
          image: uniform(null),
          cutoff: uniform(0),
          delta: uniform(new T.Vector2()),
        },
      });
      this.final = new T.ShaderMaterial({
        vertexShader: quadVertex,
        fragmentShader: compositeFragment,
        depthTest: false,
        depthWrite: false,
        uniforms: {
          ...u,
          sceneColor: uniform(this.frame.texture),
          sceneDepth: uniform(this.frame.depthTexture),
          softGlow: uniform(this.pong.texture),
          invProjection: uniform(game.cam.projectionMatrixInverse),
          worldFromView: uniform(game.cam.matrixWorld),
          sunDepth: uniform(null),
          shadowMatrix: uniform(env.sun.shadow.matrix),
          skyTint: uniform(new T.Color(ch ? 0xafd4ff : 0xd1cfbb)),
          uFog: uniform(1),
          uAO: uniform(1),
          uShadows: uniform(1),
          uBloom: uniform(1),
        },
      });
      r.toneMapping = T.ACESFilmicToneMapping;
      this.resize();
    }
    resize() {
      const { renderer: r, env } = this.game,
        u = this.final.uniforms,
        high = !!settings.quality;
      const { x: w, y: h } = r.getDrawingBufferSize(new T.Vector2());
      const scale = (t, k) =>
        t.setSize(
          Math.max(1, Math.floor(w * k)),
          Math.max(1, Math.floor(h * k)),
        );
      r.shadowMap.enabled = high && enabled("shadows");
      r.toneMappingExposure = settings.exposure ?? 1.03;
      u.uScatter.value = +enabled("scattering");
      u.uRim.value = +enabled("rim");
      u.uCaustics.value = +enabled("caustics");
      u.uFog.value = +(high && enabled("fog"));
      u.uAO.value = +(high && enabled("occlusion"));
      u.uBloom.value = +(high && enabled("bloom"));
      u.uShadows.value = +r.shadowMap.enabled;
      u.uReflect.value = +(high && enabled("reflections") && !!this.water);
      env.land.material.aoMapIntensity = enabled("occlusion") ? 1 : 0;
      this.game.scene.fog.density =
        (this.game.ch ? 0.013 : 0.01) * (u.uFog.value ? 0.7 : 1);
      scale(this.frame, high ? 1 : 0);
      scale(this.mirror, u.uReflect.value ? 0.5 : 0);
      scale(this.ping, u.uBloom.value ? 0.25 : 0);
      scale(this.pong, u.uBloom.value ? 0.25 : 0);
      this.refreshed = false;
    }
    reflect() {
      let { scene, env, cam, renderer: r } = this.game,
        m = this.mirrorCam;
      m.copy(cam, false);
      m.position.y = 2 * level - cam.position.y;
      let dir = cam.getWorldDirection(V());
      dir.y *= -1;
      m.up.set(0, -1, 0);
      m.lookAt(m.position.clone().add(dir));
      m.updateMatrixWorld();
      this.u.mirrorPV.value.multiplyMatrices(
        m.projectionMatrix,
        m.matrixWorldInverse,
      );
      const hidden = [];
      scene.traverseVisible((o) => {
        if (
          o === this.water ||
          o.ground ||
          o.grass ||
          o.material?.depthTest === false ||
          o.geometry?.type === "RingGeometry"
        ) {
          hidden.push(o);
          o.visible = false;
        }
      });
      env.sky.position.copy(m.position);
      const auto = r.shadowMap.autoUpdate;
      r.shadowMap.autoUpdate = false;
      try {
        r.setRenderTarget(this.mirror);
        r.render(scene, m);
      } finally {
        r.shadowMap.autoUpdate = auto;
        env.sky.position.copy(cam.position);
        for (const o of hidden) o.visible = true;
      }
    }
    render() {
      const { scene, renderer: r, env, cam, time } = this.game;
      scene.traverseVisible((o) => {
        if (o.material === solid) o.material = this.rock;
      });
      this.u.uTime.value = time;
      if (!settings.quality) {
        r.setRenderTarget(null);
        r.render(scene, cam);
        return;
      }
      if (
        this.u.uReflect.value &&
        (!this.refreshed ||
          this.last !== cam.position.z ||
          time - this.refreshed > 0.05)
      ) {
        this.reflect();
        this.refreshed = time;
        this.last = cam.position.z;
      }
      r.setRenderTarget(this.frame);
      r.render(scene, cam);
      const fx = this.final.uniforms;
      fx.sunDepth.value = env.sun.shadow.map?.texture || null;
      if (fx.uBloom.value) {
        const b = this.blur.uniforms;
        this.quad.material = this.blur;
        b.image.value = this.frame.texture;
        b.delta.value.set(1.5 / this.ping.width, 0);
        b.cutoff.value = this.hdr ? 1.06 : 0.83;
        r.setRenderTarget(this.ping);
        r.render(this.quad, this.flatCam);
        b.image.value = this.ping.texture;
        b.delta.value.set(0, 1.5 / this.ping.height);
        b.cutoff.value = 0;
        r.setRenderTarget(this.pong);
        r.render(this.quad, this.flatCam);
      }
      this.quad.material = this.final;
      r.setRenderTarget(null);
      r.render(this.quad, this.flatCam);
    }
    dispose() {
      const g = this.game.env.land.material;
      for (const x of [
        this.frame,
        this.mirror,
        this.ping,
        this.pong,
        this.blur,
        this.final,
        this.quad.geometry,
        this.u.uNoise.value,
        this.u.waterNormal.value,
        g.normalMap,
        g.roughnessMap,
        this.rock,
      ])
        x.dispose();
    }
  }
  return { Pipeline, flags, properties, enabled, tile, ford, width, level };
})();
