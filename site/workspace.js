import { avatarOptions, avatarStyle, drawAvatar } from "./avatars.js?v=local";
import { weekOf } from "./manitto.js?v=local";
import { watchNotices } from "./notices.js?v=local";
import { bulletinTemplate, previousBulletin, renderHomeBulletin, seoulToday, watchBulletin } from "./bulletin.js?v=local";

const byId = (id) => document.getElementById(id);
function element(tag, content) {
  const node = document.createElement(tag);
  if (content !== undefined) node.textContent = content;
  return node;
}

export function watchWorkspace(db, user, sdk, signal, onReady=()=>{}) {
  const pendingHome=new Set(["notices","bulletin"]);const homeReady=key=>{pendingHome.delete(key);if(!pendingHome.size&&!signal.aborted)onReady();};
  const { collection, doc, onSnapshot, addDoc, setDoc, updateDoc, deleteDoc, runTransaction, serverTimestamp } = sdk;
  const personal = byId("personal");
  const profile = byId("profile-form");
  const avatarPreview = byId("my-avatar-preview");
  const avatarKeys = Object.keys(avatarOptions);
  const personalStatus = byId("personal-status");
  const eventForm = byId("event-form");
  const taskForm = byId("task-form");
  const taskList = byId("task-list");
  const myCues = byId("my-cues");
  const myTasks = byId("my-tasks");
  const signupList = byId("signup-list");
  const signupStatus = byId("signup-status");
  const calendarStatus = byId("calendar-status");
  const bulletin = watchBulletin(db, user, sdk, signal);
  const notices = watchNotices(db, user.uid, sdk, signal, ()=>homeReady("notices"));
  const social = watchSocial(db, user, sdk, signal, items=>{meetings=items;renderTasks();});
  const month = element("input");
  month.type = "month";
  month.className = "calendar-month";
  month.setAttribute("aria-label", "달력 월");
  month.value = seoulToday().slice(0, 7);
  const grid = element("div");
  grid.className = "calendar-grid";
  const daily = element("ul");daily.classList.add("calendar-selected-list");
  const calendarHead=element("div");calendarHead.className="calendar-head";const addTask=element("button");addTask.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>';addTask.type="button";addTask.className="calendar-add";addTask.setAttribute("aria-label","할 일 추가");addTask.title="할 일 추가";calendarHead.append(month,addTask);byId("calendar").replaceChildren(calendarHead,grid,daily);
  const taskDialog=byId("task-dialog");
  function openTask(date){if(!approved)return;taskForm.elements.namedItem("date").value=date;if(!taskDialog.open)taskDialog.showModal();taskForm.elements.namedItem("title").focus();}
  addTask.addEventListener("click",()=>openTask(selectedDate),{signal});
  byId("task-dialog-close").addEventListener("click",()=>taskDialog.close(),{signal});
  taskDialog.addEventListener("click",e=>{if(e.target===taskDialog){const rect=taskDialog.getBoundingClientRect();if(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom)taskDialog.close();}},{signal});
  const bulletinStatus = byId("bulletin-status");
  let approved = false;
  let admin = false;
  let teacherId;
  let days = [], meetings = [];
  let tasks = [];
  let completions = [];
  const profileDo=byId("profile-do-list");
  const taskStates={todo:"To do",doing:"Doing",done:"Done",canceled:"Canceled"};
  const stateOf=t=>t?.status in taskStates?t.status:t?.done?"done":"todo";
  function occurrences(from,to){const result=[];const records=new Map(completions.map(x=>[x.id,x]));for(const t of tasks){if(!t.repeat||t.repeat==="none"){if(t.date>=from&&t.date<=to)result.push(t);continue;}for(let d=new Date(from+"T00:00:00Z");d.toISOString().slice(0,10)<=to;d.setUTCDate(d.getUTCDate()+1)){const date=d.toISOString().slice(0,10);if(date<t.date)continue;const start=new Date(t.date+"T00:00:00Z");const delta=Math.round((d-start)/86400000);const last=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();if(t.repeat==="daily"||(t.repeat==="weekly"&&delta%7===0)||(t.repeat==="monthly"&&d.getUTCDate()===Math.min(start.getUTCDate(),last)))result.push({...t,date,occurrence:true,status:records.has(t.id+"_"+date)?(records.get(t.id+"_"+date).status||"done"):"todo",done:false});}}return result;}
  let teachers = [];
  let requests = [], linkedAccounts=[], stopLinked;
  let cues = [];
  let listeners = [];
  let stopRequests;
  let requested = false;
  let profileDirty = false;
  let editMode = null;
  const summary = byId("profile-summary");
  const editorDialog=byId("profile-editor-dialog");
  function openEditor(mode) { editMode=mode;profileDirty=false;renderRoster();byId("profile-editor-title").textContent=mode==="avatar"?"캐릭터 수정":"개인정보 수정";byId("random-avatar").hidden=mode!=="avatar";if(mode&&!editorDialog.open)editorDialog.showModal();else if(!mode&&editorDialog.open)editorDialog.close(); }
  editorDialog.addEventListener("close",()=>{if(editMode)openEditor(null);},{signal});
  byId("random-avatar").addEventListener("click",()=>{for(const [key,count] of Object.entries(avatarOptions)){if(key==="presentation")continue;profile.elements.namedItem("avatar_"+key).value=Math.floor(Math.random()*count);}profileDirty=true;drawAvatar(avatarPreview,readAvatar());},{signal});
  byId("edit-avatar").addEventListener("click",()=>openEditor("avatar"),{signal});
  byId("edit-info").addEventListener("click",()=>openEditor("info"),{signal});
  byId("cancel-profile").addEventListener("click",()=>openEditor(null),{signal});
  let selectedDate = seoulToday();
  let stopHomeBulletin;
  let homeSunday;
  let bulletinSequence = 0;
  const mentions = createMentionPicker(signal);

  const values = (form) => Object.fromEntries(new FormData(form));
  const showStatus = (node, message) => { if (!signal.aborted) node.textContent = message; };
  function readCollection(path, callback, errorNode) {
    return onSnapshot(collection(db, path), { includeMetadataChanges: true }, (snapshot) => {
      if (!signal.aborted && !snapshot.metadata.fromCache) callback(
        snapshot.docs.map((entry) => ({ ...entry.data(), id: entry.id }))
      );
    }, () => showStatus(errorNode, "데이터를 불러오지 못했습니다. 접근 권한을 확인해 주세요."));
  }

  let lastCalendarTap=null;
  const meetingTasks=()=>meetings.map(m=>({...m,isMeeting:true,assignees:m.invitees||[],detail:m.place||""}));
  const distinctTasks=items=>items.filter(t=>!meetings.some(m=>m.date===t.date&&m.title.trim()===t.title.trim()&&(!t.time||!m.time||t.time===m.time)));
  function renderCalendar() {
    const start = new Date(month.value + "-01T00:00:00Z");
    grid.replaceChildren(...["일","월","화","수","목","금","토"].map((day) => element("span", day)));
    daily.replaceChildren();
    if (!approved || Number.isNaN(start.valueOf())) return;
    const year = start.getUTCFullYear(), index = start.getUTCMonth();
    const count = new Date(Date.UTC(year, index + 1, 0)).getUTCDate();
    for (let i = 0; i < start.getUTCDay(); i++) grid.append(element("span"));
    const calendarItems=days;
    const visibleTasks=[...distinctTasks(occurrences(month.value+"-01",month.value+"-"+String(count).padStart(2,"0"))),...meetingTasks().filter(m=>m.date.startsWith(month.value))];
    for (let day = 1; day <= count; day++) {
      const key = month.value + "-" + String(day).padStart(2, "0");
      const hasEvents = calendarItems.some((event) => event.date === key);
      const hasTasks = visibleTasks.some(task=>task.date===key);
      const button = element("button");button.append(element("span",day));const dots=element("span");dots.className="calendar-dots";if(hasEvents){const d=element("i");d.className="event-dot";dots.append(d);}if(hasTasks){const d=element("i");d.className=visibleTasks.some(t=>t.date===key&&["todo","doing"].includes(stateOf(t)))?"task-dot":"done-dot";dots.append(d);}button.append(dots);if(key===seoulToday())button.classList.add("calendar-today");
      button.type = "button";
      button.setAttribute("aria-label", key + (hasEvents ? " 일정 있음" : ""));
      button.setAttribute("aria-pressed", String(selectedDate === key));
      button.addEventListener("click", () => {
        const repeatTap=lastCalendarTap===key && selectedDate===key;
        lastCalendarTap=key;
        selectedDate = key;
        eventForm.elements.namedItem("date").value = key;
        taskForm.elements.namedItem("date").value = key;
        renderCalendar();
        if(repeatTap){lastCalendarTap=null;openTask(key);}
      });
      grid.append(button);
    }
    if(selectedDate && selectedDate.startsWith(month.value)){const heading=element("li",selectedDate+" 일정");heading.className="calendar-day-heading";daily.append(heading);if(!visibleTasks.some(t=>t.date===selectedDate)&&!calendarItems.some(t=>t.date===selectedDate))daily.append(element("li","등록된 일정이 없어요."));}
    const dayLine=taskLine();for (const t of visibleTasks.filter(t=>t.date===selectedDate).sort((a,b)=>(a.time||"").localeCompare(b.time||"")))daily.append(dayLine(t));
    for (const item of calendarItems.filter((event) => event.date === selectedDate).sort((a,b)=>(a.time||"").localeCompare(b.time||""))) {
      const row=element("li");row.className="calendar-event-card";row.append(element("strong",item.isMeeting?"모임 · "+item.title:item.title),element("small",[item.time,item.place].filter(Boolean).join(" · ")));if(item.isMeeting)row.append(meetingStatusControl(db,user,sdk,item,teacherId,calendarStatus));daily.append(row);
    }
  }

  function taskLine(){
    const names=new Map(teachers.map(t=>[t.id,t.name]));
    return task=>{
      const item=element("li");item.className="assigned-task";const head=element("div");head.className="task-heading";head.append(element("strong",task.title));
      const current=stateOf(task);
      item.dataset.taskState=current;
      if(task.assignees.includes(teacherId)||(task.isMeeting&&task.author===user.uid)){
        const picker=element("select");picker.className="task-state";picker.dataset.state=current;picker.setAttribute("aria-label",task.title+" 상태");
        for(const [value,label] of Object.entries(taskStates)){const opt=element("option",label);opt.value=value;picker.append(opt);}picker.value=current;
        picker.addEventListener("change",async()=>{const status=picker.value;picker.disabled=true;try{
          if(task.isMeeting)await updateDoc(doc(db,"teacherMeetings",task.id),{status});
          else if(task.occurrence)await setDoc(doc(db,"taskCompletions",task.id+"_"+task.date),{taskId:task.id,date:task.date,status,doneBy:user.uid,doneAt:serverTimestamp()});
          else await updateDoc(doc(db,"teacherTasks",task.id),{status,done:status==="done",doneBy:user.uid,doneAt:serverTimestamp()});
          picker.dataset.state=status;item.dataset.taskState=status;
        }catch{picker.value=current;showStatus(calendarStatus,"상태를 저장하지 못했어요.");byId("profile-do-status").textContent="상태를 저장하지 못했어요.";}finally{picker.disabled=false;}});
        head.append(picker);
      }else{const badge=element("span",taskStates[current]);badge.className="task-state";badge.dataset.state=current;head.append(badge);}
      if(admin||task.assignees.includes(teacherId)||(task.isMeeting&&task.author===user.uid)||(!task.isMeeting&&task.owner===user.uid)){const remove=element("button");remove.type="button";remove.className="task-delete";remove.setAttribute("aria-label",task.title+" 삭제");remove.innerHTML='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6"/></svg>';remove.addEventListener("click",async()=>{if(!confirm(task.title+(task.occurrence?" 반복 일정 전체를 삭제할까요?":" 일정을 삭제할까요?")))return;remove.disabled=true;try{await deleteDoc(doc(db,task.isMeeting?"teacherMeetings":"teacherTasks",task.id));}catch{showStatus(calendarStatus,"일정을 삭제하지 못했어요.");byId("profile-do-status").textContent="일정을 삭제하지 못했어요.";remove.disabled=false;}});head.append(remove);}
      item.append(head);if(task.detail)item.append(element("p",task.detail));item.append(scheduleFooter(task,task.assignees,teachers));return item;
    };
  }

  function renderTasks() {
    renderCalendar();
    const today=seoulToday();const end=new Date(today+"T00:00:00Z");end.setUTCDate(end.getUTCDate()+90);const horizon=end.toISOString().slice(0,10);const sorted=[...distinctTasks([...occurrences(today,horizon),...tasks.filter(t=>(!t.repeat||t.repeat==="none")&&t.date>horizon)]),...meetingTasks().filter(m=>m.date>=today)].sort((a,b)=>(a.date+(a.time||"")).localeCompare(b.date+(b.time||"")));
    const line=taskLine();
    byId("upcoming-count").textContent=sorted.length+"개";taskList.replaceChildren();let previous="";
    for(const task of sorted){if(task.date!==previous){const date=element("li",new Intl.DateTimeFormat("ko-KR",{month:"long",day:"numeric",weekday:"short",timeZone:"UTC"}).format(new Date(task.date+"T00:00:00Z")));date.className="task-date";taskList.append(date);previous=task.date;}taskList.append(line(task));}
    if(!sorted.length)taskList.append(element("li","다가오는 할 일이 없어요."));
    myTasks.replaceChildren(...sorted.filter(t=>t.assignees.includes(teacherId)).map(line));
    profileDo.replaceChildren(...sorted.filter(t=>t.assignees.includes(teacherId)).map(line));if(!profileDo.children.length)profileDo.append(element("li","배정된 할 일이 없어요."));
    if(teacherId&&!myTasks.children.length)myTasks.append(element("li","함께할 일이 없어요."));
  }

  function readAvatar() {
    return Object.fromEntries(avatarKeys.map((key) =>
      [key, Number(profile.elements.namedItem("avatar_" + key).value)]));
  }

  function renderRoster() {
    mentions.setTeachers(teachers);
    const self = teachers.find(({ id }) => id === teacherId);
    summary.hidden = !approved || !self;
    profile.hidden = !approved || !self || !editMode;
    byId("profile-fields").hidden = editMode !== "info";
    profile.querySelector(".avatar-editor").hidden = editMode !== "avatar";
    if (self && approved) {
      byId("profile-name").textContent = self.name;
      byId("profile-birth").textContent = "생년월일 · " + (self.birth_date || "미등록");
      byId("profile-grade").textContent = "담당반 · " + (self.assigned_grade || "없음");
      byId("profile-students").textContent = "담당 학생 · " + (self.assigned_students || "미등록");
      byId("profile-phone").textContent = "전화번호 · " + (self.phone || "미등록");
      drawAvatar(byId("profile-avatar"),avatarStyle(self.id,self.avatar));
    }
    if (!profileDirty) {
      for (const key of ["name", "birth_date", "phone", "assigned_students", "assigned_grade"]) profile.elements.namedItem(key).value = self?.[key] ?? "";
      if (self) {
        const appearance = avatarStyle(self.id, self.avatar);
        for (const key of avatarKeys) profile.elements.namedItem("avatar_" + key).value = appearance[key];
        drawAvatar(avatarPreview, appearance);
      }
    }
    renderTasks();
    myCues.replaceChildren(...cues.filter((row) => teacherId && row?.teacherId === teacherId)
      .map((row) => element("li", ["이번 주 주보", row.c0, row.c2, row.c3].filter(Boolean).join(" · "))));
    renderRequests();
  }

  function renderRequests() {
    signupList.replaceChildren();
    const linkedList=byId("linked-account-list");linkedList.replaceChildren();
    if (!admin) return;
    const occupied=new Set(linkedAccounts.map(a=>a.teacherId));
    if(!linkedAccounts.length)linkedList.append(element("li","연결된 계정이 없습니다."));
    for(const a of linkedAccounts){const item=element("li");const teacher=teachers.find(t=>t.id===a.teacherId);const info=element("div");info.append(element("strong",teacher?.name||"교사 정보 없음"),element("small",a.email||("계정 ID · "+a.id)));item.append(info);if(a.role==="admin"){item.append(element("small","관리자"));}else{const b=element("button","연결 해제");b.type="button";b.onclick=async()=>{if(!admin||!confirm((teacher?.name||"교사")+" 계정 연결을 해제할까요?"))return;b.disabled=true;try{await runTransaction(db,async tx=>{const access=doc(db,"teacherAccess",a.id),link=doc(db,"teacherLinks",a.teacherId);const [x,y]=await Promise.all([tx.get(access),tx.get(link)]);if(x.data()?.role!=="teacher"||x.data()?.teacherId!==a.teacherId||y.data()?.uid!==a.id)throw Error("연결 정보가 변경되었습니다.");tx.delete(link);tx.delete(access);});showStatus(signupStatus,"연결을 해제했습니다. 해당 계정은 다시 로그인하면 연결을 요청할 수 있습니다.");}catch(e){showStatus(signupStatus,"연결 해제 실패: "+e.message);}finally{b.disabled=false;}};item.append(b);}linkedList.append(item);}
    if (!requests.length) signupList.append(element("li", "연결 대기 중인 계정이 없습니다."));
    for (const request of requests) {
      const item = element("li");
      item.append(element("p", request.name + " · " + request.email));
      const select = element("select");
      select.setAttribute("aria-label", request.email + "에 연결할 교사");
      const placeholder = element("option", "교사를 선택하세요");
      placeholder.value = "";
      select.append(placeholder);
      for (const teacher of teachers.filter(t=>!occupied.has(t.id))) {
        const option = element("option", [teacher.name, teacher.assigned_grade, teacher.assigned_class !== teacher.assigned_grade ? teacher.assigned_class : null].filter(Boolean).join(" · "));
        option.value = teacher.id;
        select.append(option);
      }
      const button = element("button", "계정 연결");
      button.type = "button";
      button.addEventListener("click", async () => {
        if (!admin || signal.aborted || !select.value || button.disabled) return;
        const id = select.value;
        button.disabled = true;
        try {
          await runTransaction(db, async (tx) => {
            const access = doc(db, "teacherAccess", request.id);
            const link = doc(db, "teacherLinks", id);
            const signup = doc(db, "teacherSignup", request.id);
            const teacher = doc(db, "teachers", id);
            const [account, existing, pending, person] = await Promise.all(
              [access, link, signup, teacher].map((ref) => tx.get(ref))
            );
            if (!pending.exists() || !person.exists() || account.data()?.teacherId || existing.exists()) {
              throw new Error("already-linked");
            }
            tx.set(link, { uid: request.id });
            tx.set(access, { role: account.data()?.role === "admin" ? "admin" : "teacher", teacherId: id, email: pending.data().email });
            tx.delete(signup);
          });
          showStatus(signupStatus, "Google 계정에 교사 기록을 연결했습니다.");
        } catch (error) {
          showStatus(signupStatus, error.message === "already-linked"
            ? "이미 연결된 계정 또는 교사입니다."
            : "계정을 연결하지 못했습니다. 관리자 권한과 Firestore 규칙을 확인해 주세요.");
        } finally {
          button.disabled = false;
        }
      });
      item.append(select, button);
      signupList.append(item);
    }
  }

  function clearHomeBulletin() {
    stopHomeBulletin?.();
    stopHomeBulletin = undefined;
    homeSunday = undefined;
    bulletinSequence++;
    cues = [];
  }

  function refreshHomeBulletin() {
    if (!approved || signal.aborted) return;
    const sunday = weekOf(seoulToday()).sunday;
    if (sunday === homeSunday) return;
    clearHomeBulletin();
    homeSunday = sunday;
    byId("home-bulletin").setAttribute("aria-busy","true");
    byId("home-bulletin-status").textContent="주보 불러오는 중…";
    stopHomeBulletin = onSnapshot(doc(db, "bulletins", sunday), { includeMetadataChanges: true }, async (snapshot) => {
      if (signal.aborted || !approved || homeSunday !== sunday || snapshot.metadata.fromCache) return;
      const sequence = ++bulletinSequence;
      const saved = snapshot.data();
      cues = saved?.rows ?? [];
      renderRoster();
      if (saved) {
        renderHomeBulletin(saved, sunday, "");byId("home-bulletin").removeAttribute("aria-busy");homeReady("bulletin");
        return;
      }
      const previous = await previousBulletin(db, sdk, sunday).catch(() => null);
      if (signal.aborted || !approved || sequence !== bulletinSequence) return;
      renderHomeBulletin(bulletinTemplate(previous), sunday,
        previous ? "" : "");byId("home-bulletin").removeAttribute("aria-busy");homeReady("bulletin");
    }, () => {
      if (!signal.aborted && approved && homeSunday === sunday) {
        renderHomeBulletin(bulletinTemplate(), sunday, "주보를 불러오지 못했습니다.");byId("home-bulletin").removeAttribute("aria-busy");homeReady("bulletin");
      }
    });
  }

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) refreshHomeBulletin();
  }, { signal });
  const weekClock = window.setInterval(refreshHomeBulletin, 60000);

  function setAccess(access, serverConfirmed = true) {
    const allowed = Boolean(access);
    const nextId = access?.teacherId;
    if (teacherId !== nextId) { profileDirty = false; editMode = null; }
    if(teacherId&&!nextId)requested=false;
    teacherId = nextId;
    personal.hidden = false;
    personalStatus.textContent = teacherId ? "" : "관리자가 명단과 Google 계정을 연결하면 내 정보를 수정할 수 있습니다.";
    if (serverConfirmed && !teacherId && !requested && user.email && user.emailVerified) {
      requested = true;
      setDoc(doc(db, "teacherSignup", user.uid), {
        name: (user.displayName || user.email).slice(0, 100),
        email: user.email, requestedAt: serverTimestamp()
      }).catch(() => showStatus(personalStatus, "계정 연결 요청을 보내지 못했습니다."));
    }
    if (approved !== allowed) {
      approved = allowed;
      eventForm.hidden = taskForm.hidden = !approved;
      month.disabled = !approved;addTask.disabled=!approved;if(!approved&&taskDialog.open)taskDialog.close();
      bulletin.setEnabled(approved && admin);
      notices.setAccess(approved);
      social.setAccess(approved, teacherId);
      if (approved) {
        eventForm.elements.namedItem("date").value = selectedDate;
        taskForm.elements.namedItem("date").value = selectedDate;
        listeners = [
          readCollection("calendarEvents", (items) => { days = items; renderCalendar(); }, calendarStatus),
          readCollection("teacherTasks", (items) => { tasks = items; renderTasks(); }, calendarStatus),
          readCollection("taskCompletions", (items) => { completions = items; renderTasks(); }, calendarStatus)
        ];
        refreshHomeBulletin();
      } else {
        listeners.splice(0).forEach((stop) => stop());
        days = [];
        tasks = []; completions=[];
        clearHomeBulletin();
        renderHomeBulletin(bulletinTemplate(), weekOf(seoulToday()).sunday, "기본 주보 템플릿");
      }
    }
    if (!approved) bulletinStatus.textContent = "승인된 교사 계정으로 주보를 열 수 있습니다.";
    else bulletinStatus.textContent = "";
    renderCalendar();
    renderRoster();
  }

  month.addEventListener("change", () => {
    selectedDate = month.value + "-01";
    eventForm.elements.namedItem("date").value = selectedDate;
    taskForm.elements.namedItem("date").value = selectedDate;
    renderCalendar();
  }, { signal });
  profile.addEventListener("input", () => {
    profileDirty = true;
    drawAvatar(avatarPreview, readAvatar());
  }, { signal });
  profile.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!approved || !teacherId) return;
    const { name, phone, birth_date, assigned_students, assigned_grade } = values(profile);
    if (!name.trim()) return;
    try {
      await updateDoc(doc(db, "teachers", teacherId), {
        ...(editMode === "avatar" ? { avatar: readAvatar() } : { name: name.trim(), phone: phone.trim() || null, birth_date: birth_date || null, assigned_students: assigned_students.trim() || null, assigned_grade: assigned_grade || null })
      });
      document.dispatchEvent(new CustomEvent("teacher-profile-changed"));
      profileDirty = false;
      editMode = null;if(editorDialog.open)editorDialog.close();
      renderRoster();
      showStatus(personalStatus, "저장했습니다.");
    } catch { showStatus(personalStatus, "내 정보를 저장하지 못했습니다."); }
  }, { signal });
  function clearTaskError(node){node.removeAttribute("aria-invalid");node.parentElement.querySelector(":scope > .task-field-error")?.remove();}
  function taskError(node,message){clearTaskError(node);node.setAttribute("aria-invalid","true");const error=element("small",message);error.className="task-field-error";error.setAttribute("role","alert");node.parentElement.append(error);}
  taskForm.addEventListener("input",e=>{if(e.target.hasAttribute("aria-invalid"))clearTaskError(e.target);},{signal});
  taskForm.addEventListener("click",()=>{if(mentions.selectedIds().length)clearTaskError(byId("task-mention-input"));},{signal});
  taskDialog.addEventListener("close",()=>{taskForm.querySelectorAll("[aria-invalid]").forEach(clearTaskError);},{signal});
  for (const [form, path] of [[eventForm, "calendarEvents"], [taskForm, "teacherTasks"]]) {
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!approved) return;
      const data = new FormData(form);
      const fields = { title: data.get("title").trim(), date: data.get("date"),
        owner: user.uid, createdAt: serverTimestamp() };
      if(form===taskForm){
        taskForm.querySelectorAll("[aria-invalid]").forEach(clearTaskError);
        const invalid=[];
        if(!fields.title)invalid.push([form.elements.title,"할 일 이름을 입력해 주세요."]);
        if(!fields.date)invalid.push([form.elements.date,"날짜를 선택해 주세요."]);
        if(!mentions.selectedIds().length)invalid.push([byId("task-mention-input"),"담당 교사를 한 명 이상 선택해 주세요."]);
        if(invalid.length){invalid.forEach(([node,message])=>taskError(node,message));invalid[0][0].focus();return;}
      }
      if (!fields.title || !fields.date) return;
      if (path === "calendarEvents") { fields.place = data.get("place").trim(); fields.time = data.get("time") || ""; }
      else {
        fields.detail = data.get("detail").trim();
        if(data.get("time"))fields.time=data.get("time");
        fields.repeat=data.get("repeat")||"none";
        fields.assignees = mentions.selectedIds();
        if (!fields.assignees.length) {
          calendarStatus.textContent = "담당 교사를 한 명 이상 선택해 주세요.";
          return;
        }
      }
      const button = form.querySelector("button");
      button.disabled = true;
      try {
        await addDoc(collection(db, path), fields);
        if (!signal.aborted) {
          form.reset();
          if (form === taskForm) {mentions.clear();taskDialog.close();}
          form.elements.namedItem("date").value = selectedDate;
          showStatus(calendarStatus, "저장했습니다.");
        }
      } catch { showStatus(calendarStatus, "저장하지 못했습니다."); }
      finally { button.disabled = false; }
    }, { signal });
  }

  month.disabled = true;addTask.disabled=true;
  byId("bulletin-date").disabled = true;
  calendarStatus.textContent = "승인된 교사 계정으로 일정과 할 일을 열 수 있습니다.";
  return {
    setAccess(access, confirmed) {
      setAccess(access, confirmed);
      if (approved) calendarStatus.textContent = "";
    },
    setRoster(value) { teachers = value; social.setRoster(value); bulletin.setRoster(value); renderRoster(); },
    setAdmin(value) {
      admin = value;
      bulletin.setEnabled(approved && admin);
      notices.setAdmin(value);
      stopRequests?.();
      stopRequests = undefined;
      requests = [];stopLinked?.();stopLinked=undefined;linkedAccounts=[];
      renderRequests();
      if(admin)stopLinked=readCollection("teacherAccess",items=>{linkedAccounts=items.filter(a=>a.teacherId);renderRequests();},signupStatus);
      if (admin) stopRequests = readCollection("teacherSignup", (items) => {
        requests = items;
        renderRequests();
      }, signupStatus);
    },
    stop() {
      bulletin.setEnabled(false);
      notices.stop();
      social.setAccess(false);
      clearHomeBulletin();
      window.clearInterval(weekClock);
      mentions.clear();
      renderHomeBulletin(bulletinTemplate(), weekOf(seoulToday()).sunday, "기본 주보 템플릿");
      listeners.forEach((stop) => stop());
      stopRequests?.();stopLinked?.();byId("linked-account-list").replaceChildren();
      summary.hidden = true;
      personal.hidden = profile.hidden = eventForm.hidden = taskForm.hidden = true;
      month.disabled = true;addTask.disabled=true;if(taskDialog.open)taskDialog.close();
      month.value = seoulToday().slice(0, 7);
      for (const form of [profile, eventForm, taskForm]) form.reset();
      avatarPreview.width = avatarPreview.width;
      for (const node of [grid, daily, taskList, myCues, myTasks, profileDo, signupList, signupStatus, calendarStatus,
        personalStatus]) node.replaceChildren();
      byId("calendar").replaceChildren();
    }
  };
}

