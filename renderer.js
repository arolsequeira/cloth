function compileShader(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(sh) || 'Shader compile failed');
  }
  return sh;
}

function compileProg(gl, vsSrc, fsSrc) {
  const prog = gl.createProgram();
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(prog) || 'Program link failed');
  }
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  return prog;
}

function buildSphereMesh(rings, sectors) {
  const verts = [];
  const idx = [];
  for (let r = 0; r <= rings; r++) {
    const v = r / rings;
    const phi = v * Math.PI;
    const sinP = Math.sin(phi);
    const cosP = Math.cos(phi);
    for (let s = 0; s <= sectors; s++) {
      const u = s / sectors;
      const theta = u * Math.PI * 2;
      const x = Math.cos(theta) * sinP;
      const y = cosP;
      const z = Math.sin(theta) * sinP;
      verts.push(x, y, z, x, y, z);
    }
  }
  const stride = sectors + 1;
  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < sectors; s++) {
      const a = r * stride + s;
      const b = (r + 1) * stride + s;
      const c = (r + 1) * stride + (s + 1);
      const d = r * stride + (s + 1);
      idx.push(a, b, d, b, c, d);
    }
  }
  return { verts: new Float32Array(verts), idx: new Uint16Array(idx) };
}

function createClothRenderer(canvas, sim) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('WebGL2 required');

  const clothProg = compileProg(gl, CLOTH_VS, CLOTH_FS);
  const wireProg = compileProg(gl, WIRE_VS, WIRE_FS);
  const sphereProg = compileProg(gl, SPHERE_VS, SPHERE_FS);
  const floorProg = compileProg(gl, FLOOR_VS, FLOOR_FS);
  const pinProg = compileProg(gl, PIN_VS, PIN_FS);

  const uCloth = {
    uVP: gl.getUniformLocation(clothProg, 'uVP'),
    uCamPos: gl.getUniformLocation(clothProg, 'uCamPos'),
    uLightDir: gl.getUniformLocation(clothProg, 'uLightDir'),
    uBaseColor: gl.getUniformLocation(clothProg, 'uBaseColor'),
    uFloorY: gl.getUniformLocation(clothProg, 'uFloorY')
  };
  const uWire = { uVP: gl.getUniformLocation(wireProg, 'uVP') };
  const uPin = { uVP: gl.getUniformLocation(pinProg, 'uVP') };
  const uSphere = {
    uVP: gl.getUniformLocation(sphereProg, 'uVP'),
    uCenter: gl.getUniformLocation(sphereProg, 'uCenter'),
    uRadius: gl.getUniformLocation(sphereProg, 'uRadius'),
    uCamPos: gl.getUniformLocation(sphereProg, 'uCamPos'),
    uLightDir: gl.getUniformLocation(sphereProg, 'uLightDir')
  };
  const uFloor = {
    uVP: gl.getUniformLocation(floorProg, 'uVP'),
    uBallPos: gl.getUniformLocation(floorProg, 'uBallPos'),
    uBallRadius: gl.getUniformLocation(floorProg, 'uBallRadius'),
    uBallEnabled: gl.getUniformLocation(floorProg, 'uBallEnabled')
  };

  const clothVao = gl.createVertexArray();
  const posVbo = gl.createBuffer();
  const normVbo = gl.createBuffer();
  const uvVbo = gl.createBuffer();
  const triEbo = gl.createBuffer();

  gl.bindVertexArray(clothVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, posVbo);
  gl.bufferData(gl.ARRAY_BUFFER, sim.pos.byteLength, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

  gl.bindBuffer(gl.ARRAY_BUFFER, normVbo);
  gl.bufferData(gl.ARRAY_BUFFER, sim.norm.byteLength, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);

  gl.bindBuffer(gl.ARRAY_BUFFER, uvVbo);
  gl.bufferData(gl.ARRAY_BUFFER, sim.uv, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 0, 0);

  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, triEbo);
  gl.bindVertexArray(null);

  const wireVao = gl.createVertexArray();
  const wireEbo = gl.createBuffer();
  gl.bindVertexArray(wireVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, posVbo);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, wireEbo);
  gl.bindVertexArray(null);

  const pinVao = gl.createVertexArray();
  const pinVbo = gl.createBuffer();
  gl.bindVertexArray(pinVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, pinVbo);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  const spMesh = buildSphereMesh(20, 28);
  const sphereVao = gl.createVertexArray();
  const sphereVbo = gl.createBuffer();
  const sphereEbo = gl.createBuffer();
  gl.bindVertexArray(sphereVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, sphereVbo);
  gl.bufferData(gl.ARRAY_BUFFER, spMesh.verts, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, sphereEbo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, spMesh.idx, gl.STATIC_DRAW);
  gl.bindVertexArray(null);

  const fy = FLOOR_Y;
  const floorVerts = new Float32Array([
    -26, fy, -26,  26, fy, -26,  26, fy,  26,
    -26, fy, -26,  26, fy,  26, -26, fy,  26
  ]);
  const floorVao = gl.createVertexArray();
  const floorVbo = gl.createBuffer();
  gl.bindVertexArray(floorVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, floorVbo);
  gl.bufferData(gl.ARRAY_BUFFER, floorVerts, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  const proj = mat4Create();
  const view = mat4Create();
  const vp = mat4Create();
  const invVP = mat4Create();

  let w = 1;
  let h = 1;
  let uploadedTriVer = -1;
  let uploadedWireVer = -1;
  let uploadedPinRef = null;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = Math.max(1, Math.round(window.innerWidth * dpr));
    h = Math.max(1, Math.round(window.innerHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    gl.viewport(0, 0, w, h);
  }

  function updateCamera(cam) {
    const yaw = cam.yaw;
    const pitch = cam.pitch;
    const dist = cam.dist;
    const eye = [
      Math.sin(yaw) * Math.cos(pitch) * dist,
      Math.sin(pitch) * dist - 0.15,
      Math.cos(yaw) * Math.cos(pitch) * dist
    ];
    mat4Perspective(proj, 48 * Math.PI / 180, w / h, 0.1, 120);
    mat4LookAt(view, eye, [0, -0.15, 0], [0, 1, 0]);
    mat4Multiply(vp, proj, view);
    mat4Invert(invVP, vp);
    return eye;
  }

  function getRay(cam, ndcX, ndcY) {
    const yaw = cam.yaw;
    const pitch = cam.pitch;
    const dist = cam.dist;
    const eye = [
      Math.sin(yaw) * Math.cos(pitch) * dist,
      Math.sin(pitch) * dist - 0.15,
      Math.cos(yaw) * Math.cos(pitch) * dist
    ];
    mat4Perspective(proj, 48 * Math.PI / 180, w / h, 0.1, 120);
    mat4LookAt(view, eye, [0, -0.15, 0], [0, 1, 0]);
    mat4Multiply(vp, proj, view);
    mat4Invert(invVP, vp);
    return { eye, dir: screenRay(invVP, ndcX, ndcY, eye) };
  }

  function presetColor(name) {
    if (name === 'flag') return [0.76, 0.24, 0.22];
    if (name === 'drape') return [0.82, 0.76, 0.64];
    if (name === 'hammock') return [0.24, 0.54, 0.68];
    return [0.72, 0.34, 0.28];
  }

  function render(cam, wireframe) {
    const eye = updateCamera(cam);

    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.clearColor(0.055, 0.063, 0.078, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.useProgram(floorProg);
    gl.uniformMatrix4fv(uFloor.uVP, false, vp);
    const b = sim.state.ball;
    gl.uniform3f(uFloor.uBallPos, b.x, b.y, b.z);
    gl.uniform1f(uFloor.uBallRadius, b.r);
    gl.uniform1f(uFloor.uBallEnabled, sim.state.ballEnabled ? 1.0 : 0.0);
    gl.bindVertexArray(floorVao);
    gl.drawArrays(gl.TRIANGLES, 0, 6);

    gl.bindBuffer(gl.ARRAY_BUFFER, posVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, sim.pos);
    gl.bindBuffer(gl.ARRAY_BUFFER, normVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, sim.norm);

    const tris = sim.state.triIndices;
    const col = presetColor(sim.state.preset);
    gl.useProgram(clothProg);
    gl.uniformMatrix4fv(uCloth.uVP, false, vp);
    gl.uniform3fv(uCloth.uCamPos, eye);
    gl.uniform3f(uCloth.uLightDir, 0.55, 0.72, 0.42);
    gl.uniform3fv(uCloth.uBaseColor, col);
    gl.uniform1f(uCloth.uFloorY, FLOOR_Y);
    gl.bindVertexArray(clothVao);
    if (uploadedTriVer !== sim.state.topologyVersion) {
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, triEbo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, tris, gl.DYNAMIC_DRAW);
      uploadedTriVer = sim.state.topologyVersion;
    }
    gl.drawElements(gl.TRIANGLES, tris.length, gl.UNSIGNED_INT, 0);

    if (wireframe) {
      const wire = sim.state.wireIndices;
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(wireProg);
      gl.uniformMatrix4fv(uWire.uVP, false, vp);
      gl.bindVertexArray(wireVao);
      if (uploadedWireVer !== sim.state.topologyVersion) {
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, wireEbo);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, wire, gl.DYNAMIC_DRAW);
        uploadedWireVer = sim.state.topologyVersion;
      }
      gl.drawElements(gl.LINES, wire.length, gl.UNSIGNED_INT, 0);
      gl.disable(gl.BLEND);
    }

    const pins = sim.state.pinPositions;
    if (pins.length) {
      gl.useProgram(pinProg);
      gl.uniformMatrix4fv(uPin.uVP, false, vp);
      gl.bindVertexArray(pinVao);
      if (uploadedPinRef !== pins) {
        gl.bindBuffer(gl.ARRAY_BUFFER, pinVbo);
        gl.bufferData(gl.ARRAY_BUFFER, pins, gl.STATIC_DRAW);
        uploadedPinRef = pins;
      }
      gl.drawArrays(gl.POINTS, 0, pins.length / 3);
    }

    if (sim.state.ballEnabled) {
      gl.useProgram(sphereProg);
      gl.uniformMatrix4fv(uSphere.uVP, false, vp);
      gl.uniform3f(uSphere.uCenter, b.x, b.y, b.z);
      gl.uniform1f(uSphere.uRadius, b.r);
      gl.uniform3fv(uSphere.uCamPos, eye);
      gl.uniform3f(uSphere.uLightDir, 0.55, 0.72, 0.42);
      gl.bindVertexArray(sphereVao);
      gl.drawElements(gl.TRIANGLES, spMesh.idx.length, gl.UNSIGNED_SHORT, 0);
    }

    gl.bindVertexArray(null);
    return { tris: tris.length / 3 };
  }

  resize();
  return { resize, getRay, render };
}