const options = {
  skin: ["#f4c99f", "#d99469", "#9d6549", "#f5dec9", "#6b4034"],
  hair: ["#382d35", "#784834", "#c58a49", "#77647f", "#c8bdad", "#b2523d","#4d3027","#d982ad","#4267a0","#e6d8b2"],
  outfit: ["#477e75", "#e5a544", "#7666ae", "#d16f7b", "#427eb0", "#b44f46","#292638","#e9e8e2","#c8ad8b","#75c9b0","#293d67","#e78b46"]
};

export const avatarOptions = { skin: 5, hair: 10, outfit: 12, presentation: 3, glasses: 7, necklace: 7, gender: 2, hairstyle: 12, clothing: 12, hat: 8 };

export function avatarStyle(id, saved = {}) {
  let seed = 0;
  for (const char of id) seed = (Math.imul(seed, 31) + char.codePointAt(0)) >>> 0;
  return Object.fromEntries(Object.entries(avatarOptions).map(([key, count], index) => {
    const value = saved?.[key] ?? (key === "gender" ? Number(saved?.presentation === 2) : key === "hairstyle" ? (saved?.presentation === 2 ? 2 : 0) : key === "clothing" ? Number(saved?.presentation === 1) : undefined);
    return [key, Number.isInteger(value) && value >= 0 && value < count
      ? value : index < 3 ? (seed >>> (index * 7)) % [3, 4, 6][index] : 0];
  }));
}

