import Image from "next/image";
import Link from "next/link";
import { ViewTransition } from "react";
import { padelHeroDisplay } from "@/components/padel/fonts";

/**
 * The quick version of the portfolio: a still of the padel court, styled like the broadcast it opens.
 * It says it is a game before the click. Pressing Play goes to the match, where the same frame comes alive and the first serve is played.
 */
export function HeroCourt() {
  return (
    <div className="grid items-center gap-x-8 gap-y-4 md:max-lg:grid-cols-2">
      <Link href="/padel?serve=1" className={`hero-court ${padelHeroDisplay.variable}`} aria-label="Play my portfolio as a 2-minute padel game" aria-describedby="hero-court-note">
        <ViewTransition name="padel-court">
          <Image
            src="/padel/court-wide.webp"
            alt=""
            width={1600}
            height={1000}
            loading="eager"
            sizes="(min-width: 1024px) 23rem, (min-width: 768px) 50vw, 100vw"
            className="hero-court-img"
          />
        </ViewTransition>
        <span className="hero-court-bug" aria-hidden="true">Mini-game</span>
        <span className="hero-court-caption" aria-hidden="true">
          <span className="hero-court-line">
            <span>
              My portfolio as a <span className="whitespace-nowrap">2-minute</span> padel game
            </span>
          </span>
          <span className="hero-court-serve">Play</span>
        </span>
      </Link>
      <p id="hero-court-note" className="max-w-[44ch] text-meta text-pretty text-muted">
        The quick version of this page. You choose the shots, and each rally tells you about my projects, work and studies.
      </p>
    </div>
  );
}
