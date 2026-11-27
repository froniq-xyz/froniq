/*
 * Froniq mark: the generated placeholder logo (public/brand/mark.webp, from referensi/tools/make-assets.mjs; the owner's file
 * replaces it through referensi/tools/apply-owner-assets.mjs) inside the green tile of the reference's logo. Plain <img>, not
 * next/image, so small sizes never render blank.
 */
const MARK_SRC = "/brand/mark.webp?v=e76585a8";

export function MarkGlyph({ size = 30 }: { size?: number }) {
  return (
    <span className="tile" style={{ width: size, height: size }} data-testid="brand-mark" aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={MARK_SRC} alt="" width={size} height={size} />
    </span>
  );
}

/** Wordmark: tile + "Fron" white + "iq" green, the reference's two-tone name. */
export function Wordmark({ size = 20 }: { size?: number }) {
  return (
    <span className="wm" style={{ fontSize: size }}>
      <MarkGlyph size={Math.round(size * 1.6)} />
      <span>
        Fron<span className="q">iq</span>
      </span>
    </span>
  );
}
