import { config } from "./config.js?v=local";
import { bulletinTemplate, renderHomeBulletin, seoulToday } from "./bulletin.js?v=local";
import { weekOf } from "./manitto.js?v=local";
import { watchTeacherRoster } from "./roster.js?v=local";

const login = document.querySelector("#login");
const logout = document.querySelector("#logout");
const entry = document.querySelector("#entry");
const home = document.querySelector("#teacher-home");
const homeTitle = document.querySelector("#home-title");
const homeStatus = document.querySelector("#home-status");
const skipLogin = document.querySelector("#skip-login");
const backToLogin = document.querySelector("#back-to-login");
function initializeTabs(screen) {
  const tabs = [...screen.querySelectorAll(".bottom-tabs [role=tab]")];

  function selectTab(selected, focus = false) {
    for (const tab of tabs) {
      const active = tab === selected;
      tab.setAttribute("aria-selected", String(active));
      tab.tabIndex = active ? 0 : -1;
      document.getElementById(tab.getAttribute("aria-controls")).hidden = !active;
    }
    if (focus) selected.focus();
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener("click", () => selectTab(tab));
    tab.addEventListener("keydown", (event) => {
      const last = tabs.length - 1;
      const target = {
        ArrowLeft: (index + last) % tabs.length,
        ArrowRight: (index + 1) % tabs.length,
        Home: 0,
        End: last
      }[event.key];
      if (target === undefined) return;
      event.preventDefault();
      selectTab(tabs[target], true);
    });
  });
  for (const shortcut of screen.querySelectorAll("[data-open-tab]")) {
    shortcut.addEventListener("click", () =>
      selectTab(document.getElementById("tab-" + shortcut.dataset.openTab), true)
    );
  }
  return () => selectTab(tabs[0]);
}

const resetTeacherTabs = initializeTabs(home);
const adminScreen = document.querySelector("#admin-page");
const resetAdminTabs = initializeTabs(adminScreen);
document.querySelector("#open-admin").addEventListener("click", resetAdminTabs);

const loading = document.querySelector("#loading-screen");
const loadingMessage = document.querySelector("#loading-message");
const main = document.querySelector("main");

function finishLoading() {
  main.hidden = false;
  loading.hidden = true;
}

let signedIn = false;
let guest = false;

try {
  guest = sessionStorage.getItem("highteacher-guest") === "true";
} catch {
  // Guest mode also works when browser storage is unavailable.
}

const bell=document.querySelector("#notification-bell"), notificationStatus=document.querySelector("#notification-status");
function refreshNotificationBell(){
  const supported="Notification" in window;
  const enabled=supported&&Notification.permission==="granted"&&localStorage.getItem("highteacher-notifications")!=="off";
  bell.setAttribute("aria-pressed",String(enabled));bell.setAttribute("aria-label",enabled?"알림 켜짐 · 설정":"알림 켜기");
  document.querySelector("#notification-dot").hidden=!enabled;
}
async function askNotifications(){
  if(!("Notification" in window)){notificationStatus.textContent="이 브라우저는 알림을 지원하지 않습니다.";notificationStatus.hidden=false;return;}
  try{const permission=Notification.permission==="default"?await Notification.requestPermission():Notification.permission;
  localStorage.setItem("highteacher-notifications",permission==="granted"?"on":"off");
  notificationStatus.textContent=permission==="granted"?"새 공지 알림이 켜졌습니다.":"알림을 허용하려면 브라우저 설정을 확인해 주세요.";notificationStatus.hidden=false;refreshNotificationBell();}catch{notificationStatus.textContent="알림 권한을 요청하지 못했습니다.";notificationStatus.hidden=false;}
}
bell.addEventListener("click",()=>{if(bell.getAttribute("aria-pressed")==="true"){localStorage.setItem("highteacher-notifications","off");notificationStatus.textContent="알림을 껐습니다.";notificationStatus.hidden=false;refreshNotificationBell();}else askNotifications();});
document.addEventListener("click",()=>{if("Notification" in window&&Notification.permission==="default"&&!localStorage.getItem("highteacher-notification-asked")){localStorage.setItem("highteacher-notification-asked","1");askNotifications();}},{once:true});
function renderView() {
  const showHome = signedIn || guest;
  entry.hidden = showHome;
  home.hidden = !showHome;
  logout.hidden = !signedIn;
  document.querySelector("#header-actions").hidden = !showHome;
  backToLogin.hidden = signedIn;
  document.querySelector("#guest-roster").hidden = signedIn || !guest;
  if (!showHome) resetTeacherTabs();
  if (showHome) refreshNotificationBell();
}

