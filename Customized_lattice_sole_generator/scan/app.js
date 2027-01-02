import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {STLLoader} from 'three/addons/loaders/STLLoader.js';
import {OBJLoader} from 'three/addons/loaders/OBJLoader.js';
const $=id=>document.getElementById(id);
function status(text){
 $('status').textContent=text;
 const progress=$('generationStatus');
 progress.hidden=!busy;
 progress.textContent=busy?text:'';
}
// Same files work on GitHub Pages and on the FastAPI host.
let connected=false, busy=false, job=null, meshBlob=null, metadata=null, soleObject=null, resultObject=null, cloud=null, pressureRows=[];
const scene=new THREE.Scene(), camera=new THREE.PerspectiveCamera(40,1,0.1,10000);
camera.up.set(0,0,1);
let renderer, orbit, frame;
function redraw(){
 if(!orbit||frame)return;
 frame=requestAnimationFrame(()=>{frame=null;orbit.update();renderer.render(scene,camera);});
}
try{
 renderer=new THREE.WebGLRenderer({canvas:$('gl'),antialias:true,alpha:true});
 renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));
 orbit=new OrbitControls(camera,$('gl')); orbit.enableDamping=true;
 scene.add(new THREE.HemisphereLight(0xffffff,0x555566,2));
 const light=new THREE.DirectionalLight(0xffffff,3);light.position.set(100,-200,400);scene.add(light);
 const grid=new THREE.GridHelper(500,25,0xaaaaaa,0xdddddd);grid.rotation.x=Math.PI/2;grid.position.z=-20;scene.add(grid);
 new ResizeObserver(()=>{const w=$('gl').clientWidth,h=$('gl').clientHeight;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();redraw();}).observe($('gl'));
 orbit.addEventListener('change',redraw);
 camera.position.set(280,-280,260);orbit.target.set(40,110,0);orbit.update();
}catch(e){status('3D preview unavailable: '+e.message);}
function dispose(obj){if(!obj)return;scene.remove(obj);obj.traverse(o=>{o.geometry?.dispose();if(o.material){for(const m of [].concat(o.material))m.dispose();}});}
let foot=null, footSource=null, step=0, loading=0, soleReady=false;
const pages=[...document.querySelectorAll('aside > section')],tabs=[...$('steps').children];
const legend=document.createElement('div');legend.id='legend';legend.hidden=true;$('gl').after(legend);
import {field,ramp} from './field.js';
import {align,seat,sizing,registerStock,blankShift,matchPressure,stockSide,cx,heel,pitched} from './registration.js';
import {outline} from './foot-profile.js';
import {bands} from './plantar.js';
let preview,stock,skip=false,shellObject=null;
// Solid grey before the cut, cyan after. The shell (ring + ears) is one tone darker.
const uncut=0xa4a4aa,uncutShell=0x85858c,cutBody=0x35c3cf,cutShellColor=0x168792;
const footView=[100,50,50,50,0,0];
const leftSide=()=>$('footSide').value==='Left';
const sizingNow=()=>sizing(foot.userData.scan,$('footSize').value,+$('stockLength').value);
function previewing(){return preview&&foot&&(step===0&&!$('sole').files.length||step===1||step===2&&(!activeFit||dirty));}
function displaySole(){return previewing()?preview:soleObject;}
function visibility(){
 const opacity=footView[step];
 if(foot){foot.visible=opacity>0;Object.assign(foot.material,{opacity:opacity/100,transparent:opacity<100,depthWrite:opacity===100,needsUpdate:true});}
 for(const button of $('footView').querySelectorAll('button')){const on=+button.value===opacity;button.setAttribute('aria-pressed',String(on));button.className=on?'signal':'';}
 if(resultObject)resultObject.visible=step>=4;
 if(soleObject)soleObject.visible=!(step>=4&&resultObject);
 if(preview)preview.visible=!!previewing();
 if(previewing()&&soleObject)soleObject.visible=false;
 if(shellObject)shellObject.visible=soleObject.visible;
 $('sizes').hidden=step!==1;if(step!==1)showSizes(false);
 if(cloud)cloud.visible=step>=3&&$('points').checked;
 legend.hidden=!cloud?.visible;
 soleObject?.traverse(o=>{if(o.isMesh)o.material.color.set(activeFit?cutBody:uncut);});
 redraw();
}
function showSizes(open){$('sizePanel').hidden=!open;$('sizeInfo').setAttribute('aria-expanded',String(open));}
$('sizeInfo').onclick=()=>showSizes($('sizePanel').hidden);
$('sizeClose').onclick=()=>{showSizes(false);$('sizeInfo').focus();};
function navigation(){
 const locked=busy||fitting||loading>0;
 const ready=soleReady&&pressureFile&&foot&&(step!==2||skip||activeFit&&!dirty);
 $('skipFit').disabled=locked||!!activeFit;
 for(const el of document.querySelectorAll('#autoAlign,#sizes button,#pitch,#plantarPanel input'))el.disabled=locked;
 tabs.forEach((tab,i)=>{tab.disabled=locked||i>step;tab.setAttribute('aria-current',i===step?'step':'false');});
 $('next').disabled=locked||!ready;
 $('resetPose').textContent=dirty?'Reset alignment (refit required)':'Reset alignment';
 if(dirty&&step===1)$('footPanel').open=true;$('next').hidden=step===5;$('back').disabled=locked||!step;
 $('sources').textContent=`Foot: ${footSource?.name||'not loaded'} / Sole: ${soleReady?$('sole').files[0]?.name||'reference':'not loaded'}`;
 visibility();
}
function go(i){
 if(i===step)return;
 if(i>step){
  for(const input of pages[step].querySelectorAll('input[id][type=number]')){
   if(input.id!=='stockLength')input.required=true;
   if(!input.reportValidity())return;
  }
  if(step===4&&(+$('cell_min').value>+$('cell_max').value||+$('thickness_min').value>+$('thickness_max').value))return status('Minimum cannot exceed maximum.');
 }
 if(i<step){for(const input of pages[step].querySelectorAll('input[id][type=number]'))if(input.value===''||!input.checkValidity())input.value=input.defaultValue;placeFoot();updateCloud();}
 step=i;pages.forEach((page,j)=>page.hidden=j!==i);
 $('points').parentElement.hidden=i<3;$('wire').parentElement.hidden=i!==5;
 $('make').hidden=i<4;$('points').checked=i===3;
 if(i<=2)skip=false;
 document.querySelector('aside').scrollTop=0;navigation();placeFoot();fit(i===2?'side':i===1||i===3);
 status(['Choose inputs or continue with the references.','Check toe and heel clearance from Top and Side.','Cut the selected size or keep the input sole.','Check pressure alignment in kPa.','Set lattice dimensions in mm, then generate.','Generate and inspect before export.'][i]);
 // A skipped fit never registered the map; a fit already did.
 if(i===3&&skip)placePressure();
 // Show the lattice right away instead of an empty parameter page.
 if(i>=4&&local()&&!resultObject&&!$('generate').disabled)$('generate').onclick();
}
tabs.forEach((tab,i)=>tab.onclick=()=>go(i));$('next').onclick=()=>go(step+1);$('back').onclick=()=>go(step-1);
for(const button of $('footView').querySelectorAll('button'))button.onclick=()=>{footView[step]=+button.value;visibility();};
function pose(){return {pitch:+$('pitch').value,dx:+$('footX').value,dy:+$('footY').value,dz:+$('footZ').value,yaw:+$('yaw').value};}
function placeFoot(){
 if(!foot||!soleObject)return;
 const center=new THREE.Box3().setFromObject(soleObject).getCenter(new THREE.Vector3()),p=pose();
 if(previewing()||activeFit){center.x=cx;center.y=sizingNow().cy;}
 if(foot.userData.pitch!==p.pitch){foot.userData.pitch=p.pitch;foot.userData.lift=pitched(foot.userData.scan,p.pitch).lift;}
 foot.position.set(center.x+p.dx,center.y+p.dy,p.dz+foot.userData.lift);foot.rotation.set(p.pitch*Math.PI/180,0,p.yaw*Math.PI/180,'ZYX');redraw();
}
function fit(top=false){if(!orbit)return;const obj=step>=4&&resultObject?resultObject:displaySole();if(!obj)return;const box=new THREE.Box3().setFromObject(obj);if(foot?.visible)box.expandByObject(foot);const c=box.getCenter(new THREE.Vector3()),s=box.getSize(new THREE.Vector3()).length();orbit.target.copy(c);camera.position.copy(c).add((top==='side'?new THREE.Vector3(1,0,0):top?new THREE.Vector3(0,-.00001,1):new THREE.Vector3(1,-1,.8).normalize()).multiplyScalar(s*1.6/Math.min(1,camera.aspect)));camera.lookAt(c);orbit.update();}
function showSole(data,ext){
 clearFit();dispose(soleObject);
 soleObject=ext==='obj'?new OBJLoader().parse(new TextDecoder().decode(data)):new THREE.Mesh(new STLLoader().parse(data));
 soleObject.traverse(o=>{if(o.isMesh)o.material=new THREE.MeshStandardMaterial({color:uncut,roughness:.8,side:THREE.DoubleSide});});
 scene.add(soleObject);soleReady=true;placeFoot();fit();updateCloud();
}
function params(){const values={};for(const id of ['resolution','cell_min','cell_max','thickness_min','thickness_max','vertical','rim','smoothing','pressure_max','cutoff','uniform','scale','rotation','offset_x','offset_y','ulcer_x','ulcer_y','ulcer_radius','ulcer_strength','reduction']){const el=$(id);if(!el.checkValidity()||el.value==='')throw Error('Invalid '+id);values[id]=Number(el.value);}values.mode=$('mode').value;values.family=$('family').value;values.mirror=$('mirror').checked;values.offload=$('offload').checked;return values;}
function updateCloud(){
 cloud?.material.map.dispose();dispose(cloud);cloud=null;visibility();if(!samples.length)return;
 let p;try{p=params();}catch{return;}
 if(!soleObject)return;
 cloud=field(samples,p,soleObject.userData.top??=topFaces(soleObject));scene.add(cloud);
 legend.innerHTML=`kPa<br>${Math.round(cloud.userData.top)}<div style="background:linear-gradient(to top,${ramp.join(',')})"></div>0`;visibility();
}
// Upward faces only: the map is draped on the surface the foot touches.
function topFaces(object){
 const out=[];
 object.traverse(o=>{
  if(!o.isMesh)return;
  const p=(o.geometry.index?o.geometry.toNonIndexed():o.geometry).attributes.position.array;
  for(let i=0;i<p.length;i+=9){
   const ax=p[i+3]-p[i],ay=p[i+4]-p[i+1],az=p[i+5]-p[i+2],bx=p[i+6]-p[i],by=p[i+7]-p[i+1],bz=p[i+8]-p[i+2];
   const z=ax*by-ay*bx;if(z>.3*Math.hypot(ay*bz-az*by,az*bx-ax*bz,z))for(let k=0;k<9;k++)out.push(p[i+k]);
  }
 });
 return new Float32Array(out);
}
const local=()=>$('compute').value==='local';
let samples=[], pressureFile=null, pressureVersion=0;
let fitting=false,activeFit=null,activeShell=null,dirty=false;
const shellNow=()=>local()?activeShell:null;
function controls(){
 navigation();
 for(const el of document.querySelectorAll('#footPanel input,#footPanel select,#defaultFoot,#sole,#compute,#pressure,#footMesh,#refFoot,#pose input,#resetPose'))el.disabled=busy||fitting||loading>0;
 $('solid_ears').disabled=busy||!shellNow();$('rim').disabled=busy||!!shellNow();$('matchPressure').disabled=busy||fitting||loading>0||!foot||!samples.length;
 $('boundaryNote').textContent=shellNow()?'Boundary: cut 260805 shell. Rim width is not used.':'Boundary: rim of the width above. Fit the sole in step 03 (Local) to use the 260805 shell.';
 redraw();$('remote').hidden=$('permission').hidden=$('delete').hidden=local();$('generate').disabled=busy||dirty||fitting||!pressureFile||(!local()&&(!connected||!$('consent').checked));for(const id of ['stl','json','delete'])$(id).disabled=!metadata||busy;$('connect').disabled=busy;$('reference').disabled=$('useFoot').disabled=reset.disabled=busy||fitting||loading>0;}
