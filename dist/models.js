// The local forward axis is -Z. Bake rigid pieces together so joints cost one draw each.
const T = THREE,
  V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z),
  pi = Math.PI,
  rnd = Math.random;
function group(parent, x = 0, y = 0, z = 0) {
  let g = new T.Group();
  parent?.add(g);
  g.position.set(x, y, z);
  return g;
}
function mesh(p, geo, m, x = 0, y = 0, z = 0) {
  let q = new T.Mesh(geo, m);
  p.add(q);
  q.position.set(x, y, z);
  q.castShadow = q.receiveShadow = true;
  return q;
}
const solid = new T.MeshPhongMaterial({
  vertexColors: true,
  shininess: 24,
  specular: 0x262325,
  side: T.DoubleSide,
});
const boxG = new T.BoxGeometry(),
  ballG = new T.SphereGeometry(1, 10, 7),
  rockG = new T.DodecahedronGeometry(1, 0),
  tubes = {};
function part(p, g, c, x, y, z, w = 1, h = 1, d = 1) {
  let q = mesh(p, g, solid, x, y, z);
  q.scale.set(w, h, d);
  q.tint = new T.Color(c);
  q.palette = c;
  return q;
}
function ball(p, c, x, y, z, w, h, d) {
  return part(p, ballG, c, x, y, z, w, h, d);
}
function box(p, c, x, y, z, w, h, d) {
  return part(p, boxG, c, x, y, z, w, h, d);
}
function rod(p, c, a, b, r, s = r, n = 8) {
  let v = V(...a),
    u = V(...b),
    dir = u.clone().sub(v),
    mid = v.add(u).multiplyScalar(0.5),
    key = [n, s / r].join();
  let q = part(
    p,
    (tubes[key] ??= new T.CylinderGeometry(s / r, 1, 1, n)),
    c,
    mid.x,
    mid.y,
    mid.z,
    r,
    dir.length(),
    r,
  );
  q.quaternion.setFromUnitVectors(V(0, 1, 0), dir.normalize());
  return q;
}
function fabric(p, c, verts, faces) {
  let g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(verts.flat(), 3));
  g.setIndex(faces);
  g.computeVertexNormals();
  return part(p, g, c, 0, 0, 0);
}
function bake(p) {
  let vs = [],
    ns = [],
    cs = [],
    response = [],
    ix = [],
    low = [],
    v = V(),
    nm = new T.Matrix3();
  for (let q of [...p.children]) {
    if (!q.tint) continue;
    let c = q.tint,
      g = q.geometry,
      k = vs.length / 3;
    let [metallic, tissue, emission] = RenderKit.properties(
      q.palette,
      p.wing && g.type === "BufferGeometry",
    );
    q.updateMatrix();
    nm.getNormalMatrix(q.matrix);
    for (let i = 0; i < g.attributes.position.count; i++) {
      v.fromBufferAttribute(g.attributes.position, i).applyMatrix4(q.matrix);
      vs.push(v.x, v.y, v.z);
      v.fromBufferAttribute(g.attributes.normal, i).applyNormalMatrix(nm);
      ns.push(v.x, v.y, v.z);
      const tone = q.tones?.[i] ?? 1;
      cs.push(c.r * tone, c.g * tone, c.b * tone);
      response.push(metallic, tissue, emission);
    }
    // For distant bodies the software renderer skips intermediate rings of spheres.
    // Keep the original positions and colours so joints exactly match the full mesh.
    const before = ix.length;
    if (g.index) for (let i of g.index.array) ix.push(k + i);
    else for (let i = 0; i < g.attributes.position.count; i++) ix.push(k + i);
    if (g === ballG) {
      for (let y of [0, 2, 4, 6])
        for (let x = 0; x < 10; x += 2) {
          const a = k + 11 * y + x,
            b = k + 11 * Math.min(7, y + 2) + x;
          if (y) low.push(a + 2, a, b + 2);
          if (y < 6) low.push(a, b, b + 2);
        }
    } else for (let j = before; j < ix.length; j++) low.push(ix[j]);
    p.remove(q);
  }
  let g = new T.BufferGeometry();
  for (let [name, data] of [
    ["position", vs],
    ["normal", ns],
    ["color", cs],
    ["response", response],
  ])
    g.setAttribute(name, new T.Float32BufferAttribute(data, 3));
  g.setIndex(ix);
  if (low.length < ix.length) g.distant = new Uint32Array(low);
  return mesh(p, g, solid);
}
const gold = 0xcc9a4d,
  leather = 0x372421,
  dark = 0x17161a;
