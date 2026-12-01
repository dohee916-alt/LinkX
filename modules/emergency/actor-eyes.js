// Eye-only animation: original body pixels and all parent motion remain fixed.
const actor=document.getElementById('chat-character');
const original=actor?.querySelector('.actor-open');
const endingActor=document.getElementById('ending-character');
const endingOriginal=endingActor?.querySelector('.actor-open');
const asset=name=>new URL('../../assets/emergency/'+name,import.meta.url);
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const clamp=(v,min=0,max=1)=>Math.max(min,Math.min(max,v));
const ease=t=>t*t*(3-2*t);
function canvas(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c}
async function source(name){
 const response=await fetch(asset(name));if(!response.ok)throw Error(name+' '+response.status);
 const svg=await response.text(),uri=svg.match(/data:image\/png;base64,[A-Za-z0-9+/=]+/)?.[0];
 if(!uri)throw Error('Missing PNG in '+name);
 const img=new Image();img.src=uri;await img.decode();return img;
}
function pixels(img){const c=canvas(img.naturalWidth,img.naturalHeight),x=c.getContext('2d',{willReadFrequently:true});x.drawImage(img,0,0);return x.getImageData(0,0,c.width,c.height)}
function sample(p,x,y){
 x=clamp(x,0,p.width-1);y=clamp(y,0,p.height-1);
 const x0=Math.floor(x),y0=Math.floor(y),x1=Math.min(p.width-1,x0+1),y1=Math.min(p.height-1,y0+1),u=x-x0,v=y-y0;
 const a=(y0*p.width+x0)*4,b=(y0*p.width+x1)*4,c=(y1*p.width+x0)*4,d=(y1*p.width+x1)*4;
 return [0,1,2,3].map(i=>(p.data[a+i]*(1-u)+p.data[b+i]*u)*(1-v)+(p.data[c+i]*(1-u)+p.data[d+i]*u)*v)
}
function copy(p){return new ImageData(new Uint8ClampedArray(p.data),p.width,p.height)}
const eye={x:141,y:114,rx:25,ry:29};
function region(base,fn){
 const out=copy(base),{x:cx,y:cy,rx,ry}=eye;
 for(let y=Math.floor(cy-ry);y<=cy+ry;y++)for(let x=Math.floor(cx-rx);x<=cx+rx;x++){
  const i=(y*base.width+x)*4,r=Math.hypot((x-cx)/rx,(y-cy)/ry);
  if(r>=1||base.data[i+3]<220)continue;
  const a=clamp((1-r)/.18),rgb=fn(x,y,i);
  for(let j=0;j<3;j++)out.data[i+j]=base.data[i+j]*(1-a)+rgb[j]*a;
 }
 return out;
}
function halfFrame(open,half){
 // Align eye centers/radii independently; the unequal full-body frames never replace each other.
 const map=(x,y)=>sample(half,146+(x-141)/.92,114+(y-114)/.92);
 let shift=[0,0,0],n=0;
 for(let y=86;y<=142;y++)for(let x=117;x<=165;x++){
  const r=Math.hypot((x-141)/25,(y-114)/29);if(r<.83||r>.98)continue;
  const p=sample(open,x,y),q=map(x,y);
  if(p[3]<240||q[3]<240||p[1]>220||q[1]>220||p[0]<100||q[0]<100)continue;
  for(let j=0;j<3;j++)shift[j]+=p[j]-q[j];n++;
 }
 shift=shift.map(v=>n?v/n:0);
 return region(open,(x,y,i)=>{const p=map(x,y);if(p[3]<225)return [0,1,2].map(j=>open.data[i+j]);return p.map((v,j)=>clamp(v+(shift[j]||0)*(v>235?.15:1),0,255))});
}
function cleanFrame(open){
 return region(open,(x,y)=>{
  const l=sample(open,113,y),r=sample(open,169,y),t=clamp((x-113)/56);
  return [0,1,2].map(j=>l[j]*(1-t)+r[j]*t);
 });
}
function closedMask(sheet){
 // The actual sleepy/closed eye from the team's Figma expression sheet, not a substitute character.
 const c=canvas(38,27),ctx=c.getContext('2d',{willReadFrequently:true});
 ctx.drawImage(sheet,1410,145,38,27,0,0,38,27);
 const p=ctx.getImageData(0,0,38,27);
 for(let y=0;y<27;y++)for(let x=0;x<38;x++){
  const i=(y*38+x)*4,g=p.data[i+1],r=p.data[i];
  const a=clamp((g-178)/65)*clamp((r-195)/45);
  p.data[i]=249;p.data[i+1]=243;p.data[i+2]=255;p.data[i+3]=Math.round(a*255);
 }
 ctx.putImageData(p,0,0);return c;
}
function closedFrame(clean,mask){
 const c=canvas(clean.width,clean.height),ctx=c.getContext('2d',{willReadFrequently:true});
 ctx.putImageData(clean,0,0);
 ctx.save();ctx.translate(141,116);ctx.rotate(-Math.PI*63/180);
 ctx.drawImage(mask,-17,-10,34,24);ctx.restore();
 const out=ctx.getImageData(0,0,c.width,c.height);
 // Preserve original alpha at every pixel, including the glow and silhouette.
 for(let i=3;i<out.data.length;i+=4)out.data[i]=clean.data[i];
 return out;
}
function blend(a,b,t){
 const out=copy(a),u=ease(t);
 for(let y=85;y<=143;y++)for(let x=116;x<=166;x++){
  const i=(y*a.width+x)*4;
  for(let j=0;j<3;j++)out.data[i+j]=a.data[i+j]*(1-u)+b.data[i+j]*u;
 }
 return out;
}
function closing(half,clean,closed,t){
 // Compress the iris along the local eyelid normal, then blend into the real closed curve.
 if(t<=0)return half;if(t>=1)return closed;
 const a=ease(t),scale=1-.87*a,ang=-Math.PI*63/180,co=Math.cos(ang),si=Math.sin(ang);
 const out=copy(clean);
 for(let y=85;y<=143;y++)for(let x=116;x<=166;x++){
  const i=(y*half.width+x)*4,dx=x-141,dy=y-116;
  if(Math.hypot((x-141)/25,(y-114)/29)>=1)continue;
  const u=co*dx+si*dy,v=-si*dx+co*dy,sv=(v-3*a)/scale;
  const sx=141+co*u-si*sv,sy=116+si*u+co*sv;
  const weight=clamp((1-Math.hypot((sx-141)/25,(sy-114)/29))/.18);
  const h=sample(half,sx,sy),bg=sample(clean,sx,sy);
  const closeMix=ease(clamp((a-.38)/.62));
  for(let j=0;j<3;j++){const warped=clamp(clean.data[i+j]+(h[j]-bg[j])*weight,0,255);out.data[i+j]=warped*(1-closeMix)+closed.data[i+j]*closeMix}
 }
 return out;
}
async function init(){
 if(!actor||!original)return;
 const [openImg,halfImg,sheet]=await Promise.all([source('actor-2391-3640.svg'),source('actor-2391-3637.svg'),source('actor-closed-eye-reference.svg')]);
 const open=pixels(openImg),half=halfFrame(open,pixels(halfImg)),clean=cleanFrame(open),closed=closedFrame(clean,closedMask(sheet));
 const display=canvas(open.width,open.height),ctx=display.getContext('2d');
 display.className='actor-eye-animation';display.setAttribute('aria-hidden','true');
 Object.assign(display.style,{position:'absolute',inset:'0',width:'100%',height:'100%',objectFit:'contain',display:'block',pointerEvents:'none'});
 const frames=[],add=(duration,fn)=>{const n=Math.max(2,Math.round(duration/16));for(let i=1;i<=n;i++)frames.push({at:(frames.at(-1)?.at||0)+duration/n,p:fn(i/n)})};
 add(48,t=>blend(open,half,t));
 add(64,t=>closing(half,clean,closed,t));add(64,()=>closed);add(96,t=>closing(half,clean,closed,1-t));add(48,t=>blend(half,open,t));
 const total=frames.at(-1).at;
 const endingDisplay=canvas(open.width,open.height),endingCtx=endingDisplay.getContext('2d');
 endingDisplay.className='actor-eye-animation';endingDisplay.setAttribute('aria-hidden','true');endingDisplay.style.cssText=display.style.cssText;
 // Remove the dark translucent matte baked into the arrival PNG, retaining its bright rim.
 const endingFrames=new WeakMap();
 function arrivalWithoutDarkMatte(p){
  if(endingFrames.has(p))return endingFrames.get(p);
  const out=copy(p),d=out.data;
  for(let i=0;i<d.length;i+=4){
   const a=d[i+3]/255;
   if(a===0||a>=.86)continue;
   const l=.2126*d[i]+.7152*d[i+1]+.0722*d[i+2];
   const dark=1-ease(clamp((l-110)/75));
   const fringe=1-ease(clamp((a-.40)/.46));
   d[i+3]=Math.round(d[i+3]*(1-dark*fringe));
  }
  endingFrames.set(p,out);return out;
 }
 function paint(p){ctx.putImageData(p,0,0);endingCtx.putImageData(arrivalWithoutDarkMatte(p),0,0)}
 function visible(){return !actor.hidden||(endingActor&&!endingActor.hidden)}
 paint(open);actor.querySelector('.lx-actor-squish').append(display);original.style.display='none';
 if(endingActor&&endingOriginal){endingActor.querySelector('.lx-actor-squish').append(endingDisplay);endingOriginal.style.display='none';}
 let timer=0,raf=0;
 function reset(){clearTimeout(timer);cancelAnimationFrame(raf);paint(open)}
 function schedule(delay=1400+Math.random()*1300){
  clearTimeout(timer);if(document.hidden||reduced.matches)return;
  timer=setTimeout(()=>{
   if(!visible()){schedule(300);return}
   const start=performance.now();let last=-1;
   function tick(now){
    if(document.hidden||reduced.matches||!visible()){reset();schedule();return}
    const elapsed=now-start;if(elapsed>=total){paint(open);schedule();return}
    let i=frames.findIndex(f=>f.at>=elapsed);if(i<0)i=frames.length-1;
    if(i!==last){paint(frames[i].p);last=i}
    raf=requestAnimationFrame(tick);
   }
   raf=requestAnimationFrame(tick);
  },delay);
 }
 document.addEventListener('visibilitychange',()=>{reset();schedule()});
 reduced.addEventListener('change',()=>{reset();schedule()});
 window.addEventListener('pagehide',reset);
 schedule(650);
}
init().catch(e=>console.warn('Emergency eye animation preparation failed',e));