function base(){return $('api').value.trim().replace(/\/$/,'')||location.origin;}
async function request(path,options={}){const response=await fetch(base()+path,{...options,cache:'no-store'});if(!response.ok){let detail;try{detail=(await response.json()).detail;}catch{detail=response.statusText;}throw Error(typeof detail==='string'?detail:JSON.stringify(detail));}return response;}
async function connect(){try{await request('/api/health');connected=true;status('Engine connected. Load a sole / pressure map, then generate.');}catch(e){connected=false;status('Engine offline: '+e.message+' - check the URL, or switch Compute to Local.');}controls();}
$('connect').onclick=connect;
$('api').onchange=()=>{connected=false;controls();};
async function referenceMesh(name){
 for(const folder of ['sole solid model','local_analysis/reference_geometry']){
  const response=await fetch(`./resources/${folder}/${name}`);
  if(response.ok&&!response.headers.get('content-type')?.includes('text/html'))return response;
 }
 return null;
}
async function reference(){
 // Always try the bundled file first: a static host has no /api, even when Compute is Server.
 const r=await referenceMesh('sole_remeshed_main407_5mm.stl');
 if(r)return r;
 const fallback=await fetch('/api/reference');if(!fallback.ok)throw Error('Reference unavailable. Select a sole file.');return fallback;
}
$('reference').onclick=async()=>{loading++;controls();try{const r=await reference();showSole(await r.arrayBuffer(),'stl');$('sole').value='';invalidate();status('Matched reference sole loaded. Check pressure alignment in Top view.');}catch(e){status(e.message);}finally{loading--;controls();}};
$('sole').onchange=async()=>{const file=$('sole').files[0];if(!file)return;loading++;soleReady=false;controls();try{if(file.size>25*1024*1024)throw Error('Sole exceeds 25 MB');showSole(await file.arrayBuffer(),file.name.split('.').pop().toLowerCase());invalidate();status('Local sole preview. Check dimensions in mm.');}catch(e){status(e.message);}finally{loading--;controls();}};
const picker=$('pressure'), label=picker.closest('label'), note=label.nextElementSibling;
const panel=document.createElement('div'), reset=document.createElement('button');
panel.className='pressure-panel';
label.replaceChildren('Pressure CSV / x,y,z,kPa',picker);
reset.type='button';reset.textContent='Use default';
note.setAttribute('aria-live','polite');
panel.append(label,reset,note);
$('inputs').append(panel);
for(const paragraph of $('helpPanel').querySelectorAll('p')){
 if(paragraph.textContent.includes('synthetic demonstration data'))paragraph.textContent='2. Use the repository pressure map or upload x,y,z,kPa CSV (optional header, up to 100,000 rows). Check alignment in Top view.';
}
async function defaultPressure(){
 const name='embedded_pressure_map_x_y_z_kPa_mm.csv';
 let response=await fetch('./resources/local_analysis/reference_geometry/'+name);
 if(!response.ok)response=await fetch('/api/reference-pressure');
 if(!response.ok)throw Error('Default unavailable. Retry or select a CSV.');
 return new File([await response.blob()],name,{type:'text/csv'});
}
async function loadPressure(upload){
 const version=++pressureVersion;
 pressureFile=null;samples=[];pressureRows=[];
 note.textContent='Loading pressure...';updateCloud();invalidate();
 try{
  const file=upload||await defaultPressure();
  if(file.size>25*1024*1024)throw Error('CSV exceeds 25 MB');
  const lines=(await file.text()).replace(/^\uFEFF/,'').trim().split(/\r?\n/);
  if(version!==pressureVersion)return;
  if(lines[0].split(',').some(v=>!Number.isFinite(Number(v))))lines.shift();
  if(lines.length>100000)throw Error('CSV exceeds 100,000 rows');
  const rows=lines.map(l=>l.split(',').map(v=>v.trim()===''?NaN:Number(v)));
  if(rows.length<3||rows.some(r=>r.length!==4||r.some(v=>!Number.isFinite(v))||r[3]<0))throw Error('Expected numeric x,y,z,kPa CSV');
  pressureFile=file;samples=rows;
  pressureRows=rows.filter((_,i)=>i%Math.max(1,Math.ceil(rows.length/12000))===0);
  note.textContent=`${upload?file.name:'Repository default'} / ${rows.length} samples`;
  updateCloud();if(activeFit&&!dirty)placePressure();controls();
 }catch(e){if(version===pressureVersion){picker.value='';note.textContent=e.message;}}
}
picker.onchange=()=>loadPressure(picker.files[0]);
reset.onclick=()=>{picker.value='';loadPressure();};
function invalidate(){
 $('generationStatus').hidden=true;
 dispose(resultObject);resultObject=null;metadata=null;meshBlob=null;controls();$('stats').replaceChildren();$('warnings').textContent='';}