const rotationState = new WeakMap();
export function drawAvatar(canvas, style, angle, gait=0) {
  let state=rotationState.get(canvas);
  if(!state){state={angle:0,style};rotationState.set(canvas,state);
    if(canvas.id && /profile|teacher-detail|my-avatar-preview/.test(canvas.id)){
      canvas.classList.add("avatar-rotatable");canvas.tabIndex=0;canvas.setAttribute("aria-label","캐릭터 회전: 좌우로 드래그하거나 방향키 사용");
      let pointer=null,last=0;
      canvas.addEventListener("pointerdown",e=>{pointer=e.pointerId;last=e.clientX;canvas.setPointerCapture(pointer);});
      canvas.addEventListener("pointermove",e=>{if(e.pointerId!==pointer)return;state.angle+=(e.clientX-last)*.025;last=e.clientX;drawAvatar(canvas,state.style,state.angle);});
      const stop=e=>{if(e.pointerId===pointer)pointer=null;};canvas.addEventListener("pointerup",stop);canvas.addEventListener("pointercancel",stop);canvas.addEventListener("lostpointercapture",stop);
      canvas.addEventListener("keydown",e=>{if(!["ArrowLeft","ArrowRight"].includes(e.key))return;e.preventDefault();state.angle+=(e.key==="ArrowRight"?1:-1)*Math.PI/12;drawAvatar(canvas,state.style,state.angle);});
    }
  }
  state.style=style;angle=angle??state.angle;state.angle=angle;
  canvas.width = 384;
  canvas.height = 448;
  const context = canvas.getContext("2d");
  if (!context) return;
  context.scale(8,8);
  const color = (hex, factor) => "#" + hex.slice(1).match(/../g)
    .map((part) => Math.min(255, Math.round(parseInt(part, 16) * factor)).toString(16).padStart(2, "0")).join("");
  const c=Math.cos(angle),sn=Math.sin(angle), faces=[];
  const rotate=([x,y,z])=>[x*c-y*sn,x*sn+y*c,z];
  const rotatePosition=([x,y,z])=>rotate([x+.2,y-1.25,z]);
  const point = v => {const [x,y,z]=rotatePosition(v);return [24+(x-y)*2,46+x+y-z*2];};
  const depth=v=>{const [x,y,z]=rotatePosition(v);return x+y+z*.9;};
  function face(vertices,paint,normal=null){
    // Subtle silhouette differences, applied to geometry and clothing decals together.
    if(vertices.every(v=>v[2]<=10.5)&&vertices.every(v=>v[1]<4.24)){
      const female=style.gender===1;
      vertices=vertices.map(([x,y,z])=>{const shoulder=Math.max(0,1-Math.abs(z-8.5)/3.5),waist=Math.max(0,1-Math.abs(z-5.8)/1.8),hip=Math.max(0,1-Math.abs(z-4.2)/1.8);const factor=female?1-.10*shoulder-.10*waist+.07*hip:1+.10*shoulder+.025*waist;return [(x+.2)*factor-.2,y,z];});
    }
    const decal=normal===null && vertices.every(v=>v[1]===vertices[0][1]) && vertices[0][1]>=4.24;
    if(!normal){const horizontal=vertices.every(v=>v[2]===vertices[0][2]);normal=horizontal?[0,0,1]:[0,1,0];}
    const n=rotate(normal);if(n[0]+n[1]+n[2]<=.00001)return;
    faces.push({vertices,paint,depth:vertices.reduce((sum,v)=>sum+depth(v),0)/vertices.length+(decal?12:0)});
  }
  function box(x,y,z,w,d,h,shade){
    const X=x+w,Y=y+d,Z=z+h;
    face([[x,Y,z],[X,Y,z],[X,Y,Z],[x,Y,Z]],shade,[0,1,0]);
    face([[X,y,z],[X,Y,z],[X,Y,Z],[X,y,Z]],color(shade,.73),[1,0,0]);
    face([[x,y,z],[x,Y,z],[x,Y,Z],[x,y,Z]],color(shade,.8),[-1,0,0]);
    face([[x,y,z],[X,y,z],[X,y,Z],[x,y,Z]],color(shade,.85),[0,-1,0]);
    face([[x,y,Z],[X,y,Z],[X,Y,Z],[x,Y,Z]],color(shade,1.16),[0,0,1]);
  }
  const skin = options.skin[style.skin];
  const hair = options.hair[style.hair];
  const shirt = options.outfit[style.outfit];
  for (const x of [-3, 0]) {
    const stride=gait*(x<0?1:-1),lift=Math.max(0,stride)*.35;
    box(x, -.1+stride, lift, 2.5, 3.6, 1.15, "#303345");
    box(x+.1,.1+stride,1.15+lift,2.3,3.1,.35,"#45485a");
    box(x, stride*.55, 1.5+lift, 2.5, 3, 3, "#45566a");
  }
  box(-4.4, -.3-gait*.65, 5.5, 1.8, 2.3, 3.8, shirt);
  box(-4.3, -.2-gait, 4.1, 1.6, 2.1, 1.5, skin);
  box(-3, -.8, 4, 5.6, 4, 6.5, shirt);
  if (style.clothing === 1) {
    face([[-1.2,3.24,10],[.9,3.24,10],[-.25,3.24,8.5]], "#fff1d4");
    face([[-.52,3.25,9], [.05,3.25,9], [.35,3.25,6.5], [-.19,3.25,5.9], [-.7,3.25,6.5]], "#315164");
  }
  if (style.hairstyle === 2) {
    box(-4.3,-1.8,7.4,1.7,3.5,7.6,hair);
    box(2.4,-1.8,7.4,1.8,3,7.6,hair);
  }
  if (style.necklace) {
    const metal = style.necklace === 1 ? "#f6d17a" : "#f7eee2";
    face([[-1.75,3.29,9.8],[-.2,3.29,8.3],[1.45,3.29,9.8],[.96,3.29,9.8],[-.2,3.29,8.7],[-1.3,3.29,9.8]], metal);
    box(-.5,3.2,7.8,.65,.25,.65,metal);
  }
  box(2.5, -.3+gait*.65, 5.5, 1.8, 2.3, 3.8, shirt);
  box(2.6, -.2+gait, 4.1, 1.6, 2.1, 1.5, skin);
  box(-3.6, -1.8, 10.4, 7, 6, 5.6, skin);
  box(-3.1,-1.5,10,6,5.4,.5,skin);
  box(-3.9,.2,11.6,.5,1.5,1.6,skin);
  box(3.3,.2,11.6,.5,1.5,1.6,skin);
  box(-4, -2.1, 15, 7.8, 6.5, 2.5, hair);
  box(2.7, -1.9, 11.5, 1.1, 3.4, 3.5, hair);
  box(-3.9, 3.6, 13.5, 1.5, 1, 1.7, hair);
  if (style.hairstyle === 1) box(1.8, -1.3, 16.9, 1.8, 3, 1.1, hair);
  if (style.hairstyle === 2) {
    box(-3.9,3.25,10.2,1.3,1.1,4.4,hair);
    box(2.5,3.1,9.5,1.2,1.2,4.75,hair);
  }
  if (style.hairstyle === 3) box(-2,-1,17,4,3,2,hair);
  if (style.hairstyle === 4) box(-3.8,-2,9,2,3,7,hair);
  if(style.hairstyle===5)box(-1,-3,9,3,2,7,hair);
  if(style.hairstyle===6){box(-4,-2,11,1.4,6,5,hair);box(2.7,-2,11,1.4,6,5,hair);}
  if(style.hairstyle===7)for(let x=-3;x<4;x+=2)for(let y=-1;y<4;y+=2)box(x,y,17,1.8,1.8,1.4,hair);
  if(style.hairstyle===8)box(-2,-1,17,5,5,1.6,hair);
  if(style.hairstyle===9){box(-5,-1,10,1.5,3,6,hair);box(3.5,-1,10,1.5,3,6,hair);}
  if(style.hairstyle===10)box(-.8,-1,17,1.8,5,2,hair);
  if(style.hairstyle===11)box(-3,3.5,14,6,1,1.7,hair);
  if (style.hat===1||style.hat===2) { box(-4.2,-2.3,17,8,6.8,1.2,style.hat===1?"#334155":"#d6a35c"); box(-3,3,16.8,6,2,0.6,style.hat===1?"#334155":"#d6a35c"); }
  if(style.hat===3)box(-3.9,-2,17,7.7,6.4,2,"#6754a0");
  if(style.hat===4)box(-4.5,-2,17.2,8.5,6.5,1.3,"#b45365");
  if(style.hat===5){box(-4,-2,17,8,6,1.6,"#c7ad82");box(-5,-3,16.7,10,8,.5,"#c7ad82");}
  if(style.hat===6){box(-4.5,0,12,1.1,3,3,"#31344d");box(3.4,0,12,1.1,3,3,"#31344d");box(-4,0,17.4,8,1,.6,"#31344d");}
  if(style.hat===7){box(-3,-1,17.5,6,4,.7,"#e9bd54");for(let x=-3;x<3;x+=2)box(x,2,18,1,1,1.5,"#e9bd54");}
  const patch=(x,z,w,h,paint)=>face([[x,3.3,z],[x+w,3.3,z],[x+w,3.3,z+h],[x,3.3,z+h]],paint);
  if(style.clothing===4){box(-2,-1.8,9,4,1.5,2,shirt);patch(-1.4,5,2.8,1.2,color(shirt,.7));}
  if(style.clothing===5){patch(-2,5,1,5,"#34415c");patch(1,5,1,5,"#34415c");patch(-2,4.5,4,2,"#34415c");}
  if(style.clothing===6||style.clothing===10){patch(-2.6,4.5,1.8,5.5,color(shirt,.7));patch(.7,4.5,1.8,5.5,color(shirt,.7));}
  if(style.clothing===7)patch(-2,5,4,4.5,color(shirt,.65));
  if(style.clothing===8)for(let x=-2;x<2;x+=1)for(let z=5;z<10;z+=1)if((x+z)%2===0)patch(x,z,.8,.8,color(shirt,1.35));
  if(style.clothing===9){patch(-1.5,9,3,1,"#f5f0e7");patch(-.2,7.5,.4,1.5,"#f5f0e7");}
  if(style.clothing===11)for(let z=5;z<10;z+=1.2)patch(-2.5,z,5,.35,color(shirt,1.35));
  if(style.necklace>=3){const metal=style.necklace===4?"#e97c9b":"#e9bd54";patch(-.25,7.5,.5,1.2,metal);if(style.necklace===3||style.necklace===6)patch(-.65,8,.95,.35,metal);if(style.necklace===5)patch(-1.4,9.8,2.8,.4,"#292638");}
  if (style.clothing === 2) face([[-2,3.25,9],[2,3.25,9],[2,3.25,8],[-2,3.25,8]],"#ffffff");
  if (style.clothing === 3) face([[-.2,3.25,10],[.2,3.25,10],[.2,3.25,4.5],[-.2,3.25,4.5]],"#ffffff");
  if (style.gender === 1) for(const x of [-2.4,1.5]) face([[x,4.25,12],[x+.7,4.25,12],[x+.7,4.25,12.3],[x,4.25,12.3]],"#d98b86");
  for (const x of [-2, .8]) {
    face([[x,4.24,12.55],[x+.85,4.24,12.55],[x+.85,4.24,13.65],[x,4.24,13.65]], "#2f2530");
  }
  if (style.glasses) {
    const frame = ["","#282632","#ba744e","#e9bd54","#e97c9b","#202332","#f4f2ee"][style.glasses];
    for (const x of [-2.45,.35]) { if(style.glasses===5)face([[x,4.31,12.35],[x+1.75,4.31,12.35],[x+1.75,4.31,14],[x,4.31,14]],frame);
      for (const z of [12.35,13.76]) {
        face([[x,4.3,z],[x+1.75,4.3,z],[x+1.75,4.3,z+.24],[x,4.3,z+.24]],frame);
      }
      for (const edge of [x,x+1.5]) {
        face([[edge,4.3,12.35],[edge+.24,4.3,12.35],[edge+.24,4.3,14],[edge,4.3,14]],frame);
      }
    }
    face([[-.75,4.3,13.18],[.4,4.3,13.18],[.4,4.3,13.42],[-.75,4.3,13.42]],frame);
  }
  face([[-.8,4.24,11.5],[.35,4.24,11.5],[.35,4.24,11.9],[-.8,4.24,11.9]], "#9d5859");
  const projected=faces.flatMap(f=>f.vertices.map(point));
  const xs=projected.map(p=>p[0]),ys=projected.map(p=>p[1]);
  const centerX=(Math.min(...xs)+Math.max(...xs))/2,centerY=(Math.min(...ys)+Math.max(...ys))/2;
  context.translate(24-centerX,28-centerY);
  faces.sort((a,b)=>a.depth-b.depth);
  for(const f of faces){context.fillStyle=f.paint;context.beginPath();f.vertices.map(point).forEach(([x,y],i)=>i?context.lineTo(x,y):context.moveTo(x,y));context.closePath();context.fill();}
}

