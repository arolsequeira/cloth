const COLS = 44;
const ROWS = 32;
const COUNT = COLS * ROWS;
const FLOOR_Y = -2.45;
const SOLVER_ITERS = 7;

function createClothSim() {
  const pos = new Float32Array(COUNT * 3);
  const prev = new Float32Array(COUNT * 3);
  const norm = new Float32Array(COUNT * 3);
  const uv = new Float32Array(COUNT * 2);
  const pinned = new Uint8Array(COUNT);

  const constraints = [];
  const structRight = new Int32Array(COUNT);
  const structDown = new Int32Array(COUNT);

  const state = {
    preset: 'curtain',
    windEnabled: true,
    ballEnabled: false,
    paused: false,
    time: 0,
    tearCount: 0,
    topologyVersion: 0,
    topologyDirty: true,
    triIndices: new Uint32Array(0),
    wireIndices: new Uint32Array(0),
    pinPositions: new Float32Array(0),
    ball: { x: 0, y: -0.35, z: 0.4, r: 0.72, vy: 0 },
    grab: { active: false, idx: -1, depth: 0, tx: 0, ty: 0, tz: 0, cluster: [] }
  };

  function idxOf(x, y) {
    return y * COLS + x;
  }

  function addConstraint(a, b, stiffness, tearable) {
    const dx = pos[a * 3] - pos[b * 3];
    const dy = pos[a * 3 + 1] - pos[b * 3 + 1];
    const dz = pos[a * 3 + 2] - pos[b * 3 + 2];
    const rest = Math.hypot(dx, dy, dz);
    const ci = constraints.length;
    constraints.push({ a, b, rest, stiffness, tearable, intact: 1 });
    return ci;
  }

  function reset(presetName) {
    state.preset = presetName || state.preset;
    state.tearCount = 0;
    state.grab.active = false;
    state.grab.idx = -1;
    state.grab.cluster = [];
    constraints.length = 0;
    structRight.fill(-1);
    structDown.fill(-1);
    pinned.fill(0);

    const width = 4.6;
    const height = 3.35;

    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const i = idxOf(x, y);
        const u = x / (COLS - 1);
        const v = y / (ROWS - 1);
        uv[i * 2] = u;
        uv[i * 2 + 1] = v;

        let px = (u - 0.5) * width;
        let py = 1.65 - v * height;
        let pz = 0;

        if (state.preset === 'drape') {
          px = (u - 0.5) * 4.1;
          py = 1.35;
          pz = (v - 0.5) * 4.1;
        } else if (state.preset === 'hammock') {
          px = (u - 0.5) * 4.6;
          py = 0.85;
          pz = (v - 0.5) * 2.9;
        } else if (state.preset === 'flag') {
          px = -2.1 + u * 4.2;
          py = 1.4 - v * 2.55;
          pz = Math.sin(u * 6.0) * 0.05;
        } else {
          pz = Math.sin(u * Math.PI * 5.0) * 0.03;
        }

        pos[i * 3] = prev[i * 3] = px;
        pos[i * 3 + 1] = prev[i * 3 + 1] = py;
        pos[i * 3 + 2] = prev[i * 3 + 2] = pz;
      }
    }

    state.ball.vy = 0;

    if (state.preset === 'curtain') {
      for (let x = 0; x < COLS; x++) {
        if (x % 6 === 0 || x === COLS - 1) pinned[idxOf(x, 0)] = 1;
      }
      state.ballEnabled = false;
    } else if (state.preset === 'flag') {
      for (let y = 0; y < ROWS; y++) {
        if (y === 0 || y === ROWS - 1 || y % 5 === 0) pinned[idxOf(0, y)] = 1;
      }
      state.windEnabled = true;
      state.ballEnabled = false;
    } else if (state.preset === 'drape') {
      state.ballEnabled = true;
      state.ball.x = 0;
      state.ball.y = -0.25;
      state.ball.z = 0;
      state.ball.r = 0.82;
    } else if (state.preset === 'hammock') {
      pinned[idxOf(0, 0)] = 1;
      pinned[idxOf(COLS - 1, 0)] = 1;
      pinned[idxOf(0, ROWS - 1)] = 1;
      pinned[idxOf(COLS - 1, ROWS - 1)] = 1;
      state.ballEnabled = true;
      state.ball.x = 0;
      state.ball.y = 1.65;
      state.ball.z = 0;
      state.ball.r = 0.56;
    }

    if (state.preset !== 'drape' && state.preset !== 'hammock') {
      state.ball.x = 0;
      state.ball.y = -0.35;
      state.ball.z = 0.45;
      state.ball.r = 0.70;
    }

    const pins = [];
    for (let i = 0; i < COUNT; i++) {
      if (pinned[i]) {
        pins.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
      }
    }
    state.pinPositions = new Float32Array(pins);

    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const i = idxOf(x, y);
        if (x + 1 < COLS) structRight[i] = addConstraint(i, idxOf(x + 1, y), 1.0, true);
        if (y + 1 < ROWS) structDown[i] = addConstraint(i, idxOf(x, y + 1), 1.0, true);
        if (x + 1 < COLS && y + 1 < ROWS) {
          addConstraint(i, idxOf(x + 1, y + 1), 0.75, true);
          addConstraint(idxOf(x + 1, y), idxOf(x, y + 1), 0.75, true);
        }
        if (x + 2 < COLS) addConstraint(i, idxOf(x + 2, y), 0.35, false);
        if (y + 2 < ROWS) addConstraint(i, idxOf(x, y + 2), 0.35, false);
      }
    }

    state.topologyDirty = true;
    rebuildTopology();
    recomputeNormals();
  }

  function rebuildTopology() {
    const tris = [];
    const wire = [];

    for (let y = 0; y < ROWS - 1; y++) {
      for (let x = 0; x < COLS - 1; x++) {
        const a = idxOf(x, y);
        const b = idxOf(x + 1, y);
        const c = idxOf(x, y + 1);
        const d = idxOf(x + 1, y + 1);

        const top = constraints[structRight[a]].intact;
        const left = constraints[structDown[a]].intact;
        const right = constraints[structDown[b]].intact;
        const bot = constraints[structRight[c]].intact;

        if (top && left && right && bot) {
          tris.push(a, c, b, b, c, d);
        }
      }
    }

    for (let i = 0; i < constraints.length; i++) {
      const con = constraints[i];
      if (con.intact && con.stiffness > 0.9) wire.push(con.a, con.b);
    }

    state.triIndices = new Uint32Array(tris);
    state.wireIndices = new Uint32Array(wire);
    state.topologyVersion++;
    state.topologyDirty = false;
  }

  function recomputeNormals() {
    norm.fill(0);
    const tris = state.triIndices;
    for (let i = 0; i < tris.length; i += 3) {
      const i0 = tris[i] * 3;
      const i1 = tris[i + 1] * 3;
      const i2 = tris[i + 2] * 3;

      const e1x = pos[i1] - pos[i0];
      const e1y = pos[i1 + 1] - pos[i0 + 1];
      const e1z = pos[i1 + 2] - pos[i0 + 2];

      const e2x = pos[i2] - pos[i0];
      const e2y = pos[i2 + 1] - pos[i0 + 1];
      const e2z = pos[i2 + 2] - pos[i0 + 2];

      const nx = e1y * e2z - e1z * e2y;
      const ny = e1z * e2x - e1x * e2z;
      const nz = e1x * e2y - e1y * e2x;

      norm[i0] += nx; norm[i0 + 1] += ny; norm[i0 + 2] += nz;
      norm[i1] += nx; norm[i1 + 1] += ny; norm[i1 + 2] += nz;
      norm[i2] += nx; norm[i2 + 1] += ny; norm[i2 + 2] += nz;
    }

    for (let i = 0; i < COUNT; i++) {
      const o = i * 3;
      const l = Math.hypot(norm[o], norm[o + 1], norm[o + 2]) || 1;
      norm[o] /= l;
      norm[o + 1] /= l;
      norm[o + 2] /= l;
    }
  }

  function applyGrabConstraint() {
    if (!state.grab.active) return;
    const { tx, ty, tz, cluster } = state.grab;
    for (let i = 0; i < cluster.length; i++) {
      const item = cluster[i];
      const o = item.idx * 3;
      const blend = 0.45 + 0.55 * item.w;
      const dx = clamp((tx + item.ox - pos[o]) * blend, -0.35, 0.35);
      const dy = clamp((ty + item.oy - pos[o + 1]) * blend, -0.35, 0.35);
      const dz = clamp((tz + item.oz - pos[o + 2]) * blend, -0.35, 0.35);
      pos[o] += dx;
      pos[o + 1] += dy;
      pos[o + 2] += dz;
    }
  }

  function step(dt) {
    if (state.paused) return;
    const h = Math.min(dt, 1 / 50);
    const h2 = h * h;
    state.time += h;

    const b = state.ball;
    if (state.ballEnabled) {
      if (state.preset === 'curtain' || state.preset === 'flag') {
        b.z = Math.sin(state.time * 1.45) * 1.35;
        b.x = Math.cos(state.time * 0.72) * 0.75;
      } else if (state.preset === 'hammock') {
        b.vy -= 8.2 * h;
        b.vy *= Math.max(0, 1 - h * 1.6);
        b.y += b.vy * h;
        if (b.y - b.r < FLOOR_Y) {
          b.y = FLOOR_Y + b.r;
          b.vy = -b.vy * 0.32;
        }
      }
    }

    const damp = 0.991;
    const gravY = -9.6;
    const t = state.time;

    for (let i = 0; i < COUNT; i++) {
      if (pinned[i]) continue;
      const o = i * 3;
      const x = pos[o];
      const y = pos[o + 1];
      const z = pos[o + 2];

      const vx = (x - prev[o]) * damp;
      const vy = (y - prev[o + 1]) * damp;
      const vz = (z - prev[o + 2]) * damp;

      prev[o] = x;
      prev[o + 1] = y;
      prev[o + 2] = z;

      let ax = 0;
      let ay = gravY;
      let az = 0;

      if (state.windEnabled) {
        const gust = 0.65 + 0.35 * Math.sin(t * 1.8 + x * 0.7) + 0.25 * Math.cos(t * 3.1 + y * 1.1);
        if (state.preset === 'flag') {
          ax += 14.5 * gust;
          az += Math.sin(t * 4.4 + x * 2.2 + y * 0.9) * 4.6;
          ay += Math.cos(t * 2.6 + x * 1.5) * 1.6;
        } else {
          az += (4.8 * gust + Math.sin(t * 2.9 + x * 1.4 + y * 1.1) * 2.4);
          ax += Math.cos(t * 1.7 + y * 1.2) * 1.5;
        }
      }

      pos[o] = x + vx + ax * h2;
      pos[o + 1] = y + vy + ay * h2;
      pos[o + 2] = z + vz + az * h2;
    }

    const tearLimit = 3.15;
    const br = b.r + 0.035;
    const br2 = br * br;

    for (let iter = 0; iter < SOLVER_ITERS; iter++) {
      applyGrabConstraint();

      for (let i = 0; i < constraints.length; i++) {
        const c = constraints[i];
        if (!c.intact) continue;

        const ia = c.a * 3;
        const ib = c.b * 3;
        const dx = pos[ib] - pos[ia];
        const dy = pos[ib + 1] - pos[ia + 1];
        const dz = pos[ib + 2] - pos[ia + 2];
        const dist = Math.hypot(dx, dy, dz) || 1e-6;

        if (c.tearable && dist > c.rest * tearLimit) {
          c.intact = 0;
          state.tearCount++;
          state.topologyDirty = true;
          continue;
        }

        const diff = ((dist - c.rest) / dist) * c.stiffness;
        const pa = pinned[c.a];
        const pb = pinned[c.b];
        if (pa && pb) continue;

        if (pa) {
          pos[ib] -= dx * diff;
          pos[ib + 1] -= dy * diff;
          pos[ib + 2] -= dz * diff;
        } else if (pb) {
          pos[ia] += dx * diff;
          pos[ia + 1] += dy * diff;
          pos[ia + 2] += dz * diff;
        } else {
          const half = diff * 0.5;
          pos[ia] += dx * half;
          pos[ia + 1] += dy * half;
          pos[ia + 2] += dz * half;
          pos[ib] -= dx * half;
          pos[ib + 1] -= dy * half;
          pos[ib + 2] -= dz * half;
        }
      }

      if (state.ballEnabled) {
        let liftImpulse = 0;
        for (let i = 0; i < COUNT; i++) {
          if (pinned[i]) continue;
          const o = i * 3;
          const dx = pos[o] - b.x;
          const dy = pos[o + 1] - b.y;
          const dz = pos[o + 2] - b.z;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 < br2) {
            const d = Math.sqrt(d2) || 1e-5;
            const s = br / d;
            const ny = b.y + dy * s;
            if (state.preset === 'hammock' && dy < 0) {
              liftImpulse += (pos[o + 1] - ny);
            }
            pos[o] = b.x + dx * s;
            pos[o + 1] = ny;
            pos[o + 2] = b.z + dz * s;
          }
        }
        if (state.preset === 'hammock' && liftImpulse > 0) {
          b.y += Math.min(0.06, liftImpulse * 0.012);
          b.vy = Math.max(b.vy, 0) * 0.85;
        }
      }

      for (let i = 0; i < COUNT; i++) {
        const o = i * 3;
        if (pos[o + 1] < FLOOR_Y) {
          pos[o + 1] = FLOOR_Y;
          prev[o] = pos[o] - (pos[o] - prev[o]) * 0.72;
          prev[o + 2] = pos[o + 2] - (pos[o + 2] - prev[o + 2]) * 0.72;
        }
      }
    }

    if (state.topologyDirty) rebuildTopology();
    recomputeNormals();
  }

  function startGrab(eye, dir) {
    let bestIdx = -1;
    let bestD2 = 0.14;
    let bestT = 0;

    for (let i = 0; i < COUNT; i++) {
      if (pinned[i]) continue;
      const o = i * 3;
      const hit = rayPointDist2(eye, dir, pos[o], pos[o + 1], pos[o + 2]);
      if (hit.d2 < bestD2) {
        bestD2 = hit.d2;
        bestIdx = i;
        bestT = hit.t;
      }
    }

    if (bestIdx < 0) return false;

    const gx = pos[bestIdx * 3];
    const gy = pos[bestIdx * 3 + 1];
    const gz = pos[bestIdx * 3 + 2];
    const cluster = [];
    const rad = 0.42;

    for (let i = 0; i < COUNT; i++) {
      if (pinned[i]) continue;
      const o = i * 3;
      const d = Math.hypot(pos[o] - gx, pos[o + 1] - gy, pos[o + 2] - gz);
      if (d < rad) {
        cluster.push({
          idx: i,
          ox: pos[o] - gx,
          oy: pos[o + 1] - gy,
          oz: pos[o + 2] - gz,
          w: 1 - d / rad
        });
      }
    }

    state.grab.active = true;
    state.grab.idx = bestIdx;
    state.grab.depth = bestT;
    state.grab.tx = gx;
    state.grab.ty = gy;
    state.grab.tz = gz;
    state.grab.cluster = cluster;
    return true;
  }

  function moveGrab(eye, dir) {
    if (!state.grab.active) return;
    state.grab.tx = eye[0] + dir[0] * state.grab.depth;
    state.grab.ty = Math.max(FLOOR_Y + 0.05, eye[1] + dir[1] * state.grab.depth);
    state.grab.tz = eye[2] + dir[2] * state.grab.depth;
  }

  function endGrab() {
    state.grab.active = false;
    state.grab.idx = -1;
    state.grab.cluster = [];
  }

  function cutAlongRay(eye, dir) {
    const r2 = 0.085;
    let cutAny = false;

    for (let i = 0; i < constraints.length; i++) {
      const c = constraints[i];
      if (!c.intact || !c.tearable) continue;
      const ia = c.a * 3;
      const ib = c.b * 3;
      const mx = (pos[ia] + pos[ib]) * 0.5;
      const my = (pos[ia + 1] + pos[ib + 1]) * 0.5;
      const mz = (pos[ia + 2] + pos[ib + 2]) * 0.5;
      const hit = rayPointDist2(eye, dir, mx, my, mz);
      if (hit.d2 < r2) {
        c.intact = 0;
        state.tearCount++;
        cutAny = true;
      }
    }

    if (cutAny) {
      state.topologyDirty = true;
      rebuildTopology();
    }
  }

  reset('curtain');

  return { pos, norm, uv, state, reset, step, startGrab, moveGrab, endGrab, cutAlongRay };
}