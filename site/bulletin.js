import { weekOf } from "./manitto.js?v=local";

const columns = ["시간", "소요", "순서", "내용", "담당자", "비고"];
const widths = [130, 65, 150, 400, 160, 215];
const byId = (id) => document.getElementById(id);

export function seoulToday() {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }).format(new Date());
}

export function bulletinTemplate(previous) {
  const defaults = [["10:30","10분","예배 준비"],["10:40","5분","예배의 부름"],["10:45","15분","찬양"],["11:00","5분","대표기도"],["11:05","5분","성경봉독"],["11:10","25분","설교"],["11:35","5분","봉헌"],["11:40","5분","광고"],["11:45","5분","축도"]];
  const order = Array.isArray(previous?.rows) && previous.rows.length
    ? previous.rows.map((row) => [row?.c0, row?.c1, row?.c2].map((value) => typeof value === "string" ? value : ""))
    : defaults;
  return {
    title: "고등2부 주일예배", place: typeof previous?.place === "string" ? previous.place : "",
    announcements: "", notes: "",
    rows: order.slice(0, 24).map(([c0, c1, c2]) => { const fallback = defaults.find(row=>row[2]===c2); return {c0:c0||fallback?.[0]||"",c1:c1||fallback?.[1]||"",c2}; })
  };
}

export async function previousBulletin(db, sdk, date) {
  const { collection, documentId, getDocsFromServer, limit, orderBy, query, where } = sdk;
  const key = documentId();
  const result = await getDocsFromServer(query(collection(db, "bulletins"),
    where(key, "<", date), orderBy(key, "desc"), limit(1)));
  return result.docs[0]?.data();
}

function wrap(context, value, width) {
  return value.split("\n").flatMap((paragraph) => {
    const lines = [];
    let line = "";
    for (const character of paragraph) {
      if (line && context.measureText(line + character).width > width) {
        lines.push(line);
        line = "";
      }
      line += character;
    }
    return [...lines, line];
  });
}

function renderBulletinArtwork(data, date) {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  const width = 1184;
  canvas.width = width;
  context.font = '18px "Malgun Gothic", "Apple SD Gothic Neo", sans-serif';
  const blocks = [
    { values: [date + "  " + data.title], columns: [1120], color: "#173d35", ink: "#ffffff" },
    { values: [data.place], columns: [1120], color: "#edf4ef" },
    { values: columns, columns: widths, color: "#cfe0d7" },
    ...data.rows.map(({ cells: values }, index) => ({ values, columns: widths, color: index % 2 ? "#fff8e5" : "#ffffff" })),
    { values: ["광고\n" + data.announcements], columns: [1120], color: "#edf4ef" },
    { values: ["특이사항\n" + data.notes], columns: [1120], color: "#ffffff" }
  ].map((block) => {
    const lines = block.values.map((value, i) => wrap(context, value, block.columns[i] - 20));
    return { ...block, lines, height: Math.max(...lines.map((cell) => cell.length)) * 25 + 20 };
  });
  canvas.height = blocks.reduce((total, block) => total + block.height, 48);
  context.font = '18px "Malgun Gothic", "Apple SD Gothic Neo", sans-serif';
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, width, canvas.height);
  let y = 24;
  for (const block of blocks) {
    let x = 32;
    block.lines.forEach((cell, index) => {
      const cellWidth = block.columns[index];
      context.fillStyle = block.color;
      context.fillRect(x, y, cellWidth, block.height);
      context.strokeStyle = "#c5d2ca";
      context.strokeRect(x + .5, y + .5, cellWidth, block.height);
      context.fillStyle = block.ink || "#173d35";
      cell.forEach((line, i) => context.fillText(line, x + 10, y + 28 + i * 25));
      x += cellWidth;
    });
    y += block.height;
  }
  return canvas;
}

function exportPng(data, date) {
  renderBulletinArtwork(data, date).toBlob((blob) => {
    if (!blob) { byId("bulletin-status").textContent = "이미지를 만들지 못했습니다."; return; }
    const link = document.createElement("a");
    link.download = date + "-고등2부-주보.png";
    link.href = URL.createObjectURL(blob);
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  });
}

