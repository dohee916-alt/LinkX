// LinkX · 나의 밤하늘 — 지도형 (Figma zhuyun M01–M12)
// Drag to move, pinch (touch) / ctrl+wheel (trackpad) to zoom, +/- buttons kept.
import {getStore} from "../../shared/store.js";
import {navigate, registerRoute} from "../../shared/navigation.js";
import {REWARDS, unlockedIds, sortedRewards, recordFor} from "./data.js";

const $=id=>document.getElementById(id);
const W=390, H=844, CW=1000, CH=1500;
const MIN_S=Math.max(W/CW,H/CH), MAX_S=2.2, STEP=1.4;
const art=id=>"./art/reward-"+String(id).padStart(2,"0")+".png";
const extra=n=>"./art/extra-"+n+".png";

// Canvas coordinates copied from Figma M01 "Sky canvas · 1000×1500".
const GROUPS=[
  {key:"earned", size:56, lead:68, items:[1,2,3,4,5],
   pts:[[56,596],[165,483],[127,354],[266,328],[338,210]], tail:{5:[307.5,222.5]}, dim:1, blur:0},
  {key:"next", size:52, items:[6,7,8,"16"], pts:[[520,210],[606,336],[716,262],[812,384]], dim:.42, blur:0},
  {key:"far1", size:50, items:["03","09","13","14"], pts:[[140,780],[250,890],[372,826],[468,960]], dim:.30, blur:.6},
  {key:"far2", size:50, items:["11","15","20","10","12"], pts:[[640,820],[724,700],[846,764],[904,900],[800,1024]], dim:.24, blur:.9},
  {key:"far3", size:48, items:["05","18","19","08"], pts:[[300,1190],[420,1320],[560,1236],[668,1362]], dim:.18, blur:1.3}
];

let store=getStore(), unlocked=new Set(unlockedIds(store));
const state={active:null,returnFocus:null};
const view={s:1,tx:0,ty:0};

/* ---------- device fit ---------- */
function deviceScale(){return Math.max(.1,Math.min(1,innerWidth/W,innerHeight/H));}
function resizeDevice(){$("device").style.transform="scale("+deviceScale()+")";}
resizeDevice();addEventListener("resize",resizeDevice);