function setGuest(value) {
  guest = value;
  try {
    sessionStorage.setItem("highteacher-guest", String(value));
  } catch {
    // Keep the guest choice in memory for this page.
  }
  renderView();
}

skipLogin.addEventListener("click", () => {
  setGuest(true);
  homeTitle.focus();
});

backToLogin.addEventListener("click", () => {
  setGuest(false);
  skipLogin.focus();
});

renderHomeBulletin(bulletinTemplate(), weekOf(seoulToday()).sunday, "");
renderView();
if (guest) finishLoading();
const status = document.querySelector("#status");
const install = document.querySelector("#install");
let installPrompt;

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  installPrompt = event;
  install.hidden = false;
});
install.addEventListener("click", async () => {
  const prompt = installPrompt;
  installPrompt = undefined;
  install.hidden = true;
  await prompt?.prompt();
});
window.addEventListener("appinstalled", () => {
  installPrompt = undefined;
  install.hidden = true;
  document.querySelector("#install-help").hidden = true;
});

async function watchForUpdates() {
  const workers = navigator.serviceWorker;
  const banner = document.querySelector("#update-banner");
  const button = document.querySelector("#apply-update");
  const adminPage = document.querySelector("#admin-page");
  const bulletinForm = document.querySelector("#bulletin-form");
  let applying = false;
  let reloadAvailable = false;
  let retryRequired = false;
  let dismissed=false;
  let applyTimer;
  let hadController = Boolean(workers.controller);

  const registration = await workers.register("./sw.js", { updateViaCache: "none" });

  function applyUpdate(force = false) {
    const waiting = workers.controller ? registration.waiting : null;
    if (applying || document.hidden || (!waiting && !reloadAvailable)) return;

    const safe = !main.hidden && adminPage.hidden && !login.hasAttribute("aria-busy")
      && !bulletinForm.hasAttribute("data-unsaved");
    banner.hidden = dismissed || !safe || Boolean(document.querySelector("dialog[open]"));
    button.hidden = false;
    if (!force || !safe || document.querySelector("dialog[open]")) return;
    banner.hidden=true;

    applying = true;
    button.hidden = true;
    loadingMessage.textContent = "업데이트 적용 중";
    loading.hidden = false;
    main.inert = true;
    if (reloadAvailable) {
      location.reload();
      return;
    }

    applyTimer = window.setTimeout(() => {
      applying = false;
      retryRequired = true;
      main.inert = false;
      loading.hidden = true;
      dismissed=false;button.textContent = "다시 시도";
      applyUpdate();
    }, 12000);
    waiting.postMessage("SKIP_WAITING");
  }

  workers.addEventListener("controllerchange", () => {
    const replacingWorker = hadController;
    hadController = Boolean(workers.controller);
    if (applying) {
      window.clearTimeout(applyTimer);
      location.reload();
    } else if (replacingWorker && hadController) {
      reloadAvailable = true;
      retryRequired = false;
      applyUpdate();
    }
  });

  function watchInstall() {
    registration.installing?.addEventListener("statechange", () => applyUpdate());
  }
  registration.addEventListener("updatefound", ()=>{dismissed=false;watchInstall();});
  watchInstall();

  button.addEventListener("click", () => applyUpdate(true));
  document.querySelector("#dismiss-update").addEventListener("click",()=>{dismissed=true;banner.hidden=true;});
  const screenChanges = new MutationObserver(() => applyUpdate());
  screenChanges.observe(main, { attributeFilter: ["hidden"] });
  screenChanges.observe(adminPage, { attributeFilter: ["hidden"] });
  screenChanges.observe(bulletinForm, { attributeFilter: ["data-unsaved"] });
  screenChanges.observe(login, { attributeFilter: ["aria-busy"] });

  function checkForUpdate() {
    if (document.hidden) return;
    applyUpdate();
    registration.update().catch(() => {});
  }
  document.addEventListener("visibilitychange", checkForUpdate);
  window.setInterval(checkForUpdate, 5 * 60 * 1000);
  checkForUpdate();
}

if ("serviceWorker" in navigator) {
  watchForUpdates().catch(console.error);
}

