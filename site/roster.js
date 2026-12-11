import { createTeacherMeadow, avatarStyle, drawAvatar } from "./avatars.js?v=local";
import { watchWorkspace } from "./workspace.js?v=local";
import { watchManitto } from "./manitto.js?v=local";

const section = document.querySelector("#teacher-roster");
const status = document.querySelector("#roster-status");
const admin = document.querySelector("#roster-admin");
const rosterTitle = document.querySelector("#roster-title");
const list = document.querySelector("#teacher-list");
const renderMeadow = createTeacherMeadow();
const form = document.querySelector("#teacher-form");
const cancel = document.querySelector("#cancel-edit");
const addTeacher = document.querySelector("#add-teacher");
const rosterDialog = document.querySelector("#roster-dialog");
const dialogTitle = document.querySelector("#roster-dialog-title");

const general = document.querySelector("#teacher-home");
const adminPage = document.querySelector("#admin-page");
const openAdmin = document.querySelector("#open-admin");
const closeAdmin = document.querySelector("#close-admin");
const generalRoster = document.querySelector("#general-roster");
const adminRoster = document.querySelector("#admin-roster");
adminRoster.append(section);
const save = form.querySelector('button[type="submit"]');
const limits = { name: 100, birth_date: 10, phone: 30, assigned_class: 100, assigned_students: 1000 };

function teacherFields(data) {
  const record = {};
  for (const [key, max] of Object.entries(limits)) {
    const raw = data[key];
    if (raw != null && typeof raw !== "string") throw new Error("잘못된 명단 항목입니다.");
    const value = raw?.trim() || null;
    if (value && value.length > max) throw new Error("명단 항목이 너무 깁니다.");
    record[key] = value;
  }
  const birthday = record.birth_date;
  if (birthday) {
    const parsed = new Date(birthday);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(birthday) || Number.isNaN(parsed.valueOf()) ||
        parsed.toISOString().slice(0, 10) !== birthday) {
      throw new Error("올바른 생년월일을 입력해 주세요.");
    }
  }
  if (!record.name || !["teacher", "admin"].includes(data.role)) {
    throw new Error("이름과 역할을 확인해 주세요.");
  }
  const grade = data.assigned_grade ?? (/^고[123]$/.test(record.assigned_class ?? "") ? record.assigned_class : null);
  if (grade && !["고1", "고2", "고3"].includes(grade)) throw new Error("담당 학년을 확인해 주세요.");
  return { ...record, assigned_grade: grade || null, role: data.role };
}

