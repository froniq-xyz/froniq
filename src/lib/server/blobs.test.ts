import { test } from "node:test";
import assert from "node:assert/strict";
import { getBlob, prepareBlob, putBlob } from "./blobs";
import { hashJson } from "@/lib/rerun/canonical";

test("blobs are keyed by the hash of their canonical JSON", async () => {
  const p = prepareBlob({ v: 1, kind: "report", sources: ["https://ex.org"], b: 2, a: 1 });
  assert.ok(p.ok);
  if (!p.ok) return;
  assert.equal(p.hash, hashJson({ a: 1, b: 2, kind: "report", sources: ["https://ex.org"], v: 1 }));
  assert.equal(await putBlob(p.text, p.hash), true);
  assert.equal(await getBlob(p.hash), p.text);
  assert.equal(await getBlob(p.hash.toUpperCase().replace("0X", "0x")), p.text);
});

test("wrong shapes are refused and a mismatched key is never served", async () => {
  assert.equal(prepareBlob([1]).ok, false);
  assert.equal(prepareBlob({ v: 2, kind: "report" }).ok, false);
  assert.equal(prepareBlob({ v: 1, kind: "other" }).ok, false);
  assert.equal(prepareBlob({ v: 1, kind: "spec", big: "x".repeat(50_000) }).ok, false);
  const fake = `0x${"11".repeat(32)}`;
  await putBlob('{"v":1}', fake);
  assert.equal(await getBlob(fake), null);
  assert.equal(await getBlob("nope"), null);
});
