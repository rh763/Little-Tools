import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {registerStock,sizing,blankShift,matchPressure,seat,align} from '../scan/registration.js';
import {cleanScan,fitBlank,recommend} from '../scan/plantar.js';
import {loft,outline} from '../scan/foot-profile.js';
const name='sole_remeshed_main407_5mm.stl';
const current='resources/sole solid model/'+name;
const raw=readFileSync(existsSync(current)?current:'resources/local_analysis/reference_geometry/'+name);
const t=new Float32Array(raw.readUInt32LE(80)*9);
for(let i=0;i<t.length;i++)t[i]=raw.readFloatLE(96+Math.floor(i/9)*50+i%9*4);
const foot=loft(Array(240).fill([0,90]),null,240,14,128);
for(let i=0;i<foot.length;i+=3)foot[i+2]+=10*Math.exp(-(((foot[i+1]-100)/30)**2));
assert.equal(recommend(241),'S');assert.equal(recommend(306),null);
for(const left of [false,true]){
 const scan=cleanScan([foot,foot.slice(0,9)],'auto',left);
 assert.equal(scan.removed,1);
 const {positions:p}=fitBlank(scan,t,{left});
 const edges=new Set();let max=0;
 for(let i=0;i<p.length;i+=9)for(let j=0;j<3;j++){
  const key=[j,(j+1)%3].map(k=>p.slice(i+k*3,i+k*3+3).join(',')).join(':');
  assert(!edges.has(key));edges.add(key);max=Math.max(max,p[i+3*j+2]);
 }
 assert(max>7);for(const e of edges)assert(edges.has(e.split(':').reverse().join(':')));
 let result;
 globalThis.self??={};
 self.postMessage=d=>{if(d.error)throw Error(d.error);if(d.indices)result=d;};
 await import('../scan/local-worker.js');
 const fit=sizing(scan,'auto');
 assert.equal(fit.selected,'S');
 const triangles=registerStock(p.slice(),fit,left,10);
 const settings={cy:fit.cy,dx:0,dy:0,dz:-2,pitch:1,yaw:2,sigma:7,limit:16};
 await self.onmessage({data:{triangles,rows:[],p:{scan,settings,resolution:1,mode:'uniform',uniform:0,cell_min:10,cell_max:10}}});
 assert(result?.indices.length>0);
 assert(result.positions.every(Number.isFinite));
 assert(result.indices.every(i=>i*3<result.positions.length));
 result=null;
 await self.onmessage({data:{triangles:p,rows:[],p:{resolution:1.2,cell_min:7,cell_max:15,mode:'uniform',uniform:.5,thickness_min:.75,thickness_max:2.5,vertical:.5,rim:2,family:'gyroid'}}});
 assert(result?.metadata.triangles>0);
}
// Requested wall in mm must match the wall actually built (volume / minimal-surface area).
// 20 x 200 x 20 mm = 80000 mm3.
const box=loft(Array(200).fill([0,80]),null,100,20,64);
let out;self.postMessage=d=>{if(d.error)throw Error(d.error);if(d.indices)out=d;};
for(const [family,area] of [['gyroid',3.0915],['diamond',3.8378],['primitive',2.3451]]){
 await self.onmessage({data:{triangles:box.slice(),rows:[],p:{resolution:.5,cell_min:10,cell_max:10,mode:'uniform',uniform:0,thickness_min:1,thickness_max:1,vertical:0,rim:0,family}}});
 const wall=out.metadata.volume_mm3/80000*10/area;
 assert(Math.abs(wall-1)<.15,`${family} wall ${wall}`);assert(out.metadata.watertight);
 // Walls sharing a grid cell must stay separate instead of welding together.
 const count=new Map(),ix=out.indices;
 for(let i=0;i<ix.length;i++){const a=ix[i],b=ix[i%3===2?i-2:i+1],key=Math.min(a,b)*1e7+Math.max(a,b);count.set(key,(count.get(key)||0)+1);}
 const shared=[...count.values()].filter(n=>n>2).length;
 assert(shared<count.size*.002,`${family} shared edges ${shared} of ${count.size}`);
}
// A solid fill must reproduce the input volume, not shrink it.
await self.onmessage({data:{triangles:box.slice(),rows:[],p:{resolution:1.2,cell_min:10,cell_max:10,mode:'uniform',uniform:0,thickness_min:200,thickness_max:200,vertical:0,rim:0,family:'gyroid'}}});
assert(Math.abs(out.metadata.volume_mm3/80000-1)<.01);
// Foot and sole must be the same side: the toe tip leans medially (-X right, +X left).
function tip(p){
 let lo=Infinity,hi=-Infinity,y0=Infinity,y1=-Infinity,sum=0,n=0;
 for(let i=0;i<p.length;i+=3){lo=Math.min(lo,p[i]);hi=Math.max(hi,p[i]);y0=Math.min(y0,p[i+1]);y1=Math.max(y1,p[i+1]);}
 for(let i=0;i<p.length;i+=3)if(p[i+1]>y1-.03*(y1-y0)){sum+=p[i];n++;}
 return (sum/n-(lo+hi)/2)/(hi-lo);
}
function load(path){
 const raw=readFileSync(path),p=new Float32Array(raw.readUInt32LE(80)*9);
 for(let i=0;i<p.length;i++)p[i]=raw.readFloatLE(96+Math.floor(i/9)*50+i%9*4);
 return p;
}
const right=cleanScan([load('resources/feet scan/202606111324r_fixed.stl')],'+X',false,.6);
assert(tip(right.mesh)<-.05);
for(const file of ['260805_Sole','270101_Sole']){
 const blank=load(`resources/sole solid model/${file}.stl`),fit=sizing(right,'auto');
 assert(tip(registerStock(blank.slice(),fit,false,16))<-.05,file+' right');
 assert(tip(registerStock(blank.slice(),fit,true,16))>.05,file+' left');
}
// Full flow: seat the foot, cut body and shell, match pressure, keep the shell solid in the lattice.
const S='resources/sole solid model/',sole=load(S+'260805_Sole.stl'),fit=sizing(right,'auto');
const stock=outline([sole]);let a=Infinity,b=-Infinity;for(let i=0;i<sole.length;i+=3){a=Math.min(a,sole[i]);b=Math.max(b,sole[i]);}stock.center=(a+b)/2;
const pitch=-3,pose=align(right,stock,fit,false),depth=seat(right,sole,fit,false,{...pose,pitch});
assert(depth>=8&&depth<=16,'depth '+depth);
const blank=registerStock(load(S+'270101_Sole.stl'),fit,false,depth,blankShift),body=registerStock(sole.slice(),fit,false,depth),shell=registerStock(load(S+'260805_Sole Shell.stl'),fit,false,depth);
const cutting={scan:right,settings:{cy:fit.cy,dx:pose.footX,dy:pose.footY,dz:0,yaw:pose.yaw,pitch,sigma:7,limit:16},resolution:.8,mode:'uniform',uniform:0,cell_min:10,cell_max:10};
const flat=r=>Float32Array.from({length:r.indices.length*3},(_,i)=>r.positions[3*r.indices[Math.floor(i/3)]+i%3]);
await self.onmessage({data:{triangles:blank,extra:body,rows:[],p:cutting}});
console.log('seat',pose,pitch,depth,'thinnest',out.thinnest,'pierced',out.pierced);
assert(out.thinnest>5&&out.pierced<5);const cutBody=flat(out);
await self.onmessage({data:{triangles:shell,extra:blank,rows:[],p:{...cutting,part:'shell'}}});const cutShell=flat(out);
const rows=readFileSync('resources/local_analysis/reference_geometry/embedded_pressure_map_x_y_z_kPa_mm.csv','utf8').trim().split(/\r?\n/).map(l=>l.split(',').map(Number)).filter(r=>r.every(Number.isFinite));
const found=matchPressure(right,rows),flipped=matchPressure(right,rows.map(([x,y,z,k])=>[-x,y,z,k]));
assert(!found.mirror&&flipped.mirror);assert(Math.abs(found.scale-1)<.15);
const volume=[];
for(const solid_ears of [false,true]){
 await self.onmessage({data:{triangles:cutBody.slice(),shell:cutShell,rows:[],p:{resolution:1,cell_min:7,cell_max:15,mode:'uniform',uniform:.5,thickness_min:1,thickness_max:2.5,vertical:.5,rim:2,family:'gyroid',solid_ears}}});
 assert(out.metadata.watertight);assert.equal(out.metadata.components,1);volume.push(out.metadata.volume_mm3);
}
assert(volume[1]>volume[0]);
// Probe the exported mesh: the shell ring and both ears must be filled, the rest must not.
function spans(t,step){
 const hits=new Map();
 for(let i=0;i<t.length;i+=9){
  const [ax,ay,az,bx,by,bz,cx,cy,cz]=t.subarray(i,i+9),det=(bx-ax)*(cy-ay)-(cx-ax)*(by-ay);if(!det)continue;
  for(let X=Math.ceil(Math.min(ax,bx,cx)/step-.137);(X+.137)*step<=Math.max(ax,bx,cx);X++)for(let Y=Math.ceil(Math.min(ay,by,cy)/step-.291);(Y+.291)*step<=Math.max(ay,by,cy);Y++){
   const x=(X+.137)*step,y=(Y+.291)*step,u=((x-ax)*(cy-ay)-(y-ay)*(cx-ax))/det,v=((y-ay)*(bx-ax)-(x-ax)*(by-ay))/det;
   if(u<0||v<0||u+v>1)continue;
   const key=X+','+Y;if(!hits.has(key))hits.set(key,[]);hits.get(key).push(az+u*(bz-az)+v*(cz-az));
  }
 }
 for(const q of hits.values())q.sort((a,b)=>a-b);return hits;
}
const has=(q,z)=>!!q&&q.filter(v=>v<z).length%2===1;
const made=spans(flat(out),2.5),ring=spans(cutShell,2.5),whole=spans(cutBody,2.5);
const tally={ring:[0,0],ears:[0,0],core:[0,0]};
for(const [key,q] of whole)for(let z=q[0]+1.5;z<q[q.length-1]-1.5;z+=1.5){
 if(!has(q,z-1.5)||!has(q,z+1.5))continue;
 const w=ring.get(key),kind=has(w,z-1.5)&&has(w,z+1.5)?'ring':w?.length>2&&z>w[0]+1.5&&z<w[w.length-1]-1.5?'ears':w?null:'core';
 if(kind){tally[kind][1]++;if(has(made.get(key),z))tally[kind][0]++;}
}
const filled=k=>tally[k][0]/tally[k][1];
console.log('filled',Object.fromEntries(Object.keys(tally).map(k=>[k,filled(k).toFixed(3)+' of '+tally[k][1]])));
assert(filled('ring')>.98);assert(filled('ears')>.98);assert(filled('core')<.7);
console.log('Fitted solids and local lattice passed');
