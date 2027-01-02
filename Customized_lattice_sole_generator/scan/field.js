import * as THREE from 'three';
export const ramp=['#31388d','#62a2cd','#d6f4fb','#fff6ac','#ff9750','#da3324'];
export function field(rows,p,z){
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
 const colors=ramp.map(hex=>new THREE.Color(hex)),pixel=new THREE.Color(),rgba=new Uint8Array(q.length*4);
 for(let i=0;i<q.length;i++){
  const t=Math.min(1,q[i]/Math.max(.8,weights[i])/p.pressure_max)*(colors.length-1),k=Math.min(colors.length-2,Math.floor(t));
  pixel.copy(colors[k]).lerp(colors[k+1],t-k).convertLinearToSRGB();
  rgba.set([255*pixel.r,255*pixel.g,255*pixel.b,220*Math.min(1,weights[i]*2)],4*i);
 }
 const map=new THREE.DataTexture(rgba,n,m);map.colorSpace=THREE.SRGBColorSpace;map.magFilter=map.minFilter=THREE.LinearFilter;map.needsUpdate=true;
 const mesh=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshBasicMaterial({map,transparent:true,depthTest:false,depthWrite:false,side:THREE.DoubleSide}));
 const center=bounds.getCenter(v),angle=p.rotation*Math.PI/180;
 mesh.scale.set(p.mirror?-p.scale:p.scale,p.scale,1);mesh.rotation.z=angle;
 mesh.position.set(center.x*mesh.scale.x,center.y*p.scale,0).applyEuler(mesh.rotation).add(new THREE.Vector3(p.offset_x,p.offset_y,z));mesh.renderOrder=10;return mesh;
}
