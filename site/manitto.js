export function weekOf(value) {
  const day = new Date(value + "T00:00:00Z");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(day.valueOf())
      || day.toISOString().slice(0, 10) !== value) return null;
  day.setUTCDate(day.getUTCDate() - (day.getUTCDay() + 6) % 7);
  const monday = day.toISOString().slice(0, 10);
  day.setUTCDate(day.getUTCDate() + 6);
  return { monday, sunday: day.toISOString().slice(0, 10) };
}

export function makeAssignments(attendees) {
  if (attendees.length < 2 || new Set(attendees.map(({ id }) => id)).size !== attendees.length) {
    throw new Error("추첨에는 서로 다른 두 명 이상이 필요합니다.");
  }
  let recipients;
  do {
    recipients = [...attendees];
    for (let i = recipients.length - 1; i > 0; i--) {
      const sample = new Uint32Array(1);
      const bound = 2 ** 32 - (2 ** 32 % (i + 1));
      do { crypto.getRandomValues(sample); } while (sample[0] >= bound);
      const j = sample[0] % (i + 1);
      [recipients[i], recipients[j]] = [recipients[j], recipients[i]];
    }
  } while (recipients.some(({ id }, i) => id === attendees[i].id));

  return attendees.map((giver, i) => ({ giver, recipient: recipients[i] }));
}

export function watchManitto(db, uid, { doc, onSnapshot, runTransaction, serverTimestamp }, signal) {
  const date = document.querySelector("#manitto-week");
  const period = document.querySelector("#manitto-period");
  const attendance = document.querySelector("#manitto-attendance");
  const options = document.querySelector("#manitto-options");
  const draw = document.querySelector("#manitto-draw");
  const status = document.querySelector("#manitto-status");
  const results = document.querySelector("#manitto-results");
  let enabled = false;
  let week;
  let roster = [];
  let selected = new Set();
  let stopWeek;
  let ready = false;
  let pending = false;
  let saved;

  function render() {
    draw.disabled = !enabled || !ready || pending || Boolean(saved) || selected.size < 2;
    attendance.disabled = !ready || pending || Boolean(saved);
    attendance.hidden = Boolean(saved);
    draw.hidden = Boolean(saved);
    date.disabled = pending;
    results.replaceChildren();
    for (const { giver, recipient } of saved?.assignments ?? []) {
      const item = document.createElement("li");
      item.textContent = giver.name + " → " + recipient.name;
      results.append(item);
    }
  }

  function setRoster(teachers) {
    roster = teachers;
    const ids = new Set(roster.map(({ id }) => id));
    selected = new Set([...selected].filter((id) => ids.has(id)));
    options.replaceChildren();
    for (const { id, name, assigned_class: assignedClass } of roster) {
      const label = document.createElement("label");
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = selected.has(id);
      checkbox.addEventListener("change", () => {
        if (checkbox.checked) selected.add(id);
        else selected.delete(id);
        render();
      });
      label.append(checkbox, assignedClass ? name + " · " + assignedClass : name);
      options.append(label);
    }
    render();
  }

  function openWeek() {
    stopWeek?.();
    stopWeek = undefined;
    ready = false;
    saved = undefined;
    selected.clear();
    week = enabled ? weekOf(date.value) : null;
    period.textContent = week ? week.monday + " ~ " + week.sunday : "";
    status.textContent = "";
    setRoster(roster);
    if (!week) return;
    const key = week.monday;
    stopWeek = onSnapshot(doc(db, "weeklyManitto", key), { includeMetadataChanges: true }, (snapshot) => {
      if (!enabled || week?.monday !== key) return;
      ready = !snapshot.metadata.fromCache && !snapshot.metadata.hasPendingWrites;
      saved = snapshot.data();
      status.textContent = saved ? saved.assignments.length + "명 추첨 완료" : "";
      render();
    }, () => {
      if (!enabled || week?.monday !== key) return;
      ready = false;
      status.textContent = "이번 주 추첨을 불러오지 못했습니다.";
      render();
    });
  }

  date.addEventListener("change", openWeek, { signal });
  draw.addEventListener("click", async () => {
    if (draw.disabled) return;
    pending = true;
    render();
    const key = week.monday;
    const attendees = roster.filter(({ id }) => selected.has(id)).map(({ id, name }) => ({ id, name }));
    const ref = doc(db, "weeklyManitto", key);
    try {
      const assignments = makeAssignments(attendees);
      await runTransaction(db, async (transaction) => {
        if ((await transaction.get(ref)).exists()) return;
        transaction.set(ref, { assignments, drawnBy: uid, drawnAt: serverTimestamp() });
        for(const {giver,recipient} of assignments)transaction.set(doc(db,"weeklyManitto",key,"recipients",giver.id),{name:recipient.name,recipientId:recipient.id});
      });
    } catch {
      if (enabled) status.textContent = "추첨을 저장하지 못했습니다. 다시 시도해 주세요.";
    } finally {
      pending = false;
      if (enabled) render();
    }
  }, { signal });

  return {
    setRoster,
    setEnabled(value) {
      if (enabled === value) return;
      enabled = value;
      if (enabled) {
        date.value = new Intl.DateTimeFormat("en-CA", {
          timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit"
        }).format(new Date());
      }
      openWeek();
    }
  };
}