/* ---------- render map ---------- */
const NS="http://www.w3.org/2000/svg";
function svgEl(tag,attrs){const el=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);return el;}
function render(){
  const canvas=$("canvas");canvas.replaceChildren();
  const latest=sortedRewards(store,"newest").find(id=>unlocked.has(id));
  for(const g of GROUPS){
    const real=g.items.filter(i=>typeof i==="number");
    const allOwned=real.length>0&&real.every(id=>unlocked.has(id));
    const groupOwned=g.key==="earned"?allOwned||real.some(id=>unlocked.has(id)):allOwned;
    const wrap=document.createElement("div");wrap.className="group "+(groupOwned?"owned":"locked");wrap.dataset.group=g.key;
    if(!groupOwned){wrap.style.opacity=g.dim;if(g.blur)wrap.style.filter="blur("+g.blur+"px)";}
    // line behind the icons — joins every node with no gap
    const svg=svgEl("svg",{class:"lines",viewBox:"0 0 "+CW+" "+CH,width:CW,height:CH,"aria-hidden":"true"});
    const pts=g.pts.map((p,i)=>g.tail&&g.tail[g.items[i]]?g.tail[g.items[i]]:p);
    const d="M "+pts.map(p=>p.join(" ")).join(" L ");
    if(groupOwned){
      const defs=svgEl("defs",{});const lg=svgEl("linearGradient",{id:"core-"+g.key,x1:"0",y1:"0",x2:"1",y2:"0"});
      [["0","#B8E1FA"],[".5","#F3F0E7"],["1","#D8CDF5"]].forEach(([o,c])=>lg.append(svgEl("stop",{offset:o,"stop-color":c})));
      defs.append(lg);svg.append(defs);
      svg.append(svgEl("path",{d,fill:"none",stroke:"#C9ABE5","stroke-opacity":".16","stroke-width":"7","stroke-linecap":"round","stroke-linejoin":"round"}));
      svg.append(svgEl("path",{d,fill:"none",stroke:"url(#core-"+g.key+")","stroke-width":"1.6","stroke-linecap":"round","stroke-linejoin":"round"}));
    }else svg.append(svgEl("path",{d,fill:"none",stroke:"#E0D7FC","stroke-opacity":".9","stroke-width":"1.4","stroke-linecap":"round","stroke-linejoin":"round"}));
    wrap.append(svg);
    g.items.forEach((item,i)=>{
      const [x,y]=g.pts[i];
      const isReward=typeof item==="number";
      const size=isReward&&item===latest&&groupOwned?(g.lead||g.size):g.size;
      if(isReward&&item===latest&&groupOwned){
        const glow=document.createElement("span");glow.className="latest-glow";glow.style.left=x+"px";glow.style.top=y+"px";wrap.prepend(glow);
      }
      const node=document.createElement(isReward?"button":"span");
      node.className="node"+(isReward?" reward":" deco")+(isReward&&!unlocked.has(item)?" is-locked":"");
      node.style.left=(x-size/2)+"px";node.style.top=(y-size/2)+"px";node.style.width=size+"px";node.style.height=size+"px";
      const img=document.createElement("img");img.alt="";img.draggable=false;img.decoding="async";
      img.src=isReward?art(item):extra(item);
      img.addEventListener("error",()=>{node.classList.add("missing");});
      node.append(img);
      if(isReward){
        node.type="button";node.dataset.id=String(item);
        const name=String(item).padStart(2,"0")+" · "+REWARDS[item].name;
        node.setAttribute("aria-label",name+(unlocked.has(item)?" 리워드 상세 보기":" 미획득 리워드 안내"));
        node.addEventListener("click",e=>{if(gesture.suppressClick){e.preventDefault();return;}openReward(item,node);});
      }else node.setAttribute("aria-hidden","true");
      wrap.append(node);
    });
    canvas.append(wrap);
  }
  $("empty-state").hidden=unlocked.size!==0;
  $("map").classList.toggle("is-empty",unlocked.size===0);
}

/* ---------- pan & zoom ---------- */
const clampS=s=>Math.min(MAX_S,Math.max(MIN_S,s));
function clamp(){
  const cw=CW*view.s,ch=CH*view.s;
  view.tx=cw<=W?(W-cw)/2:Math.min(0,Math.max(W-cw,view.tx));
  view.ty=ch<=H?(H-ch)/2:Math.min(0,Math.max(H-ch,view.ty));
}
function apply(animate=false){
  clamp();
  const c=$("canvas");
  c.classList.toggle("animating",animate&&!matchMedia("(prefers-reduced-motion: reduce)").matches);
  c.style.transform="translate3d("+view.tx+"px,"+view.ty+"px,0) scale("+view.s+")";
  $("zoom-in").disabled=view.s>=MAX_S-1e-3;$("zoom-out").disabled=view.s<=MIN_S+1e-3;
}
function zoomAt(px,py,ns,animate){ns=clampS(ns);view.tx=px-(px-view.tx)*(ns/view.s);view.ty=py-(py-view.ty)*(ns/view.s);view.s=ns;apply(animate);}
function centerOn(x,y,s=view.s,animate=false){view.s=clampS(s);view.tx=W/2-x*view.s;view.ty=H/2-y*view.s;apply(animate);}
// pointer position in device (390×844) coordinates, regardless of the fitted device scale
function local(e){const r=$("map").getBoundingClientRect(),k=r.width/W;return [(e.clientX-r.left)/k,(e.clientY-r.top)/k];}