for(const el of document.querySelectorAll('aside input:not([type=file]):not(#api):not(#consent),aside select'))el.addEventListener('change',()=>{invalidate();updateCloud();if(step>=4)status('Settings changed. Press Generate lattice to update.');});
function applyRegistration(values){
 for(const [id,value] of Object.entries(values))$(id).value=value;
 invalidate();updateCloud();fit(true);redraw();
}
$('centerPressure').onclick=()=>{
 if(busy)return;
 if(!soleObject||!samples.length)return status('Load a sole and pressure map first.');
 try{
  const p=params(),a=p.rotation*Math.PI/180,c=p.scale*Math.cos(a),s=p.scale*Math.sin(a);
  const bounds=new THREE.Box2(),point=new THREE.Vector2();
  for(const [raw,y,,pressure] of samples){
   if(pressure<=0)continue;
   const x=p.mirror?-raw:raw;
   bounds.expandByPoint(point.set(x*c-y*s,x*s+y*c));
  }
  if(bounds.isEmpty())return status('No positive pressure samples to center.');
  const target=new THREE.Box3().setFromObject(soleObject).getCenter(new THREE.Vector3());
  bounds.getCenter(point);
  const dx=Math.round(target.x-point.x),dy=Math.round(target.y-point.y);
  if(!Number.isFinite(dx+dy)||Math.max(Math.abs(dx),Math.abs(dy))>1000)return status('Check mesh units and pressure coordinates.');
  $('points').checked=true;
  applyRegistration({offset_x:dx,offset_y:dy});
  status(`Pressure shifted to X ${dx}, Y ${dy} mm. Verify heel and toe alignment.`);
 }catch(e){status(e.message);}
};
// Register the map to the scan's contact area, then carry it along with the foot position.
function placePressure(){
 const found=foot&&samples.length?matchPressure(foot.userData.scan,samples):null;
 if(!found)return false;
 const yaw=foot.rotation.z,c=Math.cos(yaw),s=Math.sin(yaw);
 $('mirror').checked=found.mirror;
 applyRegistration({scale:found.scale.toFixed(3),rotation:(found.rotation+yaw*180/Math.PI).toFixed(1),offset_x:(c*found.x-s*found.y+foot.position.x).toFixed(1),offset_y:(s*found.x+c*found.y+foot.position.y).toFixed(1)});
 return true;
}
$('matchPressure').onclick=()=>{
 if(busy)return;
 const ok=placePressure();if(ok)$('points').checked=true;visibility();
 status(ok?'Pressure matched to the foot contact area. Verify heel, toes and side in Top view.':'Could not match this map to the foot. Set the transform by hand.');
};
$('resetPressure').onclick=()=>{
 if(busy)return;
 $('mirror').checked=false;
 applyRegistration({scale:1,rotation:0,offset_x:0,offset_y:0});
 status('Pressure transform reset.');
};
$('consent').onchange=controls;$('points').onchange=()=>{visibility();};
$('wire').onchange=()=>{if(resultObject)resultObject.material.wireframe=$('wire').checked;};
$('side').onclick=()=>{fit('side');redraw();};$('fit').onclick=()=>fit();$('top').onclick=()=>fit(true);
$('help').onclick=()=>{$('helpPanel').hidden=!$('helpPanel').hidden;$('help').setAttribute('aria-expanded',String(!$('helpPanel').hidden));};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
$('generate').onclick=async()=>{
 if(busy||!pressureFile)return;
 try{const p=params();if(!local()&&(!connected||!$('consent').checked))throw Error('Connect engine and consent first');busy=true;invalidate();controls();
 // Inputs cannot change while the job is running; server and local preview stay registered.
 for(const el of document.querySelectorAll('aside input,aside select'))el.disabled=true;
 let g;
 if(local()){
  if(!$('sole').files.length&&!soleObject)showSole(await (await reference()).arrayBuffer(),'stl');
  if(activeShell)p.solid_ears=$('solid_ears').checked;
  const data=await localMesh(p);
  metadata=data.metadata;metadata.boundary=activeShell?'260805 shell':'rim';
  if(p.mode==='pressure')metadata.pressure_source=picker.files.length?'uploaded':'repository default';
  g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.BufferAttribute(data.positions,3));
  g.setIndex(new THREE.BufferAttribute(data.indices,1));g.computeVertexNormals();
 }else{
 if(job){try{await request('/api/jobs/'+job,{method:'DELETE'});}catch{}job=null;}
 const data=new FormData();data.append('parameters',JSON.stringify(p));if($('sole').files[0])data.append('sole',$('sole').files[0]);data.append('pressure',pressureFile);
 job=(await(await request('/api/jobs',{method:'POST',body:data})).json()).id;
 const started=Date.now();let result;
 while(true){result=await(await request('/api/jobs/'+job)).json();status('Mesh job: '+result.status+' / '+Math.round((Date.now()-started)/1000)+' s');if(result.status==='error')throw Error(result.error);if(result.status==='done')break;if(Date.now()-started>15*60*1000)throw Error('Polling timed out. Server job may still be running.');await sleep(1500);}
 meshBlob=await(await request('/api/jobs/'+job+'/mesh')).blob();metadata=result.metadata;
 g=new STLLoader().parse(await meshBlob.arrayBuffer());
 }
 metadata.footPose=pose();if(activeFit)metadata.plantarFit=activeFit;
 resultObject=new THREE.Mesh(g,new THREE.MeshStandardMaterial({color:cutBody,roughness:.7,metalness:0,wireframe:$('wire').checked}));scene.add(resultObject);fit();
 for(const [key,val] of Object.entries({triangles:metadata.triangles,watertight:metadata.watertight,components:metadata.components,'volume mm^3':metadata.volume_mm3===null?'n/a':Math.round(metadata.volume_mm3),...(metadata.relative_density?{'solid fraction':Math.round(100*metadata.relative_density)+'%'}:{})})){const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=key;dd.textContent=String(val);$('stats').append(dt,dd);}
 $('warnings').textContent=metadata.warnings.join('\n');status('Mesh ready. Export STL + parameters, and inspect before fabrication.');
 }catch(e){status('Generation error: '+e.message);}finally{busy=false;for(const el of document.querySelectorAll('aside input,aside select'))el.disabled=false;controls();}
};
function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
import {STLExporter} from 'three/addons/exporters/STLExporter.js';
$('stl').onclick=()=>download(meshBlob||new Blob([new STLExporter().parse(resultObject,{binary:true})]),'lattice-sole.stl');
$('json').onclick=()=>download(new Blob([JSON.stringify(metadata,null,2)],{type:'application/json'}),'lattice-sole-parameters.json');
$('delete').onclick=async()=>{try{await request('/api/jobs/'+job,{method:'DELETE'});job=null;invalidate();status('Server result deleted.');}catch(e){status(e.message);}};
function localMesh(p){
 const parts=[];let length=0;
 soleObject.traverse(o=>{if(o.isMesh){const a=o.geometry.attributes.position.array;parts.push(a);length+=a.length;}});
 const triangles=new Float32Array(length);let offset=0;
 for(const a of parts){triangles.set(a,offset);offset+=a.length;}
 const worker=new Worker(new URL('./local-worker.js',import.meta.url));
 $('cancel').hidden=false;status('Sampling implicit sole...');
 return new Promise((resolve,reject)=>{
  $('cancel').onclick=()=>reject(Error('Cancelled'));
  worker.onerror=e=>reject(Error(e.message||'Local worker unavailable'));
  worker.onmessage=({data})=>{
   if(data.error)reject(Error(data.error));
   else if(data.progress!==undefined)status(typeof data.progress==='number'?`Implicit layers: ${data.progress}%`:data.progress);
   else resolve(data);
  };
  worker.postMessage({triangles,shell:activeShell,rows:samples,p},[triangles.buffer]);
 }).finally(()=>{worker.terminate();$('cancel').hidden=true;$('cancel').onclick=null;});
}
$('compute').onchange=()=>{ $('consent').checked=false;controls();status(local()?'Local mode. Generate with the reference or your own sole.':'Connect an engine and confirm upload consent.'); };
$('compute').onchange();
loadPressure();
document.addEventListener('change',redraw);

