import Link from "next/link";

export default function NotFound() {
  return (
    <section className="relative overflow-hidden py-32">
      <div className="glow-tl" aria-hidden="true" />
      <div className="wrap relative text-center">
        <span className="pill">404</span>
        <h1 className="grad mt-6 text-[clamp(32px,4.4vw,52px)]">This page did not reproduce.</h1>
        <p className="lead">Nothing lives at this address.</p>
        <Link href="/" className="btn btn-acc mt-10">
          Back home
        </Link>
      </div>
    </section>
  );
}
