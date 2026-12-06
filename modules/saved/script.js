import {navigate,params,returnFromSaved,syncScrollEdges} from "../../shared/navigation.js?v=edges1";
import {getStore,removeConversation,updateStore} from "../../shared/store.js";
const $=id=>document.getElementById(id),q=params(),frame=$("frame"),scroll=$("scroll");
let sortCloseTimer=null;let tab=q.get("tab")==="saved"?"saved":"emergency",sort=q.get("sort")==="old"?"old":"new",opened=q.get("menu")==="1",examples={emergency:[],saved:[]};
const demo=q.get("preview")!=="empty";
const key="linkx:saved-demo-removed";
let removed=[];try{removed=JSON.parse(sessionStorage.getItem(key)||"[]")}catch{}
const raw=await fetch("./examples.json?v=detail-distinct-20261201").then(r=>r.json()).catch(()=>({emergency:[],saved:[]}));
for(const k of ["emergency","saved"])examples[k]=raw[k].map((r,i)=>{const [title,preview,date]=r.fields.map(f=>f.text);return {id:k+"-example-"+i,title,preview,date,updatedAt:r.updatedAt,type:k,demo:true,summary:r.summary,detailBody:k==="emergency"?({"첫 시도 · 칭찬 한마디":"처음 보는 사람에게 칭찬을 건네기가 망설여진다고 했어. 함께 연습했던 상황을 떠올리며 상대의 반응에 부담을 갖지 않고, 가볍게 칭찬을 건네는 방법을 정리했어.","다음 시도 · 대화 조금 더 이어가기":"상대의 대답이 짧을 때 대화를 이어가는 방법을 함께 고민했어. 짧은 답변을 거절로 받아들이기보다 궁금한 점을 하나 더 물어보고, 네 경험도 자연스럽게 나누기로 했어.","이어서 말하기 · 긴 대화 만들기":"대화가 길어질수록 다음에 무슨 말을 해야 할지 고민했어. 상대의 이야기에 공감하며 관련 질문을 건네고, 네 경험도 나누면서 서로의 속도에 맞춰 대화하기로 했어."}[title]||r.summary||preview):title}});
function items(){const actual=getStore().savedConversations.filter(x=>tab==="emergency"?x.type==="emergency":x.type!=="emergency");const a=(demo?[]:actual).map(x=>({...x,preview:x.preview||x.messages?.find(m=>m.role==="ai")?.text||"",date:new Date(x.updatedAt).toLocaleDateString("ko-KR",{month:"long",day:"numeric"})}));return [...a,...(demo?examples[tab].filter(x=>!removed.includes(x.id)):[])].sort((a,b)=>sort==="new"?b.updatedAt-a.updatedAt:a.updatedAt-b.updatedAt)}
function remove(item,el){if(el.classList.contains("is-removing"))return;el.classList.add("is-removing");setTimeout(()=>commitRemoval(item),180)}
let undoItem=null,undoTimer=null;
function hideUndo(){clearTimeout(undoTimer);undoItem=null;$("undo-snackbar").hidden=true}
function showUndo(item){clearTimeout(undoTimer);undoItem=item;$("undo-snackbar").hidden=false;undoTimer=setTimeout(hideUndo,5000)}
function commitRemoval(item){if(item.demo){if(!removed.includes(item.id))removed.push(item.id);sessionStorage.setItem(key,JSON.stringify(removed))}else removeConversation(item.id);const old=scroll.scrollTop;render();scroll.scrollTop=old;updateThumb();showUndo(item)}
function undoRemoval(){if(!undoItem)return;const item=undoItem,old=scroll.scrollTop;if(item.demo){removed=removed.filter(id=>id!==item.id);sessionStorage.setItem(key,JSON.stringify(removed))}else{const savedConversations=getStore().savedConversations;if(!savedConversations.some(x=>x.id===item.id))updateStore({savedConversations:[...savedConversations,item]})}hideUndo();render();scroll.scrollTop=old;updateThumb()}
$("undo-action").onclick=undoRemoval;

