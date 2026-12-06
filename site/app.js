import { config } from "./config.js";
import { watchTeacherRoster } from "./roster.js";

const login = document.querySelector("#login");
const logout = document.querySelector("#logout");
const entry = document.querySelector("#entry");
const home = document.querySelector("#teacher-home");
const homeTitle = document.querySelector("#home-title");
const homeStatus = document.querySelector("#home-status");
const skipLogin = document.querySelector("#skip-login");
const backToLogin = document.querySelector("#back-to-login");
const tabs = [...document.querySelectorAll(".bottom-tabs [role=tab]")];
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
for (const shortcut of document.querySelectorAll("[data-open-tab]")) {
  shortcut.addEventListener("click", () =>
    selectTab(document.getElementById("tab-" + shortcut.dataset.openTab), true)
  );
}

let signedIn = false;
let guest = false;

try {
  guest = sessionStorage.getItem("highteacher-guest") === "true";
} catch {
  // Guest mode also works when browser storage is unavailable.
}

function renderView() {
  const showHome = signedIn || guest;
  entry.hidden = showHome;
  home.hidden = !showHome;
  logout.hidden = !signedIn;
  backToLogin.hidden = signedIn;
  document.querySelector("#guest-roster").hidden = signedIn || !guest;
  if (!showHome) selectTab(tabs[0]);
  if (showHome) {
    document.querySelector("#home-date").textContent =
      new Intl.DateTimeFormat("ko-KR", { dateStyle: "full" }).format(new Date());
  }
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

renderView();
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
  let applying = false;

  workers.addEventListener("controllerchange", () => {
    if (applying) location.reload();
    else banner.hidden = true;
  });

  const registration = await workers.register("./sw.js", { updateViaCache: "none" });
  function showUpdate() {
    if (registration.waiting && workers.controller) banner.hidden = false;
  }

  function watchInstall() {
    registration.installing?.addEventListener("statechange", showUpdate);
  }

  registration.addEventListener("updatefound", watchInstall);
  watchInstall();
  showUpdate();

  button.addEventListener("click", () => {
    if (!registration.waiting) {
      banner.hidden = true;
      return;
    }
    applying = true;
    button.disabled = true;
    button.textContent = "적용 중…";
    registration.waiting.postMessage("SKIP_WAITING");
  });

  function checkForUpdate() {
    if (!document.hidden) registration.update().catch(() => {});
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

    login.disabled = false;
    onAuthStateChanged(auth, (user) => {
      stopRoster();
      stopRoster = user ? watchTeacherRoster(auth.app, user.uid) : () => {};
      signedIn = Boolean(user);
      if (signedIn) setGuest(false);
      else renderView();
    });

    login.addEventListener("click", async () => {
      login.disabled = true;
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
  }
}

startAuth();