import {mountCamera} from './foot-camera.js';
import {cleanScan} from './plantar.js';
mountCamera($('reference'),outputMesh);
function clearFit(){
 activeFit=activeShell=null;dirty=false;dispose(shellObject);shellObject=null;
 clearFitButtons();
 $('footInfo').textContent='';
}
$('skipFit').onclick=()=>{skip=true;go(3);};
$('plantarPanel').onchange=$('footPanel').onchange=()=>{
 dirty=!!activeFit;clearFitButtons();refreshSize();invalidate();placeFoot();
 $('footInfo').textContent=dirty?'Settings changed. Fit again or load another sole.':'Apply fit to create a new sole.';
};
function clearFitButtons(){$('blankSTL').disabled=$('cleanSTL').disabled=true;}
async function loadFoot(file,sample=true){
 const fixedSample=!file&&sample&&$('footSide').value==='Right fixed';
 $('pitch').value=$('pitch').defaultValue;$('meshDepth').value=$('meshDepth').defaultValue;$('footSize').value='auto';$('stockLength').value='';
 loading++;dispose(foot);foot=footSource=null;controls();
 try{
  if(file?.size>40*1024*1024)throw Error('Foot mesh exceeds 40 MB.');
  const reference=!file&&!sample;
  let data;
  if(reference){
   const r=await referenceMesh('foot_main1105_bare_foot_example_as_imported.stl');
   if(!r)throw Error('Reference foot unavailable. Choose a mesh.');data=await r.arrayBuffer();
  }else data=file?await file.arrayBuffer():await sampleScan($('footSide').value==='Left');
  const source=/\.obj$/i.test(file?.name)?new OBJLoader().parse(new TextDecoder().decode(data)):new THREE.Mesh(new STLLoader().parse(data));
  const parts=[];source.traverse(o=>{if(o.isMesh)parts.push(o.geometry.attributes.position.array);});
  dispose(source);
  // The embedded example is in cm with toes pointing toward -Y.
  if(reference)for(const part of parts)for(let j=0;j<part.length;j++)part[j]*=10;
  footSource={parts,name:file?.name||(reference?'reference (cm to mm)':'sample '+$('footSide').value)};
  $('toeAxis').value=reference?'-Y':fixedSample?'+X':'auto';if(reference)$('footSide').value='Right';
  for(const input of $('pose').querySelectorAll('input'))input.value=0;
  previewFoot();autoPose();if(activeFit)dirty=true;invalidate();fit();status('Inspect the foot and sole before continuing.');
 }catch(e){status(e.message);}finally{loading--;controls();}
}
function previewFoot(){
 dispose(foot);foot=null;
 const scan=cleanScan(footSource.parts,$('toeAxis').value,false,+$('weldGrid').value);
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(scan.mesh.slice(),3));g.translate(0,-scan.length/2,0);g.computeVertexNormals();
 foot=new THREE.Mesh(g,new THREE.MeshStandardMaterial({color:0x111111,roughness:.6,metalness:0,side:THREE.DoubleSide}));
 foot.userData.scan=scan;scene.add(foot);refreshSize();placeFoot();
}
$('footMesh').onchange=()=>loadFoot($('footMesh').files[0]);
$('refFoot').onclick=()=>{$('footMesh').value='';$('footSide').value='Right fixed';loadFoot();};
// Without an uploaded scan, switch the sample too so foot and sole stay on the same side.
$('footSide').onchange=()=>{if(!$('footMesh').files.length)loadFoot(null,true);};
$('defaultFoot').onclick=()=>{$('footMesh').value='';loadFoot(null,true);};
$('pose').oninput=()=>{placeFoot();if(activeFit){dirty=true;clearFitButtons();$('footInfo').textContent='Apply fit again after moving the foot.';}invalidate();};
$('pitch').oninput=()=>$('pose').oninput();
$('resetPose').onclick=()=>{$('pitch').value=$('pitch').defaultValue;$('autoAlign').onclick();};
for(const id of ['toeAxis','weldGrid'])$(id).onchange=()=>{try{previewFoot();}catch(e){status(e.message);}controls();};
async function sampleScan(left){
 const fixed=$('footSide').value==='Right fixed';
 const name=left?'202606111324l.stl':fixed?'202606111324r_fixed.stl':'202606111324r.stl';
 let r=await fetch('./resources/feet%20scan/'+name);
 if(!r.ok)r=await fetch(left?'/api/reference-foot-left':fixed?'/api/reference-foot':'/api/reference-foot-raw');
 if(!r.ok)throw Error('Sample unavailable. Choose a foot STL or OBJ.');
 return r.arrayBuffer();
}
$('useFoot').onclick=async()=>{
 const info=$('footInfo'),file=$('footMesh').files[0];
 if(busy||fitting)return;
 let template;
 try{
  fitting=true;dirty=!!activeFit;clearFitButtons();invalidate();
  if(file&&!/\.(obj|stl)$/i.test(file.name))throw Error('Choose a foot STL or OBJ.');
  if(file?.size>40*1024*1024)throw Error('Foot mesh exceeds 40 MB.');
  if(!preview)throw Error('260805 sole and shell unavailable. Reload the page.');
  const left=$('footSide').value==='Left';
  for(const el of $('plantarPanel').querySelectorAll('input[type=number]'))if(!el.checkValidity())throw Error('Check '+el.parentElement.textContent);
  info.textContent='Sampling aligned plantar surface...';
  const input=$('stockFile').files[0];
  const buffer=input?await input.arrayBuffer():await stockData();
  template=new STLLoader().parse(buffer);
  const scan=foot.userData.scan;
  const fit={...sizingNow(),center:cx,min:heel};fit.stockLength=fit.length;fit.offset=(fit.length-scan.length)/2;
  const settings={...pose(),left,cy:fit.cy,size:$('footSize').value,depth:+$('meshDepth').value,sigma:+$('fitSigma').value,limit:+$('fitLimit').value,stock:fit.length,source:input?.name||'270101_Sole.stl'};
  const blank=registerStock(template.attributes.position.array,fit,left,settings.depth,blankShift);
  const [sole,shell]=preview.children.map(o=>registerStock(o.geometry.attributes.position.array.slice(),fit,left,settings.depth));
  // The same foot surface trims the body (260805 + uncut 270101) and the shell.
  const cut=await cutStock(blank,sole,scan,settings);
  info.textContent='Cutting shell...';
  const cutShell=await cutStock(shell,blank,scan,settings,'shell');
  fit.positions=cut.positions;
  const size=outputMesh(fit.positions,'use','fitted');
  activeFit={...settings,selected:fit.selected,stockLength:fit.stockLength,scanLength:scan.length,scanWidth:scan.width,axis:scan.axis,removed:scan.removed,thinnest:cut.thinnest,pierced:cut.pierced};
  activeShell=cutShell.positions;
  shellObject=solidMesh(activeShell.slice(),cutShellColor,true);scene.add(shellObject);
  $('cleanSTL').onclick=()=>outputMesh(scan.mesh,'clean','clean-foot');
  $('blankSTL').onclick=()=>download($('sole').files[0],'fitted-sole.stl');
  $('blankSTL').disabled=$('cleanSTL').disabled=false;
  placeFoot();const matched=placePressure();
  info.textContent=`${file?'Scan':'Sample'} ${scan.axis}: ${scan.length.toFixed(1)} x ${scan.width.toFixed(1)} mm; removed ${scan.removed} faces. Suggested ${fit.suggested||'out of range'}, using ${fit.selected}. Solid ${size} mm.`;
  if(cut.thinnest!==null)info.textContent+=` Thinnest cut area about ${cut.thinnest.toFixed(1)} mm.`;
  if(!matched)info.textContent+=' Warning: pressure not matched, set it by hand in step 04.';
  if(cut.pierced>=5)info.textContent+=` Warning: foot cuts through the sole over about ${Math.round(cut.pierced)} mm2. Raise Z or Base.`;
  else if(cut.thinnest!==null&&cut.thinnest<5)info.textContent+=' Warning: under 5 mm left for lattice. Raise Z or Base.';
  if(fit.offset<3||scan.width>parseFloat(size))info.textContent+=' Warning: check overhang / insufficient clearance.';
 }catch(e){info.textContent=e.message;}
 finally{template?.dispose();fitting=false;controls();placeFoot();fit('side');}
};
function outputMesh(positions,action,source='photo'){
 if(busy||(fitting&&source!=='fitted'))throw Error('Wait for generation to finish.');
 const geometry=new THREE.BufferGeometry();
 geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));
 geometry.computeBoundingBox();
 const size=geometry.boundingBox.getSize(new THREE.Vector3()).toArray().map(n=>n.toFixed(1)).join(' x ');
 const mesh=new THREE.Mesh(geometry);
 const binary=new STLExporter().parse(mesh,{binary:true});
 geometry.dispose();mesh.material.dispose();
 const file=new File([binary],action==='foot'?'estimated-foot.stl':`${source}-sole.stl`,{type:'model/stl'});
 if(action==='use'){
  const transfer=new DataTransfer();transfer.items.add(file);
  $('sole').files=transfer.files;
  $('compute').value='local';$('compute').onchange();
  invalidate();showSole(binary.buffer,'stl');redraw();
  status('Sole loaded locally. Verify scale and pressure registration.');
 }else download(file,file.name);
 return size;
}
$('fit').addEventListener('click',redraw);$('top').addEventListener('click',redraw);

