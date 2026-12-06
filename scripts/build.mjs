import { cp, readFile, writeFile } from "node:fs/promises";

const url = process.env.SUPABASE_URL?.trim() ?? "";
const key = process.env.SUPABASE_PUBLISHABLE_KEY?.trim() ?? "";
if (Boolean(url) !== Boolean(key)) {
  throw new Error("Set both SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY.");
}
if (url && (new URL(url).protocol !== "https:" || !key.startsWith("sb_publishable_"))) {
  throw new Error("Use an HTTPS Supabase URL and an sb_publishable_ key.");
}

await cp("site", "dist", { recursive: true });
await writeFile("dist/config.js", `export const config = ${JSON.stringify({ url, key })};\n`);
const revision = process.env.GITHUB_RUN_ID
  ? `${process.env.GITHUB_RUN_ID}-${process.env.GITHUB_RUN_ATTEMPT}`
  : "local";
const worker = await readFile("site/sw.js", "utf8");
await writeFile("dist/sw.js", worker.replace('prefix + "local"', `prefix + ${JSON.stringify(revision)}`));
