// CPU rasterizer for environments without a WebGL2 context.
// All fighters use the same joint poses and camera as the GPU path.
class SoftRenderer {
  constructor(canvas, ch) {
    this.ctx = canvas.getContext("2d", { alpha: false });
    this.cold = ch;
    this.shadowMap = {};
    this.fog = ch ? [149, 174, 200] : [164, 170, 170];
    this.xyz = new Float32Array(3 * 180000);
    this.mm = new T.Matrix4();
    this.view = new T.Matrix4();
    this.grain = RenderKit.tile();
    this.lut = new Uint8Array(512);
    this.noise = new Float32Array(65536);
    for (let j = 0; j < this.noise.length; j++)
      this.noise[j] = Math.random() - 0.5;
  }
  setPixelRatio(r) {
    this.r = r;
  }
  setSize(w, h) {
    let k = Math.min(this.r, (this.r < 1 ? 592 : 832) / Math.max(w, h));
    let c = this.ctx.canvas;
    this.w = c.width = Math.floor(w * k);
    this.h = c.height = Math.floor(h * k);
    this.img = this.ctx.createImageData(this.w, this.h);
    this.buf = new Uint32Array(this.img.data.buffer);
    this.depth = new Float32Array(this.buf.length);
    this.lastMirror = -1;
    this.reflectBuffer = new Uint32Array(
      Math.ceil(this.w / 2) * Math.ceil(this.h / 2),
    );
    this.reflectDepth = new Float32Array(this.reflectBuffer.length);
    // ACES fitted channel curve, tabulated for the 8-bit software renderer.
    for (let j = 0; j < this.lut.length; j++) {
      let x = (j / 255) ** 2.2 * (settings.exposure ?? 1.03) * 0.81;
      this.lut[j] = Math.min(
        255,
        Math.round(
          255 *
            Math.pow(
              (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14),
              1 / 2.2,
            ),
        ),
      );
    }
  }
  dispose() {}
  reflection(scene, time) {
    // Reflect actual geometry about the water plane into a separate half-size z-buffer.
    if (time - this.lastMirror < 0.165 && time >= this.lastMirror) return;
    this.lastMirror = time;
    const { w, h, focal, buf, depth } = this;
    this.w = Math.ceil(w / 2);
    this.h = Math.ceil(h / 2);
    this.focal = focal * 0.5;
    this.buf = this.reflectBuffer;
    this.depth = this.reflectDepth;
    this.buf.fill(0xffb5a69c);
    this.depth.fill(0);
    const original = this.view.clone();
    this.view.multiply(
      new T.Matrix4()
        .makeScale(1, -1, 1)
        .setPosition(0, RenderKit.level * 2, 0),
    );
    scene.traverseVisible((o) => {
      if (o.isMesh && !o.reserve && o.geometry.attributes.response)
        this.drawMesh(o);
    });
    this.view.copy(original);
    Object.assign(this, { w, h, focal, buf, depth });
  }
  shadow(o) {
    const v = V(),
      vp = this.view,
      camY = this.cameraY;
    let dragon = o.children.some((q) => q.position.y > 2.7);
    // Layer ground-space contact and projected penumbra before drawing opaque fighters.
    const shade = (offset, radius, opacity) => {
      v.copy(o.position);
      v.x += offset;
      v.z += offset;
      v.y = 0;
      v.applyMatrix4(vp);
      if (v.z > -0.6) return;
      const scale = -this.focal / v.z,
        cx = this.w * 0.5 + v.x * scale,
        cy = this.h * 0.5 - v.y * scale,
        rx = scale * radius,
        ry = rx * Math.min(0.9, camY / -v.z);
      let y0 = Math.max(0, Math.ceil(cy - ry)),
        y1 = Math.min(this.h, cy + ry);
      for (let y = y0; y < y1; y++) {
        let v2 = ((y - cy) / ry) ** 2;
        for (
          let x = Math.max(0, Math.ceil(cx - rx));
          x < Math.min(this.w, cx + rx);
          x++
        ) {
          let a = 1 - v2 - ((x - cx) / rx) ** 2;
          if (a <= 0) continue;
          let k = y * this.w + x,
            c = this.buf[k],
            f = 1 - a * opacity;
          this.buf[k] =
            0xff000000 |
            ((c & 255) * f) |
            ((((c >> 8) & 255) * f) << 8) |
            ((((c >> 16) & 255) * f) << 16);
        }
      }
    };
    if (!dragon && this.ao) shade(0, 0.77, 0.41);
    if (this.shadows) {
      if (dragon)
        shade(
          (o.flight?.alt || 4) * 0.61,
          3.4,
          0.38 / (1 + (o.flight?.alt || 0) * 0.058),
        );
      else for (let i = 0; i < 6; i++) shade(0.21 * i, 0.48 + i * 0.057, 0.21);
    }
  }
  // Scan each triangle with reciprocal depth interpolated across rows.
  tri(a, b, c, color) {
    let q = this.xyz,
      z = this.depth,
      w = this.w,
      h = this.h,
      out = this.buf;
    if (q[a + 1] > q[b + 1]) {
      let j = a;
      a = b;
      b = j;
    }
    if (q[b + 1] > q[c + 1]) {
      let j = b;
      b = c;
      c = j;
    }
    if (q[a + 1] > q[b + 1]) {
      let j = a;
      a = b;
      b = j;
    }
    let ax = q[a],
      bx = q[b],
      cx = q[c],
      ay = q[a + 1],
      by = q[b + 1],
      cy = q[c + 1],
      az = q[a + 2],
      bz = q[b + 2],
      cz = q[c + 2];
    let y0 = Math.max(0, Math.ceil(ay)),
      y1 = Math.min(h, Math.ceil(cy));
    if (y1 <= y0) return;
    let dy = 1 / (cy - ay),
      d1 = 1 / (by - ay),
      d2 = 1 / (cy - by);
    for (let y = y0; y < y1; y++) {
      let s = (y - ay) * dy,
        t = y < by ? (y - ay) * d1 : (y - by) * d2,
        x1 = ax + (cx - ax) * s,
        z1 = az + (cz - az) * s,
        x2 = y < by ? ax + (bx - ax) * t : bx + (cx - bx) * t,
        z2 = y < by ? az + (bz - az) * t : bz + (cz - bz) * t;
      if (x2 < x1) {
        let u = x1;
        x1 = x2;
        x2 = u;
        u = z1;
        z1 = z2;
        z2 = u;
      }
      let xl = Math.max(0, Math.ceil(x1)),
        xr = Math.min(w, Math.ceil(x2)),
        dz = (z2 - z1) / (x2 - x1),
        v = z1 + (xl - x1) * dz;
      for (let j = y * w + xl, end = y * w + xr; j < end; j++, v += dz)
        if (v > z[j]) {
          z[j] = v;
          out[j] = color;
        }
    }
  }
  drawMesh(o) {
    let g = o.geometry,
      m = this.mm.multiplyMatrices(this.view, o.matrixWorld).elements,
      q = this.xyz,
      w = this.w,
      h = this.h,
      f = this.focal,
      attr = g.attributes,
      p = attr.position.array,
      idx = g.index?.array,
      col = attr.color?.array,
      norm = attr.normal?.array,
      response = attr.response?.array,
      mat = o.material,
      mc = mat.color,
      fg = this.fog,
      base = o.grass ? 0.87 : 0.8;
    if (o.grass && !settings.quality) return;
    if (!g.boundingSphere) g.computeBoundingSphere();
    const center = g.boundingSphere.center,
      radius = g.boundingSphere.radius * o.matrixWorld.getMaxScaleOnAxis();
    const forward = -(
      m[2] * center.x +
      m[6] * center.y +
      m[10] * center.z +
      m[14]
    );
    if (
      forward + radius < 0.15 ||
      Math.abs(m[0] * center.x + m[4] * center.y + m[8] * center.z + m[12]) >
        (Math.max(0, forward + radius) * w) / (2 * f) + radius
    )
      return;
    if (g.distant && forward > 8) idx = g.distant;
    for (let k = 0; k < p.length; k += 3) {
      let x = p[k],
        y = p[k + 1],
        z = p[k + 2],
        d = -(m[2] * x + m[6] * y + m[10] * z + m[14]),
        inv = d > 0.18 ? 1 / d : 0;
      q[k] = w * 0.5 + (m[0] * x + m[4] * y + m[8] * z + m[12]) * inv * f;
      q[k + 1] = h * 0.5 - (m[1] * x + m[5] * y + m[9] * z + m[13]) * inv * f;
      q[k + 2] = inv;
    }
    let rot = o.matrixWorld.elements,
      n = idx ? idx.length : p.length / 3,
      cold = this.cold;
    for (let k = 0; k < n; k += 3) {
      let a = (idx ? idx[k] : k) * 3,
        b = (idx ? idx[k + 1] : k + 1) * 3,
        c = (idx ? idx[k + 2] : k + 2) * 3;
      if (
        !q[a + 2] ||
        !q[b + 2] ||
        !q[c + 2] ||
        Math.max(q[a], q[b], q[c]) < 0 ||
        Math.min(q[a], q[b], q[c]) > w ||
        Math.max(q[a + 1], q[b + 1], q[c + 1]) < 0 ||
        Math.min(q[a + 1], q[b + 1], q[c + 1]) > h
      )
        continue;
      let cross =
        (q[b] - q[a]) * (q[c + 1] - q[a + 1]) -
        (q[b + 1] - q[a + 1]) * (q[c] - q[a]);
      if (Math.abs(cross) < (o.reserve ? 0.31 : 0.127)) continue;
      if (
        !o.reserve &&
        response &&
        cross > 0 &&
        response[a + 1] === 0 &&
        cross < 1.24
      )
        continue;
      if (o.reserve) {
        let mist = Math.min(0.4, 0.0036 / q[a + 2]),
          light = (1 - mist) * 226;
        this.tri(
          a,
          b,
          c,
          0xff000000 |
            ((Math.sqrt(col[a + 2]) * light + mist * 132) << 16) |
            ((Math.sqrt(col[a + 1]) * light + mist * 143) << 8) |
            (Math.sqrt(col[a]) * light + mist * 153),
        );
        continue;
      }
      let d = 3 / (q[a + 2] + q[b + 2] + q[c + 2]),
        fog = Math.min(
          0.961,
          1 - Math.exp(-d * d * (cold ? 0.000212 : 0.000056)),
        ),
        shade = base;
      if (this.mist && d > 3) {
        // Average near-ground density along the segment to this triangle.
        const y =
          rot[1] * p[a] + rot[5] * p[a + 1] + rot[9] * p[a + 2] + rot[13];
        const dx =
          rot[0] * p[a] + rot[4] * p[a + 1] + rot[8] * p[a + 2] + rot[12];
        const z =
          rot[2] * p[a] + rot[6] * p[a + 1] + rot[10] * p[a + 2] + rot[14];
        const field =
          this.grain.h[
            (((dx * 3 + this.time * 2) | 0) & 255) +
              ((((z * 3) | 0) & 255) << 8)
          ];
        const density =
          ((cold ? 0.011 : 0.008) * (0.8 + field)) /
          (1 + 0.13 * (this.cameraY + Math.max(0, y)));
        fog = 1 - (1 - fog) * Math.exp(-density * (d - 3));
      }
      let edge = 0,
        shine = 0;
      if (norm && !mat.isMeshBasicMaterial) {
        let nx = norm[a] + norm[b] + norm[c],
          ny = norm[a + 1] + norm[b + 1] + norm[c + 1],
          nz = norm[a + 2] + norm[b + 2] + norm[c + 2];
        let X = rot[0] * nx + rot[4] * ny + rot[8] * nz,
          Y = rot[1] * nx + rot[5] * ny + rot[9] * nz,
          Z = rot[2] * nx + rot[6] * ny + rot[10] * nz;
        shade =
          0.68 +
          0.066 * Y +
          0.64 * Math.max(0, (-0.53 * X + 0.66 * Y - 0.53 * Z) / 3);
        if (response) {
          let facing = Math.abs(m[2] * nx + m[6] * ny + m[10] * nz) / 3;
          if (this.rim) {
            const k = Math.max(0, 1 - facing);
            edge = 35 * k * k * k;
          }
          if (response[a] > 0.05) {
            let q = Math.max(0, Y * 0.24 - X * 0.2 + Z * 0.11);
            q *= q;
            q *= q;
            shine = 90 * response[a] * q * q;
          }
          if (this.scatter)
            shade +=
              response[a + 1] *
              (0.126 + 0.27 * Math.max(0, (X + Z - Y) * 0.19));
          shade += response[a + 2] * 0.48;
        }
      } else if (mat.isMeshBasicMaterial && !o.grass) {
        shade = 1.3;
        fog = 0;
      }
      let light = shade * 255 * (1 - fog),
        R = Math.min(
          255,
          Math.sqrt(col ? col[a] : mc.r) * light * (cold ? 0.9 : 1.025) +
            fg[0] * fog,
        ),
        G = Math.min(
          255,
          Math.sqrt(col ? col[a + 1] : mc.g) * light + fg[1] * fog,
        ),
        B = Math.min(
          255,
          Math.sqrt(col ? col[a + 2] : mc.b) * light * (cold ? 1.12 : 0.956) +
            fg[2] * fog,
        );
      let add = (shine + edge) * (1 - fog);
      const lut = this.lut;
      this.tri(
        a,
        b,
        c,
        0xff000000 |
          (lut[Math.min(511, B + add * 0.86) | 0] << 16) |
          (lut[Math.min(511, G + add) | 0] << 8) |
          lut[Math.min(511, R + add * 1.12) | 0],
      );
    }
  }
  average(a, b) {
    return (a & b) + (((a ^ b) & 0xfefefefe) >>> 1);
  }
  ground(cam) {
    let w = this.w,
      h = this.h,
      m = cam.matrixWorld.elements,
      f = this.focal,
      cold = this.cold,
      fg = this.fog,
      buf = this.buf,
      z = this.depth,
      n = this.noise;
    const { norm, surface, h: field } = this.grain,
      lut = this.lut,
      t = this.time;
    const water = !cold,
      mirror = this.mirror && water,
      caustics = RenderKit.enabled("caustics"),
      fogOn = settings.quality && RenderKit.enabled("fog");
    const rw = Math.ceil(w / 2),
      rh = Math.ceil(h / 2);
    if (
      this.terrainCache &&
      this.terrainCache.every((v, i) => Math.abs(v - m[i]) < 0.00005) &&
      this.lastTerrain > t - 0.103 &&
      this.savedPixels.length === buf.length &&
      this.lastSettings === JSON.stringify(settings)
    ) {
      buf.set(this.savedPixels);
      z.set(this.savedDepth);
      return;
    }
    const horizon = water && Plains.sky?.bytes;
    const useField = water && Plains.mips;
    // Sample the broad terrain at half resolution and keep the fighter depth buffer sharp.
    const block = w > 480 ? 2 : 1;
    for (let y = 0; y < h; y += block) {
      let v = (h / 2 - y) / f,
        dy = v * m[5] - m[9],
        d = dy < 0 ? -m[13] / dy : 9999,
        inv = 1 / d,
        fog = Math.min(
          1,
          d * d * (cold ? 0.00026 : 0.000061) +
            (fogOn ? Math.max(0, d - 3) * 0.0026 : 0),
        ),
        fx = m[12] + d * (v * m[4] - m[8]),
        fz = m[14] + d * (v * m[6] - m[10]),
        e = Math.max(0, dy * 2.3);
      const mip = Math.max(
          0,
          Math.min(5, Math.round(Math.log2(Math.max(1, (137 * d) / f)))),
        ),
        side = 1024 >> mip;
      const turf = useField && Plains.mips[mip];
      for (let x = 0; x < w; x += block) {
        let j = y * w + x,
          dx = (x - w * 0.5) / f,
          wx = fx + dx * m[0] * d,
          wz = fz + dx * m[2] * d,
          r,
          g,
          b;
        if (horizon && d > 64) {
          const az =
            Math.atan2(
              dx * m[0] + v * m[4] - m[8],
              -(dx * m[2] + v * m[6] - m[10]),
            ) /
              Math.PI +
            0.5;
          const el =
            0.829 -
            0.97 *
              Math.asin(
                Math.max(-1, Math.min(1, dy / Math.sqrt(1 + dx * dx + v * v))),
              );
          const col = Math.min(
            2047,
            (2048 * Math.abs(1 - Math.abs(az - 1))) | 0,
          );
          const row = Math.max(0, Math.min(681, (el * 682) | 0)),
            k = 4 * (row * 2048 + col);
          let haze = 0.11 + Math.min(0.74, Math.max(0, (el - 0.88) * 2.5));
          r = horizon[k] * (1 - haze) + fg[0] * haze;
          g = horizon[k + 1] * (1 - haze) + fg[1] * haze;
          b = horizon[k + 2] * (1 - haze) + fg[2] * haze;
          if (turf && d < 110) {
            const fade = (110 - d) / 46;
            const idx =
              4 *
              ((Math.floor((wx + 93) * side * (22 / 186)) & (side - 1)) +
                side *
                  (Math.floor((wz + 93) * side * (22 / 186)) & (side - 1)));
            r += (turf[idx] * (1 - fog) + fg[0] * fog - r) * fade;
            g += (turf[idx + 1] * (1 - fog) + fg[1] * fog - g) * fade;
            b += (turf[idx + 2] * (1 - fog) + fg[2] * fog - b) * fade;
          }
        } else if (d > 73 && !horizon) {
          let sx = dx * m[0] + v * m[4] - m[8] + 0.38,
            sz = dx * m[2] + v * m[6] - m[10] + 1,
            glow = Math.max(
              0,
              1 - Math.sqrt(sx * sx + sz * sz + (dy - 0.26) ** 2) * 2.1,
            );
          r = fg[0] - e * 186 + glow * 105;
          g = fg[1] - e * 99 + glow * 131;
          b = fg[2] - e * 34 + glow * 110;
        } else {
          if (!turf) {
            let path = Math.abs(wx + Math.sin(wz * 0.16) * 2.6),
              a =
                n[(((wx * 18) | 0) + ((wz * 18) | 0) * 211) & 65535] * 41 +
                n[(((wx * 2) | 0) + ((wz * 2) | 0) * 191) & 65535] * 17 +
                (path < 4 ? (cold ? -27 : 17) : 0) -
                (Math.abs(path - 1.8) < 0.26 ? 16 : 0);
            let k =
              4 * ((((wx * 31) | 0) & 255) + ((((wz * 31) | 0) & 255) << 8));
            let variation =
              (surface[k + 2] - 128) * 0.48 +
              (norm[k] + norm[k + 1] - 256) * 0.24;
            a += variation + (surface[k + 1] - 184) * 0.09;
            if (this.ao) a -= (255 - surface[k]) * 0.16;
            if (fogOn)
              a +=
                Math.min(1, d / 34) *
                field[
                  (((wx * 5 + t * 4) | 0) & 255) + ((((wz * 5) | 0) & 255) << 8)
                ] *
                46;
            r = (a + (cold ? 152 : 129)) * (1 - fog) + fg[0] * fog;
            g = (a + (cold ? 176 : 91)) * (1 - fog) + fg[1] * fog;
            b = (a + (cold ? 198 : 60)) * (1 - fog) + fg[2] * fog;
          } else {
            const u = Math.floor((wx + 93) * side * (22 / 186)) & (side - 1),
              v = Math.floor((wz + 93) * side * (22 / 186)) & (side - 1);
            const idx = 4 * (v * side + u);
            const patch =
              field[
                (Math.floor(wx * 3) & 255) + ((Math.floor(wz * 3) & 255) << 8)
              ];
            const path = Math.abs(wx + 2.6 * Math.sin(wz * 0.16));
            const offset =
              patch * 26 +
              (path < 4 ? 4 : 0) -
              (Math.abs(path - 1.8) < 0.21 ? 12 : 0);

            const light =
              0.936 +
              0.134 *
                field[
                  (Math.floor(wx * 6) & 255) + ((Math.floor(wz * 6) & 255) << 8)
                ];
            r = (turf[idx] * light + offset) * (1 - fog) + fg[0] * fog;
            g = (turf[idx + 1] * light + offset + 4) * (1 - fog) + fg[1] * fog;
            b = (turf[idx + 2] * light + offset + 1) * (1 - fog) + fg[2] * fog;
          }
          if (water && wz > -1 && wz < 11) {
            const bank =
              RenderKit.width(wx) - Math.abs(wz - RenderKit.ford(wx));
            if (bank > 0) {
              const a =
                  field[
                    (((wx * 24 + t * 18) | 0) & 255) +
                      ((((wz * 56) | 0) & 255) << 8)
                  ],
                waveB =
                  field[
                    (((wz * 49 + t * 21) | 0) & 255) +
                      ((((wx * 21) | 0) & 255) << 8)
                  ];
              const rip = (a + waveB) * 19,
                mx = Math.max(0, Math.min(rw - 1, (x * 0.5 + a * 5) | 0)),
                my = Math.max(0, Math.min(rh - 1, (y * 0.5 + rip) | 0));
              const refl = mirror
                ? this.reflectBuffer[my * rw + mx]
                : 0xffb2a49b;
              const caustic = caustics
                ? Math.max(0, 1 - Math.abs(a - waveB) * 24) * 34
                : 0;
              const f = 0.27 + 0.5 * (1 + dy) ** 4,
                glint = rip + caustic + Math.max(0, 0.27 - bank) * 130;
              r = r * 0.13 + 18 + (refl & 255) * f + glint;
              g = g * 0.17 + 43 + ((refl >> 8) & 255) * f + glint;

              // Blue channel below is assigned after the two wave samples.
              b = 23 + ((refl >> 16) & 255) * f + 22 + glint;
            } else if (bank > -0.55) {
              r *= 0.65;
              g *= 0.76;
              b *= 0.87;
            }
          }
        }
        r = lut[Math.max(0, Math.min(511, r | 0))];
        g = lut[Math.max(0, Math.min(511, g | 0))];
        b = lut[Math.max(0, Math.min(511, b | 0))];
        buf[j] =
          0xff000000 |
          (Math.min(255, b) << 16) |
          (Math.min(255, g) << 8) |
          Math.min(255, r);
        z[j] = inv;
        if (block === 2 && x > 0) buf[j - 1] = this.average(buf[j - 2], buf[j]);
        if (block === 2 && x + 1 < w) {
          buf[j + 1] = buf[j];
          z[j + 1] = inv;
        }
      }
      if (block === 2 && y > 0) {
        const end = y * w;
        for (let j = end - w; j < end; j++)
          buf[j] = this.average(buf[j - w], buf[j + w]);
      }
      if (block === 2 && y + 1 < h) {
        buf.copyWithin((y + 1) * w, y * w, (y + 1) * w);
        z.fill(
          Math.max(0.0001, (m[9] - (v - 1 / f) * m[5]) / m[13]),
          (y + 1) * w,
          (y + 2) * w,
        );
      }
    }
    if (!this.savedDepth || this.savedDepth.length !== buf.length) {
      this.savedDepth = new Float32Array(buf.length);
      this.savedPixels = new Uint32Array(buf.length);
    }
    this.lastTerrain = t;
    this.terrainCache = m.slice();
    this.lastSettings = JSON.stringify(settings);
    this.savedDepth.set(z);
    this.savedPixels.set(buf);
  }
  render(scene, cam, time) {
    this.time = time;
    this.cameraY = cam.position.y;
    this.mist = settings.quality && RenderKit.enabled("fog");
    this.ao = RenderKit.enabled("occlusion");
    this.rim = RenderKit.enabled("rim");
    this.scatter = RenderKit.enabled("scattering");
    this.shadows = settings.quality && RenderKit.enabled("shadows");
    this.mirror =
      settings.quality && RenderKit.enabled("reflections") && !this.cold;
    scene.updateMatrixWorld();
    cam.updateMatrixWorld();
    this.view.copy(cam.matrixWorldInverse);
    this.focal = this.h * cam.projectionMatrix.elements[5] * 0.5;
    if (this.mirror) this.reflection(scene, time);
    this.ground(cam);
    scene.traverseVisible((o) => {
      if (o.pose) this.shadow(o);
    });
    let ctx = this.ctx,
      extras = [],
      v = V();
    scene.traverseVisible((o) => {
      if (o.isInstancedMesh || o.isSprite || o.isPoints) {
        extras.push(o);
        return;
      }
      if (o.isMesh && !o.material.isShaderMaterial && !o.ground)
        this.drawMesh(o);
    });
    ctx.putImageData(this.img, 0, 0);
    this.bloom = settings.quality && RenderKit.enabled("bloom");
    if (this.bloom) {
      // Blur only downsampled highlights, then add them over the sharp image.
      if (!this.glowCanvas) this.glowCanvas = document.createElement("canvas");
      const c = this.glowCanvas;
      c.width = Math.max(1, this.w >> 2);
      c.height = Math.max(1, this.h >> 2);
      const layer = c.getContext("2d");
      layer.filter = "brightness(0.65) contrast(380%)";
      layer.drawImage(ctx.canvas, 0, 0, c.width, c.height);
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = 0.17;
      ctx.filter = "blur(6px)";
      ctx.drawImage(c, 0, 0, this.w, this.h);
      ctx.restore();
    }
    let dot = (x, y, z, c, size, glow = false) => {
      v.set(x, y, z).applyMatrix4(this.view);
      if (v.z > -0.5) return;
      let s = -this.focal / v.z,
        X = this.w * 0.5 + v.x * s,
        Y = this.h * 0.5 - v.y * s,
        r = Math.max(0.65, s * size);
      if (
        X < 0 ||
        X >= this.w ||
        Y < 0 ||
        Y >= this.h ||
        this.depth[(Y | 0) * this.w + (X | 0)] > (1.15 * s) / this.focal
      )
        return;
      if (glow) {
        if (!this.bloom) r *= 0.58;
        let grad = ctx.createRadialGradient(X, Y, 0, X, Y, r);
        grad.addColorStop(0, "#fff199");
        grad.addColorStop(0.32, "#ff9b11b0");
        grad.addColorStop(1, "#ff451100");
        ctx.fillStyle = grad;
        ctx.fillRect(X - r, Y - r, r * 2, r * 2);
      } else {
        ctx.fillStyle = c;
        ctx.fillRect(X - r * 0.5, Y - r * 0.5, r, r);
      }
    };
    extras.sort((a, b) => a.renderOrder - b.renderOrder);
    for (let o of extras) {
      if (o.plume) {
        v.copy(o.position).applyMatrix4(this.view);
        if (v.z > -0.36) continue;
        const s = -this.focal / v.z,
          x = this.w * 0.5 + v.x * s,
          y = this.h * 0.5 - v.y * s;
        const w = s * o.scale.x,
          h = s * o.scale.y;
        if (x < -w || x > this.w + w || y < -h || y > this.h + h) continue;
        if (
          x >= 0 &&
          y >= 0 &&
          x < this.w &&
          y < this.h &&
          this.depth[(y | 0) * this.w + (x | 0)] >
            1 / Math.max(0.1, -v.z - o.scale.x * 0.4)
        )
          continue;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(-o.material.rotation);
        ctx.globalAlpha = o.material.opacity;
        if (o.plume === "glow") ctx.globalCompositeOperation = "lighter";
        ctx.drawImage(o.material.map.image, -w / 2, -h / 2, w, h);
        ctx.restore();
      } else if (o.isSprite)
        dot(
          o.position.x,
          o.position.y,
          o.position.z,
          "",
          o.scale.x * 0.246,
          true,
        );
      else if (o.isPoints) {
        let ar = o.geometry.attributes.position.array;
        for (let k = 0; k < ar.length; k += 3)
          dot(
            ar[k],
            ar[k + 1],
            ar[k + 2],
            this.cold ? "#fff9" : "#ffac4ac9",
            0.047,
          );
      } else {
        let m = o.instanceMatrix.array,
          c = new T.Color();
        for (let k = 0; k < o.count; k++) {
          let n = 16 * k;
          o.getColorAt(k, c);
          dot(m[n + 12], m[n + 13], m[n + 14], c.getStyle(), 0.16 * m[n]);
        }
      }
    }
  }
}
