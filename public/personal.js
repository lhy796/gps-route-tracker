import {readSettings,writeSettings,readBookmarks,writeBookmarks,listPhotos,savePhoto,deletePhoto,validPosition,groupPhotos} from './personal-store.mjs';
const $=id=>document.getElementById(id);
const page=document.body.dataset.page;
let settings=readSettings(), bookmarks=readBookmarks(), photos=[], map, bookmarkLayer, photoLayer, currentMarker, accuracyCircle;
let watchId=null, locationPending=false, bookmarkMode=false, pendingPosition, openedPhoto=null, galleryRows=[], galleryTitle='';
const objectURLs=new Map();
function notify(text){$('notice').textContent=text;$('notice').hidden=false;}
function clearNotice(){$('notice').hidden=true;}
function objectURL(photo,full=false){const key=photo.id+(full?':full':':thumb');if(!objectURLs.has(key))objectURLs.set(key,URL.createObjectURL(full?photo.original:photo.thumbnail));return objectURLs.get(key);}
function button(text,handler){const b=document.createElement('button');b.type='button';b.textContent=text;b.onclick=handler;return b;}
function dateLabel(value){if(!value)return '촬영 시각 정보 없음';const date=new Date(value);return Number.isNaN(date.getTime())?'촬영 시각 정보 없음':date.toLocaleString('ko-KR');}
function setupSettings(){
  $('show-photos').checked=settings.showPhotos;$('show-bookmarks').checked=settings.showBookmarks;
  $('settings-status').textContent='이 브라우저에 저장됩니다.';
  for(const [id,key] of [['show-photos','showPhotos'],['show-bookmarks','showBookmarks']]){
    $(id).onchange=()=>{
      const next={...settings,[key]:$(id).checked};
      try{writeSettings(next);settings=next;$('settings-status').textContent='설정을 저장했습니다.';}
      catch{ $(id).checked=settings[key];notify('설정을 저장하지 못했습니다. 브라우저 저장 공간 설정을 확인하세요.'); }
    };
  }
}
function renderBookmarks(){
  bookmarkLayer.clearLayers();$('bookmark-list').replaceChildren();$('bookmark-count').textContent=`${bookmarks.length}개`;
  if(!bookmarks.length){const li=document.createElement('li');li.className='empty';li.textContent='지도에서 기억하고 싶은 장소를 눌러 저장하세요.';$('bookmark-list').append(li);}
  for(const place of bookmarks){
    if(settings.showBookmarks){
      const marker=L.marker([place.lat,place.lng],{icon:L.divIcon({className:'bookmark-pin',html:'<span aria-hidden="true">★</span>',iconSize:[30,36],iconAnchor:[15,34]}),title:place.name}).addTo(bookmarkLayer);
      const node=document.createElement('span');node.textContent=place.name;marker.bindTooltip(node);
      const content=document.createElement('div');content.className='place-popup';const title=document.createElement('strong');title.textContent=place.name;content.append(title,button('북마크 삭제',()=>removeBookmark(place.id)));marker.bindPopup(content);
    }
    const li=document.createElement('li');li.append(button(place.name,()=>{map.setView([place.lat,place.lng],17);}),button('삭제',()=>removeBookmark(place.id)));$('bookmark-list').append(li);
  }
}
function removeBookmark(id){try{const next=bookmarks.filter(x=>x.id!==id);writeBookmarks(next);bookmarks=next;renderBookmarks();}catch{notify('북마크 변경을 저장하지 못했습니다.');}}
function renderPhotos(){
  photoLayer.clearLayers();
  if(settings.showPhotos){
    for(const group of groupPhotos(photos)){
      const icon=L.divIcon({className:'memory-pin',html:`<span aria-hidden="true">▧</span><b>${group.length}</b>`,iconSize:[40,36],iconAnchor:[20,18]});
      L.marker([group[0].lat,group[0].lng],{icon,title:`이 장소의 사진 ${group.length}장`}).addTo(photoLayer).on('click',()=>showGallery(group,'이 장소의 추억'));
    }
  }
  const located=photos.filter(p=>validPosition(p.lat,p.lng)).length;
  if($('library-info'))$('library-info').textContent=photos.length?`사진 ${photos.length}장 · 촬영 위치 있음 ${located}장 · 위치 없음 ${photos.length-located}장`:'아직 선택한 사진이 없습니다. 사진 선택으로 추억을 추가하세요.';
  $('show-area').disabled=!settings.showPhotos;
  $('fit-photos').disabled=!settings.showPhotos || located===0;
  if(!settings.showPhotos && galleryTitle!=='모든 사진')$('photo-tray').hidden=true;
}
function showGallery(rows,title){
  galleryRows=rows;galleryTitle=title;
  $('gallery-title').textContent=title;$('gallery-info').textContent=rows.length?`${rows.length}장 · 사진을 누르면 크게 볼 수 있습니다.`:'이 지역에 촬영 위치가 있는 사진이 없습니다.';
  $('photo-list').replaceChildren();
  for(const photo of rows){
    const card=button('',()=>openPhoto(photo));card.className='photo-card';card.setAttribute('aria-label',`${photo.name} 사진 보기`);
    const img=document.createElement('img');img.src=objectURL(photo);img.alt=photo.name;img.loading='lazy';
    const label=document.createElement('span');label.textContent=photo.name;
    const date=document.createElement('small');date.textContent=validPosition(photo.lat,photo.lng)?dateLabel(photo.takenAt):'촬영 위치 없음';
    card.append(img,label,date);$('photo-list').append(card);
  }
  $('photo-tray').hidden=false;
}
function openPhoto(photo){
  openedPhoto=photo;$('photo-full').src=objectURL(photo,true);$('photo-full').alt=photo.name;
  $('photo-title').textContent=photo.name;$('photo-detail').textContent=dateLabel(photo.takenAt)+(validPosition(photo.lat,photo.lng)?' · 촬영 위치 있음':' · 촬영 위치 정보가 없어 지도에 표시되지 않습니다.');
  $('photo-dialog').showModal();
}
async function removePhoto(){
  if(!openedPhoto)return;
  const id=openedPhoto.id;
  try{
    await deletePhoto(id);photos=photos.filter(p=>p.id!==id);$('photo-dialog').close();$('photo-full').removeAttribute('src');openedPhoto=null;
    for(const key of [id+':full',id+':thumb']){if(objectURLs.has(key)){URL.revokeObjectURL(objectURLs.get(key));objectURLs.delete(key);}}
    renderPhotos();showGallery(galleryRows.filter(p=>p.id!==id),galleryTitle);
  }catch{notify('사진을 제거하지 못했습니다. 다시 시도하세요.');}
}
async function thumbnail(file){
  const url=URL.createObjectURL(file);
  try{
    const img=new Image();img.src=url;await img.decode();
    if(!img.naturalWidth || !img.naturalHeight)throw new Error('빈 이미지');
    const scale=Math.min(1,480/Math.max(img.naturalWidth,img.naturalHeight));
    const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
    canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
    return await new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('미리보기 생성 실패')),'image/jpeg',.8));
  }finally{URL.revokeObjectURL(url);}
}
async function importPhotos(files){
  if(!files.length)return;
  if(!crypto.subtle){notify('사진을 저장하려면 HTTPS 또는 localhost로 접속하세요. Mac에서는 SSH 터널의 127.0.0.1 주소를 사용하세요.');return;}
  $('choose-photos').disabled=true;clearNotice();
  let added=0, duplicates=0, missing=0;const failed=[];let firstPosition;
  try{
    const exifr=await import('./vendor/exifr.mjs');
    for(let i=0;i<files.length;i++){
      const file=files[i];$('import-status').textContent=`사진 확인 중 ${i+1}/${files.length} · ${file.name}`;
      try{
        if(file.size>25*1024*1024)throw new Error('25MB 초과');
        if(!/\.(jpe?g|png|webp|heic|heif)$/i.test(file.name))throw new Error('지원하지 않는 형식');
        const digest=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
        const id=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');
        if(photos.some(p=>p.id===id)){duplicates++;continue;}
        const thumb=await thumbnail(file);
        let metadata={};
        try{metadata=await exifr.parse(file) || {};}catch{/* Unsupported metadata: keep photo, no guessed location. */}
        const hasGPS=validPosition(metadata.latitude,metadata.longitude);
        const taken=metadata.DateTimeOriginal;
        const photo={id,name:file.name,original:file,thumbnail:thumb,
          lat:hasGPS?metadata.latitude:null,lng:hasGPS?metadata.longitude:null,
          takenAt:taken instanceof Date && Number.isFinite(taken.getTime())?taken.toISOString():null};
        await savePhoto(photo);photos.push(photo);added++;
        if(hasGPS && !firstPosition)firstPosition=[photo.lat,photo.lng];
        if(!hasGPS)missing++;
      }catch(e){failed.push(`${file.name}: ${e.name==='QuotaExceededError'?'브라우저 저장 공간 부족':e.message}`);}
    }
    renderPhotos();
    $('import-status').textContent=`추가 ${added}장 · 중복 ${duplicates}장 · 촬영 위치 없음 ${missing}장 · 실패 ${failed.length}장`;
    if(failed.length)notify(failed.slice(0,5).join(' / ')+(failed.length>5?' / 나머지 파일도 형식·용량을 확인하세요.':''));
    if(firstPosition && settings.showPhotos)map.setView(firstPosition,15);
    if(page==='memories')showGallery(photos,'모든 사진');
  }catch(e){notify(`사진 기능을 준비하지 못했습니다: ${e.message}`);}
  finally{$('choose-photos').disabled=false;$('photo-input').value='';}
}
function requestLocation(){
  if(!navigator.geolocation || !window.isSecureContext){notify('위치 사용에는 HTTPS 또는 localhost 접속이 필요합니다. Mac에서는 SSH 터널의 127.0.0.1 주소를 사용하세요.');return;}
  if(locationPending)return;
  if(watchId!==null){navigator.geolocation.clearWatch(watchId);watchId=null;}
  locationPending=true;$('locate').disabled=true;$('location-state').textContent='위치 권한과 신호를 확인하고 있습니다…';clearNotice();
  let first=true;
  watchId=navigator.geolocation.watchPosition(position=>{
    locationPending=false;$('locate').disabled=false;
    const {latitude:lat,longitude:lng,accuracy}=position.coords;
    if(!validPosition(lat,lng)){notify('유효한 위치를 받지 못했습니다.');return;}
    if(!currentMarker){currentMarker=L.circleMarker([lat,lng],{radius:8,color:'#fff',weight:3,fillColor:'#247dd0',fillOpacity:1}).addTo(map).bindTooltip('내 현재 위치');accuracyCircle=L.circle([lat,lng],{radius:accuracy,color:'#247dd0',weight:1,fillOpacity:.07}).addTo(map);}
    else{currentMarker.setLatLng([lat,lng]);accuracyCircle.setLatLng([lat,lng]).setRadius(accuracy);}
    const time=new Date(position.timestamp).toLocaleTimeString('ko-KR');
    $('location-state').textContent=`기기 위치 · 오차 약 ${Math.round(accuracy)}m · ${time}`;
    $('map-hint').textContent='파란 점은 현재 기기의 위치입니다. 지도를 누르면 북마크를 추가할 수 있습니다.';
    if(first){map.setView([lat,lng],16);first=false;}
  },error=>{
    locationPending=false;$('locate').disabled=false;
    if(watchId!==null){navigator.geolocation.clearWatch(watchId);watchId=null;}
    if(currentMarker){map.removeLayer(currentMarker);map.removeLayer(accuracyCircle);currentMarker=null;accuracyCircle=null;}
    $('location-state').textContent='현재 위치를 확인하지 못했습니다.';
    notify(error.code===1?'위치 사용이 거절되었습니다. 브라우저 사이트 설정에서 허용한 뒤 다시 눌러주세요.':error.code===3?'위치 확인 시간이 초과되었습니다. 내 위치 버튼으로 다시 시도하세요.':'기기의 위치 신호를 받을 수 없습니다. 연결 상태를 확인하고 다시 시도하세요.');
  },{enableHighAccuracy:true,timeout:15000,maximumAge:10000});
}
async function init(){
  if(page==='settings'){setupSettings();return;}
  if(document.readyState!=='complete')await new Promise(resolve=>window.addEventListener('load',resolve,{once:true}));
  if(!window.L)throw new Error('지도를 불러오지 못했습니다. 인터넷 연결을 확인한 뒤 새로고침하세요.');
  let center=[37.5665,126.978],zoom=12;
  try{const last=JSON.parse(localStorage.getItem('walk.map'));if(last && validPosition(last.lat,last.lng) && Number.isFinite(last.zoom)){center=[last.lat,last.lng];zoom=Math.min(19,Math.max(3,last.zoom));}}catch{}
  map=L.map('place-map').setView(center,zoom);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).on('tileerror',()=>notify('지도 배경 일부를 불러오지 못했습니다. 인터넷 연결을 확인하세요.')).addTo(map);
  bookmarkLayer=L.layerGroup().addTo(map);photoLayer=L.layerGroup().addTo(map);
  map.on('moveend',()=>{const c=map.getCenter();try{localStorage.setItem('walk.map',JSON.stringify({lat:c.lat,lng:c.lng,zoom:map.getZoom()}));}catch{}});
  map.on('click',event=>{
    pendingPosition=event.latlng;$('bookmark-coords').textContent=`${pendingPosition.lat.toFixed(6)}, ${pendingPosition.lng.toFixed(6)}`;
    $('bookmark-name').value='';$('bookmark-dialog').showModal();$('bookmark-name').focus();bookmarkMode=false;map.getContainer().classList.remove('pick-place');
  });
  $('add-bookmark').onclick=()=>{bookmarkMode=!bookmarkMode;map.getContainer().classList.toggle('pick-place',bookmarkMode);$('map-hint').textContent=bookmarkMode?'저장할 장소를 지도에서 눌러주세요.':'지도를 누르면 북마크를 추가할 수 있습니다.';};
  $('bookmark-cancel').onclick=()=>$('bookmark-dialog').close();
  $('bookmark-form').onsubmit=event=>{
    event.preventDefault();const name=$('bookmark-name').value.trim();if(!name || !pendingPosition)return;
    const next=[...bookmarks,{id:Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join(''),name,lat:pendingPosition.lat,lng:pendingPosition.lng}];
    try{writeBookmarks(next);bookmarks=next;$('bookmark-dialog').close();renderBookmarks();if(!settings.showBookmarks)notify('북마크를 저장했습니다. 설정에서 북마크 표시를 켜면 지도에 나타납니다.');}
    catch{notify('북마크를 저장하지 못했습니다. 브라우저 저장 공간을 확인하세요.');}
  };
  $('locate').onclick=requestLocation;
  $('choose-photos').onclick=()=>$('photo-input').click();
  $('photo-input').onchange=()=>importPhotos(Array.from($('photo-input').files));
  $('show-area').onclick=()=>showGallery(photos.filter(p=>validPosition(p.lat,p.lng)&&map.getBounds().contains([p.lat,p.lng])),'지금 지도에 보이는 추억');
  $('fit-photos').onclick=()=>{const located=photos.filter(p=>validPosition(p.lat,p.lng));if(located.length)map.fitBounds(located.map(p=>[p.lat,p.lng]),{padding:[40,40],maxZoom:16});};
  $('close-tray').onclick=()=>{$('photo-tray').hidden=true;};
  $('photo-close').onclick=()=>$('photo-dialog').close();$('photo-delete').onclick=removePhoto;
  if($('all-photos'))$('all-photos').onclick=()=>showGallery(photos,'모든 사진');
  renderBookmarks();
  try{photos=await listPhotos();}catch{notify('사진 저장소를 열 수 없습니다. 브라우저 저장 공간 설정을 확인하세요.');}
  renderPhotos();
  // Ask for geolocation only after the user presses the location button.
  if(page==='memories'){$('location-state').textContent='촬영 위치가 있는 사진을 지도에서 찾아보세요.';if(photos.some(p=>validPosition(p.lat,p.lng))&&settings.showPhotos)$('fit-photos').click();}
}
window.addEventListener('storage',()=>{settings=readSettings();bookmarks=readBookmarks();if(map){renderBookmarks();renderPhotos();}else setupSettings();});
window.addEventListener('pagehide',()=>{if(watchId!==null)navigator.geolocation.clearWatch(watchId);for(const url of objectURLs.values())URL.revokeObjectURL(url);objectURLs.clear();});
init().catch(e=>notify(e.message));