export function watchTeacherRoster(app, user, onReady=()=>{}) {
  const { uid } = user;
  let stopped = false;
  let approved = false;
  let canEdit = false;
  let pending = false;
  let editingId;
  let stopAccess;
  let stopAdmins;
  let manitto;
  let workspace;
  let adminView = false;
  let stopTeachers;
  let teachers = [];
  const events = new AbortController();
  let ownTeacherId;
  let stopStudents;let students=[];let studentView=false;const el=id=>document.getElementById(id);const studentStatus=el("student-status");
  let directory=[],stopDirectory; 
  function refreshAssigned(formEl){
    const root=formEl.querySelector(".assigned-picker"),field=formEl.elements.namedItem("assigned_students"),search=root.querySelector(".assigned-search"),grade=root.querySelector(".assigned-grade-filter"),options=root.querySelector(".assigned-options"),chips=root.querySelector(".assigned-selected");
    const selected=new Set(field.value.split(",").map(x=>x.trim()).filter(Boolean));const sync=()=>{field.value=[...selected].join(", ");field.dispatchEvent(new Event("input",{bubbles:true}));};
    const render=()=>{chips.replaceChildren();options.replaceChildren();const count=document.createElement("small");count.textContent="선택한 학생 "+selected.size+"명";chips.append(count);for(const n of selected){const b=document.createElement("button");b.type="button";b.textContent=n+" ×";b.onclick=()=>{selected.delete(n);sync();render();};chips.append(b);}
      const q=search.value.trim();if(!q&&!grade.value){options.textContent="이름을 검색하거나 학년을 선택하세요.";return;}
      const matches=directory.filter(t=>t.name.includes(q)&&(!grade.value||String(t.grade)===grade.value)).sort((a,b)=>a.grade-b.grade||a.name.localeCompare(b.name,"ko"));
      for(const t of matches){const b=document.createElement("button");b.type="button";b.setAttribute("aria-pressed",String(selected.has(t.name)));const name=document.createElement("strong");name.textContent=t.name;const detail=document.createElement("small");detail.textContent="고"+t.grade;const mark=document.createElement("span");mark.textContent=selected.has(t.name)?"✓":"＋";b.append(name,detail,mark);b.onclick=()=>{if(selected.has(t.name))selected.delete(t.name);else selected.add(t.name);sync();render();};options.append(b);}if(!matches.length)options.textContent="검색 결과가 없습니다.";};search.oninput=render;grade.onchange=render;render();
  }
  const refreshPickers=()=>{refreshAssigned(form);refreshAssigned(el("profile-form"));};
  for(const dialog of [rosterDialog,el("profile-editor-dialog")]){const observer=new MutationObserver(()=>{if(dialog.open)refreshAssigned(dialog.querySelector("form"));});observer.observe(dialog,{attributes:true,attributeFilter:["open"]});events.signal.addEventListener("abort",()=>observer.disconnect(),{once:true});}
  let editingStudentIndex=-1;const studentDialog=el("student-editor"),studentForm=el("student-edit-form");
  function openStudent(t){if(!canEdit||!adminView)return;editingStudentIndex=students.findIndex(x=>x.name===t.name&&x.birth_date===t.birth_date&&x.phone===t.phone);if(editingStudentIndex<0)return;for(const k of ["name","birth_date","phone"])studentForm.elements.namedItem(k).value=t[k]||"";el("student-edit-status").textContent="";studentDialog.showModal();}
  el("student-edit-close").addEventListener("click",()=>studentDialog.close(),{signal:events.signal});
  function studentGrade(t){const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Seoul",year:"numeric",month:"numeric"}).formatToParts(new Date());const year=Number(parts.find(p=>p.type==="year").value)-(Number(parts.find(p=>p.type==="month").value)<3?1:0);return year-Number(t.birth_date?.slice(0,4))-15;}
  function renderStudents(){const q=el("student-search").value.trim(),filter=el("student-grade").value;const list=el("student-list");list.replaceChildren();const active=students.map(t=>({...t,grade:studentGrade(t)})).filter(t=>t.grade>=1&&t.grade<=3);el("student-count").textContent="학생 "+active.length+"명";const summary=el("student-grade-summary");summary.replaceChildren();for(const g of [1,2,3]){const b=document.createElement("button");b.type="button";b.textContent="고"+g;b.setAttribute("aria-pressed",String(filter===String(g)));b.onclick=()=>{el("student-grade").value=filter===String(g)?"":String(g);renderStudents();};summary.append(b);}for(const t of active.filter(t=>t.name.includes(q)&&(!filter||String(t.grade)===filter)).sort((a,b)=>a.grade-b.grade||a.name.localeCompare(b.name,"ko"))){const row=document.createElement("li");const head=document.createElement("div");head.className="student-row-head";const name=document.createElement("strong");name.textContent=t.name;const grade=document.createElement("span");grade.className="student-grade-badge";grade.textContent="고"+t.grade;head.append(name,grade);const detail=document.createElement("small");detail.textContent=[t.birth_date,t.phone||"연락처 미등록"].join(" · ");const initial=document.createElement("span");initial.className="student-initial";initial.textContent=t.name.slice(0,1);const info=document.createElement("div");info.className="student-info";info.append(head);const button=document.createElement("button");button.type="button";button.className="student-open";const arrow=document.createElement("span");arrow.textContent="›";arrow.setAttribute("aria-hidden","true");button.append(info,arrow);button.addEventListener("click",()=>openStudent(t));row.append(button);list.append(row);}if(!list.children.length){const empty=document.createElement("li");empty.textContent="표시할 학생이 없습니다.";list.append(empty);}}
  function selectPeople(value){if(value)renderStudents();studentView=value;adminRoster.hidden=value;el("student-roster").hidden=!value;el("people-teachers").setAttribute("aria-pressed",String(!value));el("people-students").setAttribute("aria-pressed",String(value));}
  el("people-teachers").addEventListener("click",()=>selectPeople(false),{signal:events.signal});el("people-students").addEventListener("click",()=>selectPeople(true),{signal:events.signal});el("student-search").addEventListener("input",renderStudents,{signal:events.signal});el("student-grade").addEventListener("change",renderStudents,{signal:events.signal});


  function showAdmin(value) {
    if (value && !canEdit) return;
    if(value||studentView)selectPeople(false);
    const changed = adminView !== value;
    adminView = value;
    adminPage.hidden = !value;
    general.hidden = value;
    if(!value&&approved)renderMeadow(teachers,true);
    adminRoster.append(section);section.hidden=!value;
    admin.hidden = !value;
    if(!value&&rosterDialog.open)resetForm();
    rosterTitle.textContent = value ? "교사 명단 관리" : "교사 명단";
    manitto?.setEnabled(value);
    workspace?.setAdmin(value);
    if (changed && !stopped) {
      (value ? document.querySelector("#admin-title") : openAdmin).focus();
    }
  }

  openAdmin.addEventListener("click", () => {if(adminPage.hidden){history.pushState({...history.state,highteacherAdmin:true},"");showAdmin(true);}}, { signal: events.signal });
  closeAdmin.addEventListener("click", () => {if(history.state?.highteacherAdmin)history.back();else showAdmin(false);}, { signal: events.signal });
  window.addEventListener("popstate",()=>{if(!adminPage.hidden)showAdmin(false);else if(history.state?.highteacherAdmin&&!openAdmin.hidden)showAdmin(true);},{signal:events.signal});

  function resetForm() {
    form.reset();
    editingId = undefined;
    if(rosterDialog.open)rosterDialog.close();
    save.textContent = "추가하기";
    dialogTitle.textContent="교사 추가";
  }

  function editTeacher(teacher) {
    editingId = teacher.id;
    for (const key of [...Object.keys(limits), "assigned_grade", "role"]) {
      form.elements.namedItem(key).value = teacher[key] ?? "";
    }
    if (teacher.assigned_grade === undefined && /^고[123]$/.test(teacher.assigned_class ?? "")) {
      form.elements.namedItem("assigned_grade").value = teacher.assigned_class;
    }
    dialogTitle.textContent="교사 수정";
    save.textContent = "완료";
    if(!rosterDialog.open)rosterDialog.showModal();
    form.elements.namedItem("name").focus();
  }

  function renderTeachers(removeTeacher) {
    list.replaceChildren();

    list.hidden = !adminView;
    renderMeadow(teachers, approved);
    if (!adminView) return;
    for (const teacher of teachers) {
      const row = document.createElement("li");
      const name = document.createElement("strong");
      name.textContent = teacher.name;
      const details = document.createElement("p");
      details.textContent = [
        teacher.role === "admin" ? "관리자" : "교사", teacher.assigned_grade,
        teacher.assigned_students ? "담당 학생: "+teacher.assigned_students : null,
        teacher.birth_date, teacher.phone
      ].filter(Boolean).join(" · ");
      const identity=document.createElement("div");identity.className="admin-teacher-identity";const portrait=document.createElement("span");portrait.className="meeting-avatar";const canvas=document.createElement("canvas");portrait.append(canvas);drawAvatar(canvas,avatarStyle(teacher.id,teacher.avatar));const copy=document.createElement("div");copy.append(name,details);identity.append(portrait,copy);row.append(identity);
      if (adminView && canEdit) {
        const edit = document.createElement("button");
        edit.type = "button";
        edit.textContent = "수정";
        edit.addEventListener("click", () => editTeacher(teacher));
        const remove = document.createElement("button");
        remove.type = "button";
        remove.textContent = "삭제";
        remove.addEventListener("click", () => {
          if (window.confirm(teacher.name + " 교사를 명단에서 삭제할까요?")) removeTeacher(teacher.id);
        });
        const actions=document.createElement("div");actions.className="admin-teacher-actions";if(ownTeacherId){const whisper=document.createElement("button");whisper.type="button";whisper.textContent=teacher.id===ownTeacherId?"테스트 귓속말":"귓속말";whisper.addEventListener("click",()=>document.dispatchEvent(new CustomEvent("teacher-story",{detail:teacher.id})));actions.append(whisper);}actions.append(edit,remove);row.append(actions);
      }
      list.append(row);
    }
  }

  function clearTeachers() {
    stopTeachers?.();
    stopTeachers = undefined;
    teachers = [];
    renderMeadow([], false);
    manitto?.setRoster(teachers);
    workspace?.setRoster(teachers);
    list.replaceChildren();
    resetForm();
  }

  async function connect() {
    const sdk = await import("https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js");
    const {
      getFirestore, collection, doc, onSnapshot, addDoc, updateDoc, deleteDoc, runTransaction, serverTimestamp
    } = sdk;
    if (stopped) return;
    const db = getFirestore(app);
    const roster = collection(db, "teachers");
    const studentRef=doc(db,"privateStudentRoster","current");studentForm.addEventListener("submit",async e=>{e.preventDefault();if(!canEdit||!adminView||editingStudentIndex<0)return;const original=students[editingStudentIndex];if(!original)return;const data=Object.fromEntries(new FormData(studentForm));const next={...original,name:data.name.trim(),birth_date:data.birth_date,phone:data.phone.trim()||null};if(!next.name||!next.birth_date)return;const btn=studentForm.querySelector('[type="submit"]');btn.disabled=true;try{await runTransaction(db,async tx=>{const snap=await tx.get(studentRef);const records=snap.data()?.students||[];const index=records.findIndex(x=>x.name===original.name&&x.birth_date===original.birth_date&&x.phone===original.phone);if(index<0)throw Error("명단이 변경되었습니다. 다시 열어 주세요.");const updated=records.slice();updated[index]=next;tx.update(studentRef,{students:updated,updatedAt:serverTimestamp()});});studentDialog.close();}catch(e){el("student-edit-status").textContent=e.code==="permission-denied"?"학생 수정 권한을 확인하세요.":e.message;}finally{btn.disabled=false;}},{signal:events.signal});const directoryRef=doc(db,"studentDirectory","current");
    const accessRef = doc(db, "teacherAccess", uid);
    const settingsRef = doc(db, "teacherSettings", "administrators");
    workspace = watchWorkspace(db, user, sdk, events.signal, onReady);
    manitto = watchManitto(db, uid, { doc, onSnapshot, runTransaction, serverTimestamp }, events.signal);

    async function write(action, success) {
      if (!adminView || !canEdit || pending || stopped) return;
      pending = true;
      save.disabled = true;
      addTeacher.disabled = true;
      try {
        await action();
        if (!stopped && canEdit) status.textContent = success;
      } catch (error) {
        if (!stopped && canEdit) {
          status.textContent = error?.code === "permission-denied"
            ? "Firestore에서 명단 변경을 거부했습니다. 관리자 권한과 보안 규칙을 확인해 주세요."
            : "명단을 저장하지 못했습니다. 입력값과 연결 상태를 확인해 주세요.";
        }
      } finally {
        pending = false;
        if (!stopped) {
          save.disabled = false;
          addTeacher.disabled = false;
        }
      }
    }

    const removeTeacher = (id) => write(async () => {
      await deleteDoc(doc(roster, id));
      if (editingId === id) resetForm();
    }, "교사를 삭제했습니다.");

    cancel.addEventListener("click", resetForm, { signal: events.signal });
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      write(async () => {
        const record = teacherFields(Object.fromEntries(new FormData(form)));
        if (editingId) await updateDoc(doc(roster, editingId), record);
        else await addDoc(roster, record);
        if (!stopped && canEdit) resetForm();
      }, "명단을 저장했습니다.");
    }, { signal: events.signal });

    addTeacher.addEventListener("click",()=>{if(!adminView||!canEdit)return;resetForm();rosterDialog.showModal();form.elements.namedItem("name").focus();},{signal:events.signal});
    openAdmin.addEventListener("click", () => renderTeachers(removeTeacher), { signal: events.signal });
    closeAdmin.addEventListener("click", () => renderTeachers(removeTeacher), { signal: events.signal });

    function setAdmin(allowed) {
      canEdit = allowed;
      if(allowed&&!stopStudents)stopStudents=onSnapshot(studentRef,snap=>{students=Array.isArray(snap.data()?.students)?snap.data().students:[];renderStudents();directory=students.map(t=>({name:t.name,grade:studentGrade(t)})).filter(t=>t.grade>=1&&t.grade<=3);refreshPickers();if(snap.exists()&&!snap.metadata.fromCache)sdk.setDoc(directoryRef,{students:students.map(t=>({name:t.name,birthYear:Number(t.birth_date.slice(0,4))})),updatedAt:serverTimestamp()}).catch(()=>{studentStatus.textContent="교사용 학생 선택 목록 동기화 권한을 확인하세요.";});},()=>{studentStatus.textContent="학생 명단 접근 권한을 확인하세요.";});
      if(!allowed){stopStudents?.();stopStudents=undefined;students=[];renderStudents();}
      openAdmin.hidden = !allowed;
      if (!allowed) {
        showAdmin(false);
        resetForm();
      }
      renderTeachers(removeTeacher);
    }

    stopAccess = onSnapshot(accessRef, { includeMetadataChanges: true }, (snapshot) => {
      if (stopped) return;
      const role = snapshot.metadata.fromCache ? undefined : snapshot.data()?.role;
      approved = role === "teacher" || role === "admin";
      ownTeacherId=approved?snapshot.data()?.teacherId:undefined;if(approved&&!stopDirectory)stopDirectory=onSnapshot(directoryRef,snap=>{directory=(snap.data()?.students||[]).map(t=>({name:t.name,grade:studentGrade({birth_date:String(t.birthYear)})})).filter(t=>t.grade>=1&&t.grade<=3);refreshPickers();},()=>{});if(!approved){stopDirectory?.();stopDirectory=undefined;directory=[];refreshPickers();}
      workspace.setAccess(approved ? snapshot.data() : null, !snapshot.metadata.fromCache);
      if (role === "admin" && !stopAdmins) {
        stopAdmins = onSnapshot(settingsRef, { includeMetadataChanges: true },
          (settings) => {
            if (stopped) return;
            const ids = settings.data()?.uids;
            setAdmin(!settings.metadata.fromCache && Array.isArray(ids) &&
              ids.length >= 1 && ids.length <= 2 && new Set(ids).size === ids.length && ids.includes(uid));
          }, () => { if (!stopped) setAdmin(false); });
      } else if (role !== "admin") {
        stopAdmins?.();
        stopAdmins = undefined;
        setAdmin(false);
      }
      section.hidden = !adminView;
      if (!approved) {
        if(!snapshot.metadata.fromCache)onReady();
        clearTeachers();
        status.textContent = snapshot.metadata.fromCache
          ? "교사 명단을 보려면 인터넷 연결이 필요합니다."
          : "교사 명단을 보려면 계정 승인이 필요합니다.";
        return;
      }
      if (stopTeachers) {
        renderTeachers(removeTeacher);
        return;
      }
      status.textContent = "";
      stopTeachers = onSnapshot(roster, (snapshot) => {
        if (stopped || !approved) return;
        teachers = snapshot.docs.map((entry) => ({ ...entry.data(), id: entry.id }))
          .sort((a, b) => a.name.localeCompare(b.name, "ko"));
        renderTeachers(removeTeacher);
        manitto.setRoster(teachers);
        workspace.setRoster(teachers);
        if (!pending) status.textContent = teachers.length ? "" : "등록된 교사가 없습니다.";
      }, () => {
        if (stopped || !approved) return;
        clearTeachers();
        status.textContent = "교사 명단을 불러오지 못했습니다.";
      });
    }, () => {
      if (stopped) return;
      approved = false;
      workspace.setAccess(null, false);
      stopAdmins?.();
      stopAdmins = undefined;
      setAdmin(false);
      clearTeachers();
      section.hidden = !adminView;
      status.textContent = "교사 명단 권한을 확인하지 못했습니다.";onReady();
    });
  }

  save.disabled = false;
  addTeacher.disabled = false;
  connect().catch(() => {
    if (stopped) return;
    section.hidden = !adminView;
    status.textContent = "교사 명단에 연결하지 못했습니다.";onReady();
  });
  return () => {
    stopped = true;
    events.abort();
    stopStudents?.();stopDirectory?.();students=[];renderStudents();
    workspace?.stop();
    stopAccess?.();
    stopAdmins?.();
    openAdmin.hidden = true;
    showAdmin(false);
    clearTeachers();
    admin.hidden = true;
    section.hidden = true;
    status.textContent = "";
  };
}