async function startAuth() {
  if (!config.firebase) {
    finishLoading();
    login.disabled = false;
    login.addEventListener("click", () => {
      status.textContent = "배포에 Firebase 설정이 없습니다.";
    });
    return;
  }

  try {
    const [{ initializeApp }, {
      getAuth, onAuthStateChanged, GoogleAuthProvider, signInWithPopup, signOut
    }] = await Promise.all([
      import("https://www.gstatic.com/firebasejs/12.6.0/firebase-app.js"),
      import("https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js")
    ]);
    const auth = getAuth(initializeApp(config.firebase));
    const provider = new GoogleAuthProvider();
    let stopRoster = () => {};
    let loadGeneration=0; let loadTimer;

    login.disabled = false;
    onAuthStateChanged(auth, (user) => {
      stopRoster();
      const generation=++loadGeneration;clearTimeout(loadTimer);
      if(user){loadingMessage.textContent="공지와 주보 불러오는 중";loading.hidden=false;main.hidden=true;}
      const ready=()=>{if(generation!==loadGeneration)return;clearTimeout(loadTimer);if(!main.inert)finishLoading();};
      stopRoster = user ? watchTeacherRoster(auth.app, user, ready) : () => {};
      if(user)loadTimer=setTimeout(ready,12000);
      signedIn = Boolean(user);
      if (signedIn) setGuest(false);
      else renderView();
      if (!user && !main.inert) finishLoading();
    });

    login.addEventListener("click", async () => {
      login.disabled = true;
      login.setAttribute("aria-busy", "true");
      status.textContent = "";
      try {
        await signInWithPopup(auth, provider);
        homeTitle.focus();
      } catch (error) {
        const messages = {
          "auth/popup-blocked": "팝업을 허용한 뒤 다시 시도해 주세요.",
          "auth/popup-closed-by-user": "",
          "auth/cancelled-popup-request": "",
          "auth/unauthorized-domain": "Firebase에 이 사이트의 도메인을 등록해 주세요.",
          "auth/operation-not-allowed": "Firebase에서 Google 로그인을 활성화해 주세요.",
          "auth/network-request-failed": "인터넷 연결을 확인한 뒤 다시 시도해 주세요."
        };
        status.textContent = messages[error.code] ?? "Google 로그인에 실패했습니다. 다시 시도해 주세요.";
      } finally {
        login.removeAttribute("aria-busy");
        login.disabled = false;
      }
    });

    logout.addEventListener("click", async () => {
      logout.disabled = true;
      homeStatus.textContent = "";
      try {
        await signOut(auth);
        login.focus();
      } catch {
        homeStatus.textContent = "로그아웃하지 못했습니다. 다시 시도해 주세요.";
      } finally {
        logout.disabled = false;
      }
    });
  } catch {
    status.textContent = "로그인 서비스에 연결할 수 없습니다. 연결을 확인하고 새로고침해 주세요.";
    if (!main.inert) finishLoading();
  }
}

startAuth();

/* Lock the page behind every native dialog, including dynamically created previews. */
let modalScroll=null;
function syncModalScroll(){
  const open=Boolean(document.querySelector("dialog[open]"));
  if(open&&!modalScroll){
    modalScroll={x:window.scrollX,y:window.scrollY,style:document.body.getAttribute("style")};
    document.documentElement.classList.add("modal-scroll-lock");
    Object.assign(document.body.style,{position:"fixed",top:-modalScroll.y+"px",left:-modalScroll.x+"px",width:"100%",overflow:"hidden"});
  }else if(!open&&modalScroll){
    const saved=modalScroll;modalScroll=null;
    if(saved.style===null)document.body.removeAttribute("style");else document.body.setAttribute("style",saved.style);
    document.documentElement.classList.remove("modal-scroll-lock");
    window.scrollTo(saved.x,saved.y);
  }
}
new MutationObserver(syncModalScroll).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:["open"]});
syncModalScroll();

const scheduleTabs=[document.querySelector("#schedule-calendar-tab"),document.querySelector("#schedule-meeting-tab")];
function selectScheduleTab(tab){for(const item of scheduleTabs){const active=item===tab;item.setAttribute("aria-selected",String(active));item.tabIndex=active?0:-1;document.getElementById(item.getAttribute("aria-controls")).hidden=!active;}}
scheduleTabs.forEach((tab,i)=>{tab.addEventListener("click",()=>selectScheduleTab(tab));tab.addEventListener("keydown",e=>{if(["ArrowLeft","ArrowRight","Home","End"].includes(e.key)){e.preventDefault();const next=scheduleTabs[e.key==="Home"?0:e.key==="End"?1:1-i];selectScheduleTab(next);next.focus();}});});