export function watchBulletin(db, user, sdk, signal) {
  const { doc, onSnapshot, runTransaction, serverTimestamp } = sdk;
  const date = byId("bulletin-date");
  const form = byId("bulletin-form");
  const status = byId("bulletin-status");
  const rows = byId("bulletin-rows");
  let stop;
  let dateKey;
  let baseline;
  let dirty = false;
  function markDirty(value) {
    dirty = value;
    form.toggleAttribute("data-unsaved", value);
  }
  let saving = false;
  let enabled = false;
  let teachers = [];
  const inputs = (name) => form.elements.namedItem(name);
  date.value = weekOf(seoulToday()).sunday;

  function fillTeacherSelect(select, selected) {
    select.replaceChildren(new Option("교사 연결", ""));
    for (const teacher of teachers) select.add(new Option(teacher.name, teacher.id));
    if (selected && !teachers.some(({ id }) => id === selected)) {
      select.add(new Option("기존 담당자", selected));
    }
    select.value = selected;
  }

  function addRow(values = columns.map(() => ""), teacherId = "") {
    if (rows.children.length >= 24) return;
    const row = document.createElement("tr");
    const overview = document.createElement("button"); overview.type = "button"; overview.className = "cue-overview"; overview.setAttribute("aria-expanded","false");
    const head = row.insertCell(); head.className="cue-summary"; head.colSpan=7; head.append(overview);
    function refreshOverview(){ const v=Array.from(row.querySelectorAll("[data-cue-cell]"),n=>n.value); overview.replaceChildren(); for(const [cls,value] of [["cue-time",v[0]||"시간 미정"],["cue-name",v[2]||"새 순서"],["cue-person",[v[1],v[4]].filter(Boolean).join(" · ")],["cue-chevron","⌄"]]){const s=document.createElement("span");s.className=cls;s.textContent=value;overview.append(s);} }
    overview.addEventListener("click",()=>{const open=!row.classList.contains("cue-open");row.classList.toggle("cue-open",open);overview.setAttribute("aria-expanded",String(open));});
    columns.forEach((label, i) => {
      const cell = row.insertCell();
      cell.dataset.label = label;
      const input = document.createElement(i === 3 || i === 5 ? "textarea" : "input");
      if (input.tagName === "TEXTAREA") input.rows = 2;
      input.dataset.cueCell = "";
      input.setAttribute("aria-label", label);
      input.maxLength = [40, 20, 100, 240, 100, 160][i];
      input.value = values[i] ?? "";
      cell.append(input);
      if (i === 4) {
        const select = document.createElement("select");
        select.setAttribute("aria-label", "명단에서 담당 교사 선택");
        fillTeacherSelect(select, teacherId);
        select.addEventListener("change", () => {
          const teacher = teachers.find(({ id }) => id === select.value);
          if (teacher) input.value = teacher.name;
          refreshOverview(); markDirty(true);
        });
        cell.append(select);
      }
    });
    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "삭제";
    remove.addEventListener("click", () => { row.remove(); markDirty(true); });
    row.insertCell().append(remove);
    row.addEventListener("input",refreshOverview);
    refreshOverview();
    rows.append(row);
    return row;
  }

  function loadWeek() {
    stop?.();
    const chosen = weekOf(date.value);
    dateKey = chosen?.sunday;
    baseline = undefined;
    form.hidden = true;
    if (!enabled || !chosen) return;
    date.value = dateKey;
    const selected = dateKey;
    let snapshotVersion = 0;
    stop = onSnapshot(doc(db, "bulletins", selected), { includeMetadataChanges: true }, async (snapshot) => {
      if (!enabled || dateKey !== selected || snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return;
      if (dirty || saving) return;
      const token = ++snapshotVersion;
      const saved = snapshot.data();
      const fallback = !saved ? await previousBulletin(db, sdk, selected).catch(() => null) : null;
      if (!enabled || dateKey !== selected || token !== snapshotVersion || signal.aborted || dirty || saving) return;
      const data = saved ?? bulletinTemplate(fallback);
      baseline = saved?.revision ?? 0;
      for (const key of ["title", "place", "announcements", "notes"]) {
        inputs(key).value = data?.[key] ?? (key === "title" ? "고등2부 예배" : "");
      }
      rows.replaceChildren();
      for (const row of data?.rows ?? []) addRow(columns.map((_label, i) => typeof row?.["c" + i] === "string" ? row["c" + i] : ""),
        typeof row?.teacherId === "string" ? row.teacherId : "");
      if (!rows.children.length) addRow();
      form.hidden = false;
      status.textContent = saved ? "" : "주보 템플릿입니다. 편집하고 저장하면 교사 홈에 반영됩니다.";
    }, () => { if (enabled && dateKey === selected) status.textContent = "주보를 불러오지 못했습니다."; });
  }

  function readForm() {
    const data = Object.fromEntries(["title", "place", "announcements", "notes"].map((key) =>
      [key, inputs(key).value.trim()]));
    data.rows = Array.from(rows.querySelectorAll("tr"), (row) => ({
      cells: Array.from(row.querySelectorAll("[data-cue-cell]"), (input) => input.value.trim()),
      teacherId: row.querySelector("select").value
    })).filter(({ cells, teacherId }) => teacherId || cells.some(Boolean));
    return data;
  }

  date.addEventListener("change", () => {
    if ((dirty || saving) && !window.confirm("저장하지 않은 주보 편집을 닫을까요?")) {
      date.value = dateKey;
      return;
    }
    markDirty(false);
    loadWeek();
  }, { signal });
  form.addEventListener("input", () => { markDirty(true); }, { signal });
  byId("bulletin-add").addEventListener("click", () => {
    const row = addRow();
    if (!row) return;
    markDirty(true);
    row.classList.add("cue-open"); row.querySelector(".cue-overview").setAttribute("aria-expanded","true");
    row.querySelector("[data-cue-cell]").focus();
  }, { signal });
  byId("bulletin-export").addEventListener("click", () => exportPng(readForm(), dateKey), { signal });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!enabled || baseline === undefined || saving) return;
    const data = readForm();
    if (!data.title) return;
    const ref = doc(db, "bulletins", dateKey);
    const revision = baseline + 1;
    saving = true;
    date.disabled = true;
    for (const field of form.elements) field.disabled = true;
    try {
      await runTransaction(db, async (transaction) => {
        const latest = (await transaction.get(ref)).data()?.revision ?? 0;
        if (latest !== revision - 1) throw new Error("conflict");
        transaction.set(ref, {
          ...data,
          rows: data.rows.map(({ cells, teacherId }) => ({
            ...Object.fromEntries(cells.map((value, i) => ["c" + i, value])), teacherId
          })),
          revision, updatedBy: user.uid, updatedAt: serverTimestamp()
        });
      });
      baseline = revision;
      markDirty(false);
      if (!signal.aborted && enabled) status.textContent = "주보를 저장했습니다.";
    } catch (error) {
      if (!signal.aborted && enabled) status.textContent = error.message === "conflict"
        ? "다른 선생님이 먼저 저장했습니다. 변경 내용을 복사한 뒤 앱을 다시 열어 주세요."
        : "주보를 저장하지 못했습니다.";
    } finally {
      saving = false;
      if (!signal.aborted) {
        date.disabled = !enabled;
        for (const field of form.elements) field.disabled = false;
      }
    }
  }, { signal });

  function setEnabled(value) {
    if (enabled === value) return;
    enabled = value;
    markDirty(false);
    date.disabled = !enabled;
    if (!enabled) {
      form.reset();
      rows.replaceChildren();
      status.textContent = "";
    }
    loadWeek();
  }

  return {
    setEnabled,
    setRoster(value) {
      teachers = value;
      for (const select of rows.querySelectorAll("select")) fillTeacherSelect(select, select.value);
    }
  };
}

