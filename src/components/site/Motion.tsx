"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

/*
 * Site-wide scroll motion (referensi/recon-ui/MOTION.txt). Loops (sheen, breathing glow, float, orbit, spinners) are CSS
 * keyframes in globals.css; this adds what needs scroll position or the pointer:
 *   [data-reveal]   fades up once in view (.in); --delay staggers siblings
 *   [data-draw]     gauges draw, bars grow, sparklines draw once in view (.in)
 *   .steps/.circles progress line fills / circles scale in (.in)
 *   [data-count]    counts up to its value once in view (keeps the final text when motion is off)
 *   .card / .plan   a radial glow follows the pointer (--mx / --my)
 * Everything is visible by default: hidden start states apply only under html.motion, which MOTION_BOOT sets before paint
 * (and removes again if this script never starts). With prefers-reduced-motion nothing moves.
 */

const AUTO = ["main .card", "main .plan", "main .note", "main .panel"].join(",");
const SEL = "[data-reveal],[data-draw],.steps,.circles,[data-count]";

function countUp(el: HTMLElement) {
  const to = Number(el.dataset.count);
  const dec = Number(el.dataset.dec ?? 0);
  const pre = el.dataset.pre ?? "";
  const suf = el.dataset.suf ?? "";
  if (!Number.isFinite(to)) return;
  const t0 = performance.now();
  const dur = 1400;
  const fmt = (v: number) => `${pre}${v.toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec })}${suf}`;
  const frame = (t: number) => {
    const p = Math.min(1, (t - t0) / dur);
    const e = 1 - Math.pow(1 - p, 3);
    el.textContent = fmt(to * e);
    if (p < 1) requestAnimationFrame(frame);
    else el.textContent = fmt(to);
  };
  requestAnimationFrame(frame);
}

export function Motion() {
  const path = usePathname();

  useEffect(() => {
    (window as unknown as { __fqMotion?: boolean }).__fqMotion = true;
    const root = document.documentElement;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const onMove = (e: PointerEvent) => {
      const card = (e.target as HTMLElement | null)?.closest?.(".card,.plan") as HTMLElement | null;
      if (!card) return;
      const r = card.getBoundingClientRect();
      card.style.setProperty("--mx", `${e.clientX - r.left}px`);
      card.style.setProperty("--my", `${e.clientY - r.top}px`);
    };
    if (!reduced) window.addEventListener("pointermove", onMove, { passive: true });

    if (reduced) {
      root.classList.remove("motion");
      document.querySelectorAll<HTMLElement>(SEL).forEach((el) => el.classList.add("in"));
      return () => window.removeEventListener("pointermove", onMove);
    }
    root.classList.add("motion");

    const vh = () => window.innerHeight || 800;
    document.querySelectorAll<HTMLElement>(AUTO).forEach((el) => {
      if (el.hasAttribute("data-reveal") || el.closest("[data-reveal]") || el.closest(".hero-in")) return;
      if (el.getBoundingClientRect().top < vh()) return;
      el.setAttribute("data-reveal", "auto");
    });

    const io = new IntersectionObserver(
      (entries) => {
        let k = 0;
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          const el = e.target as HTMLElement;
          io.unobserve(el);
          if (el.dataset.reveal === "auto") el.style.setProperty("--delay", `${Math.min(k++, 5) * 80}ms`);
          el.classList.add("in");
          if (el.dataset.count !== undefined) countUp(el);
        }
      },
      { rootMargin: "0px 0px -6% 0px", threshold: 0.06 },
    );
    const watched = new WeakSet<Element>();
    const observe = (scope: ParentNode) => {
      scope.querySelectorAll<HTMLElement>(SEL).forEach((el) => {
        if (watched.has(el)) return;
        watched.add(el);
        io.observe(el);
      });
    };
    observe(document);
    const mo = new MutationObserver((list) => {
      for (const m of list)
        m.addedNodes.forEach((n) => {
          if (n instanceof HTMLElement) {
            if (n.matches(SEL) && !watched.has(n)) {
              watched.add(n);
              io.observe(n);
            }
            observe(n);
          }
        });
    });
    mo.observe(document.body, { childList: true, subtree: true });
    // A hidden tab may never deliver intersection callbacks: show everything when the page is hidden.
    const onHide = () => {
      if (document.visibilityState === "hidden") document.querySelectorAll<HTMLElement>(SEL).forEach((el) => el.classList.add("in"));
    };
    document.addEventListener("visibilitychange", onHide);
    onHide();
    return () => {
      io.disconnect();
      mo.disconnect();
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [path]);

  return null;
}
