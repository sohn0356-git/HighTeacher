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

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").catch(console.error);
}

async function startAuth() {
  if (!config.url || !config.key) {
    status.textContent = "카카오 로그인 설정을 준비하고 있습니다.";
    return;
  }

  const callback = new URL(location.href);
  const authError = callback.searchParams.has("error") ||
    new URLSearchParams(callback.hash.slice(1)).has("error");
  const redirectTo = new URL("./", import.meta.url).href;
  try {
    const { createClient } = await import(
      "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm"
    );
    const { auth } = createClient(config.url, config.key, {
      auth: { flowType: "pkce", detectSessionInUrl: false }
    });

    const code = callback.searchParams.get("code");
    if (code || authError) history.replaceState(history.state, "", redirectTo);
    if (authError) {
      status.textContent = "카카오 로그인이 취소되었거나 실패했습니다. 다시 시도해 주세요.";
    } else if (code) {
      const { error } = await auth.exchangeCodeForSession(code);
      if (error) status.textContent = "로그인을 완료하지 못했습니다. 다시 시도해 주세요.";
    }

    auth.onAuthStateChange((_event, session) => {
      const signedIn = Boolean(session?.user);
      login.hidden = signedIn;
      login.disabled = false;
      logout.hidden = !signedIn;
      welcome.textContent = signedIn
        ? "카카오 계정으로 로그인했습니다."
        : "카카오 계정으로 가입하고 로그인하세요.";
    });

    login.addEventListener("click", async () => {
      login.disabled = true;
      status.textContent = "";
      try {
        const { error } = await auth.signInWithOAuth({
          provider: "kakao",
          options: { redirectTo, scopes: "profile_nickname profile_image" }
        });
        if (error) throw error;
      } catch {
        status.textContent = "카카오 로그인을 시작하지 못했습니다. 다시 시도해 주세요.";
        login.disabled = false;
      }
    });

    logout.addEventListener("click", async () => {
      logout.disabled = true;
      status.textContent = "";
      try {
        const { error } = await auth.signOut({ scope: "local" });
        if (error) throw error;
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