export function renderHomeBulletin(data, sunday, message) {
  const content = byId("home-bulletin-content");
  content.replaceChildren();
  byId("home-bulletin-status").textContent = message || "";
  const period = byId("home-bulletin-date");
  period.textContent = sunday
    ? new Intl.DateTimeFormat("ko-KR", { month: "long", day: "numeric", weekday: "short", timeZone: "UTC" })
      .format(new Date(sunday + "T00:00:00Z"))
    : "";
  if (!data) return;

  function appendText(parent, tag, value) {
    const node = document.createElement(tag);
    node.textContent = value;
    parent.append(node);
  }

  const rows = Array.isArray(data.rows) ? data.rows.slice(0, 24) : [];
  const text = (value) => typeof value === "string" ? value : "";
  const preview = renderBulletinArtwork({
    title: text(data.title), place: text(data.place),
    announcements: text(data.announcements), notes: text(data.notes),
    rows: rows.map((row) => ({ cells: columns.map((_label, i) => text(row?.["c" + i])) }))
  }, sunday);
  preview.className = "bulletin-artwork";
  preview.setAttribute("role", "img");
  preview.setAttribute("aria-label", sunday + " " + text(data.title) + " 주보 PNG 미리보기");
  content.append(preview);

  const detail = document.createElement("details");
  detail.className = "bulletin-text";
  appendText(detail, "summary", "주보를 텍스트로 읽기");
  content.append(detail);
  appendText(detail, "h3", text(data.title));
  appendText(detail, "p", [sunday, data.place].filter(Boolean).join(" · "));
  if (Array.isArray(data.rows) && data.rows.length) {
    const scroll = document.createElement("div");
    scroll.className = "bulletin-table";
    const table = document.createElement("table");
    table.createCaption().textContent = "예배 큐시트";
    const heading = table.createTHead().insertRow();
    for (const label of columns) appendText(heading, "th", label);
    const body = table.createTBody();
    for (const item of data.rows) {
      const row = body.insertRow();
      columns.forEach((label, i) => {
        const cell = row.insertCell();
        cell.dataset.label = label;
        cell.textContent = typeof item?.["c" + i] === "string" ? item["c" + i] : "";
      });
    }
    scroll.append(table);
    detail.append(scroll);
  }
  for (const [title, value] of [["광고", data.announcements], ["특이사항", data.notes]]) {
    if (!value) continue;
    appendText(detail, "h4", title);
    appendText(detail, "p", value);
  }
}
