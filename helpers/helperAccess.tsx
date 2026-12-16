// Helper (support) accounts: signed-in people the owner has trusted to read feedback and answer the inbox.
// They get no access to users, settings, AI or security. The list lives in app_settings under one key.
import { db } from "./db";

const KEY = "helperEmails";
const norm = (e: string) => e.trim().toLowerCase();

export async function listHelpers(): Promise<string[]> {
  const r = await db.selectFrom("appSettings").select("value").where("key", "=", KEY).executeTakeFirst();
  try {
    const v = JSON.parse(r?.value ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}
async function save(list: string[]) {
  const value = JSON.stringify(list);
  await db.insertInto("appSettings").values({ key: KEY, value }).onConflict((oc) => oc.column("key").doUpdateSet({ value })).execute();
}
export async function isHelper(email: string) {
  return (await listHelpers()).includes(norm(email));
}
export async function addHelper(email: string) {
  const list = await listHelpers();
  const e = norm(email);
  if (!list.includes(e)) await save([...list, e].slice(0, 20));
  return listHelpers();
}
export async function removeHelper(email: string) {
  const e = norm(email);
  await save((await listHelpers()).filter((x) => x !== e));
  return listHelpers();
}
