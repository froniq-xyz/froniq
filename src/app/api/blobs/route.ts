import { NextResponse } from "next/server";
import { allowPublic, badBody, readBody, tooLarge, tooMany } from "@/lib/guard";
import { getStore } from "@/lib/server/store";
import { BLOB_MAX, blobsConfigured, prepareBlob, putBlob } from "@/lib/server/blobs";

export const dynamic = "force-dynamic";

/*
 * Stores a task input, a result or a listing spec under the keccak256 of its canonical JSON: POST {"data": {...}} -> {hash}.
 * Content-addressed, so storing never overwrites someone else's entry with other content. 30 writes a minute per IP.
 */
export async function POST(request: Request) {
  if (!(await allowPublic(getStore(), request, "blobs", 30, 600))) return tooMany();
  const body = await readBody<{ data?: unknown }>(request, BLOB_MAX + 2048);
  if (!body.ok) return body.tooLarge ? tooLarge() : badBody();
  const p = prepareBlob(body.value.data);
  if (!p.ok) return NextResponse.json({ error: p.error }, { status: 400 });
  const stored = await putBlob(p.text, p.hash).catch(() => false);
  if (!stored) return NextResponse.json({ error: "The store is full or unreachable. Try again later." }, { status: 503 });
  return NextResponse.json({ hash: p.hash, kind: p.kind, configured: blobsConfigured() }, { headers: { "cache-control": "no-store" } });
}

export async function GET() {
  return NextResponse.json({ configured: blobsConfigured() }, { headers: { "cache-control": "no-store" } });
}
