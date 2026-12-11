const emojis = [
  ["heart", "❤️", "좋아요"], ["thumb", "👍", "확인했어요"], ["pray", "🙏", "기도해요"],
  ["clap", "👏", "응원해요"], ["laugh", "😊", "기뻐요"], ["surprise", "😮", "놀랐어요"]
];

function element(tag, value) {
  const node = document.createElement(tag);
  if (value !== undefined) node.textContent = value;
  return node;
}

export function watchNotices(db, uid, sdk, signal, onReady=()=>{}) {
  const { addDoc, collection, deleteDoc, doc, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc } = sdk;
  const notices = collection(db, "notices");
  const list = document.getElementById("notice-list");
  const status = document.getElementById("notice-status");
  const form = document.getElementById("notice-form");
  const formStatus = document.getElementById("notice-form-status");
  const submit = form.querySelector("button");
  let wordMode=false;
  const setMode=value=>{wordMode=value;document.getElementById("notice-mode-general").setAttribute("aria-pressed",String(!value));document.getElementById("notice-mode-word").setAttribute("aria-pressed",String(value));document.getElementById("weekly-editor").hidden=!value;document.getElementById("weekly-questions").hidden=!value;document.getElementById("notice-body-label").textContent=value?"본문 내용":"내용";submit.textContent=value?"나눔 등록":"공지 등록";submit.setAttribute("aria-label",submit.textContent);document.getElementById("notice-form-title").textContent=value?"나눔 작성":"공지사항 작성";};
  document.getElementById("notice-mode-general").addEventListener("click",()=>setMode(false),{signal});
  document.getElementById("notice-mode-word").addEventListener("click",()=>setMode(true),{signal});
  setMode(false);
  const cards = new Map();
  const wordBox=document.getElementById("weekly-word");
  const prefix="[[WEEKLY_WORD]]";
  const parseWord=item=>{try{return item.body?.startsWith(prefix)?{...JSON.parse(item.body.slice(prefix.length)),title:item.title}:null;}catch{return null;}};
  const initialWord={date:"2026-12-13",title:"부럽지가 않아",passage:"고린도후서 11:22-33",source:"https://www.bskorea.or.kr/bible/korbibReadpage.php?book=2co&chap=11&sec=22&version=GAE",summary:"바울은 자신의 강함이 아닌 약함을 자랑합니다. 복음은 우리가 무엇을 가치 있게 여기고 자랑하는지를 변화시킵니다. 우리 역시 세상의 기준이 아닌 하나님의 기준으로 살아가야 합니다.",questions:["나는 무엇을 자랑하고 무엇을 부러워하나요?","복음으로 인해 달라져야 할 나의 가치관은 무엇인가요?"]};
  function renderWords(words){
    const all=new Map([[initialWord.date,initialWord]]);
    for(const w of words.slice().reverse())all.set(w.date,w);
    const sorted=[...all.values()].sort((a,b)=>b.date.localeCompare(a.date));
    wordBox.replaceChildren();wordBox.hidden=false;
    const select=element("select");select.setAttribute("aria-label","말씀 날짜 선택");
    for(const w of sorted){const opt=element("option",w.date);opt.value=w.date;select.append(opt);}
    const head=element("div");head.className="weekly-word-head";head.append(element("strong","이번 주 말씀"),select);
    const content=element("div");
    const draw=()=>{const w=all.get(select.value)||sorted[0];content.replaceChildren();const passage=element("details");passage.className="weekly-scripture";const verseText=element("p",w.scripture||"");passage.append(element("summary",w.passage),verseText);if(!w.scripture){let loaded=false;passage.addEventListener("toggle",async()=>{if(!passage.open||loaded)return;loaded=true;verseText.textContent="말씀을 불러오는 중…";try{const base="https://sohn0356-git.github.io/MOA/scripture/library/ko/";const match=w.passage.trim().match(/^(.+?)\s*(\d+)(?:장|편)?\s*[:：]\s*(\d+)(?:\s*[-~–]\s*(\d+))?절?$/);if(!match)throw Error("본문 형식");const catalog=await fetch("https://raw.githubusercontent.com/sohn0356-git/MOA/main/src/apps/meditation/scriptureCatalog.json").then(r=>{if(!r.ok)throw Error("catalog");return r.json();});const book=catalog.find(b=>b.name===match[1].replace(/\s/g,""));const first=Number(match[3]),last=Number(match[4]||match[3]);if(!book||first<1||last<first||last>book.chapters[Number(match[2])-1])throw Error("range");const data=await fetch(base+book.slug+".json").then(r=>{if(!r.ok)throw Error("fetch");return r.json();});const verses=[];for(let n=first;n<=last;n++){const v=data.chapters?.[match[2]]?.[n];if(!v)throw Error("verse");verses.push(n+"  "+v);}verseText.textContent=verses.join("\n\n")+"\n\n"+data.translation+" · MOA 성경 데이터";}catch{loaded=false;verseText.textContent="말씀을 불러오지 못했습니다. 접었다 다시 펼쳐 주세요.";}});}content.append(element("h3",w.title),passage,element("h4","본문 내용"),element("p",w.summary),element("h4","나눔 질문"));w.questions.forEach((q,i)=>{const row=element("div");row.className="weekly-question";row.append(element("strong",String(i+1).padStart(2,"0")),element("span",q));content.append(row);});};
    select.addEventListener("change",draw);wordBox.append(head,content);draw();
  }
  let approved = false;
  let admin = false;
  let stopList;
  let initialized=false;

  function showStatus(target, message) {
    if (!signal.aborted) target.textContent = message;
  }

  function noticeCard(item) {
    const article = element("article");
    article.className = "notice-card";
    const title = element("h3");
    const body = element("p");
    const meta = element("time"); meta.className="notice-date";
    const heading=element("div");heading.className="notice-heading";heading.append(title,meta);
    const footer = element("div");
    footer.className = "notice-reactions";
    const toggle = element("button", "☺");
    toggle.className = "reaction-toggle";
    toggle.type = "button";
    toggle.setAttribute("aria-label", "공감 이모지 선택");
    toggle.setAttribute("aria-expanded", "false");
    const palette = element("div");
    palette.className = "reaction-palette";
    palette.hidden = true;
    const counts = element("span");
    counts.className = "reaction-counts";
    const reactions = collection(doc(notices, item.id), "reactions");
    let current;
    let ready = false;
    let saving = false;

    function showPalette(open) {
      palette.hidden = !open;
      toggle.setAttribute("aria-expanded", String(open));
      if (open) palette.firstElementChild?.focus();
      else toggle.focus();
    }

    toggle.disabled = true;
    toggle.addEventListener("click", () => showPalette(palette.hidden));
    footer.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !palette.hidden) showPalette(false);
    });
    const buttons = emojis.map(([key, emoji, label]) => {
      const button = element("button", emoji);
      button.type = "button";
      button.setAttribute("aria-label", label);
      button.setAttribute("aria-pressed", "false");
      button.addEventListener("click", async () => {
        if (!approved || !ready || saving || signal.aborted) return;
        saving = true;
        const ref = doc(reactions, uid);
        showPalette(false);
        try {
          if (current === key) await deleteDoc(ref);
          else await setDoc(ref, { emoji: key });
        } catch { showStatus(status, "공감을 저장하지 못했습니다."); }
        finally { saving = false; }
      });
      palette.append(button);
      return button;
    });
    const stop = onSnapshot(reactions, { includeMetadataChanges: true }, (snapshot) => {
      if (!approved || signal.aborted || snapshot.metadata.fromCache) return;
      ready = true;
      toggle.disabled = false;
      current = undefined;
      const totals = new Map();
      for (const entry of snapshot.docs) {
        const key = entry.data().emoji;
        totals.set(key, (totals.get(key) ?? 0) + 1);
        if (entry.id === uid) current = key;
      }
      toggle.textContent = emojis.find(([key]) => key === current)?.[1] ?? "☺";
      counts.replaceChildren();
      emojis.forEach(([key, emoji, label], index) => {
        buttons[index].setAttribute("aria-pressed", String(key === current));
        const count = totals.get(key);
        if (count) {
          const pill = element("span", emoji + " " + count);
          pill.setAttribute("aria-label", label + " " + count + "명");
          counts.append(pill);
        }
      });
    }, () => showStatus(status, "공감 수를 불러오지 못했습니다."));
    footer.append(toggle, counts, palette);
    article.append(heading, body, footer);

    function update(value) {
      title.textContent = value.title;
      body.textContent = value.body;
      const date=value.createdAt?.toDate?.();meta.textContent=date?new Intl.DateTimeFormat("ko-KR",{month:"numeric",day:"numeric",timeZone:"Asia/Seoul"}).format(date):"";
    }
    update(item);
    return { article, update, stop };
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!admin || !approved || signal.aborted || submit.disabled) return;
    const data = new FormData(form);
    const title = data.get("title").trim();
    let body = data.get("body").trim();
    const date=data.get("wordDate"),passage=data.get("passage").trim(),questions=[data.get("question1").trim(),data.get("question2").trim()];
    if(wordMode){if(!date||!passage||questions.some(q=>!q)){showStatus(formStatus,"말씀 날짜, 본문, 질문 두 개를 모두 입력해 주세요.");return;}body=prefix+JSON.stringify({date,passage,summary:body,questions,scripture:data.get("scripture").trim()});if(body.length>3000){showStatus(formStatus,"말씀 내용을 조금 줄여 주세요.");return;}}
    if (!title || !body) return;
    submit.disabled = true;
    try {
      await addDoc(notices, { title, body, authorUid: uid, createdAt: serverTimestamp() });
      if (!signal.aborted) form.reset();
      showStatus(formStatus, "공지를 올렸습니다.");
    } catch { showStatus(formStatus, "공지를 올리지 못했습니다. 관리자 권한과 규칙을 확인해 주세요."); }
    finally { if (!signal.aborted) submit.disabled = false; }
  }, { signal });

  function setAccess(value) {
    if (approved === value) return;
    approved = value;
    if (approved) {
      status.textContent = "공지사항 불러오는 중…";list.setAttribute("aria-busy","true");
      stopList = onSnapshot(query(notices, orderBy("createdAt", "desc"), limit(20)), {
        includeMetadataChanges: true
      }, (snapshot) => {
        if (!approved || signal.aborted || snapshot.metadata.fromCache) return;
        if(initialized && "Notification" in window && Notification.permission==="granted" && localStorage.getItem("highteacher-notifications")!=="off"){
          for(const change of snapshot.docChanges())if(change.type==="added"&&!cards.has(change.doc.id)){
            const item=change.doc.data();if(item.authorUid===uid)continue;
            const options={body:item.body||"",tag:"notice-"+change.doc.id,icon:"./icons/icon-192.png",data:{url:"./"}};
            // Live Firestore notifications only; no push messaging or background subscription.
            Promise.resolve(navigator.serviceWorker?.getRegistration()).then(reg=>{if(reg)return reg.showNotification(item.title||"새 공지",options);throw new Error("No service worker");}).catch(()=>{try{new Notification(item.title||"새 공지",options);}catch{}});
          }
        }
        initialized=true;
        const words=snapshot.docs.map(entry=>parseWord(entry.data())).filter(Boolean);renderWords(words);
        const regular=snapshot.docs.filter(entry=>!parseWord(entry.data()));
        const active = new Set(regular.map((entry) => entry.id));
        for (const [id, card] of cards) {
          if (active.has(id)) continue;
          card.stop();
          card.article.remove();
          cards.delete(id);
        }
        regular.forEach((entry, index) => {
          const item = { ...entry.data(), id: entry.id };
          const card = cards.get(entry.id) ?? noticeCard(item);
          cards.set(entry.id, card);
          card.update(item);
          if (list.children[index] !== card.article) {
            list.insertBefore(card.article, list.children[index] ?? null);
          }
        });
        status.textContent = active.size ? "" : "등록된 공지사항이 없습니다.";list.removeAttribute("aria-busy");onReady();
      }, () => {showStatus(status, "공지사항을 불러오지 못했습니다.");list.removeAttribute("aria-busy");onReady();});
    } else {
      initialized=false;list.removeAttribute("aria-busy");
      stopList?.();
      stopList = undefined;
      for (const card of cards.values()) card.stop();
      cards.clear();
      list.replaceChildren();wordBox.hidden=true;wordBox.replaceChildren();
      status.textContent = "교사 계정으로 로그인하면 공지사항을 볼 수 있습니다.";
    }
  }

  submit.disabled = false;
  return {
    setAccess,
    setAdmin(value) { admin = value; },
    stop() {
      setAccess(false);
      form.reset();
      formStatus.textContent = "";
    }
  };
}
