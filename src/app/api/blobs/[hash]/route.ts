import { NextResponse } from "next/server";
import { allowPublic, tooMany } from "@/lib/guard";
import { getStore } from "@/lib/server/store";
import { getBlob } from "@/lib/server/blobs";

export const dynamic = "force-dynamic";

/* Returns the stored canonical JSON whose keccak256 is the path; the content never changes for a hash, so caching is long. */
export async function GET(request: Request, ctx: { params: Promise<{ hash: string }> }) {
  if (!(await allowPublic(getStore(), request, "blob-read", 120, 3000))) return tooMany();
  const { hash } = await ctx.params;
  if (!/^0x[0-9a-fA-F]{64}$/.test(hash)) return NextResponse.json({ error: "Not a hash." }, { status: 400 });
  const text = await getBlob(hash).catch(() => null);
  if (!text) return NextResponse.json({ error: "Not stored here (never sent, or expired after 30 days)." }, { status: 404, headers: { "cache-control": "no-store" } });
  return new NextResponse(text, { headers: { "content-type": "application/json", "cache-control": "public, max-age=3600, s-maxage=86400, immutable" } });
}
