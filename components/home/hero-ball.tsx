"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { launch } from "@/lib/padel/flight";
import { preloadMatch } from "@/lib/padel/load";

declare global {
  interface Window {
    /** Set once the ball can be hit; until then a script in the root layout keeps early hits. */
    heroBallReady?: boolean;
    /** The timer of a hit that came too early. */
    heroBallHit?: number;
  }
}

/**
 * The way into the padel match: a ball that has bounced onto the page. Hitting it sends the
 * view up after it and down onto the court (lib/padel/flight), where the first serve is played.
 */
export function HeroBall() {
  const router = useRouter();
  const link = useRef<HTMLAnchorElement>(null);
  const ball = useRef<SVGSVGElement>(null);
  const [hit, setHit] = useState(false);

  // Next can keep this page in the document, hidden, after leaving it: put the ball back for the return.
  useEffect(() => () => setHit(false), []);

  useEffect(() => {
    window.heroBallReady = true;
    if (!window.heroBallHit) return;
    clearTimeout(window.heroBallHit);
    delete window.heroBallHit;
    delete document.documentElement.dataset.ballHit;
    link.current?.click();
  }, []);

  return (
    <Link
      ref={link}
      href="/padel?serve=1"
      className={`hero-ball${hit ? " is-hit" : ""}`}
      onPointerEnter={preloadMatch}
      onFocus={preloadMatch}
      onNavigate={(event) => {
        preloadMatch();
        if (!ball.current || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
        event.preventDefault();
        if (hit) return;
        setHit(true);
        // The match waits a screen below; Next would scroll down to it and spoil the landing.
        launch(ball.current, () => router.push("/padel?serve=1", { scroll: false }));
      }}
    >
      <svg className="hero-ball-trail" viewBox="0 0 150 250" fill="none" aria-hidden="true">
        <path d="M0 2 Q75 2 150 250" stroke="currentColor" strokeWidth="3" strokeDasharray="0.1 10" strokeLinecap="round" />
      </svg>
      <span className="hero-ball-spot" aria-hidden="true">
        <span className="hero-ball-shadow" />
        <span className="hero-ball-x">
          <svg ref={ball} className="hero-ball-y" viewBox="0 0 100 100">
            <defs>
              <clipPath id="hero-ball-clip">
                <circle cx="50" cy="50" r="46" />
              </clipPath>
            </defs>
            <g clipPath="url(#hero-ball-clip)">
              <rect width="100" height="100" fill="#e6fb3a" />
              <path d="M96 30A48 48 0 0 1 14 82 60 60 0 0 0 96 30Z" fill="#c3d92a" />
              <g fill="none" strokeLinecap="round">
                <path d="M10 14C42 30 42 70 10 86M90 14C58 30 58 70 90 86" stroke="#6b8518" strokeWidth="9" />
                <path d="M10 14C42 30 42 70 10 86M90 14C58 30 58 70 90 86" stroke="#fffff0" strokeWidth="5.5" />
              </g>
            </g>
            <circle cx="50" cy="50" r="46" fill="none" stroke="#0b1020" strokeWidth="4" />
          </svg>
        </span>
      </span>
      <span className="hero-ball-text">
        <span className="hero-ball-title font-display text-xl leading-snug font-medium">Hit the ball to play my portfolio</span>{" "}
        <span className="mt-1.5 block text-meta text-pretty text-muted">
          A two-minute padel game. You choose the shots, and each rally tells you about my work.
        </span>
      </span>
    </Link>
  );
}
