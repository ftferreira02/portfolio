"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

/** Shown on a project page when the visitor left a padel match mid-rally, so they can pick it up again. */
export function MatchReturn() {
  const [point, setPoint] = useState<number | null>(null);
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem("padel:resume") ?? "null");
      // eslint-disable-next-line react-hooks/set-state-in-effect -- sessionStorage only exists after hydration
      if (saved && saved.at > 0 && !saved.finished) setPoint(saved.point);
    } catch {
      /* No match to return to. */
    }
  }, []);
  if (point === null) return null;
  return (
    <Link href="/padel" className="inline-flex min-h-11 items-center text-meta font-medium text-accent underline-offset-4 hover:underline">
      ← Back to the match, point {point}
    </Link>
  );
}
