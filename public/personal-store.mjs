export const DEFAULT_SETTINGS = {showPhotos:true, showBookmarks:true};
export function validPosition(lat, lng) {
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat)<=90 && Math.abs(lng)<=180;
}
export function readSettings(storage = localStorage) {
  try {
    const value=JSON.parse(storage.getItem('walk.settings')) || {};
    return {showPhotos:typeof value.showPhotos==='boolean'?value.showPhotos:true,
      showBookmarks:typeof value.showBookmarks==='boolean'?value.showBookmarks:true};
  } catch { return {...DEFAULT_SETTINGS}; }
}
export function writeSettings(value) { localStorage.setItem('walk.settings',JSON.stringify(value)); }
export function readBookmarks() {
  try {
    const rows=JSON.parse(localStorage.getItem('walk.bookmarks'));
    return Array.isArray(rows)?rows.filter(x=>x && typeof x.id==='string' && typeof x.name==='string' && validPosition(x.lat,x.lng)):[];
  } catch { return []; }
}
export function writeBookmarks(rows) { localStorage.setItem('walk.bookmarks',JSON.stringify(rows)); }
export function groupPhotos(rows) {
  const groups=new Map();
  for(const p of rows) {
    if(!validPosition(p.lat,p.lng))continue;
    const key=`${p.lat.toFixed(4)},${p.lng.toFixed(4)}`;
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(p);
  }
  return [...groups.values()];
}
let database;
function db() {
  if(!database) database=new Promise((resolve,reject)=>{
    const request=indexedDB.open('walk-memories',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('photos',{keyPath:'id'});
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
    request.onblocked=()=>reject(new Error('다른 탭을 닫고 다시 시도하세요.'));
  });
  return database;
}
async function transaction(mode, action) {
  const database=await db();
  return new Promise((resolve,reject)=>{
    const tx=database.transaction('photos',mode);
    const request=action(tx.objectStore('photos'));
    tx.oncomplete=()=>resolve(request.result);
    tx.onerror=()=>reject(tx.error || request.error);
    tx.onabort=()=>reject(tx.error || new Error('사진 저장이 취소되었습니다.'));
  });
}
export const listPhotos=()=>transaction('readonly',store=>store.getAll());
export const savePhoto=photo=>transaction('readwrite',store=>store.put(photo));
export const deletePhoto=id=>transaction('readwrite',store=>store.delete(id));
