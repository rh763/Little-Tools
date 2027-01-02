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
export function registerStock(p,{length,cy},left,depth){
 const lo=[Infinity,Infinity,Infinity],hi=lo.map(x=>-x);
 for(let i=0;i<p.length;i++){const k=i%3;lo[k]=Math.min(lo[k],p[i]);hi[k]=Math.max(hi[k],p[i]);}
 if(!(hi[1]-lo[1]>hi[0]-lo[0]&&hi[1]-lo[1]>=80&&hi[1]-lo[1]<=420))throw Error('Expected mm, toes +Y.');
 const scale=length/(hi[1]-lo[1]);
 for(let i=0;i<p.length;i+=3){
  p[i]=cx+stockSide(left)*scale*(p[i]-(lo[0]+hi[0])/2);
  p[i+1]=cy+scale*(p[i+1]-(lo[1]+hi[1])/2);
  p[i+2]=(p[i+2]-lo[2])*scale-depth;
 }
 return p;
}
export function align(scan,stock,fit,left){
 const {rows}=outline([scan.mesh],99),centers=[],low=[[],[]];
 const p=scan.mesh;
 for(let i=0;i<p.length;i+=3){
  const t=p[i+1]/scan.length;
  if(t>.09&&t<.21)low[0].push(p[i+2]);
  if(t>.65&&t<.77)low[1].push(p[i+2]);
 }
 const [a,b]=low.map(v=>v.sort((x,y)=>x-y)[Math.floor(v.length*.02)]??0);
 const pitch=Math.round(Math.max(-5,Math.min(5,Math.atan2(a-b,.56*scan.length)*180/Math.PI))*10)/10;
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
 return {footX:Math.round((x+y*Math.sin(yaw*Math.PI/180))*2)/2,footY:0,footZ:0,yaw,pitch};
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
 const tilted=pitched(scan,pitch),surface=plantar(tilted,sigma,limit);
 const a=yaw*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
 return (x,y)=>{const u=x-cx-dx,v=y-cy-dy;return dz+surface(c*u+s*v,-s*u+c*v+scan.length/2);};
}
