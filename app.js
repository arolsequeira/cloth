const canvas = document.getElementById('gl');
const sim = createClothSim();
const renderer = createClothRenderer(canvas, sim);
const cam = { yaw: 0.24, pitch: 0.16, dist: 8.6 };
let lastFrame = null;

function loop(now) {
  if (lastFrame !== null) sim.step((now - lastFrame) / 1000);
  lastFrame = now;
  renderer.render(cam, false);
  requestAnimationFrame(loop);
}

window.addEventListener('resize', () => renderer.resize());
requestAnimationFrame(loop);