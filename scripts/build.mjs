import { cp, readFile, writeFile } from "node:fs/promises";

const required = ["apiKey", "authDomain", "projectId", "appId"];
const optional = ["storageBucket", "messagingSenderId", "measurementId", "databaseURL"];
const fields = [...required, ...optional];
const individualConfig = Object.fromEntries(fields.map((key) => [
  key, process.env[key.toUpperCase()]?.trim()
]));
const rawConfig = process.env.FIREBASE_CONFIG?.trim();
let webConfig = individualConfig;
if (!required.some((key) => individualConfig[key]) && rawConfig) {
  try {
    webConfig = JSON.parse(rawConfig);
  } catch {
    throw new Error("FIREBASE_CONFIG must contain the Firebase web app configuration as JSON.");
  }
}

let firebase = null;
if (process.env.GITHUB_ACTIONS === "true" || rawConfig || fields.some((key) => webConfig?.[key])) {
  firebase = {};
  for (const key of fields) {
    const value = webConfig?.[key];
    if (typeof value === "string" && value.trim()) firebase[key] = value.trim();
  }
  const missing = required.filter((key) => !firebase[key]);
  if (missing.length) {
    throw new Error(`Missing Firebase settings: ${missing.join(", ")}. Check the github-pages environment.`);
  }
}

await cp("site", "dist", { recursive: true });
await writeFile("dist/config.js", `export const config = ${JSON.stringify({ firebase })};\n`);
const revision = process.env.GITHUB_RUN_ID
  ? `${process.env.GITHUB_RUN_ID}-${process.env.GITHUB_RUN_ATTEMPT}`
  : "local";
for (const path of ["app.js", "roster.js", "workspace.js", "bulletin.js"]) {
  const module = await readFile("site/" + path, "utf8");
  await writeFile("dist/" + path, module.replaceAll("?v=local", "?v=" + revision));
}
const html = await readFile("site/index.html", "utf8");
await writeFile("dist/index.html", html.replace(
  'name="highteacher-release" content="local"',
  `name="highteacher-release" content="${revision}"`
).replaceAll("?v=local", "?v=" + revision));
const worker = await readFile("site/sw.js", "utf8");
await writeFile("dist/sw.js", worker.replaceAll("?v=local", "?v=" + revision).replace('const revision = "local"', `const revision = ${JSON.stringify(revision)}`));