function createMentionPicker(signal) {
  const field = byId("task-mentions");
  const input = byId("task-mention-input");
  const tray = byId("task-mention-chips");
  const popup = byId("task-mention-options");
  const selected = new Set();
  const allButton=byId("task-select-all");
  allButton.addEventListener("click",()=>{const all=teachers.length>0&&teachers.every(t=>selected.has(t.id));selected.clear();if(!all)teachers.forEach(t=>selected.add(t.id));close();renderChips();},{signal});
  let teachers = [];
  let matches = [];
  let active = -1;

  function close() {
    popup.hidden = true;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
    active = -1;
  }

  function highlight(index) {
    active = index;
    Array.from(popup.children).forEach((option, i) => {
      option.setAttribute("aria-selected", String(i === active));
    });
    const option = popup.children[active];
    if (option) {
      input.setAttribute("aria-activedescendant", option.id);
      option.scrollIntoView({ block: "nearest" });
    } else input.removeAttribute("aria-activedescendant");
  }

  function renderChips() {
    tray.replaceChildren();
    const all=teachers.length>0&&teachers.every(t=>selected.has(t.id));allButton.textContent=all?"전체 해제":"전체 선택";allButton.disabled=!teachers.length;
    if(all){const chip=element("button","전체 교사 ("+teachers.length+"명) ×");chip.type="button";chip.addEventListener("click",()=>{selected.clear();renderChips();});tray.append(chip);return;}
    for (const teacher of teachers) {
      if (!selected.has(teacher.id)) continue;
      const button = element("button", "@" + teacher.name + " ×");
      button.type = "button";
      button.setAttribute("aria-label", teacher.name + " 태그 제거");
      button.addEventListener("click", () => {
        selected.delete(teacher.id);
        renderChips();
        input.focus();
      });
      tray.append(button);
    }
  }

  function choose(teacher) {
    selected.add(teacher.id);
    input.value = "";
    input.focus();
    close();
    renderChips();
  }

  function updateSuggestions() {
    const query = input.value.trim();
    const needle = query.replace(/^@/,"").replace(/\s/g, "").toLocaleLowerCase("ko");
    matches = teachers.filter(({ id, name }) =>
      !selected.has(id) && name.replace(/\s/g, "").toLocaleLowerCase("ko").includes(needle)
    ).slice(0, 12);
    popup.replaceChildren();
    popup.hidden = false;
    input.setAttribute("aria-expanded", "true");
    if (!matches.length) {
      const empty = element("li", "해당하는 교사가 없습니다.");
      empty.setAttribute("role", "presentation");
      popup.append(empty);
      input.removeAttribute("aria-activedescendant");
      active = -1;
      return;
    }
    matches.forEach((teacher, index) => {
      const option = element("li");
      option.id = "task-mentioned-" + index;
      option.setAttribute("role", "option");
      option.append(element("strong", "@" + teacher.name));
      const grade = teacher.assigned_grade ?? (/^고[123]$/.test(teacher.assigned_class ?? "") ? teacher.assigned_class : null);
      if (grade) option.append(element("small", grade));
      option.addEventListener("pointerdown", (event) => event.preventDefault());
      option.addEventListener("click", () => choose(teacher));
      popup.append(option);
    });
    highlight(-1);
  }

  input.addEventListener("input", updateSuggestions, { signal });
  input.addEventListener("focus", updateSuggestions, { signal });
  input.addEventListener("keydown", (event) => {
    if (event.isComposing || popup.hidden) return;
    if (event.key === "Escape") { event.preventDefault(); close(); }
    if ((event.key === "ArrowDown" || event.key === "ArrowUp") && matches.length) {
      event.preventDefault();
      const offset = event.key === "ArrowDown" ? 1 : -1;
      highlight((Math.max(active, offset < 0 ? 0 : -1) + offset + matches.length) % matches.length);
    }
    if (event.key === "Enter") {
      event.preventDefault();
      if (matches[active]) choose(matches[active]);
      else if (matches.length === 1) choose(matches[0]);
    }
  }, { signal });
  field.addEventListener("focusout", (event) => {
    if (!field.contains(event.relatedTarget)) close();
  }, { signal });

  return {
    setTeachers(value) {
      teachers = value;
      for (const id of selected) if (!teachers.some((teacher) => teacher.id === id)) selected.delete(id);
      renderChips();
      if (!popup.hidden) updateSuggestions();
    },
    selectedIds: () => [...selected],
    clear() { selected.clear(); input.value = ""; close(); renderChips(); }
  };
}