function row(item){const el=document.createElement("article");el.className="saved-row "+tab;const b=document.createElement("button");b.className="row-open";b.type="button";b.setAttribute("aria-label",item.title);for(const [cls,val]of [["title",item.title],["preview",item.preview],["date",item.date]]){const s=document.createElement("span");s.className="saved-row-"+cls;s.textContent=val;b.append(s)}el.append(b);if(tab==="saved"){const s=document.createElement("button");s.className="bookmark";s.setAttribute("aria-label","저장 취소");const img=document.createElement("img");img.src="../../assets/saved/bookmark.svg";img.alt="";s.append(img);s.onclick=()=>remove(item,el);el.append(s)}// No detail frame in this Figma section; integration callback only.
b.onclick=()=>openDetail(item,b);return el}
let detailTrigger=null;
const detail=$("conversation-detail"),detailScroll=$("detail-scroll");
const savedDetailTitles=["SNS 교환 제안하기","질문과 내 이야기의 균형","취미를 시작한 계기 묻기","침묵을 편안하게 받아들이기","좋은 인상을 남기는 마무리","짧은 답변에 대처하기","구체적인 칭찬 건네기","장소와 상황으로 말 걸기","상대가 바쁠 때 마무리하기","당황한 상대의 반응 살피기","눈 맞추고 미소 짓기"];
const attemptOutcomes={
"emergency-example-0":"먼저 칭찬을 건넸고 상대도 웃으며 감사 인사를 전했어. 짧은 대화였지만 먼저 말을 걸었다는 성취감을 느꼈고, 다음 시도에 대한 부담도 조금 줄었어.",
"emergency-example-1":"상대의 대답이 짧았지만 후속 질문을 건네며 대화를 이어갈 수 있었어. 네 경험도 함께 나누면서 이전보다 자연스럽게 이야기할 수 있었어.",
"emergency-example-2":"상대의 이야기에 공감하고 네 경험도 나누면서 예상보다 긴 대화를 이어갔어. 잠시 침묵이 생겨도 서두르지 않았고, 대화를 이끌어야 한다는 부담도 줄었어."
};
function attemptNumber(item){const history=(item.demo?examples.emergency:getStore().savedConversations.filter(x=>x.type==="emergency")).slice().sort((a,b)=>a.updatedAt-b.updatedAt);const index=history.findIndex(x=>x.id===item.id);return index>=0?index+1:1}
function openDetail(item,trigger){
 detailTrigger=trigger;detail.dataset.type=item.type;
 const isEmergency=item.type==="emergency";
 $("detail-title").textContent=isEmergency?`${item.date} · ${attemptNumber(item)}번째 시도`:(item.demo?savedDetailTitles[Number(item.id.split("-").at(-1))]||"저장한 대화":item.summaryTitle||(item.missionTitle||item.missionName||item.preview||"저장한 대화").replace(/^미션\s*\d+\s*[·:–-]?\s*/,""));
 const messages=(item.messages||[]).filter(m=>m.text);
 const body=item.demo?(item.detailBody||item.summary||item.title):isEmergency?(item.summary||(item.demo?item.preview:messages.filter(m=>m.role==="user").map(m=>m.text).join(" / ")||item.title)+(item.demo?"":messages.filter(m=>m.role==="ai").length?"\n\n"+messages.filter(m=>m.role==="ai").map(m=>m.text).join("\n\n"):"")):(item.demo?item.title:item.text||messages.filter(m=>m.role==="ai").map(m=>m.text).join("\n\n")||item.title);
 $("detail-copy").textContent=body;
 const outcome=isEmergency?(item.demo?attemptOutcomes[item.id]:item.outcome||item.report||"아직 다녀온 후 이야기가 기록되지 않았어요."):"";
 $("outcome-copy").textContent=outcome||"";$("detail-outcome").hidden=!isEmergency;$("outcome-scroll").scrollTop=0;
 detail.hidden=false;detailScroll.scrollTop=0;syncScrollEdges(detailScroll);requestAnimationFrame(()=>syncScrollEdges(detailScroll));
 for(const el of frame.querySelectorAll(":scope > header,:scope > .saved-tabs,:scope > .saved-tools,:scope > .saved-scroll,:scope > .saved-track,:scope > #undo-snackbar"))el.inert=true;
 detail.focus({preventScroll:true});
}
function closeDetail(){
 if(detail.hidden)return;detail.hidden=true;
 for(const el of frame.querySelectorAll(":scope > header,:scope > .saved-tabs,:scope > .saved-tools,:scope > .saved-scroll,:scope > .saved-track,:scope > #undo-snackbar"))el.inert=false;
 if(detailTrigger){const trigger=detailTrigger;trigger.setAttribute("data-detail-return-focus","");trigger.addEventListener("blur",()=>trigger.removeAttribute("data-detail-return-focus"),{once:true});trigger.focus({preventScroll:true});}detailTrigger=null;
}
$("detail-close").onclick=closeDetail;
detail.addEventListener("click",e=>{if(e.target===detail)closeDetail()});
detailScroll.addEventListener("scroll",()=>syncScrollEdges(detailScroll),{passive:true});
new ResizeObserver(()=>syncScrollEdges(detailScroll)).observe(detailScroll);
document.addEventListener("keydown",e=>{if(detail.hidden)return;if(e.key==="Escape"){e.preventDefault();closeDetail()}else if(e.key==="Tab"){e.preventDefault();const nodes=[$("detail-close"),detailScroll,...($("detail-outcome").hidden?[]:[$("outcome-scroll")])];const i=nodes.indexOf(document.activeElement);nodes[(i+(e.shiftKey?1:1))%2].focus()}});
function updateThumb(){syncScrollEdges(scroll);const h=scroll.clientHeight,total=scroll.scrollHeight;scroll.dataset.scroll=scroll.scrollTop<=1?"start":scroll.scrollTop>=total-h-1?"end":"middle";const active=total>h+1;$("track").hidden=!active;if(!active)return;const max=total-h;const atEnd=scroll.scrollTop>=max-1;const length=tab==="saved"&&total===738&&atEnd?433:Math.max(40,Math.min(581,502*812/Math.max(812,total)));$("thumb").style.height=length+"px";$("thumb").style.top=(581-length)*scroll.scrollTop/(total-h)+"px"}
function render(){const all=items();frame.dataset.tab=tab;frame.dataset.sort=sort;frame.dataset.empty=String(!all.length);$("sort").hidden=!all.length;$("emergency-tab").setAttribute("aria-selected",String(tab==="emergency"));$("saved-tab").setAttribute("aria-selected",String(tab==="saved"));$("count").textContent="전체 "+all.length+"개";$("sort-label").textContent=sort==="new"?"최신순":"오래된순";$("sort").setAttribute("aria-expanded",String(opened));$("menu").hidden=!opened;for(const b of $("menu").querySelectorAll("button"))b.setAttribute("aria-checked",String(b.dataset.sort===sort));$("rows").replaceChildren(...all.map(row));$("empty").hidden=all.length!==0;$("empty").dataset.tab=tab;$("empty-icon").src="../../assets/saved/"+(tab==="emergency"?"flame":"emptyStar")+".svg";$("empty-title").textContent=tab==="emergency"?"아직 나눈 긴급대화가 없어요":"아직 저장한 대화가 없어요";$("empty-desc").textContent=tab==="emergency"?"긴급대화를 나누면 이곳에서 다시 볼 수 있어요":"기억하고 싶은 대화를 저장하면 여기에 모여요";requestAnimationFrame(updateThumb)}
function switchTab(v){if(v!==tab)hideUndo();clearTimeout(sortCloseTimer);$("menu").querySelectorAll(".is-pressed").forEach(b=>b.classList.remove("is-pressed"));tab=v;opened=false;scroll.scrollTop=0;render()}
$("emergency-tab").onclick=()=>switchTab("emergency");$("saved-tab").onclick=()=>switchTab("saved");$("sort").onclick=()=>{opened=!opened;render()};$("menu").onclick=e=>{const b=e.target.closest("button[data-sort]");if(!b)return;clearTimeout(sortCloseTimer);sort=b.dataset.sort;scroll.scrollTop=0;render();b.classList.add("is-pressed");sortCloseTimer=setTimeout(()=>{b.classList.remove("is-pressed");opened=false;render()},160)};document.addEventListener("pointerdown",e=>{if(opened&&!e.target.closest("#menu,#sort")){opened=false;render()}});scroll.addEventListener("scroll",updateThumb,{passive:true});let drag=null;const track=$("track");track.addEventListener("pointerdown",e=>{const box=track.getBoundingClientRect(),scale=box.height/581,thumb=$("thumb"),len=parseFloat(thumb.style.height)||502;drag={box,scale,len,offset:e.target===thumb?(e.clientY-thumb.getBoundingClientRect().top)/scale:len/2};track.setPointerCapture(e.pointerId);moveThumb(e)});function moveThumb(e){if(!drag)return;const p=(e.clientY-drag.box.top)/drag.scale-drag.offset;scroll.scrollTop=Math.max(0,Math.min(1,p/Math.max(1,581-drag.len)))*(scroll.scrollHeight-scroll.clientHeight)}track.addEventListener("pointermove",moveThumb);track.addEventListener("pointerup",()=>drag=null);track.addEventListener("pointercancel",()=>drag=null);$("back").onclick=returnFromSaved;function fit(){const embedded=window.parent!==window;if(embedded){frame.style.setProperty("--scale","1");frame.style.transform="none";frame.style.left="calc(50% - 195px)";frame.style.top="calc(50% - 422px)"}else{frame.style.removeProperty("transform");frame.style.removeProperty("left");frame.style.removeProperty("top");frame.style.setProperty("--scale",Math.min(innerWidth/390,innerHeight/844,1))}}fit();window.addEventListener("resize",fit);new ResizeObserver(updateThumb).observe(scroll);new ResizeObserver(updateThumb).observe($("rows"));render();
