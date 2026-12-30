// Texture data is bundled locally so opening index.html directly also works offline.
const Plains = {
  load() {
    if (
      this.started ||
      typeof Image === "undefined" ||
      typeof plainsArt === "undefined"
    )
      return;
    this.started = true;
    for (const key of ["sky", "field"]) {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement("canvas");
        c.width = key === "field" ? 1024 : 2048;
        c.height = key === "field" ? 1024 : 682;
        const ctx = c.getContext("2d");
        ctx.drawImage(img, 0, 0, c.width, c.height);
        this[key] = {
          image: c,
          bytes: ctx.getImageData(0, 0, c.width, c.height).data,
        };
        if (key === "field") {
          this.mips = [this.field.bytes];
          for (let i = 1; i <= 5; i++) {
            const layer = document.createElement("canvas");
            layer.width = layer.height = 1024 >> i;
            const l = layer.getContext("2d");
            l.drawImage(c, 0, 0, layer.width, layer.height);
            this.mips.push(
              l.getImageData(0, 0, layer.width, layer.height).data,
            );
          }
        }
      };
      img.src = plainsArt[key];
    }
  },
  rise(x, z) {
    const distance = Math.hypot(x, z);
    return (
      T.MathUtils.smoothstep(distance, 33, 76) *
      (1.6 +
        1.3 * Math.cos(x * 0.142 + z * 0.06) +
        0.91 * Math.sin(z * 0.23 - x * 0.048))
    );
  },
  // Low-detail reserve units beyond the play area. Batch by rank for culling.
  ranks(scene) {
    const ranks = [];
    for (let row = 0; row < 9; row++) {
      const v = [],
        n = [],
        col = [],
        ind = [];
      function shape(x, y, z, w, h, d, tint, slant = 0) {
        const i = v.length / 3,
          c = new T.Color(tint);
        v.push(
          x,
          y + h,
          z + slant,
          x - w,
          y,
          z,
          x,
          y,
          z + d,
          x + w,
          y,
          z,
          x,
          y,
          z - d,
          x,
          y - h,
          z - slant,
        );
        n.push(0, 1, 0, -1, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, -1, 0, -1, 0);
        for (let k = 0; k < 6; k++) col.push(c.r, c.g, c.b);
        for (let k = 0; k < 4; k++) {
          const a = i + k + 1,
            b = i + 1 + ((k + 1) % 4);
          ind.push(i, a, b, i + 5, b, a);
        }
      }
      let foot = row >= 6;
      for (let k = 0; k < (foot ? 66 : 40); k++) {
        const x = foot
          ? (k - 32.5) * 1.027
          : (k - 19.5) * 2.15 + (rnd() - 0.5) * 1.19;
        const z = foot
          ? 33 + (row - 6) * 1.62 + (0.5 - rnd()) * 0.23
          : -39 - row * 4.2 - rnd() * 2.6;
        const y = Plains.rise(x, z);
        const steel = foot ? 0x393937 : 0x291d1a;
        if (!foot) {
          const bay = [0x4a3024, 0x31221b, 0x221f20, 0x655043, 0x937e65][
            Math.floor(rnd() * 5)
          ];
          shape(x, y + 1.21, z, 0.49, 0.61, 1.31, bay);
          shape(x, y + 1.64, z + 0.85, 0.307, 0.67, 0.472, bay, 0.417);
          shape(x, y + 1.91, z + 1.28, 0.213, 0.27, 0.412, bay, -0.236);
          for (let side of [-1, 1]) {
            let stride = rnd() * 0.38;
            shape(
              x + side * 0.216,
              y + 0.638,
              z + 0.711,
              0.14,
              0.76,
              0.175,
              bay,
              stride * side,
            );
            shape(
              x + side * 0.216,
              y + 0.638,
              z - 0.683,
              0.148,
              0.76,
              0.191,
              bay,
              -stride * side,
            );
          }
        } else {
          shape(x, y + 0.633, z, 0.354, 0.577, 0.278, 0x752b29);
          for (let side of [-1, 1])
            shape(x + side * 0.121, y + 0.35, z, 0.141, 0.43, 0.142, dark);
        }
        let base = y + (foot ? 0 : 0.631);
        shape(
          x,
          base + 1.164,
          z,
          0.407,
          0.592,
          0.288,
          foot ? 0x56211d : 0x3d251b,
        );
        shape(x, base + 1.35, z, 0.338, 0.414, 0.318, steel);
        shape(x, base + 1.803, z, 0.211, 0.261, 0.212, steel);
        shape(
          x + 0.36,
          base + 1.47,
          z,
          0.041,
          foot ? 1.69 : 0.94,
          0.04,
          foot ? 0x332919 : 0x65594d,
          foot ? -0.24 : rnd() * 0.49,
        );
      }
      const g = new T.BufferGeometry();
      for (const [name, data] of [
        ["position", v],
        ["color", col],
        ["normal", n],
        ["response", new Float32Array(v.length)],
      ])
        g.setAttribute(name, new T.Float32BufferAttribute(data, 3));
      g.setIndex(ind);
      const rank = mesh(scene, g, solid);
      rank.castShadow = false;
      rank.reserve = true;
      ranks.push(rank);
    }
    return ranks;
  },
  cart(scene, x, z, angle) {
    const frame = group(scene, x, 0, z);
    frame.rotation.y = angle;
    const wood = 0x69462b,
      rail = 0x493627;
    box(frame, wood, 0, 0.857, 0, 2.11, 0.16, 3.68);
    for (let s of [-1, 1]) {
      for (let k = 0; k < 4; k++)
        box(
          frame,
          k % 2 ? wood : 0x785433,
          s * 1.011,
          0.99 + k * 0.167,
          0,
          0.109,
          0.145,
          3.64,
        );
      for (let p of [-1, 1]) {
        box(frame, rail, s * 1.063, 1.32, p * 1.68, 0.11, 1.76, 0.116);
        const cx = s * 1.215,
          cz = p * 1.254;
        rod(frame, rail, [0, 0.732, cz], [cx * 1.16, 0.732, cz], 0.143);
        for (let k = 0; k < 14; k++) {
          const at = (i) => [
            cx,
            0.737 + 0.74 * Math.cos((i * pi) / 7),
            cz + 0.74 * Math.sin((i * pi) / 7),
          ];
          rod(frame, rail, at(k), at(k + 1), 0.066, 0.066, 5);
          if (k % 2 === 0)
            rod(frame, wood, [cx, 0.737, cz], at(k), 0.043, 0.046, 4);
        }
      }
      box(frame, wood, s * 0.614, 0.88, -2.83, 0.092, 0.122, 2.21);
    }
    for (let u of [-0.466, 0.466])
      for (let k of [-1.11, 0, 1.11]) {
        ball(frame, 0x754529, u, 1.522, k, 0.427, 0.619, 0.423);
        for (let y of [1.27, 1.708])
          rod(frame, rail, [u, y, k], [u, y + 0.052, k], 0.422, 0.427, 10);
        rod(frame, 0x845537, [u, 1.99, k], [u, 2.17, k], 0.232, 0.29, 9);
      }
    bake(frame);
  },
};
Plains.load();
function mapCanvas(n, draw) {
  let c = document.createElement("canvas");
  c.width = c.height = n;
  draw(c.getContext("2d"), n);
  let tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  return tex;
}
function terrain(scene, cold) {
  let fog = cold ? 0x879fb9 : 0xb1b5b3;
  scene.fog = new T.FogExp2(fog, cold ? 0.015 : 0.0125);
  let sun = new T.DirectionalLight(
    cold ? 0xceecff : 0xffe4bb,
    cold ? 2.1 : 3.4,
  );
  sun.position.set(-27, 34, -27);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, {
    left: -42,
    right: 42,
    top: 42,
    bottom: -42,
    near: 0.5,
    far: 114,
  });
  sun.shadow.mapSize.set(1536, 1536);
  sun.shadow.normalBias = 0.029;
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.00023;
  scene.add(
    sun,
    new T.HemisphereLight(
      cold ? 0xd1e9ff : 0xcbd5df,
      cold ? 0x52658c : 0x98835e,
      cold ? 1.25 : 1.36,
    ),
  );
  let sky = mesh(
    scene,
    new T.SphereGeometry(225, 42, 28),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: {
        pano: { value: null },
        hasPano: { value: 0 },
        cold: { value: cold ? 1 : 0 },
      },
      vertexShader:
        "varying vec3 dir; void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader: `varying vec3 dir;uniform float cold,hasPano;uniform sampler2D pano;
 float rand(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
 float noise(vec2 p){vec2 i=floor(p),u=fract(p);u=u*u*(3.-2.*u);return mix(mix(rand(i),rand(i+vec2(1,0)),u.x),mix(rand(i+vec2(0,1)),rand(i+1.),u.x),u.y);}
 void main(){vec3 d=normalize(dir);float h=max(.0,d.y);float r=distance(d,normalize(vec3(-.38,.26,-1.)));
 vec2 p=3.*d.xz/(h+.12);float f=0.;float amp=.54;
 for(int i=0;i<6;i++){f+=noise(p)*amp;p=p*2.12+5.3;amp*=.51;}
 vec3 base=mix(vec3(1.,.64,.32),vec3(.54,.68,.83),cold);
 vec3 col=mix(base,mix(vec3(.19,.205,.24),vec3(.075,.14,.26),cold),smoothstep(.0,.65,h));
 col+=mix(vec3(1.,.68,.27),vec3(.3,.45,.59),cold)*.125/(r+.02);
 col=mix(col,mix(vec3(.21,.18,.17),vec3(.22,.285,.39),cold),smoothstep(.34,.78,f)*smoothstep(.02,.35,h));
 col+=vec3(1.,.93,.8)*(1.-smoothstep(.032,.037,r));if(hasPano>.5){
   float az=atan(d.x,-d.z)*.318309886+.5;
   float el=.171+asin(clamp(d.y,-1.,1.))*.97;
   vec3 clouds=texture2D(pano,vec2(az,clamp(el,.005,.995))).rgb;
   col=mix(clouds,vec3(.082,.122,.167),smoothstep(.78,1.36,el));
 }
 gl_FragColor=vec4(max(col,vec3(.001)),1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`,
    }),
  );
  sky.castShadow = sky.receiveShadow = false;
  let tex = mapCanvas(512, (c, n) => {
    c.fillStyle = cold ? "#b3c6d9" : "#866040";
    c.fillRect(0, 0, n, n);
    for (let i = 0; i < 45000; i++) {
      let x = rnd() * n,
        y = rnd() * n,
        k = i < 500 ? 35 : i < 4000 ? 6 : 1.6;
      c.globalAlpha = (k > 8 ? 0.028 : 0.156) * rnd();
      c.fillStyle = rnd() > 0.54 ? "#fff4cd" : "#191819";
      c.fillRect(x, y, k * rnd() + 1, k * rnd() + 1);
    }
  });
  tex.repeat.set(22, 22);
  let bound = false;
  const bindTextures = () => {
    if (cold || bound || !Plains.sky || !Plains.field) return;
    bound = true;
    const panorama = new T.CanvasTexture(Plains.sky.image);
    panorama.colorSpace = T.SRGBColorSpace;
    panorama.wrapS = T.MirroredRepeatWrapping;
    sky.material.uniforms.pano.value = panorama;
    sky.material.uniforms.hasPano.value = 1;
    sky.material.addEventListener("dispose", () => panorama.dispose());
    tex.image = Plains.field.image;
    tex.needsUpdate = true;
  };
  bindTextures();
  tex.anisotropy = 4;
  let ground = new T.PlaneGeometry(186, 186, 170, 170);
  ground.rotateX(-pi / 2);
  let attr = ground.attributes.position,
    colors = [];
  for (let i = 0; i < attr.count; i++) {
    let x = attr.getX(i),
      z = attr.getZ(i),
      d = Math.abs(x + Math.sin(z * 0.16) * 2.6),
      edge = Math.max(0, Math.hypot(x, z) - 39),
      elev =
        0.033 * Math.sin(x * 2) * Math.cos(z) +
        (cold ? edge * (0.11 + 0.14 * rnd()) : Plains.rise(x, z));
    if (!cold) {
      const edgeDist = Math.abs(z - RenderKit.ford(x)) - RenderKit.width(x);
      elev +=
        0.12 * Math.exp(-Math.pow((edgeDist - 0.35) * 1.6, 2)) -
        0.16 * T.MathUtils.smoothstep(-edgeDist, -0.22, 0.93);
    }
    attr.setY(i, elev);
    let a =
      0.83 +
      0.08 * Math.sin(0.7 * x + z * 0.4) +
      0.08 * rnd() +
      0.06 * Math.cos(x * 2.2 + z);
    if (!cold)
      a *=
        0.92 +
        0.11 * Math.sin(x * 0.345 + z * 0.204) +
        0.123 * Math.cos(z * 0.328 - x * 0.27);
    if (d < 4) a *= cold ? 0.74 : 1.26;
    if (Math.abs(d - 1.8) < 0.49) a *= 0.76;
    colors.push(a, a, a * (cold ? 1 : 0.91));
  }
  ground.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  ground.computeVertexNormals();
  let land = mesh(
    scene,
    ground,
    new T.MeshLambertMaterial({ map: tex, vertexColors: true }),
  );
  land.ground = true;
  land.castShadow = false;
  let nearWall,
    farWall,
    scenery = group(scene),
    stone = cold ? 0x4d5a6a : 0x604c41,
    fire = [],
    banners = [];
  if (cold)
    for (let i = 0; i < 90; i++) {
      let a = rnd() * pi * 2,
        r = 67 + rnd() * 48,
        h = 7 + rnd() * (cold ? 45 : 27);
      let m = part(
        scenery,
        rockG,
        cold ? 0x586e86 : 0x70523e,
        r * Math.cos(a),
        -7,
        r * Math.sin(a),
        16 + rnd() * 20,
        h,
        16,
      );
      m.rotation.z = rnd() * 0.67;
      if (cold)
        part(
          scenery,
          rockG,
          0xdde7ee,
          m.position.x - h * Math.sin(m.rotation.z) * 0.66,
          h * 0.62 - 7,
          m.position.z,
          9,
          h * 0.33,
          11,
        ).rotation.z = m.rotation.z;
    }
  if (cold)
    for (let i = 0; i < 125; i++) {
      let a = 2 * pi * rnd(),
        r = 43 + rnd() * 23,
        x = r * Math.cos(a),
        z = r * Math.sin(a),
        h = 3 + rnd() * 9;
      if (Math.abs(x) < 16) continue;
      rod(scenery, 0x392d23, [x, 0, z], [x, h, z], h * 0.038, 0.03, 5);
      for (let j = 0; j < 4; j++) {
        let b = h * (0.19 + j * 0.161),
          rad = h * (0.24 - 0.033 * j);
        rod(
          scenery,
          cold ? 0x243741 : 0x413c22,
          [x, b, z],
          [x, b + h * 0.44, z],
          rad,
          0,
          7,
        );
        if (cold)
          rod(
            scenery,
            0xbfcfe0,
            [x, b + 0.11 * h, z],
            [x, b + h * 0.45, z],
            rad * 0.79,
            0,
            7,
          );
      }
    }
  function tower(x, z, h, r) {
    rod(scenery, stone, [x, -1, z], [x, h, z], r * 1.1, r, 12);
    for (let y of [h * 0.43, h - 0.9, h])
      rod(scenery, stone, [x, y - 0.25, z], [x, y, z], r * 1.01, r * 1.14, 12);
    for (let i = 0; i < 12; i++) {
      let a = (pi * i) / 6,
        px = x + Math.sin(a) * r,
        pz = z + Math.cos(a) * r;
      box(scenery, stone, px, h + 0.43, pz, 0.84, 1, 0.72).rotation.y = a;
      for (let j = 0; j < 2; j++)
        box(
          scenery,
          0x16191b,
          px + 0.024 * Math.sin(a),
          h - 2.7 - 4 * j,
          pz + 0.024 * Math.cos(a),
          0.28,
          1.33,
          0.15,
        ).rotation.y = a;
    }
    if (h > 13)
      rod(
        scenery,
        cold ? 0x31424f : 0x4a2e22,
        [x, h, z],
        [x, h + r * 3, z],
        r,
        0,
        12,
      );
  }
  function wall(z, n) {
    box(scenery, stone, 0, n / 2, z, 90, n, 2.3);
    for (let j = -44; j < 45; j += 2)
      box(scenery, stone, j, n + 0.42, z, 1, 1, 2.3);
    for (let j of [-33, -20, -7, 7, 20, 33])
      tower(j, z, Math.abs(j) == 7 ? n + 7 : n + 3, 3.26);
    box(scenery, 0x302621, 0, 3.2, z + 1.21, 8, 7, 0.43);
    for (let x = -4; x < 5; x++)
      box(scenery, dark, x, 3.2, z + 1.5, 0.13, 7, 0.24);
  }
  let ranks = [];
  if (!cold) {
    ranks = Plains.ranks(scene);
    for (const side of [-1, 1])
      for (let j = 0; j < 3; j++)
        Plains.cart(
          scene,
          (9 + j * 6) * side,
          21 + j * 1.55,
          side * (0.13 * j - 0.11),
        );
  } else {
    bake(scenery);
    scenery = group(scene);
    wall(-48, 10);
    for (let j = -3; j <= 3; j++) {
      tower(j * 6, -58 - rnd() * 4, 15 + rnd() * 13, 2.95);
    }
    farWall = bake(scenery);
    scenery = group(scene);
    wall(35, 9);
    box(scenery, 0x382820, 0, 3, 33.64, 8, 6, 0.45);
    for (let i of [1, 3, 5]) box(scenery, dark, 0, i, 33.22, 8, 0.25, 0.45);
    nearWall = bake(scenery);
    scenery = group(scene);
  }
  for (let i = 0; i < 210; i++) {
    let a = rnd() * pi * 2,
      r = (cold ? 33 : 43) + rnd() * 16,
      k = rnd() * (cold ? 2.1 : 2.9);
    part(
      scenery,
      rockG,
      cold ? stone : 0x504a39,
      r * Math.sin(a),
      cold ? 0 : Plains.rise(r * Math.sin(a), r * Math.cos(a)),
      r * Math.cos(a),
      k,
      k * 0.66,
      k * 0.9,
    );
  }
  for (let j of [-1, 1])
    for (let k = -3; k <= 3; k++) {
      let x = j * (25 + 2 * rnd()),
        z = k * 9;
      rod(scenery, leather, [x, 0, z], [x, 6.9, z], 0.089);
      rod(scenery, gold, [x, 6.9, z], [x, 7.5, z], 0.18, 0);
      let b = mesh(
        scene,
        new T.PlaneGeometry(2.3, 1.45, 10, 3).translate(1.15, 0, 0),
        new T.MeshLambertMaterial({
          color: j == 1 ? 0x922017 : cold ? 0x194c6a : 0x967338,
          side: T.DoubleSide,
        }),
        x,
        5.93,
        z,
      );
      banners.push(b);
    }
  for (let j of [-1, 1])
    for (let z of [-24, -8, 7, 22]) {
      let x = (15 + 5 * rnd()) * j;
      for (let l = 0; l < 6; l++)
        rod(
          scenery,
          0x291911,
          [x + Math.cos(l) * 0.6, 0.03, z + Math.sin(l) * 0.6],
          [x, 1.42, z],
          0.135,
          0.082,
        );
      fire.push([x, z]);
    }
  bake(scenery);
  let blades = [],
    col = [];
  for (let i = 0; i < (cold ? 5200 : 14600); i++) {
    let x = rnd() * 82 - 41,
      z = rnd() * 81 - 40;
    if (!cold && Math.abs(z - RenderKit.ford(x)) < RenderKit.width(x) + 0.13)
      continue;
    if (Math.abs(x + Math.sin(z * 0.16) * 2.6) < 4 + rnd() * 2) continue;
    let h = (cold ? 0.23 : 0.288) * rnd() ** 2 + 0.05,
      sz = 0.055;
    for (let j = -1; j <= 1; j++) {
      blades.push(
        x - sz,
        -0.043,
        z,
        x + sz,
        0,
        z + 0.025,
        x + h * 0.43 + j * 0.18,
        h,
        z + 0.11 * j,
      );
      col.push(
        0.09,
        0.056,
        0.025,
        0.16,
        0.086,
        0.03,
        cold ? 0.48 : 0.39,
        cold ? 0.46 : 0.306,
        cold ? 0.42 : 0.124,
      );
    }
  }
  let grassG = new T.BufferGeometry();
  grassG.setAttribute("position", new T.Float32BufferAttribute(blades, 3));
  grassG.setAttribute("color", new T.Float32BufferAttribute(col, 3));
  let grass = mesh(
    scene,
    grassG,
    new T.MeshBasicMaterial({ side: T.DoubleSide, vertexColors: true }),
  );
  grass.grass = true;
  grass.castShadow = false;
  let dots = new Float32Array(3 * (cold ? 2400 : 800));
  for (let i = 0; i < dots.length; i += 3) {
    dots[i] = rnd() * 72 - 36;
    dots[i + 1] = rnd() * 21;
    dots[i + 2] = rnd() * 72 - 36;
  }
  let g = new T.BufferGeometry();
  g.setAttribute("position", new T.BufferAttribute(dots, 3));
  scene.add(
    new T.Points(
      g,
      new T.PointsMaterial({
        size: cold ? 0.073 : 0.058,
        color: cold ? 0xf3f9ff : 0xffb348,
        transparent: true,
        opacity: 0.83,
      }),
    ),
  );
  let halo = mapCanvas(64, (c) => {
    let grad = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, "white");
    grad.addColorStop(0.24, "#ffffff99");
    grad.addColorStop(1, "#ffffff00");
    c.fillStyle = grad;
    c.fillRect(0, 0, 64, 64);
  });
  let flames = [];
  for (let [x, z] of fire)
    for (let j = 0; j < 6; j++) {
      let o = new T.Sprite(
        new T.SpriteMaterial({
          map: halo,
          color: j ? 0xff7d1e : 0xff4500,
          blending: T.AdditiveBlending,
          depthWrite: false,
        }),
      );
      o.position.set(x + rnd() - 0.5, 1, z + rnd() - 0.5);
      scene.add(o);
      flames.push(o);
    }
  return {
    halo,
    land,
    sky,
    sun,
    flames,
    update(t, dt, cam) {
      bindTextures();
      ranks.forEach((o, j) => {
        o.visible = !!settings.quality || j % 2 === 0;
        if (j < 6) {
          o.position.z = 1.8 * Math.sin(t * 0.44 + j * 0.21);
          o.position.y = Math.sin(t * 10 + j) * 0.043;
        }
      });
      // Remove only the wall behind the chase camera when it crosses the battlements.
      if (cold) {
        nearWall.visible = cam.position.z < 31.1;
        farWall.visible = cam.position.z > -43.3;
      }
      sky.position.copy(cam.position);
      grass.visible = !!settings.quality;
      for (let j = 0; j < flames.length; j++) {
        let o = flames[j],
          a = (t * 1.32 + j * 0.174) % 1;
        o.position.y = 0.68 + a * 1.32;
        o.scale.set(j % 6 ? 1.27 - a : 4.3, j % 6 ? 2.55 - a : 5, 1);
      }
      for (let b of banners) {
        let p = b.geometry.attributes.position;
        for (let i = 0; i < p.count; i++)
          p.setZ(
            i,
            p.getX(i) *
              0.19 *
              Math.sin(p.getX(i) * 3.25 - t * 4 + b.position.z),
          );
        p.needsUpdate = true;
      }
      for (let i = 1; i < dots.length; i += 3) {
        dots[i] = (dots[i] + dt * (cold ? -2.54 : 1.42) + 21) % 21;
        dots[i - 1] += dt * Math.sin(i + t);
      }
      g.attributes.position.needsUpdate = true;
    },
  };
}
