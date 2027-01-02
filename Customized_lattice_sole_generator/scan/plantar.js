import {outline} from './foot-profile.js';

// Approximate foot-length bands, not dimensions of the physical inserts.
export const bands={XS:[225,235],S:[240,250],M:[255,270],L:[275,285],XL:[290,305]};
export function recommend(mm){
 if(mm<225||mm>305)return null;
 return Object.keys(bands).find(k=>mm<=bands[k][1]);
}

// Weld on a 0.01 mm grid, discard duplicate/degenerate faces and disconnected debris.
// Preserve open boundaries: a cap across an unscanned arch would fabricate measurements.
export function cleanScan(parts,axis='auto',mirror=false,grid=0.01){
 if(!Number.isFinite(grid)||grid<.01||grid>2)throw Error('Invalid weld grid.');
 const ids=new Map(),vertices=[],parent=[],faces=[],seen=new Set();
 function root(i){while(i!==parent[i])i=parent[i]=parent[parent[i]];return i;}
 function vertex(p,i){
  const v=[p[i],p[i+1],p[i+2]].map(x=>Math.round(x/grid)*grid);
  if(!v.every(Number.isFinite))throw Error('Invalid scan coordinates.');
  const key=v.join(',');
  if(!ids.has(key)){ids.set(key,vertices.length);parent.push(parent.length);vertices.push(v);}
  return ids.get(key);
 }
 let total=0;
 for(const p of parts)for(let i=0;i<p.length;i+=9){
  if(++total>750000)throw Error('Simplify scan to under 750k triangles.');
  const face=[vertex(p,i),vertex(p,i+3),vertex(p,i+6)], [a,b,c]=face;
  const [x,y,z]=vertices[a], [u,v,w]=vertices[b], [s,t,r]=vertices[c];
  if(Math.hypot((v-y)*(r-z)-(w-z)*(t-y),(w-z)*(s-x)-(u-x)*(r-z),(u-x)*(t-y)-(v-y)*(s-x))<1e-8)continue;
  const key=face.slice().sort((a,b)=>a-b).join(',');
  if(seen.has(key))continue;
  seen.add(key);faces.push(face);parent[root(b)]=root(a);parent[root(c)]=root(a);
 }
 const counts=new Map();let main;
 for(const [a] of faces){const k=root(a);counts.set(k,(counts.get(k)||0)+1);if(!counts.has(main)||counts.get(k)>counts.get(main))main=k;}
 if(main===undefined)throw Error('Empty foot mesh.');
 const lo=[Infinity,Infinity,Infinity],hi=lo.map(x=>-x);
 for(const face of faces)if(root(face[0])===main)for(const i of face)vertices[i].forEach((x,j)=>{lo[j]=Math.min(lo[j],x);hi[j]=Math.max(hi[j],x);});
 if(axis==='auto')axis=hi[0]-lo[0]>hi[1]-lo[1]?'+X':'+Y';
 const along=axis.endsWith('X')?0:1,sign=axis.startsWith('-')?-1:1;
 const length=hi[along]-lo[along],width=hi[1-along]-lo[1-along];
 if(length<80||length>400||width<length*.18||width>length*.7)throw Error('Check mm, toe direction and scan debris.');
 const mesh=new Float32Array(counts.get(main)*9);let n=0;
 for(const face of faces)if(root(face[0])===main){
  if(mirror)face.reverse();
  for(const i of face){
   const p=vertices[i],j=1-along;
   mesh[n++]=(p[j]-(hi[j]+lo[j])/2)*sign*(along?1:-1)*(mirror?-1:1);
   mesh[n++]=sign*(p[along]-(sign>0?lo[along]:hi[along]));
   mesh[n++]=p[2]-lo[2];
  }
 }
 return {mesh,length,width,axis,removed:total-mesh.length/9};
}

