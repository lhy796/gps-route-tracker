import { Simulation } from './simulation.mjs';

const $ = id => document.getElementById(id);
const logs = [];
let sim, map, marker, trail, route, running = false, tileFailures = 0;
let lastFrame = performance.now(), lastPaint = 0;
const log = (event, data = {}) => {
  logs.push({ time: new Date().toISOString(), event, ...data });
  if (logs.length > 250) logs.shift();
};
const showError = message => { $('error').textContent = message; $('error').hidden = false; };
window.addEventListener('error', event => { log('browser_error', { message: event.message }); });
window.addEventListener('unhandledrejection', event => { log('promise_error', { message: String(event.reason) }); });

$('diagnostics').onclick = () => {
  const data = { app: 'gps-route-tracker', version: '1.0.0', mode: 'simulation',
    createdAt: new Date().toISOString(), userAgent: navigator.userAgent,
    online: navigator.onLine, leafletLoaded: !!window.L,
    playback: { running, rate: Number($('speed').value), hidden: document.hidden },
    snapshot: sim?.snapshot() ?? null, tileFailures, logs };
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url; a.download = `gps-diagnostics-${Date.now()}.json`; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

function paint() {
  const state = sim.snapshot();
  marker.setLatLng(state.position);
  trail.setLatLngs(state.trail);
  $('lat').textContent = state.position[0].toFixed(6);
  $('lng').textContent = state.position[1].toFixed(6);
  $('distance').textContent = Math.round(state.distance).toLocaleString('ko-KR');
  const seconds = Math.floor(state.elapsed);
  $('elapsed').textContent = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  $('percent').textContent = `${Math.floor(state.progress * 100)}%`;
  $('progress').value = state.progress * 100;
  $('status').textContent = state.completed ? '산책 완료' : running ? '재생 중' : '일시정지';
  $('toggle').textContent = state.completed ? '다시 재생' : running ? '일시정지' : '재생';
  if ($('follow').checked && !map.getBounds().pad(-0.2).contains(state.position)) {
    map.panTo(state.position, { animate: false });
  }
}

function frame(now) {
  const delta = Math.max(0, Math.min((now - lastFrame) / 1000, 1));
  lastFrame = now;
  // Background tabs pause intentionally, so returning never teleports the marker.
  if (running && !document.hidden) {
    const state = sim.advance(delta * Number($('speed').value));
    if (state.completed) { running = false; log('completed', { distance: state.distance }); }
  }
  if (now - lastPaint >= 100) { paint(); lastPaint = now; }
  requestAnimationFrame(frame);
}

async function init() {
  try {
    // The external deferred script may still be loading when the module starts.
    if (document.readyState !== 'complete') {
      await new Promise(resolve => window.addEventListener('load', resolve, { once: true }));
    }
    if (!window.L) throw new Error('지도 라이브러리를 불러오지 못했습니다. 인터넷 연결과 unpkg.com 접속을 확인한 뒤 새로고침하세요.');
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    let response;
    try { response = await fetch('/api/route', { signal: controller.signal }); }
    finally { clearTimeout(timeout); }
    if (!response.ok) throw new Error(`경로 API 응답 오류: HTTP ${response.status}`);
    route = await response.json();
    sim = new Simulation(route);
    map = L.map('map', { scrollWheelZoom: true });
    const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    });
    tiles.on('tileerror', () => {
      tileFailures++;
      if (tileFailures === 1) log('tile_error');
      showError('지도 배경 일부를 불러오지 못했습니다. 인터넷 연결을 확인하세요. 위치와 경로 재생은 계속됩니다.');
    });
    tiles.addTo(map);
    L.polyline(sim.points, { color: '#71859c', weight: 4, dashArray: '7 9', opacity: 0.7 }).addTo(map);
    trail = L.polyline([], { color: '#147d63', weight: 5 }).addTo(map);
    L.marker(sim.points[0], { icon: L.divIcon({ className: 'start-marker', iconSize: [13,13], iconAnchor: [6,6] }) }).addTo(map).bindTooltip('출발 / 도착');
    marker = L.marker(sim.points[0], { icon: L.divIcon({ className: 'gps-marker', html: '<span></span>', iconSize: [22,22], iconAnchor: [11,11] }) }).addTo(map).bindTooltip('가상 GPS 현재 위치');
    const fit = () => map.fitBounds(L.latLngBounds(sim.points), { padding: [35,35], animate: false });
    fit();
    $('fit').onclick = fit;
    $('toggle').onclick = () => {
      if (sim.snapshot().completed) sim.reset();
      running = !running; lastFrame = performance.now();
      log(running ? 'play' : 'pause'); paint();
    };
    $('reset').onclick = () => { sim.reset(); running = false; fit(); log('reset'); paint(); };
    $('speed').onchange = () => { log('rate_change', { rate: Number($('speed').value) }); };
    $('follow').onchange = () => { if ($('follow').checked) map.panTo(sim.snapshot().position); };
    map.on('dragstart', () => { $('follow').checked = false; });
    document.addEventListener('visibilitychange', () => { lastFrame = performance.now(); log('visibility', { hidden: document.hidden }); });
    $('total').textContent = `${Math.round(sim.total).toLocaleString('ko-KR')} m`;
    for (const id of ['toggle','reset','fit','speed']) $(id).disabled = false;
    $('loading').hidden = true;
    running = true; paint(); lastFrame = performance.now();
    log('ready', { totalMeters: sim.total, rate: Number($('speed').value) });
    requestAnimationFrame(frame);
  } catch (error) {
    log('init_error', { message: error.message });
    $('status').textContent = '연결 확인 필요';
    $('toggle').textContent = '준비 실패';
    $('loading').textContent = '지도를 준비하지 못했습니다.';
    showError(`${error.message} 문제가 계속되면 아래의 진단 로그를 다운로드하세요.`);
  }
}
init();
