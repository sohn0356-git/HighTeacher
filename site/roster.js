const section = document.querySelector("#teacher-roster");
const status = document.querySelector("#roster-status");
const admin = document.querySelector("#roster-admin");
const list = document.querySelector("#teacher-list");
const form = document.querySelector("#teacher-form");
const cancel = document.querySelector("#cancel-edit");
const importFile = document.querySelector("#roster-import");
const save = form.querySelector('button[type="submit"]');
const limits = { name: 100, birth_date: 10, phone: 30, assigned_class: 100 };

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
  return { ...record, role: data.role };
}

export function watchTeacherRoster(app, uid) {
  let stopped = false;
  let approved = false;
  let canEdit = false;
  let pending = false;
  let editingId;
  let stopAccess;
  let stopTeachers;
  let teachers = [];
  const events = new AbortController();

  function resetForm() {
    form.reset();
    editingId = undefined;
    cancel.hidden = true;
    save.textContent = "교사 추가";
  }

  function editTeacher(teacher) {
    editingId = teacher.id;
    for (const key of [...Object.keys(limits), "role"]) {
      form.elements.namedItem(key).value = teacher[key] ?? "";
    }
    cancel.hidden = false;
    save.textContent = "변경 저장";
    form.elements.namedItem("name").focus();
  }

  function renderTeachers(removeTeacher) {
    list.replaceChildren();
    for (const teacher of teachers) {
      const row = document.createElement("li");
      const name = document.createElement("strong");
      name.textContent = teacher.name;
      const details = document.createElement("p");
      details.textContent = [
        teacher.role === "admin" ? "관리자" : "교사", teacher.assigned_class,
        teacher.birth_date, teacher.phone
      ].filter(Boolean).join(" · ");
      row.append(name, details);
      if (canEdit) {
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
        row.append(edit, remove);
      }
      list.append(row);
    }
  }

  function clearTeachers() {
    stopTeachers?.();
    stopTeachers = undefined;
    teachers = [];
    list.replaceChildren();
    resetForm();
  }

  async function connect() {
    const {
      getFirestore, collection, doc, onSnapshot, addDoc, updateDoc, deleteDoc, runTransaction
    } = await import("https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js");
    if (stopped) return;
    const db = getFirestore(app);
    const roster = collection(db, "teachers");

    async function write(action, success) {
      if (!canEdit || pending || stopped) return;
      pending = true;
      save.disabled = true;
      importFile.disabled = true;
      try {
        await action();
        if (!stopped && canEdit) status.textContent = success;
      } catch {
        if (!stopped && canEdit) status.textContent = "명단을 저장하지 못했습니다. 입력값과 권한을 확인해 주세요.";
      } finally {
        pending = false;
        if (!stopped) {
          save.disabled = false;
          importFile.disabled = false;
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

    importFile.addEventListener("change", () => {
      const file = importFile.files[0];
      importFile.value = "";
      if (!file) return;
      write(async () => {
        if (file.size > 250000) throw new Error("파일이 너무 큽니다.");
        const rows = JSON.parse(await file.text());
        if (!Array.isArray(rows) || rows.length < 1 || rows.length > 100) {
          throw new Error("가져올 명단을 확인해 주세요.");
        }
        const ids = new Set();
        const records = rows.map((row) => {
          if (typeof row?.id !== "string" || !/^[A-Za-z0-9-]{1,100}$/.test(row.id) || ids.has(row.id)) {
            throw new Error("명단 ID를 확인해 주세요.");
          }
          ids.add(row.id);
          return { ref: doc(roster, row.id), data: teacherFields(row) };
        });
        await runTransaction(db, async (transaction) => {
          const existing = await Promise.all(records.map(({ ref }) => transaction.get(ref)));
          records.forEach(({ ref, data }, index) => {
            if (!existing[index].exists()) transaction.set(ref, data);
          });
        });
      }, "가져오기를 완료했습니다. 기존 항목은 유지했습니다.");
    }, { signal: events.signal });

    stopAccess = onSnapshot(doc(db, "teacherAccess", uid), { includeMetadataChanges: true }, (snapshot) => {
      if (stopped) return;
      const role = snapshot.metadata.fromCache ? undefined : snapshot.data()?.role;
      approved = role === "teacher" || role === "admin";
      canEdit = role === "admin";
      section.hidden = false;
      admin.hidden = !canEdit;
      if (!canEdit) resetForm();
      if (!approved) {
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
        if (!pending) status.textContent = teachers.length ? "" : "등록된 교사가 없습니다.";
      }, () => {
        if (stopped || !approved) return;
        clearTeachers();
        status.textContent = "교사 명단을 불러오지 못했습니다.";
      });
    }, () => {
      if (stopped) return;
      approved = false;
      canEdit = false;
      admin.hidden = true;
      clearTeachers();
      section.hidden = false;
      status.textContent = "교사 명단 권한을 확인하지 못했습니다.";
    });
  }

  save.disabled = false;
  importFile.disabled = false;
  connect().catch(() => {
    if (stopped) return;
    section.hidden = false;
    status.textContent = "교사 명단에 연결하지 못했습니다.";
  });
  return () => {
    stopped = true;
    events.abort();
    stopAccess?.();
    clearTeachers();
    admin.hidden = true;
    section.hidden = true;
    status.textContent = "";
  };
}
