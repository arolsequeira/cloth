function compileProg(gl, vsSrc, fsSrc) {
  const prog = gl.createProgram();
  const vs = gl.createShader(gl.VERTEX_SHADER);
  gl.shaderSource(vs, vsSrc);
  gl.compileShader(vs);
  if (!gl.getShaderParameter(vs, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(vs) || 'VS compile failed');
  }
  const fs = gl.createShader(gl.FRAGMENT_SHADER);
  gl.shaderSource(fs, fsSrc);
  gl.compileShader(fs);
  if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(fs) || 'FS compile failed');
  }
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

function createClothRenderer(canvas, sim) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('WebGL2 required');

  const clothProg = compileProg(gl, CLOTH_VS, CLOTH_FS);
  const floorProg = compileProg(gl, FLOOR_VS, FLOOR_FS);

  const uCloth = {
    uVP: gl.getUniformLocation(clothProg, 'uVP'),
    uCamPos: gl.getUniformLocation(clothProg, 'uCamPos'),
    uLightDir: gl.getUniformLocation(clothProg, 'uLightDir'),
    uBaseColor: gl.getUniformLocation(clothProg, 'uBaseColor'),
    uFloorY: gl.getUniformLocation(clothProg, 'uFloorY')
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
    const eye = [
      Math.sin(cam.yaw) * Math.cos(cam.pitch) * cam.dist,
      Math.sin(cam.pitch) * cam.dist - 0.15,
      Math.cos(cam.yaw) * Math.cos(cam.pitch) * cam.dist
    ];
    mat4Perspective(proj, 48 * Math.PI / 180, w / h, 0.1, 120);
    mat4LookAt(view, eye, [0, -0.15, 0], [0, 1, 0]);
    mat4Multiply(vp, proj, view);
    mat4Invert(invVP, vp);
    return eye;
  }

  function getRay(cam, ndcX, ndcY) {
    const eye = updateCamera(cam);
    return { eye, dir: screenRay(invVP, ndcX, ndcY, eye) };
  }

  function render(cam) {
    const eye = updateCamera(cam);

    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.clearColor(0.055, 0.063, 0.078, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.useProgram(floorProg);
    gl.uniformMatrix4fv(uFloor.uVP, false, vp);
    gl.uniform3f(uFloor.uBallPos, 0, 0, 0);
    gl.uniform1f(uFloor.uBallRadius, 0.7);
    gl.uniform1f(uFloor.uBallEnabled, 0.0);
    gl.bindVertexArray(floorVao);
    gl.drawArrays(gl.TRIANGLES, 0, 6);

    gl.bindBuffer(gl.ARRAY_BUFFER, posVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, sim.pos);
    gl.bindBuffer(gl.ARRAY_BUFFER, normVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, sim.norm);

    const tris = sim.state.triIndices;
    gl.useProgram(clothProg);
    gl.uniformMatrix4fv(uCloth.uVP, false, vp);
    gl.uniform3fv(uCloth.uCamPos, eye);
    gl.uniform3f(uCloth.uLightDir, 0.55, 0.72, 0.42);
    gl.uniform3f(uCloth.uBaseColor, 0.72, 0.34, 0.28);
    gl.uniform1f(uCloth.uFloorY, FLOOR_Y);
    gl.bindVertexArray(clothVao);
    if (uploadedTriVer !== sim.state.topologyVersion) {
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, triEbo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, tris, gl.DYNAMIC_DRAW);
      uploadedTriVer = sim.state.topologyVersion;
    }
    gl.drawElements(gl.TRIANGLES, tris.length, gl.UNSIGNED_INT, 0);
    gl.bindVertexArray(null);
    return { tris: tris.length / 3 };
  }

  resize();
  return { resize, getRay, render };
}