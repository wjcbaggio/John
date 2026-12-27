'use strict';
const $=id=>document.getElementById(id), G=window.PanoGeometry, canvas=$('pano'), wrap=$('canvasWrap'), ctx=canvas.getContext('2d',{alpha:false});
const presets=[
 {id:'sofa',name:'沙发',w:2.20,d:.90,h:.85,color:'#b7a99a',icon:'<rect x="3" y="8" width="26" height="11" rx="2"/><path d="M6 8V5h20v3M7 12h18M5 19v3m22-3v3M9 8v6m14-6v6"/>'},
 {id:'table',name:'餐桌',w:1.60,d:.85,h:.75,color:'#aa8060',icon:'<path d="M3 7h26v4H3zM7 11v11m18-11v11"/>'},
 {id:'bed',name:'床',w:1.80,d:2.10,h:.90,color:'#b9ad9d',icon:'<path d="M3 4h4v15m0-10h22v10H3m0 0v4m26-4v4M7 11h9v5H7"/>'},
 {id:'chair',name:'椅子',w:.50,d:.52,h:.90,color:'#7e8b79',icon:'<path d="M9 3h14v10H9zm0 10h14v4H9m0 0v6m14-6v6"/>'},
 {id:'cabinet',name:'储物柜',w:.80,d:.60,h:2.40,color:'#b19b7f',icon:'<rect x="6" y="2" width="20" height="21"/><path d="M16 2v21m-4-12v3m8-3v3"/>'},
 {id:'display',name:'玻璃展示柜',w:1.10,d:.45,h:2.40,color:'#85674f',icon:'<rect x="6" y="2" width="20" height="21" rx="3"/><path d="M8 9h16M8 16h16M16 2v21M9 4l5 4"/>'}
];
let rooms=[], room=7, yaw=0,pitch=-.03,fov=64,faces=null,faceSize=256,originalSize=256,loadSeq=0,objects=[],current=null,armed=null,show=true,drag=null,raf=0;const touch=new Map(),imageCache=new Map();
let saved={};try{saved=JSON.parse(localStorage.getItem('home360-v1')||'{}')||{}}catch{}
let state=saved.rooms||{};let cameraHeights=saved.heights||{};let roomViews=saved.views||{};
const height=()=>Number(cameraHeights[room]||1.50), clamp=G.clamp;
function save(){
 state[room]=objects;roomViews[room]={yaw,pitch,fov};
 try{localStorage.setItem('home360-v1',JSON.stringify({rooms:state,heights:cameraHeights,views:roomViews}));$('saveStatus').textContent='已保存到本机浏览器'}catch{$('saveStatus').textContent='浏览器空间不足，本次修改仍显示；可先保存画面。'}
}
function formatRoom(i){return String(i+1).padStart(2,'0')}
function notify(t){$('statusline').textContent=t||'拖动看四周 · 双指或按钮缩放'}
function renderSoon(fast=false){if(raf)cancelAnimationFrame(raf);raf=requestAnimationFrame(()=>{raf=0;render(fast)})}
function getImage(path){return new Promise((resolve,reject)=>{const im=new Image();im.onload=()=>resolve(im);im.onerror=()=>reject(new Error('image load'));im.src=path})}
async function loadRoom(i){
 if(!rooms[i])return;
 if(faces)save();
 const seq=++loadSeq; room=i; faces=null;armed=null; current=null;show=true;
 $('toggleFurniture').setAttribute('aria-pressed','true');$('toggleFurniture').textContent='隐藏家具';
 objects=Array.isArray(state[room])?state[room]:[];
 const v=roomViews[room];yaw=Number.isFinite(v?.yaw)?v.yaw:G.rad(rooms[i].defaultYaw||0);pitch=Number.isFinite(v?.pitch)?v.pitch:-.12;fov=Number.isFinite(v?.fov)?v.fov:(rooms[i].defaultFov||64);
 $('roomName').textContent=rooms[i].name;$('roomNumber').textContent=formatRoom(i);$('roomPicker').value=i;$('cameraHeight').value=Math.round(height()*100);$('loading').hidden=false;$('loading').textContent='正在读取原始全景…';
 document.querySelectorAll('#rooms button').forEach(b=>b.setAttribute('aria-current',String(Number(b.dataset.room)===i)));
 $('placementHint').hidden=true;notify();updateEditor();
 try{
  let source=rooms[i], bitmaps=[], hd=false;
  if(source.faces){
   try{let imgs=await Promise.all(source.faces.map(getImage));if(seq!==loadSeq)return;
    originalSize=imgs[0].naturalWidth;const mobile=matchMedia('(max-width:850px)').matches;const size=Math.min(originalSize,mobile?1536:1792);
    const c=document.createElement('canvas');c.width=size;c.height=size;const cx=c.getContext('2d',{willReadFrequently:true});
    for(const im of imgs){if(im.naturalWidth!==originalSize||im.naturalHeight!==originalSize)throw Error('face mismatch');cx.clearRect(0,0,size,size);cx.drawImage(im,0,0,size,size);bitmaps.push(cx.getImageData(0,0,size,size).data)}
    c.width=c.height=1;faceSize=size;hd=true;
   }catch(e){bitmaps=[]}
  }
  if(!hd){
   const im=await getImage(source.cube);if(seq!==loadSeq)return;const size=im.naturalWidth;if(im.naturalHeight!==6*size)throw Error('unexpected cubemap');
   const c=document.createElement('canvas');c.width=size;c.height=size;const cx=c.getContext('2d',{willReadFrequently:true});
   for(let j=0;j<6;j++){cx.clearRect(0,0,size,size);cx.drawImage(im,0,j*size,size,size,0,0,size,size);bitmaps.push(cx.getImageData(0,0,size,size).data)}
   c.width=c.height=1;faceSize=originalSize=size;
  }
  if(seq!==loadSeq)return;faces=bitmaps;$('quality').textContent=hd?'高清原图 · 每面 '+originalSize+' px':'原始预览 · 每面 '+originalSize+' px';$('loading').hidden=true;
  for(let o of objects)if(o.photo&&!imageCache.has(o.photo))getImage(o.photo).then(im=>{imageCache.set(o.photo,im);renderSoon()}).catch(()=>{});
  renderSoon();save();
 }catch(e){if(seq!==loadSeq)return;$('loading').textContent='全景读取失败。切换房间或点此重试。';$('quality').textContent='加载失败';}
}
function drawPhoto(w,h){
 const px=ctx.createImageData(w,h),d=px.data,S=faceSize,F=G.focal(w,h,fov),B=G.basis(yaw,pitch);
 const {f,u,r}=B,halfX=w/2,halfY=h/2,max=S-1;
 let yi=0;
 for(let y=0;y<h;y++){
  let vy=(halfY-y-.5)/F,bx=f[0]+vy*u[0],by=f[1]+vy*u[1],bz=f[2]+vy*u[2];
  for(let x=0;x<w;x++){
   let vx=(x+.5-halfX)/F,X=bx+vx*r[0],Y=by,Z=bz+vx*r[2],ax=Math.abs(X),ay=Math.abs(Y),az=Math.abs(Z),U,V,index;
   if(ax>=ay&&ax>=az){if(X>=0){index=2;U=-Z/ax;V=-Y/ax}else{index=0;U=Z/ax;V=-Y/ax}}
   else if(az>=ay){if(Z>=0){index=1;U=X/az;V=-Y/az}else{index=3;U=-X/az;V=-Y/az}}
   else if(Y>=0){index=4;U=X/ay;V=Z/ay}
   else {index=5;U=X/ay;V=-Z/ay}
   let fx=clamp((U+1)*.5*max,0,max),fy=clamp((V+1)*.5*max,0,max),ix=fx|0,iy0=fy|0,dx=fx-ix,dy=fy-iy0;
   let src=faces[index],ix1=Math.min(ix+1,max),iy1=Math.min(iy0+1,max),a=(S*iy0+ix)*4,b=(S*iy0+ix1)*4,c=(S*iy1+ix)*4,e=(S*iy1+ix1)*4;
   for(let j=0;j<3;j++)d[yi+j]=(src[a+j]*(1-dx)+src[b+j]*dx)*(1-dy)+(src[c+j]*(1-dx)+src[e+j]*dx)*dy;
   d[yi+3]=255;yi+=4;
  }
 }
 ctx.putImageData(px,0,0);
}
const shade=(hex,n)=> {let s=hex.replace('#','');if(s.length!==6)s='b4a18b';let r=parseInt(s.slice(0,2),16),g=parseInt(s.slice(2,4),16),b=parseInt(s.slice(4),16);return 'rgb('+[r,g,b].map(v=>Math.round(clamp(v*n,0,255))).join(',')+')'};
function parts(o){
 const w=o.w,d=o.d,h=o.h,col=o.color;
 const boxes=[],add=(x,y,z,a,b,c,color=col)=>boxes.push({x,y,z,a,b,c,color});
 if(o.type==='sofa'){
  add(0,h*.18,0,w,h*.28,d);add(0,h*.67,-d*.36,w,h*.65,d*.28);
  add(-w*.45,h*.42,.02,w*.10,h*.50,d*.90);add(w*.45,h*.42,.02,w*.10,h*.50,d*.90);
  for(let i=-1;i<=1;i++)add(i*w*.25,h*.38,d*.06,w*.245,h*.16,d*.60);
 }else if(o.type==='table'){
  add(0,h*.96,0,w,h*.08,d);
  for(let a of [-1,1])for(let b of [-1,1])add(a*w*.40,h*.45,b*d*.38,.08,h*.90,.08,shadeHex(col,.83));
 }else if(o.type==='bed'){
  add(0,h*.17,0,w,h*.28,d);add(0,h*.66,-d*.44,w,h*.67,d*.10);
  add(0,h*.34,0,w*.95,h*.23,d*.91,'#e5ddd0');
  add(0,h*.48,d*.19,w*.97,h*.08,d*.53,col);
  for(let a of [-1,1])add(a*w*.23,h*.48,-d*.30,w*.42,h*.13,d*.20,'#f4efe4');
 }else if(o.type==='chair'){
  add(0,h*.49,0,w,h*.10,d,col);add(0,h*.76,-d*.43,w,h*.45,d*.09,col);
  for(let a of [-1,1])for(let b of [-1,1])add(a*w*.36,h*.22,b*d*.36,.045,h*.44,.045,'#6a6257');
 }else if(o.type==='display'){
  add(0,h*.035,0,w,h*.07,d);add(0,h*.965,0,w,h*.07,d);
  add(-w*.47,h*.50,0,w*.06,h*.88,d);add(w*.47,h*.50,0,w*.06,h*.88,d);
  add(0,h*.5,-d*.47,w,h*.9,d*.06,'#5d514a');
  for(let k=1;k<5;k++)add(0,h*k/5,0,w*.88,.024,d*.88,'#b4a190');
  for(let x of [-.46,0,.46])add(w*x,h*.50,d*.47,.026,h*.88,.025,'#95714e');
 }else{
  add(0,h/2,0,w,h,d);add(-w*.255,h*.5,d*.51,w*.485,h*.96,.018,col);add(w*.255,h*.5,d*.51,w*.485,h*.96,.018,col);
  add(-w*.045,h*.46,d*.54,.02,.15,.025,'#574b3e');add(w*.045,h*.46,d*.54,.02,.15,.025,'#574b3e');
 }return boxes;
}
function shadeHex(hex,n){let s=hex.replace('#','');return '#'+[0,2,4].map(i=>Math.round(clamp(parseInt(s.slice(i,i+2),16)*n,0,255)).toString(16).padStart(2,'0')).join('')}
function project(p){return G.project(p,canvas.width,canvas.height,fov,yaw,pitch,height())}
function polygon(points,color,stroke){ctx.beginPath();ctx.moveTo(points[0].x,points[0].y);for(let p of points.slice(1))ctx.lineTo(p.x,p.y);ctx.closePath();ctx.fillStyle=color;ctx.fill();if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=Math.max(.5,canvas.width/1000);ctx.stroke()}}
function drawFurniture(){
 if(!show)return;
 let all=[];
 for(let o of objects){
  // Soft translucent contact shadow on the assumed level ground; no scene depth reconstruction.
  let sh=[[-.53,-.53],[.53,-.53],[.53,.53],[-.53,.53]].map(([a,b])=>project(G.transform(o.w*a,.003,o.d*b,o)));
  if(sh.every(Boolean))polygon(sh,'rgba(35,27,20,.20)');
  if(o.photo){
   let p=project([o.x,0,o.z]),top=project([o.x,o.h,o.z]);let im=imageCache.get(o.photo);
   if(p&&top&&im){let hh=Math.max(10,Math.abs(p.y-top.y)),ww=hh*o.w/o.h;all.push({depth:p.z,type:'photo',p,top,hh,ww,im,o})}
   continue;
  }
  for(let b of parts(o)){
   let vv=[];for(let k=0;k<8;k++)vv.push(project(G.transform(b.x+((k&1)?1:-1)*b.a/2,b.y+((k&2)?1:-1)*b.b/2,b.z+((k&4)?1:-1)*b.c/2,o)));
   if(vv.some(p=>!p))continue;
   const sides=[[0,2,3,1],[4,5,7,6],[0,4,6,2],[1,3,7,5],[2,6,7,3],[0,1,5,4]],shades=[.78,1.0,.86,.92,1.13,.71];
   for(let j=0;j<6;j++){let pp=sides[j].map(i=>vv[i]);all.push({depth:pp.reduce((t,p)=>t+p.z,0)/4,type:'face',pp,color:shade(b.color,shades[j]),o})}
  }
 }
 all.sort((a,b)=>b.depth-a.depth);
 for(let a of all)if(a.type==='face')polygon(a.pp,a.color,'rgba(48,39,31,.10)');else ctx.drawImage(a.im,a.p.x-a.ww/2,a.top.y,a.ww,a.hh);
 // Selection tag is anchored to the object, but export suppresses tags.
 if(current&&!exporting){let o=objects.find(o=>o.id===current);if(o){let p=project([o.x,o.h+.12,o.z]);if(p&&p.x>0&&p.x<canvas.width&&p.y>0&&p.y<canvas.height){ctx.font='600 '+Math.max(11,canvas.width/62)+'px system-ui';ctx.textAlign='center';const t=o.name+' · '+Math.round(o.w*100)+'cm';const bw=ctx.measureText(t).width+14;ctx.fillStyle='#395e4be8';ctx.fillRect(p.x-bw/2,p.y-18,bw,22);ctx.fillStyle='white';ctx.fillText(t,p.x,p.y-3);}}}
}
let exporting=false;
function render(fast=false){
 if(!faces)return;
 const rect=wrap.getBoundingClientRect(),limit=fast?560:Math.min(1120,Math.max(700,faceSize*2)),ratio=Math.min(limit/Math.max(rect.width,rect.height),Math.min(devicePixelRatio||1,1.8));
 const w=Math.max(1,Math.round(rect.width*ratio)),h=Math.max(1,Math.round(rect.height*ratio));
 if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
 drawPhoto(w,h);drawFurniture();$('angle').textContent='视角 '+Math.round(fov)+'° · 原地观看';
}
function guideToFloor(){if(pitch>-.22)pitch=-.22;if(matchMedia('(max-width:850px)').matches)wrap.scrollIntoView({behavior:'smooth',block:'center'});renderSoon()}
function pickType(p){armed={preset:p};current=null;show=true;$('toggleFurniture').textContent='隐藏家具';$('toggleFurniture').setAttribute('aria-pressed','true');$('placementHint').hidden=false;notify('选择地面位置后即可放置');updateEditor();guideToFloor()}
function objectAt(id){return objects.find(o=>o.id===id)}
function pickFloor(clientX,clientY){
 let a=canvas.getBoundingClientRect(),p=G.floor((clientX-a.left)/a.width*canvas.width,(clientY-a.top)/a.height*canvas.height,canvas.width,canvas.height,fov,yaw,pitch,height());
 if(!p){notify('请向下看，点在近处可见地面上');return}
 if(armed.move){let o=objectAt(armed.move);if(o){o.x=p.x;o.z=p.z;current=o.id}}
 else {
  let a=armed.preset,id=Date.now().toString(36)+Math.random().toString(36).slice(2,6);
  let o={id,type:a.id,name:a.name,w:a.w,d:a.d,h:a.h,color:a.color,rot:((Math.round(yaw*180/Math.PI/5)*5+360)%360+360)%360-180,x:p.x,z:p.z};
  if(a.photo)o.photo=a.photo;
  objects.push(o);current=id;
 }
 armed=null;$('placementHint').hidden=true;notify('家具已放置；可调整尺寸和朝向');updateEditor();save();renderSoon();
}
function updateEditor(){
 const picker=$('objectPicker');picker.replaceChildren(new Option(objects.length?'选择家具':'尚未摆放',''));
 objects.forEach((o,i)=>picker.add(new Option((i+1)+' · '+o.name,o.id)));
 let o=objectAt(current);if(!o)current=null;picker.value=current||'';$('editor').hidden=!o;
 $('clearRoom').disabled=objects.length===0;
 if(!o)return;
 for(let [k,v] of [['width','w'],['depth','d'],['height','h']])$(k).value=Math.round(o[v]*100);
 $('rotation').value=clamp(o.rot,-180,180);$('rotationText').value=Math.round(o.rot)+'°';$('rotationText').textContent=Math.round(o.rot)+'°';$('color').value=o.color;$('color').disabled=!!o.photo;$('depth').disabled=!!o.photo;$('rotation').disabled=!!o.photo;
}
function pointerDown(e){
 if(!faces)return;
 canvas.setPointerCapture?.(e.pointerId);touch.set(e.pointerId,{x:e.clientX,y:e.clientY});
 if(touch.size===2){let p=[...touch.values()];drag={pinch:true,dist:Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y),fov,moved:true};return}
 drag={x:e.clientX,y:e.clientY,yaw,pitch,moved:false};
}
function pointerMove(e){
 if(!touch.has(e.pointerId)||!drag)return;
 touch.set(e.pointerId,{x:e.clientX,y:e.clientY});
 if(touch.size===2&&drag.pinch){let p=[...touch.values()],d=Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y);fov=clamp(drag.fov*drag.dist/Math.max(d,15),35,80);renderSoon(true);return}
 if(drag.pinch)return;
 let dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(Math.hypot(dx,dy)>5)drag.moved=true;
 if(drag.moved){let sens=G.rad(fov)/Math.max(wrap.clientWidth,wrap.clientHeight);yaw=drag.yaw-dx*sens;pitch=clamp(drag.pitch+dy*sens,-1.48,1.48);renderSoon(true)}
}
function pointerUp(e){
 if(!touch.has(e.pointerId))return;
 touch.delete(e.pointerId);
 if(drag&&!drag.moved&&!drag.pinch&&armed)pickFloor(e.clientX,e.clientY);
 if(touch.size===0){drag=null;renderSoon();save()}
}
canvas.addEventListener('pointerdown',pointerDown);canvas.addEventListener('pointermove',pointerMove);canvas.addEventListener('pointerup',pointerUp);canvas.addEventListener('pointercancel',()=>{drag=null;touch.clear();renderSoon()});
canvas.addEventListener('wheel',e=>{e.preventDefault();fov=clamp(fov+Math.sign(e.deltaY)*4,35,80);renderSoon();save()},{passive:false});
canvas.addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;e.preventDefault();if(e.key==='ArrowLeft')yaw-=.17;if(e.key==='ArrowRight')yaw+=.17;if(e.key==='ArrowUp')pitch=clamp(pitch+.12,-1.48,1.48);if(e.key==='ArrowDown')pitch=clamp(pitch-.12,-1.48,1.48);renderSoon();save()});
for(let [id,fn] of [['left',()=>yaw-=G.rad(30)],['right',()=>yaw+=G.rad(30)],['zoomIn',()=>fov=clamp(fov-8,35,80)],['zoomOut',()=>fov=clamp(fov+8,35,80)],['resetView',()=>{yaw=G.rad(rooms[room]?.defaultYaw||0);pitch=-.12;fov=rooms[room]?.defaultFov||64}]] )$(id).onclick=()=>{fn();renderSoon();save()};
$('roomPicker').onchange=e=>loadRoom(Number(e.target.value));$('loading').onclick=()=>{if($('loading').textContent.includes('失败'))loadRoom(room)};
$('objectPicker').onchange=e=>{current=e.target.value||null;armed=null;$('placementHint').hidden=true;updateEditor();renderSoon()};
for(let [id,key,min,max] of [['width','w',.15,6],['depth','d',.15,4],['height','h',.10,3]])$(id).onchange=e=>{let o=objectAt(current);if(!o)return;let n=Number(e.target.value)/100;if(!Number.isFinite(n))n=o[key];o[key]=clamp(n,min,max);e.target.value=Math.round(o[key]*100);save();renderSoon()};
$('rotation').oninput=e=>{let o=objectAt(current);if(!o)return;o.rot=Number(e.target.value);$('rotationText').textContent=o.rot+'°';renderSoon(true)};$('rotation').onchange=()=>{save();renderSoon()};
$('color').oninput=e=>{let o=objectAt(current);if(o){o.color=e.target.value;renderSoon(true)}};$('color').onchange=()=>{save();renderSoon()};
$('moveItem').onclick=()=>{if(current){armed={move:current};$('placementHint').hidden=false;notify('请选择新的地面位置');guideToFloor()}};
$('deleteItem').onclick=()=>{objects=objects.filter(o=>o.id!==current);current=null;armed=null;$('placementHint').hidden=true;updateEditor();save();renderSoon()};
$('clearRoom').onclick=()=>{if(objects.length&&confirm('清空这个房间的预演家具？其他房间不受影响。')){objects=[];current=null;armed=null;$('placementHint').hidden=true;updateEditor();save();renderSoon()}};
$('toggleFurniture').onclick=()=>{show=!show;$('toggleFurniture').textContent=show?'隐藏家具':'显示家具';$('toggleFurniture').setAttribute('aria-pressed',String(show));renderSoon()};
$('cameraHeight').onchange=e=>{cameraHeights[room]=clamp(Number(e.target.value)||150,80,220)/100;e.target.value=Math.round(height()*100);save();renderSoon()};
$('photoUpload').onchange=async e=>{const file=e.target.files?.[0];if(!file)return;if(!file.type.startsWith('image/')){notify('请选择图片文件');return}try{let im=await getImage(URL.createObjectURL(file));let c=document.createElement('canvas'),s=Math.min(1,768/Math.max(im.width,im.height));c.width=im.width*s;c.height=im.height*s;c.getContext('2d').drawImage(im,0,0,c.width,c.height);let photo=c.toDataURL('image/png');let h=1,w=im.width/im.height;imageCache.set(photo,im);pickType({id:'photo',name:file.name.slice(0,25),w:clamp(w,.2,5),h,d:.4,color:'#b4a18b',photo});URL.revokeObjectURL(im.src)}catch{notify('图片无法读取')}e.target.value=''};
$('snap').onclick=()=>{if(!faces)return;exporting=true;render();let url=canvas.toDataURL('image/jpeg',.94),a=$('exportDownload');$('exportPreview').src=url;a.href=url;a.download='龙盛湾上-'+rooms[room].name+'-预演.jpg';exporting=false;renderSoon();$('saveDialog').showModal();notify('已生成当前画面，可查看或下载')};
$('originalFace').onclick=()=>{const r=rooms[room];if(!r)return;const dir=G.basis(yaw,pitch).f, [face]=G.cube(...dir);if(r.faces)window.open(r.faces[face],'_blank','noopener');else{let a=document.createElement('a');a.href=r.cube;a.download='房间原始预览.jpg';a.click()}};$('jumpFurniture').onclick=()=>document.querySelector('.panel').scrollIntoView({behavior:'smooth',block:'start'});$('help').onclick=()=>$('guide').showModal();$('closeGuide').onclick=()=>$('guide').close();$('closeSave').onclick=()=>$('saveDialog').close();new ResizeObserver(()=>renderSoon()).observe(wrap);
for(let p of presets){let b=document.createElement('button');b.type='button';b.innerHTML='<svg viewBox="0 0 32 25" aria-hidden="true">'+p.icon+'</svg>'+p.name;b.onclick=()=>pickType(p);$('types').append(b)}
fetch('rooms.json').then(r=>{if(!r.ok)throw Error();return r.json()}).then(arr=>{
 rooms=arr;let order=[7,8,13,3,9,10,12,15,1,14,6,11,4,5,0,2];for(let i of order){let r=arr[i];if(!r)continue;$('roomPicker').add(new Option(r.name,i));let b=document.createElement('button');b.type='button';b.dataset.room=i;b.setAttribute('aria-label',r.name);let im=document.createElement('img');im.loading='lazy';im.src=r.thumb;im.alt='';b.append(im,document.createTextNode(r.name));b.onclick=()=>loadRoom(i);$('rooms').append(b)}loadRoom(7)
}).catch(()=>{$('loading').textContent='房间列表读取失败，请刷新页面。'});
