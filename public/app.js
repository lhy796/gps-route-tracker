import { Simulation, RecordingReplay } from './simulation.mjs';
const $ = id => document.getElementById(id);
const logs = [];
let sim, map, marker, trail, planned, start, tiles, route, running = false, lastFrame = 0, lastPaint = 0;
let requestId = 0, loadedId = null, loadingRoute = false, catalog = [];
function log(event, data = {}) { logs.push({time:new Date().toISOString(), event, ...data}); if(logs.length>250)logs.shift(); }
function fail(message) { $('error').textContent=message; $('error').hidden=false; log('error',{message}); }
window.addEventListener('error', e => log('browser_error',{message:e.message}));
window.addEventListener('unhandledrejection', e => fail(String(e.reason)));
const timeFormat = new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false});
const format = seconds => timeFormat.format(new Date(seconds*1000));
async function getJSON(url) {
  const controller=new AbortController(), timeout=setTimeout(()=>controller.abort(),15000);
  try { const response=await fetch(url,{signal:controller.signal}); if(!response.ok)throw new Error(`HTTP ${response.status}`); return await response.json(); }
  finally { clearTimeout(timeout); }
}
function fit() { map.fitBounds(L.latLngBounds(sim.points),{padding:[35,35],maxZoom:17,animate:false}); }
function paint() {
  if(!sim)return;
  const s=sim.snapshot();
  marker.setLatLng(s.position); trail.setLatLngs(s.trail);
  $('lat').textContent=s.position[0].toFixed(6); $('lng').textContent=s.position[1].toFixed(6);
  $('distance').textContent=Math.round(s.distance).toLocaleString('ko-KR');
  const t=Math.floor(s.elapsed);
  $('elapsed').textContent=`${String(Math.floor(t/3600)).padStart(2,'0')}:${String(Math.floor(t/60)%60).padStart(2,'0')}:${String(t%60).padStart(2,'0')}`;
  $('percent').textContent=`${Math.floor(s.progress*100)}%`; $('progress').value=s.progress*100;
  $('seek').value=Math.round(s.progress*1000);
  $('recorded-time').textContent=s.timestamp ? `${format(s.timestamp)} KST` : '가상 시간';
  $('status').textContent=s.completed?'재생 완료':running?'재생 중':'일시정지';
  $('toggle').textContent=s.completed?'다시 재생':running?'일시정지':'재생';
  if($('follow').checked && !map.getBounds().pad(-0.2).contains(s.position))map.panTo(s.position,{animate:false});
}
function frame(now) {
  const delta=Math.max(0,Math.min((now-lastFrame)/1000,1)); lastFrame=now;
  if(sim && running && !document.hidden) {
    sim.advance(delta*Number($('speed').value));
    if(sim.elapsed>=sim.duration){running=false;log('complete');}
  }
  if(now-lastPaint>=200){paint();lastPaint=now;}
  requestAnimationFrame(frame);
}
async function loadRoute(id, preserve = false) {
  const saved = preserve && sim ? {elapsed:sim.elapsed, running, speed:$('speed').value, follow:$('follow').checked} : null;
  const ticket=++requestId; running=false; loadingRoute=true;
  for(const name of ['toggle','reset','fit','seek'])$(name).disabled=true;
  $('status').textContent='기록 불러오는 중';
  try {
    const next=await getJSON(id===''?'/api/route':`/api/route?recording=${encodeURIComponent(id)}`);
    if(ticket!==requestId)return;
    const real=next.source==='recording';
    const nextSim=real?new RecordingReplay(next):new Simulation(next);
    route=next;sim=nextSim;
    for(const layer of [marker,trail,planned,start,tiles])if(layer)map.removeLayer(layer);
    // Background tiles enabled for recorded routes with user authorization.
    tiles=null; $('map').classList.remove('offline');
    {
      tiles=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(map);
      tiles.on('tileerror',()=>fail('지도 배경을 불러오지 못했습니다. 경로 재생은 계속됩니다.'));
    }
    planned=L.polyline(real?sim.segments:sim.points,{color:'#71859c',weight:3,dashArray:'6 8',opacity:.6}).addTo(map);
    trail=L.polyline([],{color:'#147d63',weight:4}).addTo(map);
    start=L.circleMarker(sim.points[0],{radius:5,color:'#176b57',fillOpacity:1}).addTo(map).bindTooltip('기록 시작');
    marker=L.marker(sim.points[0],{icon:L.divIcon({className:'gps-marker',html:'<span></span>',iconSize:[22,22],iconAnchor:[11,11]})}).addTo(map).bindTooltip(real?'기록된 GPS 위치':'가상 GPS 위치');
    if(!saved){$('follow').checked=false; fit();}
    $('mode').textContent=real?'실제 GPS 기록 재생':'가상 GPS 모드';
    $('route-name').textContent=route.name;
    $('map-note').textContent=real?'실제 GPS 기록 · OpenStreetMap':'예시 좌표로 만든 경로';
    $('description').textContent=real?'실제 기록을 시간순으로 재생합니다. 긴 수신 공백은 건너뜁니다.':'가상 경로를 재생합니다.';
    $('source').textContent=real?'GPS 파일':'가상 GPS';
    $('metric-label').textContent=real?'유효 좌표 수':'가상 보행 속도';
    $('metric').textContent=real?`${sim.points.length.toLocaleString()}개`:'5.0 km/h';
    $('recording-info').textContent=real?`${format(route.samples[0][0])} ~ ${format(route.samples.at(-1)[0])} (한국시간) · ${route.breaks.length}개 구간 · 10초 초과 공백/비정상 점프는 연결하지 않음 · 거리는 GPS 좌표 합산 추정값`:'가상 산책 데이터입니다.';
    $('total').textContent=`${Math.round(sim.total).toLocaleString()} m`;
    $('speed').value=real?'300':'20';
    $('seek').disabled=!real;
    for(const name of ['toggle','reset','fit','speed','recording'])$(name).disabled=false;
    $('loading').hidden=true;$('error').hidden=true;
    loadedId=id;
    if(saved){sim.elapsed=Math.min(saved.elapsed,sim.duration);running=saved.running;$('speed').value=saved.speed;$('follow').checked=saved.follow;}
    else running=true;
    lastFrame=performance.now();paint();log('route_loaded',{source:route.source});
  } catch(e) { if(ticket!==requestId)return; fail(`기록 로딩 실패: ${e.message}`);$('status').textContent='불러오기 실패';$('recording').disabled=false; }
  finally { if(ticket===requestId) loadingRoute=false; }
}
$('diagnostics').onclick=()=>{
  // Deliberately omit coordinates and filename from exported diagnostics.
  const report={version:'1.1.0',source:route?.source,points:sim?.points.length,elapsed:sim?.elapsed,logs};
  const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download='gps-diagnostics.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
function updateOptions(list) {
  const selected=$('recording').value;
  $('recording').replaceChildren(new Option('가상 산책',''));
  for(const item of list) $('recording').append(new Option(`${item.name} · ${item.points.toLocaleString()}개`,item.id));
  $('recording').value=list.some(item=>item.id===selected)?selected:'';
}
async function syncRecordings() {
  try {
    if(loadingRoute || document.hidden)return;
    const list=await getJSON('/api/recordings');
    if(loadingRoute)return;
    const fresh=list.filter(item=>!catalog.some(old=>old.id===item.id));
    const changed=JSON.stringify(list)!==JSON.stringify(catalog);
    if(changed){updateOptions(list);catalog=list;}
    const current=list.find(item=>item.id===loadedId);
    if(current && current.revision!==route?.revision)await loadRoute(loadedId,true);
    else if(loadedId && !current)await loadRoute('');
    $('sync-status').textContent=fresh.length?`새 기록 ${fresh.length}개 · 위 목록에서 선택하세요`:`자동 확인 중 · ${list.length}개 기록 · 5초 간격`;
  }catch(e){$('sync-status').textContent='서버 연결 확인 필요 · 5초 후 재시도';log('sync_error',{message:e.message});}
  finally{setTimeout(syncRecordings,5000);}
}
async function init(){
  try{
    if(document.readyState!=='complete')await new Promise(resolve=>window.addEventListener('load',resolve,{once:true}));
    if(!window.L)throw new Error('지도 라이브러리 로딩 실패: 인터넷 연결을 확인하세요.');
    map=L.map('map',{preferCanvas:true});
    map.on('dragstart',()=>{$('follow').checked=false;});
    $('fit').onclick=fit;
    $('toggle').onclick=()=>{if(sim.elapsed>=sim.duration)sim.reset();running=!running;lastFrame=performance.now();paint();};
    $('reset').onclick=()=>{sim.reset();running=false;fit();paint();};
    $('seek').oninput=()=>{sim.seek(Number($('seek').value)/1000);paint();};
    $('follow').onchange=()=>{if($('follow').checked)map.panTo(sim.snapshot().position,{animate:false});};
    $('recording').onchange=()=>loadRoute($('recording').value);
    document.addEventListener('visibilitychange',()=>{lastFrame=performance.now();});
    catalog=await getJSON('/api/recordings');
    updateOptions(catalog);
    $('recording').value=catalog.length?catalog[0].id:'';
    await loadRoute($('recording').value);
    setTimeout(syncRecordings, 5000);
    requestAnimationFrame(frame);
  }catch(e){fail(e.message);$('loading').textContent='준비 실패 · 진단 로그를 확인하세요.';}
}
init();
