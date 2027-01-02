import {outline} from './foot-profile.js';
import {bands,recommend,plantar} from './plantar.js';

// Preserve the matched S registration frame for the embedded pressure data.
export const cx=39.7, heel=-20, referenceLength=258.76;
export function sizing(scan,size,stock){
 const suggested=recommend(scan.length),selected=size==='auto'?(suggested||(scan.length<225?'XS':'XL')):size;
 const scale=stock?stock/referenceLength:bands[selected][1]/bands.S[1];
 const length=scale*referenceLength;
 return {suggested,selected,scale,length,cy:heel+length/2};
}
// 260805_Sole, its shell and 270101_Sole are all modelled as LEFT soles: mirror X for a right foot.
export const stockSide=left=>left?1:-1;
// 260805 (sole, shell, ears) is the shared frame. 270101 has no ears, so its bounding box
// centre sits this far (mm, before scaling) from the 260805 centre.
export const blankShift=[1.11,.2];
export function registerStock(p,{length,cy},left,depth,shift=[0,0]){
 const lo=[Infinity,Infinity,Infinity],hi=lo.map(x=>-x);
 for(let i=0;i<p.length;i++){const k=i%3;lo[k]=Math.min(lo[k],p[i]);hi[k]=Math.max(hi[k],p[i]);}
 if(!(hi[1]-lo[1]>hi[0]-lo[0]&&hi[1]-lo[1]>=80&&hi[1]-lo[1]<=420))throw Error('Expected mm, toes +Y.');
 const scale=length/(hi[1]-lo[1]);
 for(let i=0;i<p.length;i+=3){
  p[i]=cx+stockSide(left)*scale*(p[i]-(lo[0]+hi[0])/2+shift[0]);
  p[i+1]=cy+scale*(p[i+1]-(lo[1]+hi[1])/2+shift[1]);
  p[i+2]=(p[i+2]-lo[2])*scale-depth;
 }
 return p;
}
export function align(scan,stock,fit,left){
 const {rows}=outline([scan.mesh],99),centers=[];
 for(let i=10;i<85;i++){
  const y=((i+.5)/100-.5)*scan.length;
  const [l,r]=stock.rows[Math.round((y/fit.length+.5)*(stock.rows.length-1))]||[];
  if(l===undefined)continue;
  centers.push([y,stockSide(left)*((l+r)/2-stock.center)*fit.length/stock.length-(rows[i][0]+rows[i][1])/2]);
 }
 const mean=k=>centers.reduce((s,v)=>s+v[k],0)/centers.length;
 const y=mean(0),x=mean(1);
 const slope=centers.reduce((s,v)=>s+(v[0]-y)*(v[1]-x),0)/centers.reduce((s,v)=>s+(v[0]-y)**2,0);
 const yaw=Math.round(Math.max(-12,Math.min(12,-Math.atan(slope)*180/Math.PI))*2)/2;
 return {footX:Math.round((x+y*Math.sin(yaw*Math.PI/180))*2)/2,footY:0,footZ:0,yaw};
}
// Seat the foot on the 260805 top surface: the tilt whose plantar surface follows that top best,
// and the base height (contact level above the sole bottom) that goes with it.
export function seat(scan,sole,fit,left,{footX,footY,yaw}){
 const p=registerStock(sole.slice(),fit,left,0),top=new Map(),points=[];
 for(let i=0;i<p.length;i+=3){
  const key=Math.round(p[i]/4)+1000*Math.round(p[i+1]/4);
  if(!(top.get(key)?.[2]>=p[i+2]))top.set(key,[p[i],p[i+1],p[i+2]]);
 }
 // Under the foot only; raised edges, ears and toe spring are not contact surface.
 for(const q of top.values())if(Math.abs(q[0]-cx)<22*fit.scale&&q[1]-fit.cy>-95*fit.scale&&q[1]-fit.cy<75*fit.scale)points.push(q);
 if(points.length<50)return null;
 let best=null;
 for(let k=-16;k<=8;k++){
  const pitch=k/2,cut=cutter(scan,{cy:fit.cy,dx:footX,dy:footY,dz:0,pitch,yaw,sigma:7,limit:16});
  const gap=points.map(([x,y,z])=>z-cut(x,y)).sort((a,b)=>a-b),base=gap[gap.length>>1];
  const error=gap.reduce((s,v)=>s+Math.min(5,Math.abs(v-base)),0)/gap.length;
  if(!best||error<best.error)best={pitch,base,error};
 }
 // Keep at least 8 mm under the lowest point for lattice.
 return {pitch:best.pitch,meshDepth:Math.round(2*Math.max(8,Math.min(30,best.base)))/2};
}
// Rotate around the same mid-foot pivot in the viewer and the cutting field.
export function pitched(scan,pitch){
 const a=pitch*Math.PI/180,c=Math.cos(a),s=Math.sin(a),mesh=scan.mesh.slice(),mid=scan.length/2;
 let min=Infinity;
 for(let i=0;i<mesh.length;i+=3){
  const y=mesh[i+1]-mid,z=mesh[i+2];
  mesh[i+1]=mid+c*y-s*z;mesh[i+2]=s*y+c*z;min=Math.min(min,mesh[i+2]);
 }
 return {...scan,mesh,lift:-min};
}
export function cutter(scan,settings){
 const {dx,dy,dz,yaw,pitch,cy,sigma,limit}=settings;
 const slope=Math.tan(pitch*Math.PI/180),tilted=pitched(scan,pitch),surface=plantar(tilted,sigma,limit,slope);
 const level=dz+tilted.lift+surface.base;
 const a=yaw*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
 return (x,y)=>{const u=x-cx-dx,v=y-cy-dy;const along=-s*u+c*v;return level+slope*along+surface(c*u+s*v,along+scan.length/2);};
}
// Find where a pressure map sits under the foot: compare its loaded area with the scan's
// contact area. Result is in the foot frame (origin mid-foot), before yaw and position.
export function matchPressure(scan,rows){
 const p=scan.mesh,h=3,n=Math.ceil(scan.width/h)+21,m=Math.ceil(scan.length/h)+21;
 const ox=-(n-1)*h/2,oy=-(m-1)*h/2,low=new Float32Array(n*m).fill(Infinity);
 for(let i=0;i<p.length;i+=9){
  // Corners plus centre are dense enough for 3 mm cells on scan meshes.
  for(let k=0;k<4;k++){
   const [x,y,z]=k<3?[p[i+3*k],p[i+3*k+1],p[i+3*k+2]]:[0,1,2].map(j=>(p[i+j]+p[i+3+j]+p[i+6+j])/3);
   const c=Math.round((x-ox)/h)+n*Math.round((y-scan.length/2-oy)/h);
   if(z<low[c])low[c]=z;
  }
 }
 const sorted=low.filter(Number.isFinite).sort(),base=sorted[Math.floor(sorted.length*.02)];
 let contact=Float32Array.from(low,z=>Math.min(1,Math.max(0,1.5-(z-base)/6)));
 for(const s of [1,n]){const b=contact.slice();for(let i=s;i<b.length-s;i++)b[i]=(contact[i-s]+2*contact[i]+contact[i+s])/4;contact=b;}
 let peak=0;for(const r of rows)peak=Math.max(peak,r[3]);
 if(!(peak>0))return null;
 const step=Math.max(1,Math.ceil(rows.length/3000)),pts=rows.filter((r,i)=>i%step===0).map(r=>[r[0],r[1],Math.min(1,r[3]/(.1*peak))]).filter(r=>r[2]>.05);
 function box(list){const b=[Infinity,Infinity,-Infinity,-Infinity];for(const [x,y] of list){b[0]=Math.min(b[0],x);b[1]=Math.min(b[1],y);b[2]=Math.max(b[2],x);b[3]=Math.max(b[3],y);}return b;}
 const cells=[];contact.forEach((v,i)=>{if(v>.5)cells.push([ox+i%n*h,oy+Math.floor(i/n)*h]);});
 if(pts.length<3||!cells.length)return null;
 const A=box(pts),B=box(cells),mx=(A[0]+A[2])/2,my=(A[1]+A[3])/2,start=(B[3]-B[1])/(A[3]-A[1]||1);
 if(!(start>=.2&&start<=5))return null;
 function score([angle,x0,y0,s],flip){
  const a=angle*Math.PI/180,c=Math.cos(a)*s,d=Math.sin(a)*s;let sum=0;
  for(const [x,y,w] of pts){
   const u=(x-mx)*flip,v=y-my,i=(u*c-v*d+x0-ox)/h,j=(u*d+v*c+y0-oy)/h,k=Math.floor(i),l=Math.floor(j);
   if(k<0||l<0||k>=n-1||l>=m-1)continue;
   const f=i-k,g=j-l,q=k+l*n;
   sum+=w*((contact[q]*(1-f)+contact[q+1]*f)*(1-g)+(contact[q+n]*(1-f)+contact[q+n+1]*f)*g);
  }
  return sum*s;
 }
 let best=null;
 for(const mirror of [false,true])for(const turn of [0,180]){
  const flip=mirror?-1:1,v=[turn,(B[0]+B[2])/2,(B[1]+B[3])/2,start];let value=score(v,flip);
  for(let d=[6,6,6,.06*start];d[1]>.1;){
   let moved=false;
   for(let k=0;k<4;k++)for(const sign of [-1,1]){
    const t=v.slice();t[k]+=sign*d[k];
    if(Math.abs(t[0]-turn)>25||Math.abs(t[3]/start-1)>.12)continue;
    const s=score(t,flip);if(s>value){value=s;v[k]=t[k];moved=true;}
   }
   if(!moved)d=d.map(x=>x/2);
  }
  if(!best||value>best.value)best={value,mirror,rotation:v[0],scale:v[3],x:v[1],y:v[2],flip};
 }
 const a=best.rotation*Math.PI/180,c=Math.cos(a)*best.scale,d=Math.sin(a)*best.scale,u=mx*best.flip;
 return {mirror:best.mirror,rotation:best.rotation,scale:best.scale,x:best.x-(u*c-my*d),y:best.y-(u*d+my*c),value:best.value};
}
