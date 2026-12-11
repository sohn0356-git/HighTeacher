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
generalRoster.append(section);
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
  function studentGrade(t){const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Seoul",year:"numeric",month:"numeric"}).formatToParts(new Date());const year=Number(parts.find(p=>p.type==="year").value)-(Number(parts.find(p=>p.type==="month").value)<3?1:0);return year-Number(t.birth_date?.slice(0,4))-15;}
  function renderStudents(){const q=el("student-search").value.trim(),filter=el("student-grade").value;const list=el("student-list");list.replaceChildren();const active=students.map(t=>({...t,grade:studentGrade(t)})).filter(t=>t.grade>=1&&t.grade<=3);el("student-count").textContent="학생 "+active.length+"명";for(const t of active.filter(t=>t.name.includes(q)&&(!filter||String(t.grade)===filter)).sort((a,b)=>a.grade-b.grade||a.name.localeCompare(b.name,"ko"))){const row=document.createElement("li");const head=document.createElement("div");head.className="student-row-head";const name=document.createElement("strong");name.textContent=t.name;const grade=document.createElement("span");grade.className="student-grade-badge";grade.textContent="고"+t.grade;head.append(name,grade);const detail=document.createElement("small");detail.textContent=[t.birth_date,t.phone||"연락처 미등록"].join(" · ");row.append(head,detail);list.append(row);}if(!list.children.length){const empty=document.createElement("li");empty.textContent="표시할 학생이 없습니다.";list.append(empty);}}
  function selectPeople(value){if(value)renderStudents();studentView=value;adminRoster.hidden=value;el("student-roster").hidden=!value;el("people-teachers").setAttribute("aria-pressed",String(!value));el("people-students").setAttribute("aria-pressed",String(value));}
  el("people-teachers").addEventListener("click",()=>selectPeople(false),{signal:events.signal});el("people-students").addEventListener("click",()=>selectPeople(true),{signal:events.signal});el("student-search").addEventListener("input",renderStudents,{signal:events.signal});el("student-grade").addEventListener("change",renderStudents,{signal:events.signal});


  function showAdmin(value) {
    if (value && !canEdit) return;
    if(value)selectPeople(false);
    const changed = adminView !== value;
    adminView = value;
    adminPage.hidden = !value;
    if (changed) general.hidden = value;
    (value ? adminRoster : generalRoster).append(section);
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
    renderMeadow(teachers, !adminView);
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
    const studentRef=doc(db,"privateStudentRoster","current");
    el("student-pick").addEventListener("click",()=>{studentStatus.textContent="JSON 파일을 선택해 주세요.";el("student-json").value="";el("student-json").click();},{signal:events.signal});
    el("student-json").addEventListener("change",async()=>{const input=el("student-json");const file=input.files?.[0];if(!file){studentStatus.textContent="선택된 파일이 없습니다.";return;}if(!canEdit||!adminView){studentStatus.textContent="관리자 권한을 확인해 주세요.";input.value="";return;}studentStatus.textContent="JSON 파일을 읽는 중…";input.disabled=true;try{if(file.size>500000)throw Error("파일 크기 초과");const data=JSON.parse((await file.text()).replace(/^\uFEFF/,""));if(!Array.isArray(data)||!data.length||data.length>1000)throw Error("학생 배열 형식을 확인하세요.");const records=data.map(t=>{if(!t||typeof t.name!=="string"||!t.name.trim()||t.name.length>100||typeof t.birth_date!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(t.birth_date)||(t.phone!=null&&(typeof t.phone!=="string"||t.phone.length>30)))throw Error("이름, 생년월일, 연락처 형식을 확인하세요.");return {name:t.name.trim(),birth_date:t.birth_date,phone:t.phone||null};});studentStatus.textContent=records.length+"명 확인 완료. 저장 여부를 선택하세요.";if(!confirm(records.length+"명 학생 명단으로 기존 명단을 교체할까요?")){studentStatus.textContent="등록을 취소했습니다.";return;}students=records;el("student-search").value="";el("student-grade").value="";renderStudents();studentStatus.textContent="미리보기 · Firebase에 저장 중…";await sdk.setDoc(studentRef,{students:records,updatedAt:serverTimestamp()});students=records;renderStudents();studentStatus.textContent=records.length+"명 학생 명단을 저장했습니다.";}catch(e){studentStatus.textContent=e.code==="permission-denied"?"Firebase 저장 권한이 없습니다. 표시된 명단은 미리보기이며 저장되지 않았습니다.":e.message;}finally{input.value="";input.disabled=false;}},{signal:events.signal});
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
      if(allowed&&!stopStudents)stopStudents=onSnapshot(studentRef,snap=>{students=Array.isArray(snap.data()?.students)?snap.data().students:[];renderStudents();},()=>{studentStatus.textContent="학생 명단 접근 권한을 확인하세요.";});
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
      ownTeacherId=approved?snapshot.data()?.teacherId:undefined;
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
      section.hidden = false;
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
      section.hidden = false;
      status.textContent = "교사 명단 권한을 확인하지 못했습니다.";onReady();
    });
  }

  save.disabled = false;
  addTeacher.disabled = false;
  connect().catch(() => {
    if (stopped) return;
    section.hidden = false;
    status.textContent = "교사 명단에 연결하지 못했습니다.";onReady();
  });
  return () => {
    stopped = true;
    events.abort();
    stopStudents?.();students=[];renderStudents();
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
