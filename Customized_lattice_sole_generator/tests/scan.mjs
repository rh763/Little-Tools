import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {cleanScan,fitBlank,recommend} from '../scan/plantar.js';
import {loft} from '../scan/foot-profile.js';
const raw=readFileSync('resources/local_analysis/reference_geometry/sole_remeshed_main407_5mm.stl');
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
 globalThis.self??={postMessage(d){if(d.error)throw Error(d.error);if(d.metadata)assert(d.metadata.triangles>0);}};
 await import('../scan/local-worker.js');
 await self.onmessage({data:{triangles:p,rows:[],p:{resolution:1.2,cell_min:7,cell_max:15,mode:'uniform',uniform:.5,thickness_min:.75,thickness_max:2.5,vertical:.5,rim:2,family:'gyroid'}}});
}
console.log('Fitted solids and local lattice passed');
