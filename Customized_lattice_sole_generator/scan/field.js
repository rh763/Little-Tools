import * as THREE from 'three';
export const ramp=['#313695','#4575b4','#74add1','#abd9e9','#e0f3f8','#ffffbf','#fee090','#fdae61','#f46d43','#d73027'];
// top3d: upward triangles of the sole in world mm.
export function field(rows,p,top3d){
 const bounds=new THREE.Box2(),v=new THREE.Vector2();
 for(const [x,y] of rows)bounds.expandByPoint(v.set(x,y));
 bounds.expandByScalar(16);
 const {x:w,y:h}=bounds.getSize(v),step=Math.max(w,h)/512,n=Math.ceil(w/step),m=Math.ceil(h/step);
 const q=new Float32Array(n*m),weights=q.slice(),sigma=Math.min(32,Math.max(4,p.smoothing/p.scale)/step);
 for(const [x,y,,k] of rows){
  const i=Math.floor((x-bounds.min.x)/step)+n*Math.floor((y-bounds.min.y)/step);
  q[i]+=k;weights[i]++;
 }
 const r=Math.ceil(sigma*3),kernel=Array.from({length:r+1},(_,i)=>Math.exp(-.5*(i/sigma)**2)),tmp=new Float32Array(q.length);
 for(const data of [q,weights])for(const stride of [1,n]){
  for(let i=0;i<data.length;i++){
   const x=stride===1?i%n:Math.floor(i/n),len=stride===1?n:m;
   let sum=0;for(let j=-Math.min(x,r);j<=Math.min(len-x-1,r);j++)sum+=data[i+j*stride]*kernel[Math.abs(j)];tmp[i]=sum;
  }
  data.set(tmp);
 }
 // Smoothing lowers the peak, so red marks the displayed peak (or Maximum, if lower).
 let peak=0;for(let i=0;i<q.length;i++){q[i]/=Math.max(.8,weights[i]);peak=Math.max(peak,q[i]);}
 const top=Math.min(peak,p.pressure_max)||1;
 // Blend in sRGB, like the CSS legend.
 const colors=ramp.map(hex=>new THREE.Color(hex).convertLinearToSRGB()),pixel=new THREE.Color(),rgba=new Uint8Array(q.length*4);
 for(let i=0;i<q.length;i++){
  const load=Math.min(1,q[i]/top),t=load*(colors.length-1),k=Math.min(colors.length-2,Math.floor(t));
  pixel.copy(colors[k]).lerp(colors[k+1],t-k);
  rgba.set([255*pixel.r,255*pixel.g,255*pixel.b,255*Math.min(1,weights[i]*2,load*12)],4*i);
  // Clear border, because the texture edge extends over the rest of the sole.
  if(i%n===0||i%n===n-1||i<n||i>=n*(m-1))rgba[4*i+3]=0;
 }
 const map=new THREE.DataTexture(rgba,n,m);map.colorSpace=THREE.SRGBColorSpace;map.magFilter=map.minFilter=THREE.LinearFilter;map.needsUpdate=true;
 // Project straight down: undo offset, rotation, scale and mirror to find each vertex on the map.
 const a=p.rotation*Math.PI/180,c=Math.cos(a)/p.scale,s=Math.sin(a)/p.scale,uv=new Float32Array(top3d.length/3*2);
 for(let i=0,k=0;i<top3d.length;i+=3){
  const x=top3d[i]-p.offset_x,y=top3d[i+1]-p.offset_y,u=c*x+s*y;
  uv[k++]=((p.mirror?-u:u)-bounds.min.x)/w;uv[k++]=(c*y-s*x-bounds.min.y)/h;
 }
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(top3d,3));g.setAttribute('uv',new THREE.BufferAttribute(uv,2));
 const mesh=new THREE.Mesh(g,new THREE.MeshBasicMaterial({map,transparent:true,depthWrite:false,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-8}));
 mesh.renderOrder=10;mesh.userData.top=top;return mesh;
}
