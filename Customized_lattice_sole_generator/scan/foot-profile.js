// Both views run heel to toe along image X. Keep only the largest foreground island.
export function profile({width:w,height:h,data}, threshold) {
  const mask=new Uint8Array(w*h), queue=new Int32Array(w*h);
  for(let i=0;i<mask.length;i++) {
    const k=4*i;
    mask[i]=data[k+3]>128 && (data[k]+2*data[k+1]+data[k+2])/4>threshold;
  }
  let best=[];
  for(let i=0;i<mask.length;i++) {
    if(!mask[i]) continue;
    let count=0;
    function visit(j){if(mask[j]){mask[j]=0;queue[count++]=j;}}
    visit(i);
    for(let k=0;k<count;k++) {
      const j=queue[k];
      if(j%w) visit(j-1);
      if(j%w<w-1) visit(j+1);
      visit(j-w); visit(j+w);
    }
    if(count>best.length) best=queue.slice(0,count);
  }
  const low=new Int32Array(w).fill(h), high=new Int32Array(w).fill(-1);
  let start=w,end=-1;
  for(const j of best){
    const x=j%w,y=Math.floor(j/w);
    start=Math.min(start,x); end=Math.max(end,x);
    low[x]=Math.min(low[x],y); high[x]=Math.max(high[x],y);
  }
  const span=end-start+1;
  if(span<60 || best.length<span*span*.04 || start===0 || end===w-1 || low.includes(0) || high.includes(h-1))
    throw Error('Isolate one horizontal foot with a dark margin on all sides. Adjust threshold or retake.');
  // Smooth the envelope, bridging toe gaps rather than modeling separate toes.
  const radius=Math.max(1,Math.round(span/150));
  const rows=[];
  for(let x=start;x<=end;x++){
    let a=0,b=0,n=0;
    for(let j=Math.max(start,x-radius);j<=Math.min(end,x+radius);j++){
      a+=low[j]; b+=high[j]+1; n++;
    }
    rows.push([a/n,b/n]);
  }
  return {start,rows};
}

// Intersect triangle edges with Y slices. Negate X for loft's image coordinates.
export function meshSole(parts,thickness,steps=128){
  const {plan,length}=outline(parts,steps);
  return loft(plan,null,length,thickness,steps);
}
export function outline(parts,steps=128){
  let min=Infinity,max=-Infinity;
  for(const p of parts){
    if(p.length%9)throw Error('Expected triangle faces.');
    for(let i=0;i<p.length;i+=3){
      if(!Number.isFinite(p[i]+p[i+1]+p[i+2]))throw Error('Invalid mesh coordinates.');
      min=Math.min(min,p[i+1]);max=Math.max(max,p[i+1]);
    }
  }
  const length=max-min;
  if(!(length>=80 && length<=400))throw Error('Expected foot length 80-400 mm along Y.');
  const plan=Array.from({length:steps+1},()=>[Infinity,-Infinity]);
  const scale=plan.length/length;
  for(const p of parts)for(let i=0;i<p.length;i+=3){
    const j=i%9===6?i-6:i+3;
    const a=(p[i+1]-min)*scale,b=(p[j+1]-min)*scale;
    for(let k=Math.ceil(Math.min(a,b)-.5);k+.5<Math.max(a,b);k++){
      const x=-(p[i]+(p[j]-p[i])*(k+.5-a)/(b-a))*scale;
      plan[k][0]=Math.min(plan[k][0],x);plan[k][1]=Math.max(plan[k][1],x);
    }
  }
  if(plan.some(([a,b])=>!(a<b)))throw Error('Incomplete footprint. Use a single connected foot mesh.');
  return {plan,length,min,rows:plan.map(([a,b])=>[-b/scale,-a/scale])};
}

// Loft closed rings along +Y. Side silhouette supplies Z extrema, not plantar depth.
export function loft(plan,side,length,thickness,steps){
  const sample=(rows,t)=>rows[Math.round(t*(rows.length-1))];
  const bounds=rows=>[Math.min(...rows.map(r=>r[0])),Math.max(...rows.map(r=>r[1]))];
  const [top,bottom]=bounds(plan), scale=length/plan.length;
  const width=(bottom-top)*scale;
  if(!(length>=80 && length<=400 && thickness>=3 && thickness<=60 && [64,128,256].includes(steps)))
    throw Error('Check measured length, thickness and detail.');
  if(width<length*.18 || width>length*.7) throw Error('Check plantar outline and orientation.');
  const floor=side && bounds(side)[1];
  const vertices=[], count=side?32:4;
  let previous;
  function cap(ring,reverse){
    for(let j=1;j<count-1;j++) vertices.push(...ring[0],...ring[reverse?j+1:j],...ring[reverse?j:j+1]);
  }
  for(let i=0;i<=steps;i++){
    const t=i/steps,y=t*length,[a,b]=sample(plan,t);
    const left=(bottom-b)*scale,right=(bottom-a)*scale;
    let ring;
    if(side){
      const [u,v]=sample(side,t), s=length/side.length;
      ring=Array.from({length:count},(_,j)=>{
        const angle=2*Math.PI*j/count;
        return [(left+right+(right-left)*Math.cos(angle))/2,y,(floor-(u+v)/2+(v-u)*Math.sin(angle)/2)*s];
      });
    }else ring=[[left,y,0],[right,y,0],[right,y,thickness],[left,y,thickness]];
    if(!previous) cap(ring,false);
    else for(let j=0;j<count;j++){
      const k=(j+1)%count;
      vertices.push(...previous[j],...ring[j],...ring[k],...previous[j],...ring[k],...previous[k]);
    }
    previous=ring;
  }
  cap(previous,true);
  return new Float32Array(vertices);
}
