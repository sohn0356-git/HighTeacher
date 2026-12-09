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
  const cards = new Map();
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
    const body = data.get("body").trim();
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
        const active = new Set(snapshot.docs.map((entry) => entry.id));
        for (const [id, card] of cards) {
          if (active.has(id)) continue;
          card.stop();
          card.article.remove();
          cards.delete(id);
        }
        snapshot.docs.forEach((entry, index) => {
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
      list.replaceChildren();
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
