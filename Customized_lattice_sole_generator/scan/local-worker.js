// One job per worker. Rasterize X, Y and Z ray crossings, then stream the implicit
// field through two layers of surface nets. No full 3D float grid is kept.
const clamp=x=>Math.min(1,Math.max(0,x));
// Crossings of the surface with grid rays along one axis (2: Z, 0: X, 1: Y).
// Only the Z rays decide inside/outside; X and Y rays just refine distances.
function columns(t,n,m,x0,y0,h,axis=2){
 const hits=new Array(n*m),U=(axis+1)%3,V=(axis+2)%3;
 let count=0;
 for(let i=0;i<t.length;i+=9){
  const ax=(t[i+U]-x0)/h,ay=(t[i+V]-y0)/h,bx=(t[i+3+U]-x0)/h,by=(t[i+3+V]-y0)/h,cx=(t[i+6+U]-x0)/h,cy=(t[i+6+V]-y0)/h;
  const det=(bx-ax)*(cy-ay)-(cx-ax)*(by-ay);
  if(!det)continue;
  for(let y=Math.ceil(Math.min(ay,by,cy));y<=Math.max(ay,by,cy);y++){
   for(let x=Math.ceil(Math.min(ax,bx,cx));x<=Math.max(ax,bx,cx);x++){
    const u=((x-ax)*(cy-ay)-(y-ay)*(cx-ax))/det,v=((y-ay)*(bx-ax)-(x-ax)*(by-ay))/det;
    if(u<0||v<0||u+v>1)continue;
    if(++count>2000000)throw Error('Too many intersections. Increase grid spacing.');
    const a=t[i+axis];
    (hits[x+y*n]??=[]).push(a+u*(t[i+3+axis]-a)+v*(t[i+6+axis]-a));
   }
  }
 }
 if(axis===2)for(const a of hits)if(a){
  a.sort((a,b)=>a-b);
  for(let i=a.length-1;i>0;i--)if(a[i]-a[i-1]<1e-6)a.splice(i,1);
  if(a.length%2)throw Error('Unpaired surface crossing. Check that the sole is closed.');
 }
 return hits;
}
// Union of two sorted interval lists along one column.
function join(a,b){
 if(!a||!b?.length)return a||b;
 const spans=[];
 for(const q of [a,b])for(let i=0;i<q.length;i+=2)spans.push([q[i],q[i+1]]);
 spans.sort((u,v)=>u[0]-v[0]);
 const out=[...spans[0]];
 for(const [lo,hi] of spans)if(lo<=out[out.length-1])out[out.length-1]=Math.max(out[out.length-1],hi);else out.push(lo,hi);
 return out;
}
// The 260805 shell was already trimmed by an earlier foot. Continue its wall up
// inside the uncut blank so the new foot surface trims sole and shell alike.
function raise(a,blank){
 if(!a?.length||!blank)return a;
 const top=a[a.length-1],above=[];
 for(let i=0;i<blank.length;i+=2)if(blank[i+1]>top)above.push(Math.max(top,blank[i]),blank[i+1]);
 return join(a,above);
}
function nearest(list,v,best){
 if(list)for(let i=0;i<list.length;i++){const d=Math.abs(list[i]-v);if(d<best)best=d;}
 return best;
}
// Phase whose gradient matches 2*pi/cell along one axis and 0 along the other, in
// the least-squares sense. Integrating each row alone shears neighbouring cells.
function phase(rate,n,m,h,alongY){
 const N=n*m,a=new Float64Array(N),g=Float64Array.from(rate,r=>r*h),side=Math.max(n,m);
 for(let i=0;i<N;i++)a[i]=alongY?(i>=n?a[i-n]+(g[i]+g[i-n])/2:0):(i%n?a[i-1]+(g[i]+g[i-1])/2:0);
 if(g.every(v=>v===g[0]))return a;
 const mid=a.slice();
 for(let i=0;i<N;i++)a[i]-=mid[alongY?(m>>1)*n+i%n:i-i%n+(n>>1)];
 const omega=2/(1+Math.PI/side);
 for(let it=0;it<3*side;it++)for(let y=0;y<m;y++)for(let x=0;x<n;x++){
  const i=y*n+x;let sum=0,c=0;
  if(x){sum+=a[i-1]+(alongY?0:(g[i]+g[i-1])/2);c++;}
  if(x<n-1){sum+=a[i+1]-(alongY?0:(g[i]+g[i+1])/2);c++;}
  if(y){sum+=a[i-n]+(alongY?(g[i]+g[i-n])/2:0);c++;}
  if(y<m-1){sum+=a[i+n]-(alongY?(g[i]+g[i+n])/2:0);c++;}
  a[i]+=omega*(sum/c-a[i]);
 }
 return a;
}
// Central differences in X and Y, one-sided at the border.
function slopes(a,n,m,h){
 const u=new Float32Array(n*m),v=new Float32Array(n*m);
 for(let y=0;y<m;y++)for(let x=0;x<n;x++){
  const i=y*n+x,l=x?1:0,r=x<n-1?1:0,d=y?n:0,t=y<m-1?n:0;
  u[i]=(a[i+r]-a[i-l])/((l+r)*h);v[i]=(a[i+t]-a[i-d])/(((d+t)/n)*h);
 }
 return [u,v];
}
// Drop loose crumbs, then measure what is actually being exported.
function inspect(positions,indices){
 const nv=positions.length/3,parent=new Int32Array(nv).map((_,i)=>i);
 const root=i=>{while(i!==parent[i])i=parent[i]=parent[parent[i]];return i;};
 for(let i=0;i<indices.length;i+=3){const a=root(indices[i]);parent[root(indices[i+1])]=a;parent[root(indices[i+2])]=a;}
 const volume=new Float64Array(nv),p=positions;let total=0;
 for(let i=0;i<indices.length;i+=3){
  const a=3*indices[i],b=3*indices[i+1],c=3*indices[i+2];
  const v=(p[a]*(p[b+1]*p[c+2]-p[b+2]*p[c+1])+p[a+1]*(p[b+2]*p[c]-p[b]*p[c+2])+p[a+2]*(p[b]*p[c+1]-p[b+1]*p[c]))/6;
  volume[root(indices[i])]+=v;total+=v;
 }
 // Negative shells are enclosed voids, not loose parts.
 const used=new Uint8Array(nv);for(const i of indices)used[root(i)]=1;
 let pieces=0,voids=0,fragments=0;
 for(let i=0;i<nv;i++)if(used[i]){
  // Under 1 mm3 is a sampling speck: removing its shell fills it.
  if(volume[i]<-1)voids++;
  else if(volume[i]<.01*total){fragments++;used[i]=2;total-=volume[i];}
  else pieces++;
 }
 if(fragments)indices=indices.filter((_,i)=>used[root(indices[i-i%3])]===1);
 const edges=new Float64Array(indices.length);
 for(let i=0;i<indices.length;i++){const a=indices[i],b=indices[i%3===2?i-2:i+1];edges[i]=Math.min(a,b)*nv+Math.max(a,b);}
 edges.sort();
 let open=0,shared=0;
 for(let i=0,j;i<edges.length;i=j){for(j=i+1;edges[j]===edges[i];)j++;if((j-i)%2)open++;else if(j-i>2)shared++;}
 return {indices,pieces,voids,fragments,open,shared,volume:total};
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
// Cube edges as corner pairs, and for each of the 256 corner sign patterns the
// separate sheets crossing the cell. One vertex per sheet keeps two walls that
// share a cell from being welded into a non-manifold edge.
const cubeEdges=[],edgeAt=new Int8Array(64);
for(let i=0;i<8;i++)for(const bit of [1,2,4])if(!(i&bit)){edgeAt[i*8+(i|bit)]=cubeEdges.length;cubeEdges.push([i,i|bit]);}
const sheets=Array.from({length:256},(_,mask)=>{
 const on=i=>mask>>i&1,group=new Int8Array(12).fill(-1),link=cubeEdges.map((_,i)=>i);
 const root=i=>{while(link[i]!==i)i=link[i];return i;};
 const edge=(a,b)=>edgeAt[Math.min(a,b)*8+Math.max(a,b)];
 for(const [axis,a,b] of [[1,2,4],[2,1,4],[4,1,2]])for(const side of [0,axis]){
  const ring=[side,side|a,side|a|b,side|b],cross=[];
  for(let i=0;i<4;i++)if(on(ring[i])!==on(ring[(i+1)%4]))cross.push(edge(ring[i],ring[(i+1)%4]));
  if(cross.length===2)link[root(cross[0])]=root(cross[1]);
  // Ambiguous face: cut off each solid corner, the same choice in both cells.
  else if(cross.length===4)for(let i=0;i<4;i++)if(on(ring[i]))link[root(edge(ring[i],ring[(i+1)%4]))]=root(edge(ring[i],ring[(i+3)%4]));
 }
 const roots=[];
 cubeEdges.forEach(([a,b],i)=>{if(on(a)===on(b))return;const r=root(i);if(!roots.includes(r))roots.push(r);group[i]=roots.indexOf(r);});
 return {group,count:roots.length};
});
// parts: closed meshes forming one body. shell: solid boundary kept inside that body.
function generate(parts,rows,p,cut,shell){
 if(parts.some(a=>!a.length||a.length%9||a.length>4500000))throw Error('Expected 1-500000 triangles.');
 const t=new Float32Array(parts.reduce((s,a)=>s+a.length,0));
 parts.reduce((s,a)=>(t.set(a,s),s+a.length),0);
 const lo=[Infinity,Infinity,Infinity],hi=lo.map(x=>-x),h=p.resolution;
 for(let i=0;i<t.length;i++){const j=i%3;lo[j]=Math.min(lo[j],t[i]);hi[j]=Math.max(hi[j],t[i]);}
 const size=hi.map((x,i)=>x-lo[i]);
 if(!size.every(x=>x>=2&&x<=500))throw Error('Check sole dimensions (2-500 mm).');
 if(p.cell_min>p.cell_max||p.thickness_min>p.thickness_max)throw Error('Minimum exceeds maximum.');
 const [n,m,l]=size.map(x=>Math.ceil(x/h)+5),N=n*m;
 if(N*l>8000000||N>300000)throw Error('Grid too large. Increase resolution in mm.');
 // Tiny independent offsets avoid rays exactly on triangle edges.
 const [x0,y0,z0]=lo.map((x,i)=>x-(2-[.000137,.000291,.000173][i])*h);
 const hits=columns(parts[0],n,m,x0,y0,h),q=pressure(rows,p,n,m,x0,y0,h);
 const alongX=columns(t,m,l,y0,z0,h,0),alongY=columns(t,l,n,z0,x0,h,1);
 if(parts[1]){
  const other=columns(parts[1],n,m,x0,y0,h);
  for(let i=0;i<N;i++)hits[i]=p.part==='shell'?raise(hits[i],other[i]):join(hits[i],other[i]);
 }
 const wall=shell&&columns(shell,n,m,x0,y0,h),wallX=shell&&columns(shell,m,l,y0,z0,h,0),wallY=shell&&columns(shell,l,n,z0,x0,h,1);
 // Ear plates: close the space between them.
 if(wall&&p.solid_ears)for(let i=0;i<N;i++)if(wall[i]?.length>2)wall[i]=[wall[i][0],wall[i][wall[i].length-1]];
 const within=(a,z)=>{if(a)for(let j=0;j<a.length;j+=2)if(z>=a[j]&&z<=a[j+1])return true;return false;};
 let thinnest=null,pierced=0;
 if(cut){
  let changed=false;const left=[];
  for(let i=0;i<N;i++)if(hits[i]){
   const cap=cut(x0+i%n*h,y0+Math.floor(i/n)*h),a=hits[i];
   if(cap<a[a.length-1]){changed=true;if(cap<=a[0])pierced+=h*h;else if(a[a.length-1]-a[0]>8)left.push(cap-a[0]);}
   while(a.length&&a[a.length-2]>=cap)a.length-=2;
   if(a.length)a[a.length-1]=Math.min(cap,a[a.length-1]);
  }
  if(!changed)throw Error('No intersection. Lower the contact level.');
  // First percentile: ignores isolated columns on the rounded edge.
  thinnest=left.sort((a,b)=>a-b)[Math.floor(left.length*.01)]??null;
 }
 const tau=2*Math.PI,cell=new Float32Array(N);
 for(let i=0;i<N;i++)cell[i]=p.cell_max+(p.cell_min-p.cell_max)*q[i];
 const rate=Float64Array.from(cell,c=>tau/c),X=phase(rate,n,m,h,false),Y=phase(rate,n,m,h,true);
 const sx=Float32Array.from(X,Math.sin),cx=Float32Array.from(X,Math.cos),sy=Float32Array.from(Y,Math.sin),cy=Float32Array.from(Y,Math.cos);
 const [Xx,Xy]=slopes(X,n,m,h),[Yx,Yy]=slopes(Y,n,m,h),[Rx,Ry]=slopes(rate,n,m,h);
 let solid=0;
 for(const a of hits)if(a)for(let j=0;j<a.length;j+=2)solid+=(a[j+1]-a[j])*h*h;
 let prev=cell.slice().fill(-h),cur=cell.slice(),last=new Int32Array(N),ids=last.slice();
 const d=cell.slice(),v=new Float32Array(8);
 let lastMask=new Uint8Array(N),masks=new Uint8Array(N);
 const at=(id,mask,i,a,b)=>id[i]+sheets[mask[i]].group[edgeAt[a*8+b]];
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
   const a=hits[i],x=i%n,y=(i-x)/n,inside=within(a,z);
   const near=nearest(alongY[k+l*x],y0+y*h,nearest(alongX[y+m*k],x0+x*h,nearest(a,z,inside?1e9:h)));
   if(inside)d[i]=Infinity;
   cur[i]=(inside?near:-near)-1e-5*h;
  }
  // Two-pass chamfer distance for the horizontal rim.
  if(!cut)for(let i=n;i<N-n;i++)if(d[i])d[i]=Math.min(d[i-1]+1,d[i-n]+1,d[i-n-1]+Math.SQRT2,d[i-n+1]+Math.SQRT2);
  if(!cut)for(let i=N-n-1;i>=n;i--)if(d[i]){
   d[i]=Math.min(d[i],d[i+1]+1,d[i+n]+1,d[i+n-1]+Math.SQRT2,d[i+n+1]+Math.SQRT2);
   const t=z-lo[2],s=Math.sin(rate[i]*t),c=Math.cos(rate[i]*t),A=sx[i],B=cx[i],C=sy[i],D=cy[i];
   let f,u,v,w; // value and derivatives with respect to the three phases
   if(p.family==='gyroid'){f=A*D+C*c+s*B;u=B*D-s*A;v=D*c-A*C;w=c*B-C*s;}
   else if(p.family==='primitive'){f=B+D+c;u=-A;v=-C;w=-s;}
   else{f=A*C*s+A*D*c+B*C*c+B*D*s;u=B*C*s+B*D*c-A*C*c-A*D*s;v=A*D*s-A*C*c+B*D*c-B*C*s;w=A*C*c-A*D*s-B*C*s+B*D*c;}
   const thick=p.thickness_min+(p.thickness_max-p.thickness_min)*q[i]+p.vertical*clamp((hi[2]-z)/size[2]);
   // |f| / |grad f| in mm, so wall values are millimetres rather than a level-set offset.
   const slope=Math.hypot(u*Xx[i]+v*Yx[i]+w*t*Rx[i],u*Xy[i]+v*Yy[i]+w*t*Ry[i],w*rate[i]);
   const sheet=thick/2-Math.abs(f)/Math.max(slope,.3*rate[i]);
   let solid=p.rim-(d[i]-.5)*h;
   if(wall){
    const x=i%n,y=(i-x)/n,inside=within(wall[i],z);
    const near=nearest(wallY[k+l*x],y0+y*h,nearest(wallX[y+m*k],x0+x*h,nearest(wall[i],z,inside?1e9:h)));
    solid=inside?near:-near;
   }
   cur[i]=Math.min(cur[i],Math.max(sheet,solid)-1e-5*h);
  }
  for(let y=0;y<m-1;y++)for(let x=0;x<n-1;x++){
   const i=x+n*y;
   v[0]=prev[i];v[1]=prev[i+1];v[2]=prev[i+n];v[3]=prev[i+n+1];
   v[4]=cur[i];v[5]=cur[i+1];v[6]=cur[i+n];v[7]=cur[i+n+1];
   let mask=0;
   for(let j=0;j<8;j++)if(v[j]>0)mask|=1<<j;
   if(!mask||mask===255)continue;
   const {group,count}=sheets[mask];
   if(nv+count>2000000)throw Error('Mesh too dense. Increase resolution in mm.');
   if((nv+count)*3>positions.length)positions=grow(positions);
   ids[i]=nv;masks[i]=mask;
   for(let g=0;g<count;g++,nv++){
    let u=0,b=0,w=0,num=0;
    for(let j=0;j<12;j++)if(group[j]===g){
     const [a,e]=cubeEdges[j],f=v[a]/(v[a]-v[e]);num++;
     u+=(a&1)+f*((a^e)&1);b+=((a>>1)&1)+f*(((a^e)>>1)&1);w+=(a>>2)+f*((a^e)>>2);
    }
    positions[nv*3]=x0+h*(x+u/num);positions[nv*3+1]=y0+h*(y+b/num);positions[nv*3+2]=z0+h*(k-1+w/num);
   }
   const sign=v[0]>0;
   if(sign!==(v[1]>0))quad(at(ids,masks,i,0,1),at(ids,masks,i-n,2,3),at(last,lastMask,i-n,6,7),at(last,lastMask,i,4,5),sign);
   if(sign!==(v[2]>0))quad(at(ids,masks,i,0,2),at(last,lastMask,i,4,6),at(last,lastMask,i-1,5,7),at(ids,masks,i-1,1,3),sign);
   if(sign!==(v[4]>0))quad(at(ids,masks,i,0,4),at(ids,masks,i-1,1,5),at(ids,masks,i-n-1,3,7),at(ids,masks,i-n,2,6),sign);
  }
  [last,ids]=[ids,last];[lastMask,masks]=[masks,lastMask];[prev,cur]=[cur,prev];
 }
 if(!ni)throw Error('Empty surface. Check grid spacing and sole.');
 return {positions:positions.subarray(0,nv*3),indices:indices.subarray(0,ni),solid,thinnest,pierced};
}
self.onmessage=async({data:{triangles,extra,shell,rows,p}})=>{
 try{
  const cut=p.scan?(await import('./registration.js')).cutter(p.scan,p.settings):null;
  let {positions,indices,solid,thinnest,pierced}=generate(extra?[triangles,extra]:[triangles],rows,p,cut,shell);
  if(cut)return self.postMessage({positions,indices,thinnest,pierced},[positions.buffer,indices.buffer]);
  const before=indices.length/3;
  if(p.reduction){
   self.postMessage({progress:'Simplifying'});
   const {MeshoptSimplifier}=await import('https://cdn.jsdelivr.net/npm/meshoptimizer@0.22.0/meshopt_simplifier.module.js');
   await MeshoptSimplifier.ready;
   // The library expects an error relative to mesh extent. Stay within 0.1 mm.
   [indices]=MeshoptSimplifier.simplify(indices,positions,3,3*Math.floor(before*(1-p.reduction)),.1/MeshoptSimplifier.getScale(positions,3));
  }
  self.postMessage({progress:'Checking mesh'});
  const check=inspect(positions,indices);indices=check.indices;
  const warnings=['Local approximation. Mechanical performance is unverified. Inspect in a slicer.'];
  if(p.resolution>1.2*p.thickness_min)warnings.push(`Grid ${p.resolution} mm is too coarse for the ${p.thickness_min} mm minimum wall. Walls will break up. Use a finer resolution.`);
  if(check.open)warnings.push(`${check.open} open edges. Repair before printing.`);
  if(check.shared)warnings.push(`${check.shared} edges shared by more than two faces. Slicers usually accept these; CAD tools may not.`);
  if(check.pieces>1)warnings.push(`${check.pieces} separate pieces. Increase wall thickness.`);
  if(check.voids)warnings.push(`${check.voids} enclosed voids can trap powder or resin.`);
  if(p.reduction&&indices.length/3>before*(1-p.reduction)*1.05)warnings.push('Face reduction stopped early to stay within 0.1 mm.');
  const metadata={engine:'local-surface-nets-2',parameters:p,units:'mm',pressure_source:p.mode==='uniform'?'uniform':rows.length?'uploaded':'synthetic demo',triangles:indices.length/3,triangles_before_simplification:before,watertight:!check.open,components:check.pieces,enclosed_voids:check.voids,fragments_removed:check.fragments,volume_mm3:check.volume,relative_density:check.volume/solid,warnings};
  self.postMessage({positions,indices,metadata},[positions.buffer,indices.buffer]);
 }catch(e){self.postMessage({error:e.message});}
};
