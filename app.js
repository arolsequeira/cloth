const canvas = document.getElementById('gl');
const statsEl = document.getElementById('stats');
const presetBtns = document.querySelectorAll('.pbtn');
const windBtn = document.getElementById('wind-btn');
const ballBtn = document.getElementById('ball-btn');
const wireBtn = document.getElementById('wire-btn');
const resetBtn = document.getElementById('reset-btn');

const sim = createClothSim();
const renderer = createClothRenderer(canvas, sim);

const cam = { yaw: 0.24, pitch: 0.16, dist: 8.6 };

let lastFrame = null;
let dragMode = null;
let lastPointer = { x: 0, y: 0 };
let fpsSmooth = 60;
let statsTick = 0;
let wireframe = false;

function syncButtons() {
  presetBtns.forEach((b) => b.classList.toggle('on', b.dataset.preset === sim.state.preset));
  windBtn.classList.toggle('on', sim.state.windEnabled);
  ballBtn.classList.toggle('on', sim.state.ballEnabled);
  wireBtn.classList.toggle('on', wireframe);
}

function clientToNdc(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  return [
    ((clientX - rect.left) / rect.width) * 2 - 1,
    1 - ((clientY - rect.top) / rect.height) * 2
  ];
}

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

canvas.addEventListener('pointerdown', (e) => {
  lastPointer = { x: e.clientX, y: e.clientY };
  const ndc = clientToNdc(e.clientX, e.clientY);
  const ray = renderer.getRay(cam, ndc[0], ndc[1]);

  if (e.altKey || e.button === 1) {
    dragMode = 'orbit';
    canvas.classList.add('grabbing');
    return;
  }

  if (e.button === 2) {
    dragMode = 'cut';
    canvas.classList.add('cutting');
    sim.cutAlongRay(ray.eye, ray.dir);
    canvas.setPointerCapture(e.pointerId);
    return;
  }

  if (e.button === 0) {
    if (sim.startGrab(ray.eye, ray.dir)) {
      dragMode = 'grab';
      canvas.classList.add('grabbing');
      canvas.setPointerCapture(e.pointerId);
    } else {
      dragMode = 'orbit';
      canvas.classList.add('grabbing');
    }
  }
});

canvas.addEventListener('pointermove', (e) => {
  const prevX = lastPointer.x;
  const prevY = lastPointer.y;
  const dx = e.clientX - prevX;
  const dy = e.clientY - prevY;
  lastPointer = { x: e.clientX, y: e.clientY };

  if (!dragMode) return;

  if (dragMode === 'orbit') {
    cam.yaw -= dx * 0.0065;
    cam.pitch = clamp(cam.pitch + dy * 0.0065, -0.35, 1.15);
    return;
  }

  if (dragMode === 'grab') {
    const ndc = clientToNdc(e.clientX, e.clientY);
    const ray = renderer.getRay(cam, ndc[0], ndc[1]);
    sim.moveGrab(ray.eye, ray.dir);
  } else if (dragMode === 'cut') {
    const ndc = clientToNdc(e.clientX, e.clientY);
    const ray = renderer.getRay(cam, ndc[0], ndc[1]);
    sim.cutAlongRay(ray.eye, ray.dir);
  }
});

function releasePointer(e) {
  if (dragMode === 'grab') sim.endGrab();
  dragMode = null;
  canvas.classList.remove('grabbing', 'cutting');
  if (e && canvas.hasPointerCapture(e.pointerId)) {
    canvas.releasePointerCapture(e.pointerId);
  }
}

canvas.addEventListener('pointerup', releasePointer);
canvas.addEventListener('pointercancel', releasePointer);

canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  cam.dist = clamp(cam.dist + e.deltaY * 0.005, 4.2, 16.5);
}, { passive: false });

presetBtns.forEach((b) => {
  b.addEventListener('click', () => {
    sim.reset(b.dataset.preset);
    syncButtons();
  });
});

windBtn.addEventListener('click', () => {
  sim.state.windEnabled = !sim.state.windEnabled;
  syncButtons();
});

ballBtn.addEventListener('click', () => {
  sim.state.ballEnabled = !sim.state.ballEnabled;
  syncButtons();
});

wireBtn.addEventListener('click', () => {
  wireframe = !wireframe;
  syncButtons();
});

resetBtn.addEventListener('click', () => {
  sim.state.paused = false;
  sim.reset(sim.state.preset);
  syncButtons();
});

window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (e.code === 'Space') {
    e.preventDefault();
    sim.state.paused = !sim.state.paused;
    updateStats(sim.state.triIndices.length / 3);
  } else if (k === 'w') {
    sim.state.windEnabled = !sim.state.windEnabled;
    syncButtons();
  } else if (k === 'b') {
    sim.state.ballEnabled = !sim.state.ballEnabled;
    syncButtons();
  } else if (k === 'r') {
    sim.state.paused = false;
    sim.reset(sim.state.preset);
    syncButtons();
  }
});

window.addEventListener('resize', () => renderer.resize());

function updateStats(tris) {
  const s = sim.state;
  const pausedTag = s.paused ? '  |  paused' : '';
  statsEl.textContent = [
    `cloth  |  ${Math.round(fpsSmooth)} fps  |  ${Math.round(tris)} tris${pausedTag}`,
    `${s.preset}  |  wind ${s.windEnabled ? 'on' : 'off'}  |  tears ${s.tearCount}`
  ].join('\n');
}

function loop(now) {
  if (lastFrame !== null) {
    const dt = (now - lastFrame) / 1000;
    fpsSmooth += (1 / Math.max(0.001, dt) - fpsSmooth) * 0.08;
    sim.step(dt);
  }
  lastFrame = now;

  const info = renderer.render(cam, wireframe);
  statsTick++;
  if (statsTick % 8 === 0) updateStats(info.tris);

  requestAnimationFrame(loop);
}

syncButtons();
requestAnimationFrame(loop);