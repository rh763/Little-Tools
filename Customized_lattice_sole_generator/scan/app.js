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
function fit(top=false){if(!orbit)return;const obj=resultObject||soleObject;if(!obj)return;const box=new THREE.Box3().setFromObject(obj),c=box.getCenter(new THREE.Vector3()),s=box.getSize(new THREE.Vector3()).length();orbit.target.copy(c);camera.position.copy(c).add(top?new THREE.Vector3(0,0,s*1.5):new THREE.Vector3(s,-s,s*.8));camera.lookAt(c);orbit.update();}
function showSole(data,ext){clearFit();dispose(soleObject);if(ext==='obj'){soleObject=new OBJLoader().parse(new TextDecoder().decode(data));soleObject.traverse(o=>{if(o.isMesh)o.material=new THREE.MeshStandardMaterial({color:0x99999f,transparent:true,opacity:.3,side:THREE.DoubleSide});});}else{soleObject=new THREE.Mesh(new STLLoader().parse(data),new THREE.MeshStandardMaterial({color:0x99999f,transparent:true,opacity:.3,side:THREE.DoubleSide}));}scene.add(soleObject);fit();updateCloud();}
function params(){const values={};for(const id of ['resolution','cell_min','cell_max','thickness_min','thickness_max','vertical','rim','smoothing','pressure_max','cutoff','uniform','scale','rotation','offset_x','offset_y','ulcer_x','ulcer_y','ulcer_radius','ulcer_strength','reduction']){const el=$(id);if(!el.checkValidity()||el.value==='')throw Error('Invalid '+id);values[id]=Number(el.value);}values.mode=$('mode').value;values.family=$('family').value;values.mirror=$('mirror').checked;values.offload=$('offload').checked;return values;}
function updateCloud(){dispose(cloud);cloud=null;if(!pressureRows.length)return;let p;try{p=params();}catch{return;}const a=p.rotation*Math.PI/180,coords=[],colors=[],max=Math.max(p.pressure_max,1),z=soleObject?new THREE.Box3().setFromObject(soleObject).max.z+1:20;
 for(const row of pressureRows){const x=row[0]*(p.mirror?-1:1),y=row[1];coords.push(p.scale*(x*Math.cos(a)-y*Math.sin(a))+p.offset_x,p.scale*(x*Math.sin(a)+y*Math.cos(a))+p.offset_y,z);const t=Math.min(row[3]/max,1);colors.push(1,.8*(1-t),.1);}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(coords,3));g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));cloud=new THREE.Points(g,new THREE.PointsMaterial({size:2,vertexColors:true}));cloud.visible=$('points').checked;scene.add(cloud);
}
const local=()=>$('compute').value==='local';
let samples=[], pressureFile=null, pressureVersion=0;
let fitting=false,activeFit=null,dirty=false;
function controls(){
 for(const el of document.querySelectorAll('#footPanel input,#footPanel select,#defaultFoot,#sole,#compute,#pressure'))el.disabled=busy||fitting;
 redraw();$('remote').hidden=$('permission').hidden=$('delete').hidden=local();$('generate').disabled=busy||dirty||fitting||!pressureFile||(!local()&&(!connected||!$('consent').checked));for(const id of ['stl','json','delete'])$(id).disabled=!metadata||busy;$('connect').disabled=busy;$('reference').disabled=$('useFoot').disabled=reset.disabled=busy||fitting;}
function base(){return $('api').value.trim().replace(/\/$/,'')||location.origin;}
async function request(path,options={}){const response=await fetch(base()+path,{...options,cache:'no-store'});if(!response.ok){let detail;try{detail=(await response.json()).detail;}catch{detail=response.statusText;}throw Error(typeof detail==='string'?detail:JSON.stringify(detail));}return response;}
async function connect(){try{await request('/api/health');connected=true;status('Engine connected. Load a sole / pressure map, then generate.');}catch(e){connected=false;status('Engine offline: '+e.message+' - this static page requires a running engine.');}controls();}
$('connect').onclick=connect;
$('api').onchange=()=>{connected=false;controls();};
async function reference(forceLocal=false){
 if(!forceLocal&&!local())return request('/api/reference');
 const r=await fetch('./resources/local_analysis/reference_geometry/sole_remeshed_main407_5mm.stl');
 if(r.ok)return r;
 const fallback=await fetch('/api/reference');if(!fallback.ok)throw Error('Reference unavailable. Select a sole file.');return fallback;
}
$('reference').onclick=async()=>{try{const r=await reference();showSole(await r.arrayBuffer(),'stl');$('sole').value='';invalidate();status('Matched reference sole loaded. Check pressure alignment in Top view.');}catch(e){status(e.message);}};
$('sole').onchange=async()=>{const file=$('sole').files[0];if(!file)return;try{if(file.size>25*1024*1024)throw Error('Sole exceeds 25 MB');showSole(await file.arrayBuffer(),file.name.split('.').pop().toLowerCase());invalidate();status('Local sole preview. Check dimensions in mm.');}catch(e){status(e.message);}};
const picker=$('pressure'), label=picker.closest('label'), note=label.nextElementSibling;
const panel=document.createElement('div'), reset=document.createElement('button');
panel.className='pressure-panel';
label.replaceChildren('Pressure CSV / x,y,z,kPa',picker);
reset.type='button';reset.textContent='Use default';
note.setAttribute('aria-live','polite');
panel.append(label,reset,note);
$('scale').closest('section').before(panel);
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
  updateCloud();controls();
 }catch(e){if(version===pressureVersion){picker.value='';note.textContent=e.message;}}
}
picker.onchange=()=>loadPressure(picker.files[0]);
reset.onclick=()=>{picker.value='';loadPressure();};
function invalidate(){
 $('generationStatus').hidden=true;
 dispose(resultObject);resultObject=null;metadata=null;meshBlob=null;controls();$('stats').replaceChildren();$('warnings').textContent='';}