function schedulePeople(ids,roster,responses=null){const wrap=element("div");wrap.className="schedule-people";const strip=element("div");strip.className="schedule-avatar-strip";const people=[...new Set(ids||[])];function render(expanded){strip.replaceChildren();for(const id of people.slice(0,expanded?people.length:4)){const t=roster.find(x=>x.id===id);const person=element("div");person.className="schedule-person";if(responses){person.dataset.attendance=responses.get(id)||"pending";person.title=({yes:"참여",no:"불참",pending:"미응답"})[person.dataset.attendance];}const circle=element("span");circle.className="meeting-avatar";circle.title=t?.name||"교사";const canvas=element("canvas");canvas.setAttribute("aria-label",circle.title);circle.append(canvas);drawAvatar(canvas,avatarStyle(id,t?.avatar));person.append(circle,element("span",circle.title));strip.append(person);}if(people.length>4){const more=element("button",expanded?"접기":"··· +"+(people.length-4));more.type="button";more.className="schedule-more";more.setAttribute("aria-expanded",String(expanded));more.addEventListener("click",()=>render(!expanded));strip.append(more);}}wrap.append(strip);render(false);return wrap;}
function scheduleFooter(record,ids,roster,responses=null){const footer=element("div");footer.className="schedule-card-footer";const date=element("small",[record.date,record.time].filter(Boolean).join(" · "));date.className="schedule-card-date";footer.append(schedulePeople(ids,roster,responses),date);return footer;}
function meetingStatusControl(db,user,sdk,meeting,teacherId,statusNode){const states={todo:"To do",doing:"Doing",done:"Done",canceled:"Canceled"};const current=Object.hasOwn(states,meeting.status)?meeting.status:"todo";const editable=meeting.author===user.uid||(meeting.invitees||[]).includes(teacherId);const control=element(editable?"select":"span",editable?undefined:states[current]);control.className="task-state";control.dataset.state=current;if(editable){control.setAttribute("aria-label",meeting.title+" 상태");for(const [value,label] of Object.entries(states)){const option=element("option",label);option.value=value;control.append(option);}control.value=current;control.addEventListener("change",async()=>{control.disabled=true;try{await sdk.updateDoc(sdk.doc(db,"teacherMeetings",meeting.id),{status:control.value});}catch{control.value=current;statusNode.textContent="모임 상태를 저장하지 못했어요.";}finally{control.disabled=false;}});}return control;}
function watchSocial(db,user,sdk,signal,onMeetings=()=>{}) {
  const {collection,doc,onSnapshot,addDoc,setDoc,serverTimestamp,query,orderBy,limit,where}=sdk;
  const feed=byId("community-feed"), list=byId("poll-list"), chat=byId("community-form"), poll=byId("poll-form");
  const chatStatus=byId("community-status"), pollStatus=byId("poll-status");
  let ownTeacherId; let active=false, stops=[], voteStops=[], roster=[], messages=[], polls=[];
  const name=id=>roster.find(t=>t.id===id)?.name || "교사";
  let socialStates=new Map(),socialReactions=[],presence=new Map(),presenceTimer;
  const heartbeat=()=>{if(active&&ownTeacherId&&!signal.aborted&&document.visibilityState==="visible")setDoc(doc(db,"teacherPresence",ownTeacherId),{teacherId:ownTeacherId,seenAt:serverTimestamp()}).catch(()=>{});};
  document.addEventListener("visibilitychange",heartbeat,{signal});signal.addEventListener("abort",()=>clearInterval(presenceTimer),{once:true});
  document.addEventListener("teacher-profile-changed",()=>{if(active&&ownTeacherId)setDoc(doc(db,"teacherProfileActivity",ownTeacherId),{teacherId:ownTeacherId,updatedAt:serverTimestamp()}).catch(()=>{});},{signal});
  let profileActivity=new Map();
  let prayerSessions=[],prayerStart=null,prayerTick,prayerWeekStop,prayerWeekTimer,prayerWeekKey;let myPrayerRecipient=null;
  const durationText=seconds=>Math.floor(seconds/60)+"분 "+seconds%60+"초";
  function startPrayer(id){if(!active||prayerStart||!id||id===ownTeacherId)return;prayerStart={id:crypto.randomUUID(),recipient:id,at:Date.now(),date:seoulToday()};byId("relay-target").textContent=name(id)+" 선생님을 위한 기도";byId("relay-timer").hidden=false;clock();prayerTick=setInterval(clock,250);renderRelay();}

  byId("relay-cancel").addEventListener("click",()=>{if(prayerStart&&confirm("저장하지 않고 기도를 종료할까요?")){stopPrayer();renderRelay();}},{signal});
  byId("relay-start").addEventListener("click",()=>{const id=byId("relay-recipient").value;if(!id){byId("relay-status").textContent="기도할 선생님을 선택해 주세요.";return;}startPrayer(id);},{signal});
  function clock(){if(!prayerStart)return;const sec=Math.floor((Date.now()-prayerStart.at)/1000);byId("relay-clock").textContent=String(Math.floor(sec/60)).padStart(2,"0")+":"+String(sec%60).padStart(2,"0");}
  function stopPrayer(){clearInterval(prayerTick);prayerStart=null;byId("relay-clock").textContent="00:00";byId("relay-target").textContent="기도 스톱워치";}
  signal.addEventListener("abort",stopPrayer,{once:true});
  byId("relay-finish").addEventListener("click",async()=>{if(!active||!prayerStart)return;const session=prayerStart,seconds=Math.min(86400,Math.floor((Date.now()-session.at)/1000));if(seconds<1)return;const button=byId("relay-finish");button.disabled=true;try{await setDoc(doc(db,"teacherPrayerSessions",session.id),{teacherId:ownTeacherId,recipientId:session.recipient,date:session.date,seconds,createdAt:serverTimestamp()});stopPrayer();byId("relay-status").textContent="기도 시간을 기록했어요.";renderRelay();}catch{byId("relay-status").textContent="기도 시간을 저장하지 못했어요. 다시 시도해 주세요.";}finally{button.disabled=false;}},{signal});
  let racePlaying=false,raceTimer;
  const raceButton=byId("relay-play");
  raceButton.addEventListener("click",()=>{
    if(racePlaying){clearTimeout(raceTimer);racePlaying=false;raceButton.textContent="▶";byId("relay-race-date").textContent="";renderRelay();return;}
    const timestamp=x=>x.createdAt?.toMillis?.()||Date.parse(x.date)||0;
    const records=prayerSessions.filter(x=>x.date<=seoulToday()).slice().sort((a,b)=>timestamp(a)-timestamp(b));
    if(!active||!records.length)return;
    racePlaying=true;raceButton.textContent="■";const totals=byId("relay-totals"),received=new Map(),dateLabel=byId("relay-race-date");totals.replaceChildren();let i=0;
    records.sort((a,b)=>a.date.localeCompare(b.date)||timestamp(a)-timestamp(b));
    const delay=Math.max(100,Math.min(350,12000/records.length));
    const format=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Seoul",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
    const tick=()=>{if(!active||signal.aborted||!racePlaying){racePlaying=false;raceButton.textContent="▶";dateLabel.textContent="";return;}if(i<records.length){const x=records[i++];const ms=x.createdAt?.toMillis?.();dateLabel.textContent=ms?format.format(new Date(ms)).replaceAll("-","."):x.date.replaceAll("-",".");received.set(x.recipientId,(received.get(x.recipientId)||0)+x.seconds);renderPrayerRace(totals,received,true);raceTimer=setTimeout(tick,delay);}else{dateLabel.textContent=seoulToday().replaceAll("-",".");racePlaying=false;raceButton.textContent="▶";renderRelay();}};
    tick();
  },{signal});
  signal.addEventListener("abort",()=>clearTimeout(raceTimer),{once:true});
  function renderPrayerRace(totals,received,enabled){
    const before=new Map([...totals.querySelectorAll("[data-prayer-rank-id]")].map(row=>[row.dataset.prayerRankId,{row,top:row.getBoundingClientRect().top}]));
    const sorted=[...received].sort((a,b)=>b[1]-a[1]||name(a[0]).localeCompare(name(b[0]),"ko"));
    if(!sorted.length){totals.replaceChildren();if(enabled)totals.append(element("p","첫 기도를 기다리고 있어요."));return;}
    for(const child of [...totals.children])if(!child.dataset.prayerRankId||!received.has(child.dataset.prayerRankId))child.remove();
    let rank=0,last=-1;const max=sorted[0][1]||1;
    sorted.forEach(([id,seconds],i)=>{if(seconds!==last)rank=i+1;last=seconds;let row=before.get(id)?.row;
      if(!row){row=element("div");row.className="relay-race-row";row.dataset.prayerRankId=id;const badge=element("strong");badge.className="relay-race-rank";const portrait=avatar(id);const body=element("div");body.className="relay-race-body";const head=element("div");head.className="relay-race-head";const who=element("span"),time=element("strong");head.append(who,time);const track=element("div");track.className="relay-race-track";const bar=element("div");bar.className="relay-race-bar";bar.style.width="0%";track.append(bar);body.append(head,track);row.append(badge,portrait,body);}
      row.querySelector(".relay-race-rank").textContent=rank;row.dataset.rank=String(rank);row.querySelector(".relay-race-head span").textContent=name(id);row.querySelector(".relay-race-head strong").textContent=durationText(seconds);const bar=row.querySelector(".relay-race-bar");totals.append(row);requestAnimationFrame(()=>{bar.style.width=(seconds/max*100)+"%";});
    });
    if(!window.matchMedia("(prefers-reduced-motion: reduce)").matches)for(const row of totals.children){const prev=before.get(row.dataset.prayerRankId);if(prev){const delta=prev.top-row.getBoundingClientRect().top;if(Math.abs(delta)>1)row.animate([{transform:"translateY("+delta+"px)"},{transform:"translateY(0)"}],{duration:racePlaying?180:500,easing:"ease-in-out"});}}
  }
  function renderRelay(){const list=byId("relay-list"),progress=byId("relay-progress"),totals=byId("relay-totals");list.replaceChildren();const entries=[...socialStates].filter(([id,state])=>state.prayer&&id!==ownTeacherId);const picker=byId("relay-recipient"),people=byId("relay-people");const eligible=roster.filter(t=>t.id!==ownTeacherId).sort((a,b)=>Number(b.id===myPrayerRecipient)-Number(a.id===myPrayerRecipient));picker.value=eligible.some(t=>t.id===picker.value)?picker.value:"";people.replaceChildren();for(const t of eligible){const b=element("button");b.type="button";b.className="relay-person-choice";if(t.id===myPrayerRecipient){b.classList.add("relay-manitto-choice");const crown=element("span");crown.className="relay-crown";crown.setAttribute("aria-label","이번 주 마니또");b.append(crown);}b.setAttribute("aria-pressed",String(picker.value===t.id));b.append(avatar(t.id),element("span",t.name));b.addEventListener("click",()=>{picker.value=t.id;for(const other of people.children)other.setAttribute("aria-pressed",String(other===b));});people.append(b);}if(!eligible.length)people.append(element("p","선택할 선생님이 없어요."));byId("relay-start").hidden=!!prayerStart;byId("relay-start").disabled=!active;byId("relay-recipient-label").hidden=!!prayerStart;byId("relay-finish").hidden=!prayerStart;byId("relay-cancel").hidden=!prayerStart;const sums=new Map(),received=new Map();const monday=weekOf(seoulToday()).monday;for(const x of prayerSessions){if(x.date>seoulToday())continue;if(x.date>=monday)sums.set(x.teacherId,(sums.get(x.teacherId)||0)+x.seconds);received.set(x.recipientId,(received.get(x.recipientId)||0)+x.seconds);}progress.textContent=active?"이번 주 나의 기도 시간 · "+durationText(sums.get(ownTeacherId)||0):"";if(!racePlaying)renderPrayerRace(totals,active?received:new Map(),active);if(!active||!entries.length)return;for(const [id,state] of entries){const item=element("article");item.className="relay-item";const person=element("div");person.className="relay-person";const info=element("div");info.append(element("strong",name(id)+" 선생님"),element("small","함께 기도한 시간 "+durationText(prayerSessions.filter(x=>x.recipientId===id).reduce((n,x)=>n+x.seconds,0))));person.append(avatar(id),info);const b=element("button","기도 시작");b.type="button";b.disabled=!!prayerStart;b.addEventListener("click",()=>{if(prayerStart)return;prayerStart={id:crypto.randomUUID(),recipient:id,at:Date.now(),date:seoulToday()};byId("relay-target").textContent=name(id)+" 선생님을 위한 기도";byId("relay-timer").hidden=false;clock();prayerTick=setInterval(clock,250);renderRelay();});item.append(person,element("p",state.prayer),b);list.append(item);}}
  const publishSocial=()=>{document.dispatchEvent(new CustomEvent("teacher-social-data",{detail:{states:socialStates,reactions:socialReactions,presence,profileActivity}}));renderRelay();};
  const socialResult=message=>{document.dispatchEvent(new CustomEvent("teacher-social-result",{detail:message}));byId("relay-status").textContent=message;renderRelay();};
  document.addEventListener("teacher-social-mood",async e=>{if(!active||!ownTeacherId)return;try{await setDoc(doc(db,"teacherSocialStates",ownTeacherId),{...e.detail,teacherId:ownTeacherId,updatedAt:serverTimestamp()});socialResult("저장했어요.");}catch{socialResult("저장하지 못했어요. 접근 권한을 확인해 주세요.");}},{signal});
  document.addEventListener("teacher-social-react",async e=>{if(!active||!ownTeacherId||e.detail.recipientId===ownTeacherId)return;try{const {recipientId,kind}=e.detail;await setDoc(doc(db,"teacherSocialReactions",ownTeacherId+"_"+recipientId+"_"+kind+"_"+seoulToday()),{recipientId,kind,teacherId:ownTeacherId,date:seoulToday(),createdAt:serverTimestamp()});socialResult(kind==="cheer"?"♡ 응원을 보냈어요!":"🙏 기도하는 마음을 전했어요.");}catch{socialResult("전송하지 못했어요. 접근 권한을 확인해 주세요.");}},{signal});
  const chatDialog=byId("community-dialog"),chatTitle=byId("community-dialog-title"),whisperStatus=byId("whisper-status");let chatFilter=null,adminChat=false;document.body.append(chatDialog);
  function openChat(id,asAdmin=false){if(!active||!id)return;chatFilter=id;adminChat=asAdmin;chatTitle.textContent=asAdmin?"관리자 → "+name(id)+" 선생님":id===ownTeacherId?"관리자 · 귓속말":name(id)+" 선생님 · 귓속말";whisperStatus.textContent="";chat.reset();if(!chatDialog.open)chatDialog.showModal();renderChat();}
  byId("community-close").addEventListener("click",()=>chatDialog.close(),{signal});
  document.addEventListener("teacher-story",e=>openChat(typeof e.detail==="object"?e.detail.id:e.detail,typeof e.detail==="object"&&e.detail.admin===true),{signal});
  const readWhispers=new Set();
  function renderChat(){
    feed.replaceChildren();
    const latest=new Map();for(const m of messages){if(m.recipientId!==ownTeacherId||!m.id)continue;const other=m.teacherId;if(!other)continue;const key="highteacher:whisper-read:"+ownTeacherId+":"+m.id;if(chatDialog.open&&chatFilter===other&&!adminChat){readWhispers.add(key);try{localStorage.setItem(key,"1");}catch{}}let read=readWhispers.has(key);try{read=read||localStorage.getItem(key)==="1";}catch{}if(!read)latest.set(other,m.adminSender?"관리자 귓속말":"귓속말");}
    document.dispatchEvent(new CustomEvent("teacher-stories",{detail:latest}));
    const visible=messages.filter(m=>(m.teacherId===ownTeacherId&&m.recipientId===chatFilter)||(m.recipientId===ownTeacherId&&m.teacherId===chatFilter)).reverse();
    if(!visible.length)feed.append(element("p","첫 귓속말을 보내 보세요."));
    for(const m of visible){const item=element("article");item.className="social-message";item.dataset.mine=String(m.teacherId===ownTeacherId&&(!m.adminSender||adminChat));item.append(avatar(m.teacherId));const body=element("div");body.append(element("strong",m.adminSender?"관리자":name(m.teacherId)),element("p",m.body));item.append(body);feed.append(item);}
    feed.scrollTop=feed.scrollHeight;
  }
  const dialog=byId("meeting-dialog"),people=byId("meeting-people"),add=byId("meeting-add"),all=byId("meeting-all");
  const selected=new Set();
  function avatar(id){const t=roster.find(x=>x.id===id);const wrap=element("span");wrap.className="meeting-avatar";wrap.title=name(id);const canvas=element("canvas");canvas.setAttribute("aria-label",name(id));wrap.append(canvas);drawAvatar(canvas,avatarStyle(id,t?.avatar));return wrap;}
  function renderPeople(){people.replaceChildren();for(const t of roster){const b=element("button");b.type="button";b.className="meeting-person";b.setAttribute("aria-pressed",String(selected.has(t.id)));b.append(avatar(t.id),element("span",t.name));b.addEventListener("click",()=>{if(selected.has(t.id))selected.delete(t.id);else selected.add(t.id);renderPeople();});people.append(b);}all.textContent=roster.length&&roster.every(t=>selected.has(t.id))?"전체 해제":"전체 선택";}
  all.addEventListener("click",()=>{const full=roster.every(t=>selected.has(t.id));selected.clear();if(!full)roster.forEach(t=>selected.add(t.id));renderPeople();},{signal});
  const meetingDates=new Set();let meetingMonth=seoulToday().slice(0,7);
  function renderMeetingDates(){const grid=byId("meeting-date-grid"),chips=byId("meeting-selected-dates");grid.replaceChildren();chips.replaceChildren();const [y,m]=meetingMonth.split("-").map(Number);byId("meeting-month").textContent=y+"년 "+m+"월";for(const day of ["일","월","화","수","목","금","토"])grid.append(element("small",day));const first=new Date(Date.UTC(y,m-1,1)).getUTCDay(),days=new Date(Date.UTC(y,m,0)).getUTCDate();for(let n=0;n<first;n++)grid.append(element("span"));for(let d=1;d<=days;d++){const date=meetingMonth+"-"+String(d).padStart(2,"0"),b=element("button",String(d));b.type="button";b.setAttribute("aria-label",date);b.setAttribute("aria-pressed",String(meetingDates.has(date)));b.onclick=()=>{if(meetingDates.has(date))meetingDates.delete(date);else if(meetingDates.size<31)meetingDates.add(date);else{byId("meeting-date-error").textContent="최대 31일을 선택할 수 있어요.";return;}byId("meeting-date-error").textContent="";renderMeetingDates();};grid.append(b);}for(const date of [...meetingDates].sort()){const b=element("button",date.slice(5).replace("-","/")+" ×");b.type="button";b.onclick=()=>{meetingDates.delete(date);renderMeetingDates();};chips.append(b);}}
  function shiftMeetingMonth(delta){const [y,m]=meetingMonth.split("-").map(Number);meetingMonth=new Date(Date.UTC(y,m-1+delta,1)).toISOString().slice(0,7);renderMeetingDates();}
  byId("meeting-prev-month").addEventListener("click",()=>shiftMeetingMonth(-1),{signal});byId("meeting-next-month").addEventListener("click",()=>shiftMeetingMonth(1),{signal});
  add.addEventListener("click",()=>{if(!active)return;poll.reset();selected.clear();if(ownTeacherId)selected.add(ownTeacherId);meetingDates.clear();meetingMonth=seoulToday().slice(0,7);byId("meeting-date-error").textContent="";renderMeetingDates();renderPeople();dialog.showModal();},{signal});
  byId("meeting-close").addEventListener("click",()=>dialog.close(),{signal});
  let showPast=false;
  for(const [id,past] of [["meeting-upcoming",false],["meeting-past",true]])byId(id).addEventListener("click",()=>{showPast=past;byId("meeting-upcoming").setAttribute("aria-pressed",String(!past));byId("meeting-past").setAttribute("aria-pressed",String(past));renderPolls();},{signal});
  function renderPolls(){
    voteStops.splice(0).forEach(fn=>fn());list.replaceChildren();
    const upcoming=polls.filter(p=>showPast?p.date<seoulToday():p.date>=seoulToday()).sort((a,b)=>(showPast?-1:1)*(a.date+a.time).localeCompare(b.date+b.time));
    if(!upcoming.length)list.append(element("p",showPast?"지난 모임이 없어요.":"예정된 모임이 없어요."));
    for(const p of upcoming){
      const item=element("article");item.className="meeting-card";item.dataset.taskState=p.status||"todo";const head=element("div");head.className="task-heading";head.append(element("strong",p.title),meetingStatusControl(db,user,sdk,p,ownTeacherId,pollStatus));item.append(head);if(p.place)item.append(element("p",p.place));
      if(p.author===user.uid||(p.invitees||[]).includes(ownTeacherId)){const remove=element("button");remove.type="button";remove.className="task-delete";remove.setAttribute("aria-label",p.title+" 삭제");remove.innerHTML='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6"/></svg>';remove.addEventListener("click",async()=>{if(!confirm(p.title+" 모임을 삭제할까요?"))return;remove.disabled=true;try{await sdk.deleteDoc(doc(db,"teacherMeetings",p.id));}catch{pollStatus.textContent="모임을 삭제하지 못했어요.";remove.disabled=false;}});head.append(remove);}
      const responses=new Map();const footer=scheduleFooter(p,p.invitees,roster,responses);item.append(footer);
      const invited=(p.invitees||[]).includes(ownTeacherId);const choices=element("div");choices.className="meeting-responses";item.append(choices);list.append(item);
      const buttons=invited?["yes","no"].map((v,i)=>{const b=element("button",i?"불참":"참여");b.type="button";b.disabled=showPast;b.addEventListener("click",async()=>{try{await setDoc(doc(db,"teacherMeetings",p.id,"responses",user.uid),{teacherId:ownTeacherId,choice:v});}catch{pollStatus.textContent="참여 여부를 저장하지 못했어요.";}});choices.append(b);return b;}):[];
      const count=element("small");item.append(count);
      voteStops.push(onSnapshot(collection(db,"teacherMeetings",p.id,"responses"),snap=>{responses.clear();for(const d of snap.docs){const v=d.data();if((p.invitees||[]).includes(v.teacherId))responses.set(v.teacherId,v.choice);}for(const person of footer.querySelectorAll(".schedule-person")){const ids=[...new Set(p.invitees||[])];const index=[...person.parentNode.querySelectorAll(".schedule-person")].indexOf(person);person.dataset.attendance=responses.get(ids[index])||"pending";person.title=({yes:"참여",no:"불참",pending:"미응답"})[person.dataset.attendance];}count.textContent="참여 "+[...responses.values()].filter(v=>v==="yes").length+"명 · 불참 "+[...responses.values()].filter(v=>v==="no").length+"명 · 미응답 "+Math.max(0,new Set(p.invitees||[]).size-responses.size)+"명";buttons.forEach((b,i)=>b.setAttribute("aria-pressed",String(snap.docs.some(d=>d.id===user.uid&&d.data().choice===["yes","no"][i]))));},()=>{}));
    }
  }
  async function submit(form,status,action){
    if(!active)return;
    const button=form.querySelector("button"); button.disabled=true;
    try{await action(new FormData(form)); if(active){form.reset();status.textContent="";}}
    catch{if(active)status.textContent="저장하지 못했어요. 접근 권한을 확인해 주세요.";}
    finally{button.disabled=false;}
  }
  chat.addEventListener("submit",e=>{e.preventDefault();submit(chat,whisperStatus,data=>{
    const body=data.get("body").trim(); if(!body)throw Error("empty");
    if(!chatFilter)throw Error("recipient");return addDoc(collection(db,"teacherWhispers"),{body,teacherId:ownTeacherId,recipientId:chatFilter,participants:chatFilter===ownTeacherId?[ownTeacherId]:[ownTeacherId,chatFilter],author:user.uid,createdAt:serverTimestamp(),...(adminChat?{adminSender:true}:{})});
  });},{signal});
  poll.addEventListener("submit",async e=>{e.preventDefault();if(!active)return;const data=new FormData(poll),title=data.get("title").trim();if(!title||!selected.size){pollStatus.textContent="모임 이름과 교사를 선택해 주세요.";return;}if(!meetingDates.size){byId("meeting-date-error").textContent="날짜를 한 개 이상 선택해 주세요.";return;}const b=poll.querySelector('[type="submit"]');b.disabled=true;try{const batch=sdk.writeBatch(db);for(const date of [...meetingDates].sort())batch.set(doc(collection(db,"teacherMeetings")),{title,date,time:data.get("time"),place:data.get("place").trim(),invitees:[...selected],author:user.uid,createdAt:serverTimestamp()});await batch.commit();dialog.close();pollStatus.textContent="";}catch{pollStatus.textContent="모임을 저장하지 못했어요. 접근 권한을 확인해 주세요.";dialog.close();}finally{b.disabled=false;}},{signal});
  return {
    setRoster(value){roster=value;renderRelay();renderChat();renderPolls();if(dialog.open)renderPeople();},
    setAccess(value,id){
      ownTeacherId=id;
      document.dispatchEvent(new CustomEvent("teacher-whisper-access",{detail:value?id:null}));
      if(active===value)return; active=value;
      stops.splice(0).forEach(fn=>fn());voteStops.splice(0).forEach(fn=>fn());
      chat.hidden=poll.hidden=!value;add.disabled=!value;if(!value&&dialog.open)dialog.close();messages=[];polls=[];onMeetings([]);if(!value&&chatDialog.open)chatDialog.close();renderChat();feed.replaceChildren();list.replaceChildren();chat.reset();poll.reset();
      chatStatus.textContent=pollStatus.textContent=value?"불러오는 중…":"승인된 교사 계정으로 참여할 수 있어요.";
      stopPrayer();clearTimeout(raceTimer);racePlaying=false;raceButton.textContent="▶";byId("relay-race-date").textContent="";prayerSessions=[];myPrayerRecipient=null;document.dispatchEvent(new CustomEvent("teacher-manitto",{detail:null}));prayerWeekStop?.();prayerWeekStop=null;clearInterval(prayerWeekTimer);prayerWeekKey=null;clearInterval(presenceTimer);presence=new Map();profileActivity=new Map();socialStates=new Map();socialReactions=[];publishSocial();

      if(!value)return;
      stops.push(onSnapshot(doc(db,"weeklyManitto",weekOf(seoulToday()).monday,"recipients",ownTeacherId),snap=>{const data=snap.data();myPrayerRecipient=data?.recipientId||data?.teacherId||roster.find(t=>t.name===data?.name)?.id||null;document.dispatchEvent(new CustomEvent("teacher-manitto",{detail:myPrayerRecipient}));renderRelay();},()=>{myPrayerRecipient=null;document.dispatchEvent(new CustomEvent("teacher-manitto",{detail:null}));renderRelay();}));
      const subscribePrayerWeek=()=>{const monday=weekOf(seoulToday()).monday;if(prayerWeekKey===monday)return;prayerWeekKey=monday;prayerWeekStop?.();prayerSessions=[];prayerWeekStop=onSnapshot(query(collection(db,"teacherPrayerSessions"),orderBy("date","asc")),snap=>{prayerSessions=snap.docs.map(d=>d.data());renderRelay();},()=>{byId("relay-status").textContent="기도 기록 접근 권한을 확인해 주세요.";});renderRelay();};subscribePrayerWeek();prayerWeekTimer=setInterval(subscribePrayerWeek,30000);stops.push(()=>{prayerWeekStop?.();clearInterval(prayerWeekTimer);});
      heartbeat();presenceTimer=setInterval(()=>{heartbeat();publishSocial();},30000);
      stops.push(onSnapshot(collection(db,"teacherPresence"),snap=>{presence=new Map(snap.docs.map(d=>[d.id,d.data()]));publishSocial();},()=>{}));
      stops.push(onSnapshot(collection(db,"teacherProfileActivity"),snap=>{profileActivity=new Map(snap.docs.map(d=>[d.id,d.data()]));publishSocial();},()=>{}));
      stops.push(onSnapshot(collection(db,"teacherSocialStates"),snap=>{socialStates=new Map(snap.docs.map(d=>[d.id,d.data()]));publishSocial();},()=>{}));
      stops.push(onSnapshot(query(collection(db,"teacherSocialReactions"),where("date","==",seoulToday())),snap=>{socialReactions=snap.docs.map(d=>d.data());publishSocial();},()=>{}));
      stops.push(onSnapshot(query(collection(db,"teacherWhispers"),where("participants","array-contains",ownTeacherId)),snap=>{if(!active||signal.aborted)return;messages=snap.docs.map(d=>({...d.data(),id:d.id})).sort((a,b)=>(b.createdAt?.seconds||0)-(a.createdAt?.seconds||0));chatStatus.textContent="";renderChat();},()=>{chatStatus.textContent="귓속말 접근 권한을 확인해 주세요.";}));
      for(const [path,status,callback] of [
        
        ["teacherMeetings",pollStatus,items=>{polls=items;onMeetings(items);renderPolls();}]
      ]) stops.push(onSnapshot(query(collection(db,path),orderBy("createdAt","desc")),snap=>{
        if(!active||signal.aborted)return;
        status.textContent=snap.empty?"아직 등록된 내용이 없어요.":"";
        callback(snap.docs.map(d=>({...d.data(),id:d.id})));
      },()=>{if(active)status.textContent="서비스 접근 권한을 확인해 주세요.";}));
    }
  };
}
