import test from 'node:test';
import assert from 'node:assert/strict';
import {validPosition,groupPhotos,readSettings} from '../public/personal-store.mjs';
test('only finite in-range numeric coordinates become markers',()=>{
  assert.equal(validPosition(null,null),false);
  assert.equal(validPosition(NaN,20),false);
  assert.equal(validPosition(91,0),false);
  assert.equal(validPosition(0,0),true);
  const grouped=groupPhotos([{id:1,lat:37.5,lng:127},{id:2,lat:37.500001,lng:127},{id:3,lat:null,lng:null}]);
  assert.equal(grouped.length,1);assert.equal(grouped[0].length,2);
});
test('settings preserve explicit off and recover corrupt storage',()=>{
  assert.deepEqual(readSettings({getItem:()=>'{"showPhotos":false,"showBookmarks":true}'}),{showPhotos:false,showBookmarks:true});
  assert.deepEqual(readSettings({getItem:()=>'{broken'}),{showPhotos:true,showBookmarks:true});
});