for(const el of document.querySelectorAll('aside input:not([type=file]):not(#api):not(#consent),aside select'))el.addEventListener('change',()=>{invalidate();updateCloud();});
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
$('resetPressure').onclick=()=>{
 if(busy)return;
 $('mirror').checked=false;
 applyRegistration({scale:1,rotation:0,offset_x:0,offset_y:0});
 status('Pressure transform reset.');
};
$('consent').onchange=controls;$('points').onchange=()=>{if(cloud)cloud.visible=$('points').checked;};
$('wire').onchange=()=>{if(resultObject)resultObject.material.wireframe=$('wire').checked;};
$('fit').onclick=()=>fit();$('top').onclick=()=>fit(true);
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
  const data=await localMesh(p);
  metadata=data.metadata;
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
 if(activeFit)metadata.plantarFit=activeFit;
 resultObject=new THREE.Mesh(g,new THREE.MeshStandardMaterial({color:0xc5c5cd,roughness:.55,metalness:.2,wireframe:$('wire').checked}));scene.add(resultObject);fit();
 for(const [key,val] of Object.entries({triangles:metadata.triangles,watertight:metadata.watertight,components:metadata.components,'volume mm^3':metadata.volume_mm3===null?'n/a':Math.round(metadata.volume_mm3)})){const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=key;dd.textContent=String(val);$('stats').append(dt,dd);}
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
  worker.postMessage({triangles,rows:samples,p},[triangles.buffer]);
 }).finally(()=>{worker.terminate();$('cancel').hidden=true;$('cancel').onclick=null;});
}
$('compute').onchange=()=>{ $('consent').checked=false;controls();status(local()?'Local mode. Generate with the reference or your own sole.':'Connect an engine and confirm upload consent.'); };
$('compute').onchange();
loadPressure();
document.addEventListener('change',redraw);

import {mountCamera} from './foot-camera.js';
import {cleanScan,fitBlank} from './plantar.js';
mountCamera($('reference'),outputMesh);
function clearFit(){
 activeFit=null;dirty=false;
 clearFitButtons();
 $('footInfo').textContent='';
}
$('footPanel').onchange=()=>{
 dirty=true;clearFitButtons();invalidate();
 $('footInfo').textContent='Settings changed. Fit again or load another sole.';
};
function clearFitButtons(){$('blankSTL').disabled=$('cleanSTL').disabled=true;}
$('defaultFoot').onclick=()=>{$('footMesh').value='';$('footPanel').onchange();$('useFoot').click();};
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
 let source,template;
 try{
  fitting=dirty=true;clearFitButtons();invalidate();
  if(file&&!/\.(obj|stl)$/i.test(file.name))throw Error('Choose a foot STL or OBJ.');
  if(file?.size>40*1024*1024)throw Error('Foot mesh exceeds 40 MB.');
  const left=$('footSide').value==='Left';
  for(const el of $('footPanel').querySelectorAll('input[type=number]'))if(!el.checkValidity())throw Error('Check '+el.parentElement.textContent);
  info.textContent='Reading scan and sole outline...';
  const [data,stock]=await Promise.all([file?file.arrayBuffer():sampleScan(left),reference(true).then(r=>r.arrayBuffer())]);
  source=/\.obj$/i.test(file?.name)?new OBJLoader().parse(new TextDecoder().decode(data)):new THREE.Mesh(new STLLoader().parse(data));
  template=new STLLoader().parse(stock);
  const parts=[];
  source.traverse(o=>{if(o.isMesh)parts.push(o.geometry.attributes.position.array);});
  if(left!==($('footSide').value==='Left')||file!==$('footMesh').files[0])throw Error('Scan changed. Fit again.');
  const scan=cleanScan(parts,$('toeAxis').value,false,+$('weldGrid').value);
  const settings={left,size:$('footSize').value,depth:+$('meshDepth').value,sigma:+$('fitSigma').value,limit:+$('fitLimit').value,stock:+$('stockLength').value};
  const fit=fitBlank(scan,template.attributes.position.array,settings);
  const size=outputMesh(fit.positions,'use','fitted');
  activeFit={...settings,selected:fit.selected,stockLength:fit.stockLength,scanLength:scan.length,scanWidth:scan.width,axis:scan.axis,removed:scan.removed};
  $('cleanSTL').onclick=()=>outputMesh(scan.mesh,'clean','clean-foot');
  $('blankSTL').onclick=()=>download($('sole').files[0],'fitted-sole.stl');
  $('blankSTL').disabled=$('cleanSTL').disabled=false;
  if(!picker.files.length){
   $('mirror').checked=left;
   const scale=Math.round(fit.scale*100)/100;
   applyRegistration({scale,rotation:0,offset_x:Math.round(fit.center*(1-(left?-scale:scale))),offset_y:Math.round(fit.min*(1-scale))});
  }
  info.textContent=`${file?'Scan':'Sample'} ${scan.axis}: ${scan.length.toFixed(1)} x ${scan.width.toFixed(1)} mm; removed ${scan.removed} faces. Suggested ${fit.suggested||'out of range'}, using ${fit.selected}. Solid ${size} mm.`;
  if(fit.offset<3||scan.width>parseFloat(size))info.textContent+=' Warning: check overhang / insufficient clearance.';
 }catch(e){info.textContent=e.message;}
 finally{dispose(source);template?.dispose();fitting=false;controls();}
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
