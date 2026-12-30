import {profile,loft} from './foot-profile.js';

export function mountCamera(anchor,output){
  const panel=document.createElement('details');
  panel.innerHTML=`<summary style="cursor:pointer">Photo to foot / sole Â· beta</summary>
    <p>Photos stay on this device. Use a matte black backdrop, diffuse light and a dark cuff to hide the leg. Frame one foot with clear margins. Shoot square-on, heel left, toes right; side view with sole down. Avoid mirrored photos.</p>
    <p>Check both cyan outlines. This estimates an envelope, not a depth scan. No individual toes, measured arch or pressure. Verify dimensions before prototyping.</p>
    <div class="views"></div>
    <label>Measured heel to longest toe (mm)<input name="length" type="number" min="80" max="400" step="any" required></label>
    <label>Flat sole thickness (mm)<input name="depth" type="number" min="3" max="60" step="any" value="16" required></label>
    <label>Length segments<select><option>64</option><option selected>128</option><option>256</option></select></label>
    <button type="button" data-action="use">Use flat sole for lattice</button>
    <button type="button" data-action="sole">Save sole STL</button>
    <button type="button" data-action="foot">Save estimated foot STL Â· both views</button>
    <button type="button" data-action="clear">Clear photos</button><p role="status"></p>`;
  anchor.after(panel);
  const message=panel.querySelector('[role=status]');
  panel.addEventListener('change',e=>e.stopPropagation());
  const views=['Plantar','Side'].map(name=>{
    const box=document.createElement('div');
    box.innerHTML=`<strong>${name}</strong>
      <label>Camera<input type="file" accept="image/*" capture="environment"></label>
      <label>Library<input type="file" accept="image/*"></label>
      <canvas hidden style="width:100%;height:auto"></canvas>
      <label>Background threshold<input type="range" min="5" max="245" value="65"></label>
      <button type="button">Rotate 90Â°</button><p role="status"></p>`;
    panel.querySelector('.views').append(box);
    const canvas=box.querySelector('canvas'), ctx=canvas.getContext('2d');
    const info=box.querySelector('p'), slider=box.querySelector('[type=range]');
    let image,rows,version=0,turn=0;
    function draw(){
      rows=null; message.textContent='';
      if(!image)return;
      canvas.width=turn%2?image.height:image.width;
      canvas.height=turn%2?image.width:image.height;
      canvas.hidden=false;
      ctx.save();ctx.translate(canvas.width/2,canvas.height/2);ctx.rotate(turn*Math.PI/2);
      ctx.drawImage(image,-image.width/2,-image.height/2);ctx.restore();
      try{
        const shape=profile(ctx.getImageData(0,0,canvas.width,canvas.height),+slider.value);
        rows=shape.rows;
        ctx.fillStyle='#00ffff';
        rows.forEach(([a,b],i)=>{ctx.fillRect(shape.start+i,a,1,3);ctx.fillRect(shape.start+i,b-3,1,3);});
        info.textContent='Check outline before use.';
      }catch(e){info.textContent=e.message;}
    }
    function clear(){
      version++; image=rows=null; turn=0; canvas.hidden=true; canvas.width=1; info.textContent='';
    }
    slider.oninput=draw;
    box.querySelector('button').onclick=()=>{turn=(turn+1)%4;draw();};
    for(const input of box.querySelectorAll('[type=file]')) input.onchange=async()=>{
      const file=input.files[0]; if(!file)return;
      input.value=''; clear();message.textContent='';
      const id=version,url=URL.createObjectURL(file);
      try{
        const img=new Image();img.src=url;await img.decode();if(id!==version)return;
        const s=Math.min(1,800/Math.max(img.naturalWidth,img.naturalHeight));
        image=document.createElement('canvas');image.width=Math.round(img.naturalWidth*s);image.height=Math.round(img.naturalHeight*s);
        image.getContext('2d').drawImage(img,0,0,image.width,image.height);draw();
      }catch{if(id===version){clear();info.textContent='Cannot read image. Try JPEG or PNG.';}}
      finally{URL.revokeObjectURL(url);}
    };
    return {clear,get rows(){return rows;}};
  });
  for(const button of panel.querySelectorAll('[data-action]')) button.onclick=()=>{
    const action=button.dataset.action;
    if(action==='clear'){views.forEach(v=>v.clear());message.textContent='Photos cleared.';return;}
    try{
      const plan=views[0].rows,side=action==='foot'?views[1].rows:null;
      if(!plan || (action==='foot'&&!side)) throw Error('Missing valid plantar or required side outline.');
      const length=+panel.querySelector('[name=length]').value;
      const positions=loft(plan,side,length,+panel.querySelector('[name=depth]').value,+panel.querySelector('select').value);
      const size=output(positions,action);
      message.textContent=`Estimated X Ã Y Ã Z: ${size} mm. ${action==='use'?'Check pressure alignment before generating.':''}`;
    }catch(e){message.textContent=e.message;}
  };
}
