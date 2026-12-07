// Playtest answers and notes from Leanne's in game playtest mode (D75).
// POST stores one answer or note. GET with the reading token lists them all, newest last, for Claude to read.
// Nothing here is shown to players: the playtest mode is only switched on by its own link.
import { getStore } from "@netlify/blobs";

const READ_TOKEN = Netlify.env.get("PLAYTEST_READ_TOKEN") ?? ""; // set privately in the Netlify project settings, never in the code
const MAX = 8000; // characters per entry: a note, not a novel

export default async (req: Request): Promise<Response> => {
  const store = getStore("playtest");
  const url = new URL(req.url);
  if (req.method === "GET") {
    if (!READ_TOKEN || url.searchParams.get("token") !== READ_TOKEN) return new Response("not found", { status: 404 });
    const { blobs } = await store.list();
    const keys = blobs.map((b) => b.key).sort();
    const since = url.searchParams.get("since") ?? "";
    const out = [];
    for (const k of keys) if (k > since) out.push({ key: k, ...((await store.get(k, { type: "json" })) as object) });
    return Response.json(out);
  }
  if (req.method !== "POST") return new Response("no", { status: 405 });
  const body = await req.text();
  if (body.length > MAX) return new Response("too long", { status: 413 });
  let entry: Record<string, unknown>;
  try {
    entry = JSON.parse(body);
  } catch {
    return new Response("not json", { status: 400 });
  }
  if (entry.kind !== "answer" && entry.kind !== "note") return new Response("unknown kind", { status: 400 });
  const key = `${new Date().toISOString()}_${Math.random().toString(36).slice(2, 8)}`;
  await store.setJSON(key, { ...entry, received: new Date().toISOString() });
  return Response.json({ ok: true, key });
};

export const config = { path: "/api/playtest" };
