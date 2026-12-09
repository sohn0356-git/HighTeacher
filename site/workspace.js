import { avatarOptions, avatarStyle, drawAvatar } from "./avatars.js?v=local";
import { weekOf } from "./manitto.js?v=local";
import { watchNotices } from "./notices.js?v=local";
import { renderHomeBulletin, seoulToday, watchBulletin } from "./bulletin.js?v=local";

const byId = (id) => document.getElementById(id);
function element(tag, content) {
  const node = document.createElement(tag);
  if (content !== undefined) node.textContent = content;
  return node;
}

export function watchWorkspace(db, user, sdk, signal) {
  const { collection, doc, onSnapshot, addDoc, setDoc, updateDoc, runTransaction, serverTimestamp } = sdk;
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
  const notices = watchNotices(db, user.uid, sdk, signal);
  const month = element("input");
  month.type = "month";
  month.className = "calendar-month";
  month.setAttribute("aria-label", "달력 월");
  month.value = seoulToday().slice(0, 7);
  const grid = element("div");
  grid.className = "calendar-grid";
  const daily = element("ul");
  byId("calendar").replaceChildren(month, grid, daily);
  const bulletinStatus = byId("bulletin-status");
  let approved = false;
  let admin = false;
  let teacherId;
  let days = [];
  let tasks = [];
  let teachers = [];
  let requests = [];
  let cues = [];
  let listeners = [];
  let stopRequests;
  let requested = false;
  let profileDirty = false;
  let selectedDate = seoulToday();

  const values = (form) => Object.fromEntries(new FormData(form));
  const showStatus = (node, message) => { if (!signal.aborted) node.textContent = message; };
  function readCollection(path, callback, errorNode) {
    return onSnapshot(collection(db, path), { includeMetadataChanges: true }, (snapshot) => {
      if (!signal.aborted && !snapshot.metadata.fromCache) callback(
        snapshot.docs.map((entry) => ({ ...entry.data(), id: entry.id }))
      );
    }, () => showStatus(errorNode, "데이터를 불러오지 못했습니다. 접근 권한을 확인해 주세요."));
  }

  function renderCalendar() {
    const start = new Date(month.value + "-01T00:00:00Z");
    grid.replaceChildren(...["일","월","화","수","목","금","토"].map((day) => element("span", day)));
    daily.replaceChildren();
    if (!approved || Number.isNaN(start.valueOf())) return;
    const year = start.getUTCFullYear(), index = start.getUTCMonth();
    const count = new Date(Date.UTC(year, index + 1, 0)).getUTCDate();
    for (let i = 0; i < start.getUTCDay(); i++) grid.append(element("span"));
    for (let day = 1; day <= count; day++) {
      const key = month.value + "-" + String(day).padStart(2, "0");
      const hasEvents = days.some((event) => event.date === key);
      const button = element("button", day + (hasEvents ? " ·" : ""));
      button.type = "button";
      button.setAttribute("aria-label", key + (hasEvents ? " 일정 있음" : ""));
      button.setAttribute("aria-pressed", String(selectedDate === key));
      button.addEventListener("click", () => {
        selectedDate = key;
        eventForm.elements.namedItem("date").value = key;
        renderCalendar();
        grid.querySelector('[aria-pressed="true"]')?.focus();
      });
      grid.append(button);
    }
    for (const item of days.filter((event) => event.date === selectedDate)) {
      daily.append(element("li", item.title + (item.place ? " · " + item.place : "")));
    }
  }

  function renderTasks() {
    const sorted = [...tasks].sort((a, b) => a.date.localeCompare(b.date));
    const names = new Map(teachers.map(({ id, name }) => [id, name]));
    const line = (task) => {
      const mentions = task.assignees.map((id) => names.get(id)).filter(Boolean);
      const item = element("li", [task.date, task.title, ...mentions.map((name) => "@" + name)].join(" · "));
      if (task.detail) item.append(element("p", task.detail));
      return item;
    };
    taskList.replaceChildren(...sorted.map(line));
    myTasks.replaceChildren(...sorted.filter((task) => task.assignees.includes(teacherId)).map(line));
    if (teacherId && !myTasks.children.length) myTasks.append(element("li", "배정된 할 일이 없습니다."));
  }

  function readAvatar() {
    return Object.fromEntries(avatarKeys.map((key) =>
      [key, Number(profile.elements.namedItem("avatar_" + key).value)]));
  }

  function renderRoster() {
    const select = taskForm.elements.namedItem("assignees");
    const selected = new Set(Array.from(select.selectedOptions, (option) => option.value));
    select.replaceChildren(...teachers.map(({ id, name, assigned_class }) => {
      const option = element("option", "@" + name + (assigned_class ? " · " + assigned_class : ""));
      option.value = id;
      option.selected = selected.has(id);
      return option;
    }));
    const self = teachers.find(({ id }) => id === teacherId);
    profile.hidden = !approved || !self;
    if (!profileDirty) {
      for (const key of ["name", "birth_date", "phone"]) profile.elements.namedItem(key).value = self?.[key] ?? "";
      if (self) {
        const appearance = avatarStyle(self.id, self.avatar);
        for (const key of avatarKeys) profile.elements.namedItem("avatar_" + key).value = appearance[key];
        drawAvatar(avatarPreview, appearance);
      }
    }
    byId("my-role").textContent = self
      ? [self.role === "admin" ? "관리자" : "교사", self.assigned_class].filter(Boolean).join(" · ")
      : "";
    renderTasks();
    myCues.replaceChildren(...cues.filter((row) => teacherId && row?.teacherId === teacherId)
      .map((row) => element("li", ["이번 주 주보", row.c0, row.c2, row.c3].filter(Boolean).join(" · "))));
    renderRequests();
  }

  function renderRequests() {
    signupList.replaceChildren();
    if (!admin) return;
    if (!requests.length) signupList.append(element("li", "연결 대기 중인 계정이 없습니다."));
    for (const request of requests) {
      const item = element("li");
      item.append(element("p", request.name + " · " + request.email));
      const select = element("select");
      select.setAttribute("aria-label", request.email + "에 연결할 교사");
      const placeholder = element("option", "교사를 선택하세요");
      placeholder.value = "";
      select.append(placeholder);
      for (const teacher of teachers) {
        const option = element("option", [teacher.name, teacher.assigned_class].filter(Boolean).join(" · "));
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
            tx.set(access, { role: account.data()?.role === "admin" ? "admin" : "teacher", teacherId: id });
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

  function setAccess(access, serverConfirmed = true) {
    const allowed = Boolean(access);
    const nextId = access?.teacherId;
    if (teacherId !== nextId) profileDirty = false;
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
      month.disabled = !approved;
      bulletin.setEnabled(approved);
      notices.setAccess(approved);
      if (approved) {
        eventForm.elements.namedItem("date").value = selectedDate;
        taskForm.elements.namedItem("date").value = selectedDate;
        const sunday = weekOf(seoulToday()).sunday;
        listeners = [
          readCollection("calendarEvents", (items) => { days = items; renderCalendar(); }, calendarStatus),
          readCollection("teacherTasks", (items) => { tasks = items; renderTasks(); }, calendarStatus),
          onSnapshot(doc(db, "bulletins", sunday), { includeMetadataChanges: true }, (snapshot) => {
            if (signal.aborted || !approved || snapshot.metadata.fromCache) return;
            const bulletinData = snapshot.data();
            cues = bulletinData?.rows ?? [];
            renderHomeBulletin(bulletinData, sunday, "이번 주 주보가 아직 등록되지 않았습니다.");
            renderRoster();
          }, () => {
            if (!signal.aborted && approved) renderHomeBulletin(null, sunday, "이번 주 주보를 불러오지 못했습니다.");
          })
        ];
      } else {
        listeners.splice(0).forEach((stop) => stop());
        days = [];
        tasks = [];
        cues = [];
        renderHomeBulletin(null, null, "교사 계정으로 로그인하면 주보를 볼 수 있습니다.");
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
    renderCalendar();
  }, { signal });
  profile.addEventListener("input", () => {
    profileDirty = true;
    drawAvatar(avatarPreview, readAvatar());
  }, { signal });
  profile.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!approved || !teacherId) return;
    const { name, phone, birth_date } = values(profile);
    if (!name.trim()) return;
    try {
      await updateDoc(doc(db, "teachers", teacherId), {
        name: name.trim(), phone: phone.trim() || null, birth_date: birth_date || null, avatar: readAvatar()
      });
      profileDirty = false;
      showStatus(personalStatus, "내 정보와 캐릭터를 저장했습니다.");
    } catch { showStatus(personalStatus, "내 정보를 저장하지 못했습니다."); }
  }, { signal });
  for (const [form, path] of [[eventForm, "calendarEvents"], [taskForm, "teacherTasks"]]) {
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!approved) return;
      const data = new FormData(form);
      const fields = { title: data.get("title").trim(), date: data.get("date"),
        owner: user.uid, createdAt: serverTimestamp() };
      if (!fields.title || !fields.date) return;
      if (path === "calendarEvents") fields.place = data.get("place").trim();
      else {
        fields.detail = data.get("detail").trim();
        fields.assignees = data.getAll("assignees");
        if (!fields.assignees.length) return;
      }
      const button = form.querySelector("button");
      button.disabled = true;
      try {
        await addDoc(collection(db, path), fields);
        if (!signal.aborted) {
          form.reset();
          form.elements.namedItem("date").value = selectedDate;
          showStatus(calendarStatus, "저장했습니다.");
        }
      } catch { showStatus(calendarStatus, "저장하지 못했습니다."); }
      finally { button.disabled = false; }
    }, { signal });
  }

  month.disabled = true;
  byId("bulletin-date").disabled = true;
  calendarStatus.textContent = "승인된 교사 계정으로 일정과 할 일을 열 수 있습니다.";
  return {
    setAccess(access, confirmed) {
      setAccess(access, confirmed);
      if (approved) calendarStatus.textContent = "";
    },
    setRoster(value) { teachers = value; bulletin.setRoster(value); renderRoster(); },
    setAdmin(value) {
      admin = value;
      notices.setAdmin(value);
      stopRequests?.();
      stopRequests = undefined;
      requests = [];
      renderRequests();
      if (admin) stopRequests = readCollection("teacherSignup", (items) => {
        requests = items;
        renderRequests();
      }, signupStatus);
    },
    stop() {
      bulletin.setEnabled(false);
      notices.stop();
      renderHomeBulletin(null, null, "교사 계정으로 로그인하면 주보를 볼 수 있습니다.");
      listeners.forEach((stop) => stop());
      stopRequests?.();
      personal.hidden = profile.hidden = eventForm.hidden = taskForm.hidden = true;
      month.disabled = true;
      month.value = seoulToday().slice(0, 7);
      for (const form of [profile, eventForm, taskForm]) form.reset();
      avatarPreview.width = avatarPreview.width;
      for (const node of [grid, daily, taskList, myCues, myTasks, signupList, signupStatus, calendarStatus,
        personalStatus, byId("my-role")]) node.replaceChildren();
      byId("calendar").replaceChildren();
    }
  };
}