// Vertical ray minima on a regular grid avoid weighting by scanner tessellation density.
// slope: forward tilt of the foot. Rise and clamping are measured from that tilted plane.
export function plantar({mesh:p,length,width},sigma,limit,slope=0){
 const h=1.5,n=Math.ceil(width/h)+1,m=Math.ceil(length/h)+1;
 const z=new Float32Array(n*m).fill(Infinity);
 for(let i=0;i<p.length;i+=9){
  const x=(p[i]+width/2)/h,y=p[i+1]/h,a=(p[i+3]-p[i])/h,b=(p[i+4]-p[i+1])/h;
  const c=(p[i+6]-p[i])/h,d=(p[i+7]-p[i+1])/h,det=a*d-b*c;
  if(Math.abs(det)<1e-10)continue;
  for(let j=Math.max(0,Math.ceil(y+Math.min(0,b,d)));j<=y+Math.max(0,b,d)&&j<m;j++){
   for(let k=Math.max(0,Math.ceil(x+Math.min(0,a,c)));k<=x+Math.max(0,a,c)&&k<n;k++){
    const u=((k-x)*d-(j-y)*c)/det,v=((j-y)*a-(k-x)*b)/det;
    if(u>=0&&v>=0&&u+v<=1)z[j*n+k]=Math.min(z[j*n+k],p[i+2]+u*(p[i+5]-p[i+2])+v*(p[i+8]-p[i+2]));
   }
  }
 }
 if(slope)for(let i=0;i<z.length;i++)z[i]-=slope*(Math.floor(i/n)*h-length/2);
 const valid=z.filter(Number.isFinite).sort(),base=valid[Math.floor(valid.length*.02)];
 const contact=valid.filter(v=>v<=base+30);
 if(contact.length*h*h<width*length*.32)throw Error('Insufficient plantar coverage. Check Z up and rescan the underside.');
 const radius=Math.ceil(3*sigma/h);
 const relief=(x,y)=>{
  x=(x+width/2)/h;y/=h;
  let sum=0,weight=0;
  for(let j=Math.max(0,Math.floor(y)-radius);j<=Math.min(m-1,y+radius);j++){
   for(let k=Math.max(0,Math.floor(x)-radius);k<=Math.min(n-1,x+radius);k++){
    const dz=z[j*n+k]-base;if(dz>30)continue;
    const w=Math.exp(-((j-y)**2+(k-x)**2)*h*h/(2*sigma*sigma));
    sum+=w*Math.max(0,Math.min(limit,dz));weight+=w;
   }
  }
  // Fade unsupported margins to the flat stock rather than extrapolating steep sides.
  return sum/Math.max(weight,0.1*(sigma/h)**2);
 };
 relief.base=base;
 return relief;
}

export function fitBlank(scan,template,{size='auto',left=false,depth=16,sigma=7,limit=16,stock=0,dx=0,dy=0,dz=0,yaw=0}={}){
 const suggested=recommend(scan.length),selected=size==='auto'?suggested:size;
 if(!bands[selected])throw Error('Outside 225-305 mm. Verify scan scale and select a size manually.');
 if(!(depth>=3&&depth<=60&&sigma>=3&&sigma<=15&&limit>=0&&limit<=30&&(!stock||stock>=100&&stock<=420)))throw Error('Check surface settings.');
 const ny=180,nx=64,{length,min,rows}=outline([template],ny);
 const scale=stock?stock/length:bands[selected][1]/bands.S[1];
 const center=(Math.min(...rows.map(r=>r[0]))+Math.max(...rows.map(r=>r[1])))/2;
 const relief=plantar(scan,sigma,limit),offset=(length*scale-scan.length)/2;
 const angle=yaw*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
 const out=[],bottom=-depth;
 function quad(a,b,c,d){out.push(...a,...b,...c,...a,...c,...d);}
 let prev;
 for(let j=0;j<=ny;j++){
  const [a,b]=rows[j],y=length*scale*j/ny,top=[],base=[];
  for(let i=0;i<=nx;i++){
   const x=((left?center-b:a-center)+(b-a)*i/nx)*scale;
   // Transform stock coordinates back into the aligned scan frame.
   const u=x-dx,v=y-length*scale/2-dy;
   const height=relief(c*u+s*v,-s*u+c*v+scan.length/2);
   top.push([center+x,min+y,Math.max(bottom+1,height+dz)]);base.push([center+x,min+y,bottom]);
   if(i){
    if(prev){
     quad(prev.top[i-1],prev.top[i],top[i],top[i-1]);
     quad(prev.base[i],prev.base[i-1],base[i-1],base[i]);
    }
    if(!j)quad(base[i-1],base[i],top[i],top[i-1]);
    if(j===ny)quad(base[i],base[i-1],top[i-1],top[i]);
   }
  }
  if(prev){
   quad(prev.base[0],prev.top[0],top[0],base[0]);
   quad(prev.base[nx],base[nx],top[nx],prev.top[nx]);
  }
  prev={top,base};
 }
 return {positions:new Float32Array(out),suggested,selected,scale,center,min,offset,stockLength:length*scale};
}