async function stockData(){
 const response=await referenceMesh('270101_Sole.stl');
 if(response)return response.arrayBuffer();
 throw Error('270101_Sole.stl missing. Select the local blank above. Preview geometry is never substituted.');
}
function cutStock(triangles,extra,scan,settings,part){
 const worker=new Worker(new URL('./local-worker.js',import.meta.url),{type:'module'});
 return new Promise((resolve,reject)=>{
  worker.onerror=e=>reject(Error(e.message));
  worker.onmessage=({data})=>{
   if(data.error)return reject(Error(data.error));
   if(!data.indices)return;
   const {indices,positions}=data;
   if(indices.length>1500000)return reject(Error('Cut exceeds local mesh limit.'));
   resolve({thinnest:data.thinnest,pierced:data.pierced,positions:Float32Array.from({length:indices.length*3},(_,i)=>positions[3*indices[Math.floor(i/3)]+i%3])});
  };
  worker.postMessage({triangles,extra,rows:[],p:{scan,settings,part,resolution:.8,mode:'uniform',uniform:0,cell_min:10,cell_max:10}});
 }).finally(()=>worker.terminate());
}
function refreshSize(){
 if(!foot||!preview)return;
 const f=sizingNow(),s=f.length/stock.length;
 preview.scale.set(stockSide(leftSide())*s,s,s);
 preview.position.set(cx,f.cy,-(+$('meshDepth').value||16));
 for(const button of $('sizes').querySelectorAll('button[value]')){
  const selected=button.value===f.selected&&!$('stockLength').value;
  button.setAttribute('aria-pressed',String(selected));button.className=selected?'signal':'';
 }
 $('fitReadout').textContent=`Foot ${foot.userData.scan.length.toFixed(1)} mm / suggested ${f.suggested||'outside range'} / sole ${f.length.toFixed(1)} mm`+(f.length<foot.userData.scan.length?' / too short':'');redraw();
}
for(const size of Object.keys(bands)){
 const button=document.createElement('button');button.style.display='block';button.style.width='100%';button.value=button.textContent=size;
 button.onclick=()=>{$('stockLength').value='';$('footSize').value=size;$('footPanel').onchange();};$('sizes').append(button);
}
// The shell's outer wall lies on the sole's surface: pull it forward so it shows.
function solidMesh(source,color,front){
 let g=source;
 if(!g.isBufferGeometry){g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(source,3));g.computeVertexNormals();}
 return new THREE.Mesh(g,new THREE.MeshStandardMaterial({color,roughness:.8,side:THREE.DoubleSide,polygonOffset:front,polygonOffsetFactor:-1,polygonOffsetUnits:-4}));
}
// Position, yaw and base height for the tilt in the Pitch field (3 deg forward by default).
function autoPose(){
 if(!stock||!foot)return;
 const size=sizingNow(),values=align(foot.userData.scan,stock,size,leftSide());
 const depth=seat(foot.userData.scan,preview.children[0].geometry.attributes.position.array,size,leftSide(),{...values,pitch:+$('pitch').value});
 if(depth!==null)values.meshDepth=depth;
 for(const [id,value] of Object.entries(values))$(id).value=value;
 refreshSize();placeFoot();
}
$('autoAlign').onclick=()=>{
 if(!stock||!foot)return status('260805 preview or scan unavailable.');
 try{
  autoPose();$('pose').oninput();fit(true);status('Check heel, arch and toe clearance from Side.');
 }catch(e){status(e.message);}
};
async function loadPreview(){
 loading++;controls();
 try{
  const group=new THREE.Group();
  for(const name of ['260805_Sole','260805_Sole Shell']){
   const response=await fetch(`./resources/sole solid model/${name}.stl`);
   if(!response.ok)throw Error('260805 preview unavailable');
   const g=new STLLoader().parse(await response.arrayBuffer());
   if(!group.children.length){
    stock=outline([g.attributes.position.array]);g.computeBoundingBox();
    stock.center=g.boundingBox.getCenter(new THREE.Vector3()).x;stock.bottom=g.boundingBox.min.z;
    const width=g.boundingBox.max.x-g.boundingBox.min.x;
    for(const cell of document.querySelectorAll('#sizePanel [data-size]')){
     const {length}=sizing({length:0},cell.dataset.size);
     cell.textContent=`${length.toFixed(0)} x ${(width*length/stock.length).toFixed(0)}`;
    }
   }
   g.translate(-stock.center,-stock.min-stock.length/2,-stock.bottom);
   group.add(solidMesh(g,group.children.length?uncutShell:uncut,group.children.length>0));
  }
  preview=group;scene.add(preview);refreshSize();autoPose();
 }catch(e){stock=null;status(e.message);}finally{loading--;controls();}
}
Promise.all([$('reference').onclick(),loadFoot(),loadPreview()]).then(()=>{if(soleReady&&foot)fit();});
