import { cp, readFile, writeFile } from "node:fs/promises";

const rawConfig = process.env.FIREBASE_CONFIG?.trim();
const providerId = process.env.FIREBASE_KAKAO_PROVIDER_ID?.trim() || "oidc.kakao";
if (!/^oidc\.[a-z0-9_-]+$/.test(providerId)) {
  throw new Error("FIREBASE_KAKAO_PROVIDER_ID must be the Firebase OpenID Connect provider ID.");
}

let firebase = null;
if (rawConfig) {
  let webConfig;
  try {
    webConfig = JSON.parse(rawConfig);
  } catch {
    throw new Error("FIREBASE_CONFIG must contain the Firebase web app configuration as JSON.");
  }
  const required = ["apiKey", "authDomain", "projectId", "appId"];
  const optional = ["storageBucket", "messagingSenderId", "measurementId", "databaseURL"];
  firebase = {};
  for (const key of [...required, ...optional]) {
    const value = webConfig?.[key];
    if (typeof value === "string" && value.trim()) firebase[key] = value.trim();
  }
  if (required.some((key) => !firebase[key])) {
    throw new Error("FIREBASE_CONFIG requires apiKey, authDomain, projectId, and appId.");
  }
}

await cp("site", "dist", { recursive: true });
await writeFile("dist/config.js", `export const config = ${JSON.stringify({ firebase, providerId })};\n`);
const revision = process.env.GITHUB_RUN_ID
  ? `${process.env.GITHUB_RUN_ID}-${process.env.GITHUB_RUN_ATTEMPT}`
  : "local";
const worker = await readFile("site/sw.js", "utf8");
await writeFile("dist/sw.js", worker.replace('prefix + "local"', `prefix + ${JSON.stringify(revision)}`));