const gesture={pointers:new Map(),moved:false,suppressClick:false,start:null};
function begin(){
  const pts=[...gesture.pointers.values()];
  if(pts.length===1)gesture.start={mode:"pan",x:pts[0][0],y:pts[0][1],tx:view.tx,ty:view.ty};
  else if(pts.length>=2){const [a,b]=pts;gesture.start={mode:"pinch",dist:Math.hypot(a[0]-b[0],a[1]-b[1])||1,mid:[(a[0]+b[0])/2,(a[1]+b[1])/2],s:view.s,tx:view.tx,ty:view.ty};}
}
$("map").addEventListener("pointerdown",e=>{
  if(e.button!==0&&e.pointerType==="mouse")return;
  gesture.pointers.set(e.pointerId,local(e));
  if(gesture.pointers.size===1){gesture.moved=false;gesture.suppressClick=false;}
  $("canvas").classList.remove("animating");begin();
});
addEventListener("pointermove",e=>{
  if(!gesture.pointers.has(e.pointerId))return;
  gesture.pointers.set(e.pointerId,local(e));
  const st=gesture.start;if(!st)return;
  const pts=[...gesture.pointers.values()];
  if(st.mode==="pan"&&pts.length===1){
    const dx=pts[0][0]-st.x,dy=pts[0][1]-st.y;
    if(!gesture.moved&&Math.hypot(dx,dy)<6)return;
    gesture.moved=true;view.tx=st.tx+dx;view.ty=st.ty+dy;apply();
  }else if(st.mode==="pinch"&&pts.length>=2){
    const [a,b]=pts,dist=Math.hypot(a[0]-b[0],a[1]-b[1]),mid=[(a[0]+b[0])/2,(a[1]+b[1])/2];
    const ns=clampS(st.s*dist/st.dist);gesture.moved=true;
    view.s=ns;view.tx=mid[0]-(st.mid[0]-st.tx)*(ns/st.s);view.ty=mid[1]-(st.mid[1]-st.ty)*(ns/st.s);apply();
  }
});
function end(e){
  if(!gesture.pointers.has(e.pointerId))return;
  gesture.pointers.delete(e.pointerId);
  if(gesture.moved)gesture.suppressClick=true;
  if(gesture.pointers.size>0)begin();else gesture.start=null;
}
addEventListener("pointerup",end);addEventListener("pointercancel",end);
// a drag that ends on a reward must not open it
$("map").addEventListener("click",e=>{if(gesture.suppressClick){e.stopPropagation();e.preventDefault();gesture.suppressClick=false;}},true);
// trackpad pinch (ctrl+wheel) zooms, two-finger scroll pans
$("map").addEventListener("wheel",e=>{
  e.preventDefault();const [px,py]=local(e);
  if(e.ctrlKey)zoomAt(px,py,view.s*Math.exp(-e.deltaY/100),false);
  else{view.tx-=e.deltaX;view.ty-=e.deltaY;apply();}
},{passive:false});
// iOS Safari: keep the page itself from zooming
for(const t of ["gesturestart","gesturechange"])document.addEventListener(t,e=>e.preventDefault());
$("zoom-in").addEventListener("click",()=>zoomAt(W/2,H/2,view.s*STEP,true));
$("zoom-out").addEventListener("click",()=>zoomAt(W/2,H/2,view.s/STEP,true));
$("map").addEventListener("keydown",e=>{
  const m={ArrowLeft:[40,0],ArrowRight:[-40,0],ArrowUp:[0,40],ArrowDown:[0,-40]}[e.key];
  if(m){e.preventDefault();view.tx+=m[0];view.ty+=m[1];apply(true);}
  else if(e.key==="+"||e.key==="="){e.preventDefault();zoomAt(W/2,H/2,view.s*STEP,true);}
  else if(e.key==="-"){e.preventDefault();zoomAt(W/2,H/2,view.s/STEP,true);}
});
$("canvas").addEventListener("transitionend",()=>$("canvas").classList.remove("animating"));

