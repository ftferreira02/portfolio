"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

/** How long the ball flies before the match opens; matches `hero-ball-hit` in globals.css. */
const FLIGHT_MS = 380;

/**
 * The way into the padel match: a ball that has bounced onto the page. Hitting it sends it
 * off the top of the screen and opens the match, where the first serve is played.
 */
export function HeroBall() {
  const router = useRouter();
  const [hit, setHit] = useState(false);
  const flight = useRef<ReturnType<typeof setTimeout>>(undefined);

  // Next can keep this page in the document, hidden, after leaving it: put the ball back for the return.
  useEffect(
    () => () => {
      clearTimeout(flight.current);
      setHit(false);
    },
    [],
  );

  return (
    <Link
      href="/padel?serve=1"
      className={`hero-ball${hit ? " is-hit" : ""}`}
      onNavigate={(event) => {
        if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
        event.preventDefault();
        if (hit) return;
        setHit(true);
        flight.current = setTimeout(() => router.push("/padel?serve=1"), FLIGHT_MS);
      }}
    >
      <svg className="hero-ball-trail" viewBox="0 0 150 250" fill="none" aria-hidden="true">
        <path d="M0 2 Q75 2 150 250" stroke="currentColor" strokeWidth="3" strokeDasharray="0.1 10" strokeLinecap="round" />
      </svg>
      <span className="hero-ball-spot" aria-hidden="true">
        <span className="hero-ball-shadow" />
        <span className="hero-ball-x">
          <svg className="hero-ball-y" viewBox="0 0 100 100">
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
