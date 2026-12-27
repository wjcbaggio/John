/* Exact rectilinear ray/cube projection. x right, y up, z forward; faces L F R B U D. */
(function(g){'use strict';
 const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
 const rad=x=>x*Math.PI/180;
 function focal(w,h,fov){return Math.max(w,h)/(2*Math.tan(rad(fov)/2))}
 function basis(yaw,pitch){
  let cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch);
  return {r:[cy,0,-sy],u:[-sy*sp,cp,-cy*sp],f:[sy*cp,sp,cy*cp]};
 }
 function ray(px,py,w,h,fov,yaw,pitch){
  const F=focal(w,h,fov),b=basis(yaw,pitch),a=(px-w/2)/F,v=(h/2-py)/F;
  return [b.f[0]+a*b.r[0]+v*b.u[0],b.f[1]+v*b.u[1],b.f[2]+a*b.r[2]+v*b.u[2]];
 }
 function cube(x,y,z){
  const ax=Math.abs(x),ay=Math.abs(y),az=Math.abs(z);let i,u,v;
  if(ax>=ay&&ax>=az){if(x>=0){i=2;u=-z/ax;v=-y/ax}else{i=0;u=z/ax;v=-y/ax}}
  else if(az>=ay){if(z>=0){i=1;u=x/az;v=-y/az}else{i=3;u=-x/az;v=-y/az}}
  else if(y>=0){i=4;u=x/ay;v=z/ay}
  else{i=5;u=x/ay;v=-z/ay}
  return [i,(u+1)*.5,(v+1)*.5];
 }
 function project(p,w,h,fov,yaw,pitch,height){
  const b=basis(yaw,pitch),F=focal(w,h,fov),v=[p[0],p[1]-height,p[2]];
  const dot=(a,c)=>a[0]*c[0]+a[1]*c[1]+a[2]*c[2];
  const z=dot(v,b.f);if(z<=.035)return null;
  return {x:w/2+F*dot(v,b.r)/z,y:h/2-F*dot(v,b.u)/z,z};
 }
 function floor(px,py,w,h,fov,yaw,pitch,height){
  const d=ray(px,py,w,h,fov,yaw,pitch);
  if(d[1]>=-.035)return null;
  const t=-height/d[1],x=t*d[0],z=t*d[2],r=Math.hypot(x,z);
  return r>=.35&&r<=18?{x,z}:null;
 }
 function transform(lx,ly,lz,o){let c=Math.cos(rad(o.rot)),s=Math.sin(rad(o.rot));return [o.x+lx*c+lz*s,ly,o.z-lx*s+lz*c]}
 g.PanoGeometry={clamp,rad,focal,basis,ray,cube,project,floor,transform};if(typeof module!=='undefined')module.exports=g.PanoGeometry;
})(typeof window!=='undefined'?window:globalThis);