/* ---------- detail / locked notice / mission recap (existing data contract) ---------- */
function openReward(id,from){
  if(!REWARDS[id])return;
  state.active=id;state.returnFocus=from||document.activeElement;
  const owned=unlocked.has(id),record=recordFor(store,id),reward=REWARDS[id];
  document.querySelector(".detail-card").dataset.state=owned?"earned":"locked";
  $("detail-art").src=art(id);
  $("detail-number").textContent=(owned?"REWARD / ":"미획득 / ")+String(id).padStart(2,"0");
  $("detail-title").textContent=owned?reward.name:reward.name;
  $("detail-meaning").textContent=owned?reward.meaning||reward.name:"아직 받지 않은 리워드예요.";
  const mission=record?.missionTitle||reward.mission;
  $("detail-mission").hidden=!owned||!mission;$("mission-name").textContent=mission||"";
  $("detail-summary").hidden=owned&&id!==5&&!record?.reflection;
  $("summary-label").textContent=owned?"미션 돌아보기":"미획득 리워드";
  $("summary-text").textContent=!owned?"아직 받지 않은 리워드예요. 미션을 통해 획득하면 나의 별자리에 밝게 연결돼요.":record?.reflection||"아직 저장된 회고가 없어요. 리워드는 보관되어 있어요.";
  $("show-history").hidden=!owned||!record?.reflection;$("close-detail").textContent=owned?"닫기":"확인";
  $("gallery-shell").inert=true;$("modal-overlay").hidden=false;$("close-detail").focus();
}
function closeReward(){$("modal-overlay").hidden=true;$("gallery-shell").inert=false;state.active=null;(state.returnFocus?.isConnected?state.returnFocus:$("map")).focus();}
$("close-detail").addEventListener("click",closeReward);
$("modal-overlay").addEventListener("click",e=>{if(e.target.dataset.dismiss==="true")closeReward();});
function openHistory(){
  const record=recordFor(store,state.active);if(!record?.reflection)return;
  $("history-number").textContent="REWARD / "+String(state.active).padStart(2,"0");$("record-source").hidden=record.source!=="demo";
  $("record-title").textContent=record.title||REWARDS[state.active].name;$("record-mission").textContent=record.missionTitle||REWARDS[state.active].mission||"";
  $("record-reflection").textContent=record.reflection;
  for(const key of ["achievement","next"]){$("record-"+key+"-box").hidden=!record[key];$("record-"+key).textContent=record[key]||"";}
  $("modal-overlay").inert=true;$("history-view").hidden=false;$("close-history").focus();
}
function closeHistory(){$("history-view").hidden=true;$("modal-overlay").inert=false;$("show-history").focus();}
$("show-history").addEventListener("click",openHistory);$("close-history").addEventListener("click",closeHistory);$("return-to-detail").addEventListener("click",closeHistory);
$("current-mission").addEventListener("click",()=>navigate("home"));
$("back").addEventListener("click",()=>{if(new URLSearchParams(location.search).get("from")==="mission"){registerRoute("reward-receipt","modules/mission/index.html");navigate("reward-receipt",{view:"reward-3"});}else navigate("home");});
document.addEventListener("keydown",e=>{
  if(e.key==="Escape"){if(!$("history-view").hidden)closeHistory();else if(!$("modal-overlay").hidden)closeReward();}
  if(e.key!=="Tab")return;
  const panel=!$("history-view").hidden?$("history-view"):!$("modal-overlay").hidden?$("modal-overlay"):null;if(!panel)return;
  const buttons=[...panel.querySelectorAll("button")].filter(b=>!b.hidden&&!b.disabled),first=buttons[0],last=buttons.at(-1);
  if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
});
function refresh(){store=getStore();unlocked=new Set(unlockedIds(store));if(!$("history-view").hidden)closeHistory();if(!$("modal-overlay").hidden)closeReward();render();apply();}
addEventListener("storage",e=>{if(e.key==="linkx:v1")refresh();});

/* ---------- start ---------- */
render();
const q=new URLSearchParams(location.search);
const focus=Number(q.get("focus"));
const g0=GROUPS.find(g=>g.items.includes(focus));
if(g0){const [x,y]=g0.pts[g0.items.indexOf(focus)];centerOn(x,y,1);}else apply();
const requested=Number(q.get("reward"));if(REWARDS[requested])openReward(requested);
window.LinkXReward={open:id=>openReward(Number(id)),zoomIn:()=>$("zoom-in").click(),zoomOut:()=>$("zoom-out").click(),view:()=>({...view}),current:()=>({active:state.active,unlocked:[...unlocked]}),refresh};
