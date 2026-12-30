// No file loads per cast. Noise, heat and soot are baked into a small sprite set.
function plumeTexture(kind) {
  const n = 128,
    noise = RenderKit.tile().h;
  return mapCanvas(n, (ctx) => {
    const data = ctx.createImageData(n, n);
    const sample = (x, y) => noise[(x & 255) + ((y & 255) << 8)];
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const i = (y * n + x) * 4,
          dx = x / 64 - 1,
          dy = y / 64 - 1;
        const curl =
          sample(2 * x, 2 * y) +
          0.48 * sample(4 * x + 124, 4 * y) +
          0.22 * sample(9 * x, 9 * y);
        const r = Math.sqrt(dx * dx + dy * dy),
          envelope = clamp((1 - r) * 3.4, 0, 1);
        const foam = clamp((0.69 - r + curl * 0.74) * 3.8, 0, 1);
        const t = clamp(1 - r * 1.06 + curl * 1.26, 0, 1);
        const rgba =
          kind === "smoke"
            ? [67 + t * 59, 58 + t * 55, 52 + t * 47, 133 * foam * envelope]
            : kind === "glow"
              ? [255, 123, 26, 130 * envelope * Math.exp(-4.7 * r * r)]
              : kind === "core"
                ? [
                    255,
                    204 + 51 * t,
                    64 + 166 * t,
                    255 * envelope * clamp((0.88 - r + curl * 0.45) * 3, 0, 1),
                  ]
                : [
                    248 + 7 * t,
                    73 + 179 * Math.sqrt(t),
                    9 + 167 * t * t,
                    255 * foam * envelope,
                  ];
        data.data.set(rgba, i);
      }
    ctx.putImageData(data, 0, 0);
  });
}
class DragonFire {
  constructor(scene) {
    this.scene = scene;
    this.textures = {};
    this.pool = [];
    this.scars = [];
    this.until = -1;
  }
  shoot(t, target, large) {
    if (this.until < t) this.begin = t;
    if (large) this.inferno = t + 0.6;
    this.until = Math.max(this.until, t + (large ? 0.66 : 0.355));
    this.target = target;
    const last = this.scars.at(-1);
    if (last && !large && dist(target, last) < 1.3 && t - last.born < 0.51)
      last.born = t;
    else
      this.scars.push({
        x: target.x,
        z: target.z,
        born: t,
        size: large ? 2.18 : 1,
        phase: t * 4,
      });
    this.scars = this.scars.slice(-7);
  }
  put(kind, x, y, z, w, h, alpha, angle = 0) {
    if (alpha < 0.014) return;
    const map = (this.textures[kind] ??= plumeTexture(kind));
    let sprite = this.pool[this.cursor];
    if (!sprite) {
      const mat = new T.SpriteMaterial({
        map,
        transparent: true,
        depthWrite: false,
      });
      sprite = new T.Sprite(mat);
      this.pool.push(sprite);
      this.scene.add(sprite);
    }
    const mat = sprite.material;
    mat.map = map;
    mat.rotation = angle;
    mat.opacity = Math.min(alpha, 1);
    mat.blending = kind === "glow" ? T.AdditiveBlending : T.NormalBlending;
    mat.color.setScalar(
      kind === "smoke"
        ? 0.81
        : kind === "core"
          ? 3.6
          : kind === "glow"
            ? 1.27
            : 2.38,
    );
    sprite.renderOrder =
      kind === "smoke" ? 1 : kind === "fire" ? 2 : kind === "core" ? 3 : 4;
    sprite.plume = kind;
    sprite.visible = true;
    sprite.position.set(x, y, z);
    sprite.scale.set(w, h, 1);
    this.cursor++;
  }
  update(t, model) {
    this.cursor = 0;
    let heavy = this.inferno > t;
    if (t < this.until && model) {
      let mouth = model.mouth.getWorldPosition(V()),
        goal = V(this.target.x, this.target.mount ? 1.48 : 0.74, this.target.z);
      let count = settings.quality ? 37 : 25;
      let strength = Math.min(1, (this.until - t) * 9);
      let travel = Math.min(1, (t - this.begin) * 8 + 0.25);
      let point = V();
      for (let k = 0; k <= count; k++) {
        // Pack more overlapping samples around the narrow end, even during a steep dive.
        const fraction = (k + ((t * 24) % 1)) / (count + 1);
        const u = fraction * (0.35 + 0.65 * fraction) * travel;
        const spin = k * 2.4 - t * 4;
        const spread =
          (0.52 + (heavy ? 4.87 : 2.94) * u) *
          (0.94 + 0.086 * Math.sin(k * 8.1 + t * 17));
        point.copy(mouth).lerp(goal, u);
        const { x, y, z } = point;
        const jitter = u * spread * 0.182;
        this.put(
          "fire",
          x + Math.cos(spin) * jitter,
          y + Math.sin(spin) * jitter,
          z + Math.sin(1.9 * spin) * jitter,
          spread,
          spread * 1.16,
          strength,
          spin,
        );
        if (k % 2 === 0 || u < 0.21)
          this.put(
            "core",
            x,
            y,
            z,
            spread * 0.78,
            spread * 0.72,
            strength * 0.86,
            -spin,
          );
        if (k % 5 === 0)
          this.put(
            "glow",
            x,
            y,
            z,
            spread * 2.3,
            spread * 2.14,
            0.54 * strength,
          );
      }
    }
    this.scars = this.scars.filter((q) => t - q.born < 2.45);
    for (let q of this.scars) {
      const age = t - q.born,
        k = q.size,
        r = k * (0.53 + Math.min(1, age * 4.7));
      let opacity = Math.min(1, Math.max(0, (1.51 - age) * 1.34));
      for (let i = 0; i < 9; i++) {
        let a = q.phase + 2.4 * i,
          cycle = (age * 1.07 + i * 0.382) % 1;
        const x = q.x + r * Math.cos(a) * (0.37 + cycle * 0.6),
          z = q.z + r * Math.sin(a) * (0.37 + cycle * 0.6);
        if (i < 4 && age > 0.18) {
          let size = (1.41 + age * 1.18) * k;
          this.put(
            "smoke",
            x + age * 0.77,
            (0.62 + age * 1.72 + i * 0.3) * Math.sqrt(k),
            z,
            size,
            size * 1.16,
            Math.min(1, age * 2) * (1 - age / 2.45),
            a + age * 0.6,
          );
        }
        if (!opacity) continue;
        const wide = (1.92 - cycle * 0.8) * k,
          high = wide * (1.23 + Math.sin(a + age) * 0.33);
        this.put(
          "fire",
          x,
          (0.44 + cycle * 1.73) * k,
          z,
          wide,
          high,
          opacity * (1 - cycle * cycle),
          a + age * 2,
        );
        if (i % 3 === 0)
          this.put(
            "core",
            x,
            0.64 * k,
            z,
            k * 1.72,
            k * 2.1,
            opacity * 0.87,
            a - age * 2,
          );
      }
      this.put("glow", q.x, k, q.z, r * 5.81, r * 4.4, opacity);
    }
    for (let i = this.cursor; i < this.pool.length; i++)
      this.pool[i].visible = false;
  }
}
