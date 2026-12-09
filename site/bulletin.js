import { weekOf } from "./manitto.js?v=local";

const columns = ["시간", "소요", "순서", "내용", "담당자", "비고"];
const widths = [130, 65, 150, 400, 160, 215];
const byId = (id) => document.getElementById(id);

export function seoulToday() {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }).format(new Date());
}

export function bulletinTemplate(previous) {
  const defaults = [["10:20 ~ 10:50","30","세팅 및 리허설","찬양팀 준비 및 연습","찬양국",""],["10:30 ~ 10:40","10","준비 기도회","예배를 위한 준비 기도회","예배팀",""],["10:40 ~ 10:55","15","예배 전 점검","찬양, 영상, 자막, PPT, 기도, 말씀\n(기도의 자리 안내: 예배팀)","방송팀","예배 영상 녹화(50~55분쯤 시작)"],["10:55 ~ 10:58","3","인사","","","57분 등단하여 인사"],["10:58 ~ 11:00","2","촛불 점화","","",""],["11:00 ~ 11:01","1","예배의 부름","신앙고백(사도신경)","","11시 정각에 사도신경"],["11:01 ~ 11:20","19","찬양","","찬양팀","PPT: 가사"],["11:20 ~ 11:23","3","대표기도","","","반주: 기도후주"],["11:23 ~ 11:25","2","성경봉독","","","PPT: 성경 본문"],["11:25 ~ 11:30","5","교제의 시간","","","BGM"],["11:30 ~ 11:50","20","설교","","","설교 PPT"],["11:50 ~ 11:55","5","성찬식","","","PPT: 문답"],["11:55 ~ 12:00","5","봉헌","","","반주"],["12:00 ~ 12:03","3","결단(파송)","","찬양국","PPT: 가사"],["12:03 ~ 12:05","2","축도","","","반주: 축도후주"],["12:05 ~ 12:10","5","광고","","",""]];
  return { title: "고등2부 예배", place: "09:30 ~ 13:00 / 이레아트홀(이레비전센터 지하1층)", announcements: "", notes: "", rows: defaults.map(cells => Object.fromEntries(cells.map((value,i)=>["c"+i,i===4?"":value]))) };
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

function renderBulletinArtwork(data, date, compact=false) {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  const width = compact ? 1124 : 1184;
  canvas.width = width;
  context.font = (compact ? '25px' : '18px') + ' "Malgun Gothic", "Apple SD Gothic Neo", sans-serif';
  const homeWidths=[184,70,154,342,170,200];
  const tableWidths=compact?homeWidths:widths;
  const blocks = [
    { values: [date + "  " + data.title], columns: [1120], color: "#ffffff", ink: "#252638" },
    { values: [data.place], columns: [1120], color: "#ffffff" },
    { values: columns, columns: tableWidths, color: "#F0EDFF" },
    ...data.rows.map(({ cells: values }, index) => ({ values, columns: tableWidths, color: index >= 3 && index <= 14 ? "#fff8e5" : "#ffffff" })),
    { values: ["광고\n" + data.announcements], columns: [1120], color: "#edf4ef" },
    { values: ["특이사항\n" + data.notes], columns: [1120], color: "#ffffff" }
  ].map((block) => {
    const lines = block.values.map((value, i) => {
      if(!compact)return wrap(context,value,block.columns[i]-20);
      if(block.values.length===6 && [0,1,2,4].includes(i))return value.split("\n");
      const max=block.columns[i]-12;
      return value.split("\n").flatMap(paragraph=>{
        const result=[];let line="";
        for(const word of paragraph.split(/\s+/)){
          const next=line?line+" "+word:word;
          if(line&&context.measureText(next).width>max){result.push(line);line=word;}else line=next;
        }
        result.push(line);return result;
      });
    });
    return { ...block, lines, height: Math.max(...lines.map((cell) => cell.length)) * (compact ? 32 : 25) + 20 };
  });
  canvas.height = blocks.reduce((total, block) => total + block.height, compact ? 8 : 48);
  context.font = (compact ? '25px' : '18px') + ' "Malgun Gothic", "Apple SD Gothic Neo", sans-serif';
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, width, canvas.height);
  let y = compact ? 4 : 24;
  for (const block of blocks) {
    let x = compact ? 2 : 32;
    block.lines.forEach((cell, index) => {
      const cellWidth = block.columns[index];
      context.fillStyle = block.color;
      context.fillRect(x, y, cellWidth, block.height);
      context.strokeStyle = "#c5d2ca";
      context.strokeRect(x + .5, y + .5, cellWidth, block.height);
      context.fillStyle = block.ink || "#252638";
      cell.forEach((line, i) => {const px=x+(compact?6:10),py=y+(compact?32:28)+i*(compact?32:25);if(compact)context.fillText(line,px,py,cellWidth-12);else context.fillText(line,px,py);});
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

  function addRow(values = columns.map(() => ""), teacherId = "") {
    if (rows.children.length >= 24) return;
    const row = document.createElement("tr");
    const overview = document.createElement("button"); overview.type = "button"; overview.className = "cue-overview"; overview.setAttribute("aria-expanded","false");
    const head = row.insertCell(); head.className="cue-summary"; head.colSpan=7; head.append(overview);
    function refreshOverview(){ const v=Array.from(row.querySelectorAll("[data-cue-cell]"),n=>n.value); overview.replaceChildren(); for(const [cls,value] of [["cue-time",(v[0]||"시간 미정").replace(/\s*~\s*/,"–")],["cue-name",v[2]||"새 순서"],["cue-person",[v[1] ? v[1].replace(/분$/,"")+"분" : "",v[4]].filter(Boolean).join(" · ")],["cue-chevron","›"]]){const s=document.createElement("span");s.className=cls;s.textContent=value;overview.append(s);} }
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
        const linked=document.createElement("input");linked.type="hidden";linked.dataset.teacherLink="";linked.value=teacherId;
        input.placeholder="담당자 이름 검색";input.autocomplete="off";
        const suggestions=document.createElement("div");suggestions.className="bulletin-teacher-suggestions";suggestions.hidden=true;
        function search(){const q=input.value.trim().toLowerCase();suggestions.replaceChildren();if(!q){suggestions.hidden=true;return;}for(const teacher of teachers.filter(t=>t.name.toLowerCase().includes(q)).slice(0,8)){const button=document.createElement("button");button.type="button";button.textContent=teacher.name;button.addEventListener("pointerdown",e=>e.preventDefault());button.addEventListener("click",()=>{input.value=teacher.name;linked.value=teacher.id;suggestions.hidden=true;refreshOverview();markDirty(true);});suggestions.append(button);}suggestions.hidden=!suggestions.children.length;}
        input.addEventListener("input",()=>{linked.value="";search();});
        input.addEventListener("focus",search);
        input.addEventListener("blur",()=>{suggestions.hidden=true;});
        input.addEventListener("keydown",e=>{if(e.key==="Escape")suggestions.hidden=true;if(e.key==="Enter"&&!suggestions.hidden){e.preventDefault();suggestions.firstElementChild?.click();}});
        cell.append(linked,suggestions);
      }
    });
    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "삭제";
    remove.addEventListener("click", () => { row.remove(); markDirty(true); });
    row.insertCell().append(remove);
    const fields = row.querySelectorAll("[data-cue-cell]");
    const timeField = fields[0], duration = fields[1];
    duration.readOnly = true;
    duration.parentElement.classList.add("cue-duration-hidden");
    duration.setAttribute("aria-label","자동 계산된 소요 시간(분)");
    const match = timeField.value.match(/^(\d{1,2}:\d{2})\s*[~～–—-]\s*(\d{1,2}:\d{2})$/);
    const start = document.createElement("input"), end = document.createElement("input");
    start.type = end.type = "time";
    start.setAttribute("aria-label","시작 시간"); end.setAttribute("aria-label","종료 시간");
    const normalize = value => value ? value.padStart(5,"0") : "";
    start.value = normalize(match?.[1]); end.value = normalize(match?.[2]);
    timeField.hidden = true;
    const range = document.createElement("div"); range.className="cue-range"; const separator=document.createElement("span"); separator.textContent="–"; range.append(start,separator,end); timeField.parentElement.append(range);
    function calculate(){
      const minutes = value => { const [h,m] = value.split(":").map(Number); return h*60+m; };
      if(start.value && end.value){
        timeField.value = start.value+" ~ "+end.value;
        const delta = minutes(end.value)-minutes(start.value);
        duration.value = String((delta+1440)%1440);
      } else { timeField.value = start.value || end.value || ""; duration.value = ""; }
      refreshOverview();
    }
    start.addEventListener("input",calculate); end.addEventListener("input",calculate);
    row.addEventListener("input",refreshOverview);
    if(match) calculate(); else refreshOverview();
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
      const parts = (data.place || "").match(/^(?:오전\s*)?(\d{1,2}:\d{2})\s*[~–-]\s*(\d{1,2}:\d{2})\s*\/\s*(.*)$/s);
      inputs("service_start").value = parts ? parts[1].padStart(5,"0") : "09:30";
      inputs("service_end").value = parts ? parts[2].padStart(5,"0") : "13:00";
      if(parts) inputs("place").value = parts[3];
      rows.replaceChildren();
      for (const row of data?.rows ?? []) addRow(columns.map((_label, i) => typeof row?.["c" + i] === "string" ? row["c" + i] : ""),
        typeof row?.teacherId === "string" ? row.teacherId : "");
      if (!rows.children.length) addRow();
      form.hidden = false;
      status.textContent = "";
    }, () => { if (enabled && dateKey === selected) status.textContent = "주보를 불러오지 못했습니다."; });
  }

  function readForm() {
    const data = Object.fromEntries(["title", "place", "announcements", "notes"].map((key) =>
      [key, inputs(key).value.trim()]));
    data.place = [inputs("service_start").value+" ~ "+inputs("service_end").value, data.place].join(" / ");
    data.rows = Array.from(rows.querySelectorAll("tr"), (row) => ({
      cells: Array.from(row.querySelectorAll("[data-cue-cell]"), (input) => input.value.trim()),
      teacherId: row.querySelector("[data-teacher-link]").value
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
    row.querySelector('input[type="time"]').focus();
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
      .format(new Date(sunday + "T00:00:00Z")) + " · 온라인주보"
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
  }, sunday, true);
  preview.className = "bulletin-artwork";
  preview.setAttribute("role", "img");
  preview.setAttribute("aria-label", sunday + " " + text(data.title) + " 주보");
  content.append(preview);

}
