// One job per worker. Rasterize vertical crossings, then stream the implicit
// field through two layers of surface nets. No full 3D float grid is kept.
const clamp=x=>Math.min(1,Math.max(0,x));
function columns(t,n,m,x0,y0,h){
 const hits=new Array(n*m);
 let count=0;
 for(let i=0;i<t.length;i+=9){
  const ax=(t[i]-x0)/h,ay=(t[i+1]-y0)/h,bx=(t[i+3]-x0)/h,by=(t[i+4]-y0)/h,cx=(t[i+6]-x0)/h,cy=(t[i+7]-y0)/h;
  const det=(bx-ax)*(cy-ay)-(cx-ax)*(by-ay);
  if(!det)continue;
  for(let y=Math.ceil(Math.min(ay,by,cy));y<=Math.max(ay,by,cy);y++){
   for(let x=Math.ceil(Math.min(ax,bx,cx));x<=Math.max(ax,bx,cx);x++){
    const u=((x-ax)*(cy-ay)-(y-ay)*(cx-ax))/det,v=((y-ay)*(bx-ax)-(x-ax)*(by-ay))/det;
    if(u<0||v<0||u+v>1)continue;
    if(++count>2000000)throw Error('Too many intersections. Increase grid spacing.');
    (hits[x+y*n]??=[]).push(t[i+2]+u*(t[i+5]-t[i+2])+v*(t[i+8]-t[i+2]));
   }
  }
 }
 for(const a of hits)if(a){
  a.sort((a,b)=>a-b);
  for(let i=a.length-1;i>0;i--)if(a[i]-a[i-1]<1e-6)a.splice(i,1);
  if(a.length%2)throw Error('Unpaired surface crossing. Check that the sole is closed.');
 }
 return hits;
}
function pressure(rows,p,n,m,x0,y0,h){
 const q=new Float32Array(n*m),weights=new Float32Array(n*m);
 if(p.mode==='uniform')return q.fill(p.uniform);
 const a=p.rotation*Math.PI/180,c=Math.cos(a)*p.scale,s=Math.sin(a)*p.scale;
 for(const [raw,y,,k] of rows){
  const x=p.mirror?-raw:raw,i=Math.round((x*c-y*s+p.offset_x-x0)/h),j=Math.round((x*s+y*c+p.offset_y-y0)/h);
  if(i>=0&&j>=0&&i<n&&j<m){q[i+j*n]+=k/p.pressure_max;weights[i+j*n]++;}
 }
 if(!rows.length){
  for(let i=0;i<q.length;i++){
   const u=i%n/(n-1)-.5,v=Math.floor(i/n)/(m-1);
   q[i]=.75*Math.exp(-((u/.22)**2+((v-.18)/.12)**2))+Math.exp(-(((u-.12)/.28)**2+((v-.75)/.13)**2));
   weights[i]=1;
  }
 }else if(!weights.some(Boolean))throw Error('Pressure points outside grid. Check registration.');
 // Normalized separable Gaussian for scattered sensor readings.
 const sigma=p.smoothing/h,r=Math.ceil(3*sigma),tmp=new Float32Array(q.length);
 if(r){
  const w=Float32Array.from({length:r+1},(_,i)=>Math.exp(-.5*(i/sigma)**2));
  for(const data of [q,weights])for(const stride of [1,n]){
   for(let i=0;i<data.length;i++){
    const pos=stride===1?i%n:Math.floor(i/n),len=stride===1?n:m;
    let sum=0;
    for(let j=-Math.min(r,pos);j<=Math.min(r,len-1-pos);j++)sum+=w[Math.abs(j)]*data[i+j*stride];
    tmp[i]=sum;
   }
   data.set(tmp);
  }
 }
 for(let i=0;i<q.length;i++){
  let v=clamp((100*(weights[i]?q[i]/weights[i]:0)-p.cutoff)/(100-p.cutoff));
  if(p.offload)v-=p.ulcer_strength*clamp(1-Math.hypot(x0+i%n*h-p.ulcer_x,y0+Math.floor(i/n)*h-p.ulcer_y)/p.ulcer_radius);
  q[i]=clamp(v);
 }
 return q;
}
function generate(t,rows,p,cut){
 const lo=[Infinity,Infinity,Infinity],hi=lo.map(x=>-x),h=p.resolution;
 if(!t.length||t.length%9||t.length>4500000)throw Error('Expected 1-500000 triangles.');
 for(let i=0;i<t.length;i++){const j=i%3;lo[j]=Math.min(lo[j],t[i]);hi[j]=Math.max(hi[j],t[i]);}
 const size=hi.map((x,i)=>x-lo[i]);
 if(!size.every(x=>x>=2&&x<=500))throw Error('Check sole dimensions (2-500 mm).');
 if(p.cell_min>p.cell_max||p.thickness_min>p.thickness_max)throw Error('Minimum exceeds maximum.');
 const [n,m,l]=size.map(x=>Math.ceil(x/h)+5),N=n*m;
 if(N*l>8000000||N>300000)throw Error('Grid too large. Increase resolution in mm.');
 // Tiny independent offsets avoid rays exactly on triangle edges.
 const [x0,y0,z0]=lo.map((x,i)=>x-(2-[.000137,.000291,.000173][i])*h);
 const hits=columns(t,n,m,x0,y0,h),q=pressure(rows,p,n,m,x0,y0,h);
 if(cut){
  let changed=false;
  for(let i=0;i<N;i++)if(hits[i]){
   const cap=cut(x0+i%n*h,y0+Math.floor(i/n)*h),a=hits[i];
   if(cap<a[a.length-1])changed=true;
   while(a.length&&a[a.length-2]>=cap)a.length-=2;
   if(a.length)a[a.length-1]=Math.min(cap,a[a.length-1]);
  }
  if(!changed)throw Error('No intersection. Lower the contact level.');
 }
 const row=new Float64Array(m),col=new Float64Array(n),tau=2*Math.PI;
 const cell=new Float32Array(N),sx=cell.slice(),cx=cell.slice(),sy=cell.slice(),cy=cell.slice();
 for(let i=0;i<N;i++){
  cell[i]=p.cell_max+(p.cell_min-p.cell_max)*q[i];
  const step=tau*h/cell[i],a=(row[Math.floor(i/n)]+=step)-step/2,b=(col[i%n]+=step)-step/2;
  sx[i]=Math.sin(a);cx[i]=Math.cos(a);sy[i]=Math.sin(b);cy[i]=Math.cos(b);
 }
 let prev=cell.slice().fill(-h),cur=cell.slice(),last=new Int32Array(N),ids=last.slice();
 const d=cell.slice(),v=new Float32Array(8),edges=[];
 for(let i=0;i<8;i++)for(const bit of [1,2,4])if(!(i&bit))edges.push([i,i|bit]);
 let positions=new Float32Array(49152),indices=new Uint32Array(98304),nv=0,ni=0;
 function grow(a){const b=new a.constructor(a.length*2);b.set(a);return b;}
 function quad(a,b,c,e,positive){
  if(ni+6>indices.length)indices=grow(indices);
  if(!positive){const tmp=b;b=e;e=tmp;}
  indices[ni++]=a;indices[ni++]=b;indices[ni++]=c;indices[ni++]=a;indices[ni++]=c;indices[ni++]=e;
 }
 for(let k=1;k<l;k++){
  if(k%5===0)self.postMessage({progress:Math.floor(100*k/l)});
  const z=z0+k*h;
  cur.fill(-h);d.fill(0);
  for(let i=0;i<N;i++){
   const a=hits[i];if(!a)continue;
   for(let j=0;j<a.length;j+=2)if(z>=a[j]&&z<=a[j+1]){
    d[i]=Infinity;cur[i]=Math.min(z-a[j],a[j+1]-z);break;
   }
  }
  // Two-pass chamfer distance for the horizontal rim.
  if(!cut)for(let i=n;i<N-n;i++)if(d[i])d[i]=Math.min(d[i-1]+1,d[i-n]+1,d[i-n-1]+Math.SQRT2,d[i-n+1]+Math.SQRT2);
  if(!cut)for(let i=N-n-1;i>=n;i--)if(d[i]){
   d[i]=Math.min(d[i],d[i+1]+1,d[i+n]+1,d[i+n-1]+Math.SQRT2,d[i+n+1]+Math.SQRT2);
   const angle=tau*(z-lo[2])/cell[i],s=Math.sin(angle),c=Math.cos(angle);
   const f=p.family==='gyroid'?sx[i]*cy[i]+sy[i]*c+s*cx[i]:p.family==='primitive'?cx[i]+cy[i]+c:
    sx[i]*sy[i]*s+sx[i]*cy[i]*c+cx[i]*sy[i]*c+cx[i]*cy[i]*s;
   const wall=p.thickness_min+(p.thickness_max-p.thickness_min)*q[i]+p.vertical*clamp((hi[2]-z)/size[2]);
   const sheet=wall/2-Math.abs(f)*cell[i]/tau;
   cur[i]=Math.min(cur[i],(d[i]-.5)*h,Math.max(sheet,p.rim-d[i]*h))-1e-5*h;
  }
  for(let y=0;y<m-1;y++)for(let x=0;x<n-1;x++){
   const i=x+n*y;
   v[0]=prev[i];v[1]=prev[i+1];v[2]=prev[i+n];v[3]=prev[i+n+1];
   v[4]=cur[i];v[5]=cur[i+1];v[6]=cur[i+n];v[7]=cur[i+n+1];
   let mask=0;
   for(let j=0;j<8;j++)if(v[j]>0)mask|=1<<j;
   if(!mask||mask===255)continue;
   let u=0,b=0,w=0,num=0;
   for(const [a,e] of edges)if((v[a]>0)!==(v[e]>0)){
    const f=v[a]/(v[a]-v[e]);num++;
    u+=(a&1)+f*((a^e)&1);b+=((a>>1)&1)+f*(((a^e)>>1)&1);w+=(a>>2)+f*((a^e)>>2);
   }
   if(nv>=750000)throw Error('Mesh too dense. Increase resolution in mm or use server mode.');
   if(nv*3===positions.length)positions=grow(positions);
   positions[nv*3]=x0+h*(x+u/num);positions[nv*3+1]=y0+h*(y+b/num);positions[nv*3+2]=z0+h*(k-1+w/num);
   ids[i]=nv;
   const sign=v[0]>0;
   if(sign!==(v[1]>0))quad(nv,ids[i-n],last[i-n],last[i],sign);
   if(sign!==(v[2]>0))quad(nv,last[i],last[i-1],ids[i-1],sign);
   if(sign!==(v[4]>0))quad(nv,ids[i-1],ids[i-n-1],ids[i-n],sign);
   nv++;
  }
  [last,ids]=[ids,last];[prev,cur]=[cur,prev];
 }
 if(!ni)throw Error('Empty surface. Check grid spacing and sole.');
 return {positions:positions.subarray(0,nv*3),indices:indices.subarray(0,ni)};
}
self.onmessage=async({data:{triangles,rows,p}})=>{
 try{
  const cut=p.scan?(await import('./registration.js')).cutter(p.scan,p.settings):null;
  let {positions,indices}=generate(triangles,rows,p,cut);
  if(cut)return self.postMessage({positions,indices},[positions.buffer,indices.buffer]);
  const before=indices.length/3;
  if(p.reduction){
   self.postMessage({progress:'Simplifying'});
   const {MeshoptSimplifier}=await import('https://cdn.jsdelivr.net/npm/meshoptimizer@0.22.0/meshopt_simplifier.module.js');
   await MeshoptSimplifier.ready;
   [indices]=MeshoptSimplifier.simplify(indices,positions,3,3*Math.floor(before*(1-p.reduction)),0.01);
  }
  const warnings=['Local approximation: ray-filled sole, gridded pressure, chamfer rim and surface nets. Topology, wall thickness and mechanical performance are unverified. Inspect in a slicer.'];
  if(p.resolution>p.thickness_min/2)warnings.push('Coarse grid may lose thin walls.');
  const metadata={engine:'local-surface-nets-1',parameters:p,units:'mm',pressure_source:p.mode==='uniform'?'uniform':rows.length?'uploaded':'synthetic demo',triangles:indices.length/3,triangles_before_simplification:before,watertight:'unchecked',components:'unchecked',volume_mm3:null,warnings};
  self.postMessage({positions,indices,metadata},[positions.buffer,indices.buffer]);
 }catch(e){self.postMessage({error:e.message});}
};