// Departure: use the same open/half/closed interpolated blink timing as the chat.
async function initDepartureEyes(){
 const section=document.getElementById('departure');
 const original=section?.querySelector('.lx-depart-character-open'),halfImage=section?.querySelector('.lx-depart-character-half');
 if(!section||!original||!halfImage)return;
 await Promise.all([original.decode(),halfImage.decode()]);
 const w=original.naturalWidth,h=original.naturalHeight;
 if(w!==1099||h!==1431||halfImage.naturalWidth!==w||halfImage.naturalHeight!==h)throw Error('Unexpected pointing asset dimensions');
 // Preserve all body pixels; only the near eye changes.
 const X=432,Y=420,W=158,H=158,cx=513-X,cy=498-Y;
 const layer=canvas(w,h),ctx=layer.getContext('2d',{willReadFrequently:true});
 layer.className='lx-depart-character lx-depart-character-open';layer.setAttribute('aria-hidden','true');
 ctx.drawImage(original,0,0);
 const open=ctx.getImageData(X,Y,W,H);
 const hp=canvas(W,H),hc=hp.getContext('2d',{willReadFrequently:true});
 hc.drawImage(halfImage,X,Y,W,H,0,0,W,H);
 const sourceHalf=hc.getImageData(0,0,W,H);
 function weight(x,y){
  const ellipse=1-Math.hypot((x-cx)/65,(y-cy)/64);
  const lash=1-Math.hypot((x-(466-X))/19,(y-(455-Y))/25);
  return clamp(Math.max(ellipse,lash)/.13);
 }
 const half=copy(open),clean=copy(open);
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){
  const i=(y*W+x)*4,a=weight(x,y);if(a<=0)continue;
  const l=sample(open,3,y),r=sample(open,W-4,y),u=clamp((x-3)/(W-7));
  for(let j=0;j<3;j++){
   half.data[i+j]=open.data[i+j]*(1-a)+sourceHalf.data[i+j]*a;
   clean.data[i+j]=open.data[i+j]*(1-a)+(l[j]*(1-u)+r[j]*u)*a;
  }
 }
 const mask=canvas(W,H),mc=mask.getContext('2d');
 mc.save();mc.translate(cx,cy+6);mc.rotate(23*Math.PI/180);
 mc.strokeStyle='#fff8ff';mc.lineWidth=7;mc.lineCap='round';mc.lineJoin='round';
 mc.beginPath();mc.moveTo(-43,-5);mc.quadraticCurveTo(0,24,43,-5);mc.stroke();
 mc.beginPath();mc.moveTo(-42,-5);mc.lineTo(-56,-13);mc.stroke();
 mc.restore();
 const cc=canvas(W,H),ccx=cc.getContext('2d',{willReadFrequently:true});
 ccx.putImageData(clean,0,0);ccx.drawImage(mask,0,0);
 const closed=ccx.getImageData(0,0,W,H);
 for(let i=3;i<closed.data.length;i+=4)closed.data[i]=open.data[i];
 function mix(a,b,t){
  const out=copy(a),u=ease(t);
  for(let i=0;i<out.data.length;i+=4)for(let j=0;j<3;j++)out.data[i+j]=a.data[i+j]*(1-u)+b.data[i+j]*u;
  return out;
 }
 function close(t){
  if(t<=0)return half;if(t>=1)return closed;
  const a=ease(t),factor=1-.87*a,angle=23*Math.PI/180,co=Math.cos(angle),si=Math.sin(angle),out=copy(clean);
  const join=ease(clamp((a-.38)/.62));
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){
   const i=(y*W+x)*4;if(weight(x,y)<=0)continue;
   const dx=x-cx,dy=y-cy,u=co*dx+si*dy,v=-si*dx+co*dy;
   const sv=(v-6*a)/factor,sx=cx+co*u-si*sv,sy=cy+si*u+co*sv;
   const k=weight(sx,sy),src=sample(half,sx,sy),bg=sample(clean,sx,sy);
   for(let j=0;j<3;j++){
    const warped=clamp(clean.data[i+j]+(src[j]-bg[j])*k,0,255);
    out.data[i+j]=warped*(1-join)+closed.data[i+j]*join;
   }
  }
  return out;
 }
 const frames=[],add=(duration,fn)=>{const n=Math.max(2,Math.round(duration/16));for(let i=1;i<=n;i++)frames.push({at:(frames.at(-1)?.at||0)+duration/n,p:fn(i/n)})};
 add(24,t=>mix(open,half,t));add(32,close);add(32,()=>closed);add(64,t=>close(1-t));add(40,t=>mix(half,open,t));
 const total=frames.at(-1).at;
 // Far eye: the visible sliver on the face contour, in original asset coordinates.
 // Reconstruct the lid from adjacent purple pixels while retaining the silhouette glow.
 const fx=605,fy=547,fw=67,fh=83;
 const farOpen=ctx.getImageData(fx,fy,fw,fh);
 const farLid=copy(farOpen);
 for(let y=0;y<fh;y++)for(let x=0;x<fw;x++){
  const i=(y*fw+x)*4,gx=fx+x,gy=fy+y;
  // Only the blue iris; leave the white outline and exterior alpha untouched.
  const R=farOpen.data[i],G=farOpen.data[i+1],B=farOpen.data[i+2];
  const k=clamp((B-R-30)/22)*clamp((190-G)/30);
  if(k<=0||farOpen.data[i+3]<8)continue;
  const bg=ctx.getImageData(604,gy,1,1).data;
  for(let j=0;j<3;j++)farLid.data[i+j]=farOpen.data[i+j]*(1-k)+bg[j]*k;
 }
 function paintFar(amount){
  const out=copy(farOpen);
  // Same downward eyelid travel as the near eye, projected onto the narrow far eye.
  const threshold=540+amount*95;
  for(let y=0;y<fh;y++)for(let x=0;x<fw;x++){
   const i=(y*fw+x)*4,gx=fx+x,gy=fy+y;
   const a=amount<=0?0:amount>=1?1:clamp((threshold-(gy-.43*(gx-640)))/5);
   for(let j=0;j<3;j++)out.data[i+j]=farOpen.data[i+j]*(1-a)+farLid.data[i+j]*a;
  }
  ctx.putImageData(out,fx,fy);
 }
 function paint(p){
  ctx.putImageData(p,X,Y);
  const f=frames.find(v=>v.p===p);
  const t=f?.at||0;
  const amount=t<=56?ease(clamp(t/56)):t<=88?1:1-ease(clamp((t-88)/104));
  paintFar(amount);
 }
 paint(open);halfImage.after(layer);original.style.display='none';halfImage.style.display='none';
 let timer=0,raf=0,active=false;
 const canBlink=()=>!section.hidden&&!document.hidden&&!reduced.matches;
 function stop(){clearTimeout(timer);cancelAnimationFrame(raf);paint(open);active=false}
 function schedule(delay=1400+Math.random()*1300){
  clearTimeout(timer);if(!canBlink())return;
  timer=setTimeout(()=>{
   if(!canBlink()){stop();return}
   const start=performance.now();let last=-1;
   function tick(now){
    if(!canBlink()){stop();return}
    const elapsed=now-start;if(elapsed>=total){paint(open);schedule();return}
    let i=frames.findIndex(f=>f.at>=elapsed);if(i<0)i=frames.length-1;
    if(i!==last){paint(frames[i].p);last=i}
    raf=requestAnimationFrame(tick);
   }
   raf=requestAnimationFrame(tick);
  },delay);
 }
 function sync(){if(!canBlink()){stop();return}if(!active){active=true;schedule(650)}}
 new MutationObserver(sync).observe(section,{attributes:true,attributeFilter:['hidden']});
 document.addEventListener('visibilitychange',sync);reduced.addEventListener('change',sync);window.addEventListener('pagehide',stop);
 sync();
}
initDepartureEyes().catch(e=>console.warn('Departure eye animation preparation failed',e));
