import { config } from "./config.js";

const login = document.querySelector("#login");
const logout = document.querySelector("#logout");
const welcome = document.querySelector("#welcome");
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
    status.textContent = "Google 로그인 설정을 준비하고 있습니다.";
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

    onAuthStateChanged(auth, (user) => {
      const signedIn = Boolean(user);
      login.hidden = signedIn;
      logout.hidden = !signedIn;
      login.disabled = false;
      welcome.textContent = signedIn
        ? "Google 계정으로 로그인했습니다."
        : "Google 계정으로 가입하고 로그인하세요.";
    });

    login.addEventListener("click", async () => {
      login.disabled = true;
      status.textContent = "";
      try {
        await signInWithPopup(auth, provider);
      } catch (error) {
        status.textContent = error.code === "auth/popup-blocked"
          ? "팝업을 허용한 뒤 Google 로그인을 다시 시도해 주세요."
          : error.code === "auth/popup-closed-by-user"
            ? "Google 로그인이 취소되었습니다."
            : "Google 로그인에 실패했습니다. 다시 시도해 주세요.";
      } finally {
        login.disabled = false;
      }
    });

    logout.addEventListener("click", async () => {
      logout.disabled = true;
      status.textContent = "";
      try {
        await signOut(auth);
      } catch {
        status.textContent = "로그아웃하지 못했습니다. 다시 시도해 주세요.";
      } finally {
        logout.disabled = false;
      }
    });
  } catch {
    status.textContent = "로그인 서비스에 연결할 수 없습니다. 연결을 확인하고 새로고침해 주세요.";
  }
}

startAuth();