function man(kind, boss = false, mounted = false) {
  let root = group(),
    body = group(root, 0, mounted ? 0.62 : 0, 0),
    hero = kind < 2,
    arch = kind === 1,
    undead = kind === 4,
    enemy = kind > 2,
    rider = kind === 3 && mounted && !boss,
    foot = kind === 2 || (kind === 3 && !mounted),
    metal = arch
      ? 0x543b2a
      : undead
        ? 0x394859
        : rider
          ? 0x503123
          : foot
            ? 0x414347
            : enemy
              ? 0x473c39
              : 0x7f8892,
    cloth = [
      0x951424,
      0x1d4a34,
      0x73242a,
      rider ? 0x39271d : 0x59181b,
      0x192439,
    ][kind],
    trim = undead ? 0x75eaff : hero || boss ? gold : 0x777069;
  let legs = [],
    arms = [],
    hoof = [];
  rod(body, metal, [0, 0.9, 0], [0, 1.43, 0], 0.195, 0.285, 12);
  ball(body, metal, 0, 1.37, -0.03, 0.29, 0.22, 0.21);
  for (let i = 0; i < 4; i++)
    rod(
      body,
      i == 3 ? leather : metal,
      [0, 0.71 + i * 0.09, 0],
      [0, 0.81 + i * 0.09, 0],
      0.292 - i * 0.019,
      0.253 - i * 0.019,
      12,
    );
  box(body, gold, 0, 1.035, -0.235, 0.126, 0.092, 0.03);
  rod(body, cloth, [0, 1.46, 0], [0, 1.6, 0], 0.245, 0.188);
  // Layer padded cloth, hanging mail strips and a leather baldric under the cuirass.
  if (!mounted) {
    rod(body, cloth, [0, 0.51, 0], [0, 0.93, 0], 0.325, 0.213, 12);
    for (let j = 0; j < 12; j++) {
      let a = (j * pi) / 6;
      let t = box(
        body,
        j % 2 ? metal : leather,
        Math.sin(a) * 0.289,
        0.714,
        Math.cos(a) * 0.289,
        0.132,
        0.287,
        0.031,
      );
      t.rotation.order = "YXZ";
      t.rotation.y = a;
      t.rotation.x = -0.19;
    }
  }
  for (const side of [-1, 1]) {
    rod(
      body,
      leather,
      [side * 0.216, 1.5, -0.158],
      [-side * 0.168, 1.04, -0.203],
      0.031,
      0.026,
      5,
    );
    for (let k = 0; k < 4; k++)
      ball(
        body,
        trim,
        side * (0.215 - 0.015 * k),
        1.407 - 0.096 * k,
        -0.177,
        0.016,
        0.016,
        0.017,
      );
  }
  if (rider) {
    ball(body, 0x9f6243, 0, 1.739, -0.055, 0.166, 0.214, 0.175);
    ball(body, 0x221a18, 0, 1.815, 0.035, 0.194, 0.206, 0.195);
    ball(body, dark, 0, 1.623, -0.156, 0.141, 0.118, 0.11);
    rod(body, dark, [0, 1.86, 0.12], [0, 1.33, 0.44], 0.116, 0.042);
    for (let j of [-1, 1])
      rod(
        body,
        dark,
        [0.161 * j, 1.85, 0.038],
        [0.209 * j, 1.46, 0.17],
        0.05,
        0.033,
      );
  } else {
    ball(body, arch ? cloth : metal, 0, 1.746, 0, 0.19, 0.232, 0.205);
    ball(body, arch ? 0x9f6243 : dark, 0, 1.73, -0.12, 0.174, 0.168, 0.113);
    if (!arch) {
      rod(body, metal, [0, 1.54, -0.055], [0, 1.72, -0.066], 0.145, 0.19, 10);
      rod(body, trim, [0, 1.79, 0], [0, 1.82, 0], 0.214, 0.213, 12);
      box(body, trim, 0, 1.75, -0.236, 0.028, 0.26, 0.028);
    }
    if (!arch && !undead) {
      rod(body, metal, [0, 1.685, 0.026], [0, 1.8, 0.016], 0.226, 0.201, 16);
      rod(body, trim, [0, 1.682, 0.026], [0, 1.7, 0.026], 0.231, 0.23, 16);
      rod(body, trim, [0, 1.971, 0], [0, 1.82, 0.197], 0.017);
      rod(body, trim, [0, 1.971, 0], [0, 1.82, -0.197], 0.017);
    }
  }
  for (let j of [-1, 1]) {
    if (undead)
      ball(body, 0x71ffff, 0.079 * j, 1.756, -0.22, 0.045, 0.016, 0.012);
    if (boss)
      rod(body, trim, [0.13 * j, 1.87, 0], [0.29 * j, 2.27, 0.16], 0.084, 0);
    let leg = group(body, 0.124 * j, 0.9, 0);
    legs.push(leg);
    rod(leg, dark, [0, 0, 0], [0, -0.43, 0.045], 0.125, 0.095);
    ball(leg, metal, 0, -0.435, 0.008, 0.109, 0.11, 0.113);
    rod(leg, metal, [0, -0.42, 0.04], [0, -0.82, 0], 0.104, 0.068);
    ball(leg, leather, 0, -0.82, -0.055, 0.102, 0.083, 0.17);
    if (mounted) {
      leg.rotation.z = j * 0.39;
      leg.rotation.x = 0.24;
    }
    bake(leg);
    let arm = group(body, j * 0.303, 1.424, 0);
    arms.push(arm);
    ball(arm, metal, 0, 0, 0, 0.153, 0.141, 0.19);
    rod(arm, trim, [0, -0.046, 0], [0, -0.067, 0], 0.16, 0.159);
    rod(
      arm,
      rider ? 0x9f6243 : cloth,
      [0, 0, 0],
      [0.034 * j, -0.306, 0.046],
      0.11,
      0.087,
    );
    rod(
      arm,
      metal,
      [0.034 * j, -0.306, 0.046],
      [0.04 * j, -0.494, -0.2],
      0.098,
      0.067,
    );
    ball(arm, leather, 0.04 * j, -0.495, -0.219, 0.079, 0.091, 0.092);
    if (j === 1 && foot) {
      rod(
        arm,
        0x422d1c,
        [0.04, -1.28, -0.14],
        [0.04, 1.72, -0.396],
        0.028,
        0.021,
        6,
      );
      rod(
        arm,
        0xbfc5c9,
        [0.04, 1.72, -0.396],
        [0.04, 2.04, -0.427],
        0.073,
        0,
        4,
      );
      rod(arm, trim, [0.04, 1.57, -0.383], [0.04, 1.71, -0.395], 0.037);
    } else if (j === 1 && rider) {
      rod(arm, leather, [0.04, -0.65, -0.098], [0.04, -0.27, -0.41], 0.038);
      // Forged hooked blade, tapering inward at the tip.
      let prev = [0.04, -0.27, -0.41];
      for (let k = 1; k <= 14; k++) {
        let a = (k / 14) * 2.41,
          next = [
            0.04,
            -0.26 + 0.65 * Math.sin(a),
            -0.41 - 0.61 * (1 - Math.cos(a)),
          ];
        rod(
          arm,
          0x7f8892,
          prev,
          next,
          (0.071 * (15 - k)) / 14 + 0.012,
          (0.071 * (14 - k)) / 14 + 0.007,
          4,
        );
        prev = next;
      }
    } else if (j == 1 && !arch) {
      rod(arm, leather, [0.04, -0.61, -0.08], [0.04, -0.32, -0.39], 0.037);
      rod(arm, trim, [-0.136, -0.365, -0.354], [0.216, -0.365, -0.354], 0.027);
      rod(
        arm,
        undead ? 0x8dc3da : 0xd6dce5,
        [0.04, -0.32, -0.39],
        [0.04, 0.43, -1.15],
        0.065,
        0.034,
        4,
      );
      rod(arm, 0xfdf5db, [0.04, 0.43, -1.15], [0.04, 0.55, -1.27], 0.034, 0, 4);
    } else if (j == -1 && arch) {
      for (let t of [-1, 1]) {
        rod(
          arm,
          leather,
          [0, -0.48, -0.22],
          [0, -0.48 + 0.53 * t, -0.31],
          0.03,
          0.023,
        );
        rod(
          arm,
          leather,
          [0, -0.48 + 0.53 * t, -0.31],
          [0, -0.48 + 0.79 * t, -0.08],
          0.023,
          0.012,
        );
      }
      rod(arm, 0xe3d9c2, [0, -1.27, -0.08], [0, 0.31, -0.08], 0.005);
    } else if (j == -1 && !rider) {
      rod(
        arm,
        trim,
        [-0.108, -0.4, -0.1],
        [-0.16, -0.4, -0.1],
        0.366,
        0.37,
        16,
      );
      rod(
        arm,
        cloth,
        [-0.161, -0.4, -0.1],
        [-0.187, -0.4, -0.1],
        0.335,
        0.34,
        16,
      );
      ball(arm, trim, -0.19, -0.4, -0.1, 0.06, 0.116, 0.116);
    }
    bake(arm);
  }
  let cape = group(body, 0, 1.55, 0.14),
    verts = [],
    faces = [];
  for (let i = 0; i <= 10; i++) {
    let x = i / 10 - 0.5;
    for (let j = 0; j <= 5; j++) {
      let t = j / 5;
      verts.push([
        x * (0.58 + 0.44 * t) + 0.1 * t * t,
        -t * (mounted ? 0.78 : 1.28) + 0.04 * Math.sin(3 * i) * t,
        0.09 + 0.055 * Math.cos(i * 2.42) + 0.35 * t * t + 0.13 * t,
      ]);
      let k = i * 6 + j;
      if (i * j) faces.push(k, k - 6, k - 1, k - 6, k - 7, k - 1);
    }
  }
  fabric(cape, cloth, verts, faces);
  if (foot || rider) cape.visible = false;
  if (hero || boss) {
    rod(cape, trim, [0, -0.18, 0.18], [0, -0.77, 0.43], 0.019, 0.004);
    for (let j of [-1, 1])
      rod(cape, trim, [0, -0.42, 0.25], [0.215 * j, -0.24, 0.21], 0.027, 0.002);
  }
  bake(cape);
  if (mounted) {
    let horse = boss
      ? 0xbeb3a4
      : [0x412d21, 0x29201c, 0x653c2b, 0x837268][Math.floor(rnd() * 4)];
    ball(root, leather, 0, 1.54, 0.12, 0.43, 0.177, 0.5);
    for (let k = 0; k < 8; k++)
      rod(
        root,
        dark,
        [0, 1.51 + k * 0.075, -0.485 - k * 0.061],
        [0, 1.59 + k * 0.083, -0.369 - k * 0.071],
        0.105,
        0.048,
        5,
      );
    for (let j of [-1, 1]) {
      ball(root, 0x150f0c, j * 0.185, 2.013, -1.231, 0.031, 0.033, 0.046);
      rod(
        root,
        leather,
        [j * 0.131, 1.811, -1.519],
        [j * 0.219, 2.084, -1.074],
        0.021,
      );
      rod(
        root,
        leather,
        [j * 0.14, 1.783, -1.487],
        [j * 0.34, 1.54, -0.24],
        0.014,
      );
      rod(
        root,
        trim,
        [j * 0.14, 1.793, -1.502],
        [j * 0.14, 1.758, -1.452],
        0.035,
      );
      rod(
        root,
        leather,
        [j * 0.418, 1.264, -0.12],
        [j * 0.34, 1.62, -0.14],
        0.053,
      );
    }
    ball(root, horse, 0, 1.17, 0, 0.415, 0.46, 1.05);
    ball(root, horse, 0, 1.28, 0.61, 0.43, 0.422, 0.48);
    rod(root, horse, [0, 1.18, -0.63], [0, 1.98, -1.06], 0.35, 0.195);
    ball(root, horse, 0, 1.957, -1.123, 0.221, 0.23, 0.33);
    rod(root, horse, [0, 1.97, -1.22], [0, 1.72, -1.56], 0.192, 0.129);
    rod(root, dark, [0, 1.38, 1], [0, 0.48, 1.35], 0.124, 0.057);
    for (let j of [-1, 1]) {
      rod(root, dark, [0.116 * j, 2, -1], [0.154 * j, 2.3, -0.96], 0.092, 0);
      for (let l of [-1, 1]) {
        let h = group(root, j * 0.232, 1.19, l * 0.658);
        hoof.push(h);
        rod(h, horse, [0, 0, 0], [0, -0.61, l * 0.08], 0.16, 0.081);
        rod(h, horse, [0, -0.61, l * 0.08], [0, -1.11, 0], 0.081, 0.056);
        ball(h, dark, 0, -1.1, -0.033, 0.087, 0.092, 0.12);
        bake(h);
      }
    }
    bake(root);
  }
  bake(body);
  if (boss) root.scale.setScalar(1.39);
  root.pose = (time, move, atk) => {
    let a = Math.sin(time * 10) * move;
    body.position.y = (mounted ? 0.62 : 0) + Math.abs(a) * 0.067;
    cape.rotation.x = -0.08 - 0.42 * move + 0.08 * Math.sin(time * 5);
    if (!mounted) {
      legs[0].rotation.x = a * 0.62;
      legs[1].rotation.x = -a * 0.62;
    }
    hoof.forEach(
      (h, i) => (h.rotation.x = (i === 1 || i === 2 ? 1 : -1) * a * 0.57),
    );
    arms[0].rotation.x = arch ? 0.8 + atk * 0.48 : -a * 0.25 + 0.3;
    arms[1].rotation.x = arch ? atk * 1.13 : 0.17 + a * 0.24 + atk * 1.44;
    if (foot) arms[1].rotation.x = -0.09 + a * 0.038 - atk * 1.36;
    arms[1].rotation.z = -atk * 0.69;
    body.rotation.y = -atk * 0.62;
  };
  return root;
}
function dragon(i) {
  let root = group(),
    body = group(root),
    skin = [0x302421, 0x80adc0, 0x45315d][i - 2],
    web = [0x592d22, 0x4f96ba, 0x6c3a99][i - 2],
    horn = [0x816247, 0xc9ffff, 0xc3a2e4][i - 2],
    glow = actors[i][6],
    wings = [],
    tail = [];
  ball(body, skin, 0, 0, 0, 0.58, 0.59, 1.42);
  ball(body, web, 0, -0.23, -0.32, 0.47, 0.42, 0.99);
  const neck = group(body, 0, 0, -0.76);
  const neckLength = 2.47;
  const crest = i === 2 ? 0x6a2317 : horn;
  for (let j = 0; j < 14; j++) {
    const t = j / 13,
      y = Math.sin(t * 2) * 0.64,
      z = -t * neckLength;
    rod(
      neck,
      skin,
      [0, y, z],
      [0, Math.sin((t + 1 / 13) * 2) * 0.64, z - neckLength / 13 - 0.04],
      0.399 - 0.16 * t,
      0.386 - 0.16 * t,
      12,
    );
    rod(
      neck,
      crest,
      [0, y + 0.208, z],
      [0, y + 0.64 - t * 0.156, z + 0.239],
      0.089,
      0,
    );
    for (let k of [-1, 1])
      rod(
        neck,
        skin,
        [k * (0.24 - t * 0.09), y + 0.098, z],
        [k * (0.406 - t * 0.14), y + 0.25, z + 0.21],
        0.079,
        0,
        5,
      );
  }
  // The skull centre is 2.6 m forward of the head pivot. Its back overlaps the last neck ring.
  const head = group(neck, 0, 0, 2.6 - neckLength - 0.27);
  root.mouth = group(head, 0, 0.367, -3.38);
  ball(head, skin, 0, 0.59, -2.6, 0.38, 0.346, 0.523);
  ball(head, skin, 0, 0.51, -2.99, 0.269, 0.178, 0.393);
  const jaw = group(head, 0, 0.366, -2.64);
  ball(jaw, skin, 0, -0.02, -0.33, 0.25, 0.089, 0.39);
  ball(jaw, web, 0, 0.036, -0.34, 0.197, 0.044, 0.32);
  for (let j = 0; j < 9; j++)
    rod(
      body,
      j % 2 ? skin : crest,
      [0, 0.47, (j - 4) * 0.235],
      [0, 0.84 - j * 0.021, (j - 4) * 0.235 + 0.19],
      0.1,
      0,
    );
  for (let s of [-1, 1]) {
    rod(
      head,
      horn,
      [s * 0.186, 0.69, -2.55],
      [s * 0.56, 1.13, -1.82],
      0.144,
      0,
    );
    for (let j = 0; j < 3; j++)
      rod(
        head,
        skin,
        [s * 0.226, 0.49 + j * 0.085, -2.6],
        [s * (0.53 + j * 0.07), 0.51 + j * 0.15, -2.1],
        0.11,
        0,
      );
    ball(head, glow, s * 0.292, 0.681, -2.858, 0.065, 0.046, 0.116);
    for (let j = 0; j < 5; j++)
      rod(
        head,
        horn,
        [s * 0.223, 0.442, -2.79 - j * 0.095],
        [s * 0.209, 0.33, -2.79 - j * 0.095],
        0.03,
        0,
      );
    rod(
      head,
      skin,
      [s * 0.186, 0.78, -2.89],
      [s * 0.45, 0.806, -2.27],
      0.108,
      0.018,
    );
    for (let j = 0; j < 7; j++)
      rod(
        head,
        crest,
        [s * 0.2, 0.38, -2.61 - j * 0.092],
        [s * 0.229, 0.18, -2.49 - j * 0.092],
        0.041,
        0,
      );
    for (let j = 0; j < 10; j++)
      rod(
        body,
        skin,
        [s * 0.382, 0.28, -0.93 + j * 0.207],
        [s * 0.544, 0.52, -0.73 + j * 0.207],
        0.088,
        0,
      );
    for (let z of [-0.66, 0.79]) {
      rod(
        body,
        skin,
        [0.3 * s, 0, z],
        [0.69 * s, -0.57, z + 0.1],
        0.217,
        0.162,
      );
      rod(
        body,
        skin,
        [0.69 * s, -0.57, z + 0.1],
        [0.55 * s, -0.7, z + 0.56],
        0.148,
        0.09,
      );
      for (let f of [-1, 0, 1])
        rod(
          body,
          horn,
          [0.55 * s, -0.7, z + 0.56],
          [(0.55 + f * 0.125) * s, -0.96, z + 0.72],
          0.05,
          0,
        );
    }
    let w = group(body, s * 0.41, 0.18, -0.44);
    w.wing = true;
    wings.push(w);
    let hand = [s * 2.94, 0.8, -1.23],
      elbow = [s * 1.39, 0.29, 0.43],
      fingers = [
        [6.87, 0.31, 0.43],
        [5.18, -0.22, 1.97],
        [3.5, -0.34, 2.43],
        [1.88, -0.25, 2.58],
        [0.22, -0.23, 1.57],
      ].map(([x, y, z]) => [s * x, y, z]);
    rod(w, skin, [0, 0, 0], elbow, 0.196, 0.133);
    rod(w, skin, elbow, hand, 0.135, 0.079);
    rod(w, horn, hand, [s * 3.28, 0.98, -1.63], 0.096, 0);
    fabric(w, web, [[0, 0, 0], hand, fingers[4]], [0, 1, 2]);
    for (let j = 0; j < 5; j++) {
      let a = fingers[j],
        b = fingers[j + 1];
      rod(w, skin, hand, a, j ? 0.055 : 0.105, 0.017);
      if (b) {
        // The membrane bows between each pair of fingers and recedes along the trailing edge.
        const points = [],
          faces = [],
          steps = 16;
        for (let u = 0; u <= steps; u++)
          for (let v = 0; v <= steps; v++) {
            const edge = u / steps,
              t = v / steps,
              arc = Math.sin(pi * edge);
            let r = a.map((x, k) => x + (b[k] - x) * edge);
            r[2] -= arc * (j === 0 ? 0.63 : 0.44);
            r[1] += 0.106 * arc;
            const point = hand.map((x, k) => x + (r[k] - x) * t);
            point[1] +=
              arc * (0.19 * Math.sin(t * pi) + 0.035 * Math.sin(u * 3.8) * t);
            points.push(point);
            let n = points.length - 1;
            if (u * v)
              faces.push(
                n - steps - 2,
                n - 1,
                n,
                n - steps - 2,
                n,
                n - steps - 1,
              );
          }
        if (s < 0) faces.reverse();
        const membrane = fabric(w, web, points, faces);
        membrane.tones = points.map(
          (q, n) =>
            0.48 +
            0.38 * Math.sin((Math.PI * Math.floor(n / 17)) / 16) +
            (0.18 * (n % 17)) / 16 +
            0.115 * Math.sin(q[0] * 52) +
            0.065 * Math.cos(q[2] * 18),
        );
      }
    }
    bake(w);
  }
  let last = body;
  for (let k = 0; k < 10; k++) {
    let seg = group(last, 0, 0, k ? 0.427 : 0.9);
    tail.push(seg);
    last = seg;
    rod(
      seg,
      skin,
      [0, 0, 0],
      [0, 0, 0.45],
      0.31 - k * 0.028,
      0.282 - k * 0.028,
    );
    rod(
      seg,
      horn,
      [0, 0.23 - k * 0.021, 0],
      [0, 0.49 - k * 0.028, 0.21],
      0.081,
      0,
    );
    bake(seg);
  }
  // Saddle and rider are parented to the dragon's torso, not its wing joints.
  ball(body, leather, 0, 0.51, -0.29, 0.44, 0.21, 0.48);
  let rider = man(0, false, true);
  // Keep the seated knight, removing the horse mesh and leg joints.
  rider.pose(0, 0, 0);
  let seated = rider.children[0];
  body.add(seated);
  seated.scale.setScalar(0.66);
  seated.position.set(0, 0.056, -0.26);
  for (let foot of rider.children) foot.traverse((o) => o.geometry?.dispose());
  bake(jaw);
  bake(head);
  bake(neck);
  bake(body);
  body.rotation.order = "YXZ";
  root.pose = (t, m, a) => {
    const f = root.flight,
      alt = f?.alt ?? 5,
      bank = f?.bank || 0,
      flare = !!root.flame;
    const stroke = Math.sin(t * 4.3);
    body.position.y = alt + Math.sin(t * 4.3 - 0.9) * (0.19 - 0.08 * m);
    body.rotation.x = (f?.pitch || 0) - 0.042;
    body.rotation.z = T.MathUtils.clamp(bank, -alt * 0.112, alt * 0.112);
    neck.rotation.y = root.aimYaw || 0;
    neck.rotation.x = (root.aimPitch || 0) - 0.055 * a;
    jaw.rotation.x = flare ? -0.53 : -0.32 * a;
    const envelope = Math.min(
      0.61,
      Math.max(0.095, (alt - 1.28) / 7.34 - Math.abs(bank)),
    );
    wings.forEach((w, j) => {
      let s = j ? 1 : -1;
      w.rotation.z =
        s * (0.07 + stroke * (stroke < 0 ? envelope : 0.54) * (1 - 0.32 * m));
      w.rotation.y = s * (0.09 * m + 0.033 * Math.cos(t * 4.3));
    });
    tail.forEach((q, j) => {
      q.rotation.x = 0.035 * Math.cos(t * 4 - j * 0.5);
      q.rotation.y = 0.047 * Math.sin(t * 3 - j * 0.44) - bank * 0.107;
    });
  };
  return root;
}
