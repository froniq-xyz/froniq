/*
 * Froniq mark: the owner's green mark (public/brand/mark.webp, built by referensi/tools/apply-owner-assets.mjs; bump ?v= when it
 * changes), drawn as a plain <img> on the dark ground so the owner's green stays exact. The old green tile behind it is gone: a
 * green mark on a green tile would vanish. Not next/image, so small sizes never render blank.
 */
const MARK_SRC = "/brand/mark.webp?v=09fb63ae";

export function MarkGlyph({ size = 30 }: { size?: number }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={MARK_SRC} alt="" width={size} height={size} className="mk" style={{ width: size, height: size }} data-testid="brand-mark" aria-hidden="true" />
  );
}

/** Wordmark: mark + "Fron" white + "iq" green, the reference's two-tone name. */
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
