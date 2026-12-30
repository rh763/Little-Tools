// node --experimental-default-type=module tests/photo.mjs
import assert from 'node:assert/strict';
import {profile,loft} from '../frontend/foot-profile.js';
const data=new Uint8ClampedArray(120*60*4);
const img={width:120,height:60,data};
assert.throws(()=>profile(img,60));
data.fill(255,4,8); // isolated noise
for(let y=10;y<50;y++) data.fill(200,(120*y+10)*4,(120*y+110)*4);
const {rows}=profile(img,60);
assert.equal(rows.length,100);
for(const side of [null,rows]){
 const mesh=loft(rows,side,250,16,128),edges=new Map();
 const axes=[0,1,2].map(i=>mesh.filter((_,j)=>j%3===i));
 assert.deepEqual(axes.map(a=>Math.max(...a)-Math.min(...a)),[100,250,side?100:16]);
 let volume=0;
 for(let i=0;i<mesh.length;i+=9){
  const [a,b,c,d,e,f,g,h,k]=mesh.subarray(i,i+9);
  volume+=(a*(e*k-f*h)-b*(d*k-f*g)+c*(d*h-e*g))/6;
  for(let j=0;j<3;j++){
   const key=[j,(j+1)%3].map(n=>mesh.slice(i+n*3,i+n*3+3).join(',')).join(':');
   assert(!edges.has(key));edges.set(key,true);
  }
 }
 for(const key of edges.keys())assert(edges.has(key.split(':').reverse().join(':')));
 assert(volume>0);
 if(!side)assert(Math.abs(volume-400000)<.01);
}
assert.throws(()=>loft(rows,null,0,16,128));
console.log('Photo profiles, scale, closure and winding passed');
