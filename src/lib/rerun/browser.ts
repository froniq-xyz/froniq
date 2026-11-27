import { DATASET, type FileKey } from "@/lib/rerun/benchmark";
import type { EngineHooks } from "@/lib/rerun/engine";

/*
 * Browser side of the rerun engine: files from this site's mirror (/data, the UCI archive does not allow cross-origin reads),
 * sha256 with WebCrypto, a pause between chunks so the page can paint progress.
 */

export async function sha256Browser(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function browserHooks(): EngineHooks {
  return {
    load: async (key: FileKey) => {
      const f = DATASET.files[key];
      const res = await fetch(f.mirror, { cache: "force-cache" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return { text: await res.text(), source: "mirror", url: f.mirror, note: key === "train" ? "the browser reads the site's mirror (the UCI archive blocks cross-origin reads); the hash check below is what makes the copy trustworthy" : undefined };
    },
    sha256: sha256Browser,
    environment: () => {
      const ua = navigator.userAgent;
      const engine = /Firefox\/(\d+)/.exec(ua)?.[0] ?? /Chrome\/(\d+)/.exec(ua)?.[0] ?? /Version\/(\d+).*Safari/.exec(ua)?.[0] ?? "browser";
      const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
      return { runtime: engine.replace("/", " "), platform: nav.userAgentData?.platform || navigator.platform || "unknown", cores: navigator.hardwareConcurrency || null, where: "browser" };
    },
    pause: () => new Promise((r) => setTimeout(r, 0)),
  };
}