export function createTeacherMeadow() {
  const meadow = document.getElementById("teacher-meadow");
  const dialog = document.getElementById("teacher-details");
  const name = document.getElementById("teacher-detail-name");
  const info = document.getElementById("teacher-detail-fields");
  const picture = document.getElementById("teacher-detail-avatar");
  let selected;
  let sourceButton;
  const viewedUpdates=new Map();function viewedAt(id){const key="highteacher:viewed:"+whisperSelf+":"+id;try{return Math.max(viewedUpdates.get(key)||0,Number(localStorage.getItem(key))||0);}catch{return viewedUpdates.get(key)||0;}}function markViewed(id){if(!whisperSelf||!id)return;const key="highteacher:viewed:"+whisperSelf+":"+id;const stamp=Math.max(profileActivity.get(id)?.updatedAt?.toMillis?.()||0,socialStates.get(id)?.updatedAt?.toMillis?.()||0);viewedUpdates.set(key,stamp);try{localStorage.setItem(key,String(stamp));}catch{}const actor=actors.get(id);if(actor)updateStory(actor);}
  let manittoId=null;let actors = new Map();document.addEventListener("teacher-manitto",e=>{manittoId=e.detail;for(const actor of actors.values())updateStory(actor);});let stories=new Map();let whisperSelf=null;const whisper=document.getElementById("teacher-whisper");document.addEventListener("teacher-whisper-access",e=>{whisperSelf=e.detail;whisper.hidden=!whisperSelf||!selected||selected===whisperSelf;});whisper.addEventListener("click",()=>{const id=selected;dialog.close();document.dispatchEvent(new CustomEvent("teacher-story",{detail:id}));});
  let socialStates=new Map(),socialReactions=[],presence=new Map(),profileActivity=new Map();
  const stateBox=document.getElementById("teacher-social-state"),actions=document.getElementById("teacher-social-actions"),moodForm=document.getElementById("teacher-mood-form"),socialStatus=document.getElementById("teacher-social-status");
  function refreshSocial(){const state=socialStates.get(selected);const self=selected===whisperSelf;const seen=presence.get(selected)?.seenAt?.toMillis?.()||0;const online=seen>0&&Date.now()-seen<90000;const presenceLabel=document.getElementById("social-profile-presence");presenceLabel.textContent=self?"내 프로필":online?"● 접속 중":"교사 프로필";presenceLabel.dataset.online=String(online);stateBox.hidden=self;stateBox.replaceChildren();if(!state?.mood&&!state?.prayer&&!self){const empty=document.createElement("p");empty.className="social-empty";empty.textContent="아직 나눈 기분이나 기도제목이 없어요.";stateBox.append(empty);}if(state?.mood){const p=document.createElement("p");p.className="social-mood-display";p.textContent=state.mood;stateBox.append(p);}if(state?.prayer){const p=document.createElement("p");p.className="social-prayer-display";const heading=document.createElement("strong");heading.textContent="🙏 기도제목";const body=document.createElement("span");body.textContent=state.prayer;p.append(heading,body);stateBox.append(p);}const counts=socialReactions.filter(x=>x.recipientId===selected);if(counts.length){const p=document.createElement("p");p.textContent="♡ "+counts.filter(x=>x.kind==="cheer").length+" · 🙏 "+counts.filter(x=>x.kind==="pray").length;stateBox.append(p);}actions.hidden=!whisperSelf||!selected||selected===whisperSelf;moodForm.hidden=!whisperSelf||selected!==whisperSelf;document.getElementById("teacher-pray").disabled=!state?.prayer;}
  document.addEventListener("teacher-social-data",e=>{socialStates=e.detail.states;socialReactions=e.detail.reactions;presence=e.detail.presence||new Map();profileActivity=e.detail.profileActivity||new Map();for(const actor of actors.values())updateStory(actor);if(dialog.open)refreshSocial();});
  document.addEventListener("teacher-social-result",e=>{socialStatus.textContent=e.detail;if(e.detail==="저장했어요."&&dialog.open&&selected===whisperSelf){markViewed(selected);dialog.close();}});
  for(const [id,kind] of [["teacher-cheer","cheer"],["teacher-pray","pray"]])document.getElementById(id).addEventListener("click",()=>document.dispatchEvent(new CustomEvent("teacher-social-react",{detail:{recipientId:selected,kind}})));
  function syncMood(){for(const b of moodForm.querySelectorAll("[data-mood]"))b.setAttribute("aria-pressed",String(b.dataset.mood===moodForm.elements.mood.value));document.getElementById("prayer-length").textContent=moodForm.elements.prayer.value.length+" / 300";}
  moodForm.addEventListener("click",e=>{const b=e.target.closest("[data-mood]");if(!b)return;moodForm.elements.mood.value=b.dataset.mood;syncMood();});
  moodForm.elements.prayer.addEventListener("input",syncMood);
  moodForm.addEventListener("submit",e=>{e.preventDefault();document.dispatchEvent(new CustomEvent("teacher-social-mood",{detail:{mood:moodForm.elements.mood.value,prayer:moodForm.elements.prayer.value.trim()}}));});
  dialog.addEventListener("click",e=>{if(e.target!==dialog)return;const b=dialog.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)dialog.close();});
  function updateStory(actor){const now=Date.now(),id=actor.teacher.id,seen=presence.get(id)?.seenAt?.toMillis?.()||0,changed=Math.max(profileActivity.get(id)?.updatedAt?.toMillis?.()||0,socialStates.get(id)?.updatedAt?.toMillis?.()||0);actor.crown.hidden=id!==manittoId;actor.online.hidden=!(seen>0&&now-seen<90000);actor.fresh.hidden=!(id!==whisperSelf&&changed>viewedAt(id));const body=stories.get(id);actor.bubble.hidden=!body;actor.bubble.textContent=body?"💬":"";actor.bubble.setAttribute("aria-label","읽지 않은 귓속말");}
  document.addEventListener("teacher-stories",e=>{stories=e.detail;for(const actor of actors.values())updateStory(actor);});

  function showTeacher(teacher) {
    const changed=name.textContent!==teacher.name;name.textContent = teacher.name;if(changed){socialStatus.textContent="";moodForm.elements.mood.value=socialStates.get(teacher.id)?.mood||"";moodForm.elements.prayer.value=socialStates.get(teacher.id)?.prayer||"";syncMood();}refreshSocial();whisper.hidden=!whisperSelf||teacher.id===whisperSelf;
    drawAvatar(picture, avatarStyle(teacher.id, teacher.avatar));
    const fields = [
      ["역할", teacher.role === "admin" ? "관리자" : "교사"],
      ["담당 학년", teacher.assigned_grade ?? (/^고[123]$/.test(teacher.assigned_class ?? "") ? teacher.assigned_class : null)],
      ["담당 학생", teacher.assigned_students], ["생년월일", teacher.birth_date], ["전화번호", teacher.phone]
    ];
    info.replaceChildren();
    for (const [label, value] of fields) {
      const term = document.createElement("dt");
      const description = document.createElement("dd");
      term.textContent = label;
      description.textContent = value || "미등록";
      info.append(term, description);
    }
  }

  dialog.addEventListener("close", () => {
    selected = undefined;
    name.textContent = "";
    info.replaceChildren();
    picture.width = picture.width;
    if (sourceButton?.isConnected) sourceButton.focus();
    sourceButton = undefined;
  });

  let frame=0,last=0,zoom=1;
  const shell=document.getElementById("meadow-shell"),viewport=document.getElementById("meadow-viewport");
  let worldW=760,worldH=660;
  function applyZoom(){if(!viewport.clientWidth||!viewport.clientHeight)return;const oldW=worldW,oldH=worldH;const base=.60;worldW=viewport.clientWidth/base;worldH=viewport.clientHeight/base;for(const actor of actors.values()){if(actor.x!==undefined){actor.x*=worldW/oldW;actor.y*=worldH/oldH;}}const scale=base*zoom;viewport.dataset.zoomed=String(zoom>1.001);if(zoom<=1.001){viewport.scrollTop=0;viewport.scrollLeft=0;}meadow.style.width=worldW+"px";meadow.style.height=worldH+"px";meadow.style.transform="scale("+scale+")";meadow.style.left=Math.max(0,(viewport.clientWidth-worldW*scale)/2)+"px";meadow.style.top=Math.max(0,(viewport.clientHeight-worldH*scale)/2)+"px";}
  let pinch=null, suppressClickUntil=0;
  const midpoint=t=>{const r=viewport.getBoundingClientRect();return {x:(t[0].clientX+t[1].clientX)/2-r.left,y:(t[0].clientY+t[1].clientY)/2-r.top};};
  const distance=t=>Math.hypot(t[0].clientX-t[1].clientX,t[0].clientY-t[1].clientY);
  viewport.addEventListener("touchstart",e=>{if(e.touches.length===2){const mid=midpoint(e.touches);pinch={distance:distance(e.touches),zoom,x:(viewport.scrollLeft+mid.x)/zoom,y:(viewport.scrollTop+mid.y)/zoom};suppressClickUntil=Date.now()+500;e.preventDefault();}},{passive:false});
  viewport.addEventListener("touchmove",e=>{if(e.touches.length===2&&pinch){e.preventDefault();zoom=Math.max(1,Math.min(2.8,pinch.zoom*distance(e.touches)/Math.max(1,pinch.distance)));applyZoom();const mid=midpoint(e.touches);viewport.scrollLeft=Math.max(0,pinch.x*zoom-mid.x);viewport.scrollTop=Math.max(0,pinch.y*zoom-mid.y);suppressClickUntil=Date.now()+500;}},{passive:false});
  for(const type of ["touchend","touchcancel"])viewport.addEventListener(type,e=>{if(pinch&&e.touches.length<2){pinch=null;suppressClickUntil=Date.now()+500;}});
  viewport.addEventListener("click",e=>{if(Date.now()<suppressClickUntil){e.preventDefault();e.stopImmediatePropagation();}},true);
  new ResizeObserver(applyZoom).observe(viewport);

  const reduced=window.matchMedia("(prefers-reduced-motion: reduce)");
  function walk(now){
    frame=0;
    if(!actors.size||meadow.hidden)return;
    const dt=Math.min(.05,(now-(last||now))/1000);last=now;
    const width=worldW;
    if(width>0){
      const cols=Math.max(1,Math.floor(width/104)),cell=width/cols,rows=Math.ceil(actors.size/cols),height=worldH;
      meadow.style.height=height+"px";
      const all=[...actors.values()];
      all.forEach((actor,i)=>{
        const w=Math.min(100,cell-4),h=140;
        if(actor.x===undefined){const spots=Array.from({length:48},()=>({x:Math.random()*Math.max(0,width-w),y:Math.random()*Math.max(0,height-h)}));const clearance=p=>Math.min(Infinity,...all.filter(o=>o!==actor&&o.x!==undefined).map(o=>Math.hypot(p.x-o.x,p.y-o.y)));spots.sort((a,b)=>clearance(b)-clearance(a));actor.x=spots[0].x;actor.y=spots[0].y;actor.angle=Math.random()*Math.PI*2;actor.speed=12+Math.random()*8;actor.turn=0;}
        actor.tile.style.width=w+"px";
        actor.x=Math.max(0,Math.min(width-w,actor.x));actor.y=Math.max(0,Math.min(height-h,actor.y));
        let moving=false;
        if(!dialog.open&&!reduced.matches&&!document.hidden&&!actor.tile.matches(":focus-visible")){
          if(now>actor.turn){actor.angle+=(Math.random()-.5)*Math.PI*.8;actor.speed=12+Math.random()*8;actor.turn=now+9000+Math.random()*10000;}
          const safe=(x,y)=>x>=0&&x<=width-w&&y>=0&&y<=height-h&&all.every(o=>{if(o===actor||o.x===undefined)return true;const before=Math.hypot(actor.x-o.x,(actor.y-o.y)*.85),after=Math.hypot(x-o.x,(y-o.y)*.85);return after>=70||after>before+.001;});for(const offset of [0,.35,-.35,.8,-.8,1.4,-1.4,Math.PI]){const angle=actor.angle+offset,nx=actor.x+Math.cos(angle)*actor.speed*dt,ny=actor.y+Math.sin(angle)*actor.speed*dt;if(!safe(nx,ny))continue;actor.x=nx;actor.y=ny;actor.angle=angle;moving=true;break;}if(!moving){actor.angle+=Math.PI*.6;actor.turn=now+500;}
        }
        if(now-(actor.lastDraw||0)>85){const heading=moving?Math.atan2(-Math.cos(actor.angle)/2-Math.sin(actor.angle),-Math.cos(actor.angle)/2+Math.sin(actor.angle)):(actor.heading??0);actor.heading=heading;actor.lastDraw=now;drawAvatar(actor.canvas,avatarStyle(actor.teacher.id,actor.teacher.avatar),heading,moving?Math.sin(now/1000*Math.PI*2.2)*1.05:0);}
        actor.tile.style.transform="translate("+actor.x+"px,"+actor.y+"px)";actor.tile.style.zIndex=String(Math.floor(actor.y)+1);
      });
    }
    frame=requestAnimationFrame(walk);
  }
  return (teachers, visible) => {
    meadow.hidden = !visible || teachers.length === 0;shell.hidden=meadow.hidden;if(!shell.hidden)applyZoom();
    const records = new Map(teachers.map((teacher) => [teacher.id, teacher]));
    if (dialog.open) {
      if (visible && records.has(selected)) showTeacher(records.get(selected));
      else dialog.close();
    }
    for (const [id, actor] of actors) {
      if (records.has(id) && visible) continue;
      actor.tile.remove();
      actors.delete(id);
    }
    if (!visible) {cancelAnimationFrame(frame);frame=0;last=0;return;}
    for (const teacher of teachers) {
      let actor = actors.get(teacher.id);
      if (!actor) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "meadow-avatar";
        button.style.setProperty("--walk-x", (Math.random()*22 - 11).toFixed(2) + "px");
        button.style.setProperty("--walk-y", (Math.random()*18 - 9).toFixed(2) + "px");
        button.style.setProperty("--walk-time", (4 + Math.random()*5).toFixed(2) + "s");
        button.style.animationDelay = (-Math.random()*7).toFixed(2) + "s";
        const canvas = document.createElement("canvas");
        canvas.setAttribute("aria-hidden", "true");
        const label = document.createElement("span");
        button.append(canvas, label);
        const bubble=document.createElement("button");bubble.type="button";bubble.className="teacher-story-bubble";bubble.hidden=true;bubble.addEventListener("click",()=>document.dispatchEvent(new CustomEvent("teacher-story",{detail:teacher.id})));const tile=document.createElement("div");tile.className="teacher-story-tile";const online=document.createElement("span");online.className="avatar-online";online.hidden=true;online.title="최근 접속 중";const fresh=document.createElement("span");fresh.className="avatar-fresh";fresh.hidden=true;fresh.textContent="";fresh.title="확인하지 않은 업데이트";const nameRow=document.createElement("span");nameRow.className="avatar-name-row";const crown=document.createElement("span");crown.className="meadow-manitto-crown";crown.hidden=true;crown.title="나의 마니또";crown.setAttribute("aria-label","나의 마니또");nameRow.append(crown,label,online);button.append(nameRow);tile.append(fresh,bubble,button);
        actor = { button, canvas, label, teacher,bubble,tile,online,fresh,crown };
        button.addEventListener("click", () => {
          selected = actor.teacher.id;markViewed(selected);
          sourceButton = button;
          showTeacher(actor.teacher);
          if (!dialog.open) dialog.showModal();
        });
        actors.set(teacher.id, actor);
        meadow.append(tile);
      }
      actor.teacher = teacher;updateStory(actor);
      actor.label.textContent = teacher.name;
      actor.button.setAttribute("aria-label", teacher.name + " 선생님 정보");
      drawAvatar(actor.canvas, avatarStyle(teacher.id, teacher.avatar));
    }
    if(!frame&&actors.size){last=0;frame=requestAnimationFrame(walk);}
  };
}
