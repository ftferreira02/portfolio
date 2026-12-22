"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { FoundScene, Scene } from "@/components/home/memoria-scene";
import { dayCount, filterLabels, parse, photos, search, type FilterKey, type Filters } from "@/lib/memoria-demo";

/** The example search, in the pieces MEMORIA reads. Each piece adds its filters as the visitor scrolls. */
const pieces: { text: string; keys: FilterKey[] }[] = [
  { text: "padel", keys: ["what"] },
  { text: "with friends", keys: ["who"] },
  { text: "last summer", keys: ["season", "year"] },
];
const example = pieces.map((p) => p.text).join(" ");
const exampleFilters = parse(example);

/** Where on the scroll (0 to 1) the search has been typed, and where each piece is read. */
const TYPED = [0.04, 0.32];
const READ = [0.4, 0.54, 0.68];

type Point = { typed: number; read: number };
const finished: Point = { typed: example.length, read: pieces.length };

const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/**
 * MEMORIA in one screen: scrolling types a description, reads it piece by piece and narrows 24 photos to the right two.
 * The page is rendered in its finished state, which is what shows without JavaScript or with reduced motion.
 * Editing the search or removing a filter hands it over to the visitor for good.
 */
export function MemoriaStory({ title }: { title: React.ReactNode }) {
  const [point, setPoint] = useState<Point>(finished);
  /** The visitor's own search, once they've touched it. */
  const [own, setOwn] = useState<{ text: string; filters: Filters } | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const story = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const focusAfterRemove = useRef<FilterKey | "input" | null>(null);

  const readKeys = pieces.slice(0, point.read).flatMap((p) => p.keys);
  const filters: Filters = own ? own.filters : Object.fromEntries(readKeys.map((k) => [k, exampleFilters[k]]));
  const keys = Object.keys(filters) as FilterKey[];
  const hits = keys.length ? search(filters) : photos;
  const hitIds = new Set(hits.map((p) => p.id));
  const order = keys.length ? [...hits, ...photos.filter((p) => !hitIds.has(p.id))] : photos;
  const isFound = keys.length > 0 && hits.length > 0 && hits.length <= 2;

  /* ---- Scroll position to story position ---- */
  useEffect(() => {
    const track = story.current;
    const pinned = stage.current;
    if (!track || !pinned) return;
    let frame = 0;
    const read = () => {
      frame = 0;
      const room = track.offsetHeight - pinned.offsetHeight;
      // No room to scroll means the CSS chose the still version.
      if (room < 50) return setPoint(finished);
      const top = parseFloat(getComputedStyle(pinned).top) || 0;
      const at = Math.min(1, Math.max(0, (top - track.getBoundingClientRect().top) / room));
      const typed = Math.round(Math.min(1, Math.max(0, (at - TYPED[0]) / (TYPED[1] - TYPED[0]))) * example.length);
      const done = READ.filter((r) => at >= r).length;
      setPoint((p) => (p.typed === typed && p.read === done ? p : { typed, read: done }));
    };
    const queue = () => {
      frame ||= requestAnimationFrame(read);
    };
    queue();
    window.addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", queue);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", queue);
      window.removeEventListener("resize", queue);
    };
  }, []);

  /* ---- Moving tiles: compare layout boxes before and after each change (FLIP) ---- */
  const tiles = useRef(new Map<number, HTMLDivElement>());
  const last = useRef(new Map<number, { x: number; y: number; w: number; h: number }>());
  const layoutKey = `${isFound}:${order.map((p) => p.id).join(",")}`;
  useLayoutEffect(() => {
    const animate = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    tiles.current.forEach((el, id) => {
      // offset* are layout positions: scrolling and tiles still in flight don't affect them.
      const now = { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight };
      const was = last.current.get(id);
      if (was && animate && now.w && (was.x !== now.x || was.y !== now.y || was.w !== now.w || was.h !== now.h)) {
        const dx = was.x + was.w / 2 - (now.x + now.w / 2);
        const dy = was.y + was.h / 2 - (now.y + now.h / 2);
        el.animate([{ translate: `${dx}px ${dy}px`, scale: `${was.w / now.w} ${was.h / now.h}` }, { translate: "0 0", scale: "1 1" }], {
          duration: 600,
          easing: "cubic-bezier(.2,.7,.2,1)",
        });
      }
      last.current.set(id, now);
    });
  }, [layoutKey]);
  useEffect(() => {
    const remeasure = () =>
      tiles.current.forEach((el, id) => last.current.set(id, { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight }));
    window.addEventListener("resize", remeasure);
    return () => window.removeEventListener("resize", remeasure);
  }, []);

  // After a filter is removed, move focus to a neighbouring filter (or the search box) instead of losing it.
  useEffect(() => {
    const target = focusAfterRemove.current;
    if (!target) return;
    focusAfterRemove.current = null;
    const next = target === "input" ? input.current : stage.current?.querySelector<HTMLElement>(`[data-remove="${target}"]`);
    next?.focus({ preventScroll: true });
  }, [own]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const text = own?.text ?? example;
    const next = parse(text);
    setOwn({ text, filters: next });
    setAnnouncement(`${plural(Object.keys(next).length ? search(next).length : photos.length, "photo")} found.`);
  }

  function remove(key: FilterKey) {
    const i = keys.indexOf(key);
    const rest = keys.filter((k) => k !== key);
    focusAfterRemove.current = rest[i] ?? rest[i - 1] ?? "input";
    const next = { ...filters };
    delete next[key];
    setOwn({ text: own?.text ?? example, filters: next });
    setAnnouncement(`${filterLabels[key]} filter removed. ${plural(rest.length ? search(next).length : photos.length, "photo")}.`);
  }

  // The part of each piece typed so far, with the space that follows it.
  const typedPieces = pieces.map((p, i) => {
    const start = pieces.slice(0, i).reduce((n, q) => n + q.text.length + 1, 0);
    return { text: p.text.slice(0, Math.max(0, point.typed - start)), space: point.typed > start + p.text.length };
  });

  return (
    <div ref={story} className="memoria-story">
      <div ref={stage} className="memoria-stage">
        {title}
        <form role="search" aria-label="MEMORIA demo" onSubmit={submit} className="mt-3 flex items-center gap-3 border-b-2 border-line focus-within:border-accent">
          <label htmlFor="demo-q" className="sr-only">
            Describe a moment
          </label>
          <div className="memoria-query relative min-w-0 flex-1">
            {own ? null : (
              <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden py-1 whitespace-pre">
                {typedPieces.map((p, i) => (
                  <span key={pieces[i].text}>
                    <span className={`memoria-word ${i < point.read ? "is-read" : ""}`}>{p.text}</span>
                    {p.space ? " " : ""}
                  </span>
                ))}
                {point.typed < example.length ? <span className="memoria-caret" /> : null}
              </div>
            )}
            <input
              ref={input}
              id="demo-q"
              value={own?.text ?? example}
              onFocus={() => setOwn((o) => o ?? { text: example, filters: exampleFilters })}
              onChange={(e) => setOwn({ text: e.target.value, filters })}
              autoComplete="off"
              placeholder="Describe a moment…"
              className={`block w-full bg-transparent py-1 outline-none placeholder:text-muted ${own ? "" : "text-transparent"}`}
            />
          </div>
          <button type="submit" className={`shrink-0 rounded-full bg-soft px-4 py-2 font-medium hover:bg-line sm:block ${own ? "" : "hidden"}`}>
            Find
          </button>
        </form>

        {/* Room for the filters is reserved so the photos below don't jump as they arrive. */}
        <div className="mt-3 mb-3 flex min-h-[70px] flex-wrap content-start items-center gap-1.5 text-sm text-muted sm:min-h-[32px]">
          {keys.length ? (
            <>
              <span>I understood:</span>
              {keys.map((k) => (
                <span key={k} className="demo-chip">
                  {filterLabels[k]} <b>{String(filters[k])}</b>
                  <button type="button" data-remove={k} onClick={() => remove(k)} aria-label={`Remove ${filterLabels[k]} filter`}>
                    ×
                  </button>
                </span>
              ))}
            </>
          ) : (
            <span>Describe a moment and I&apos;ll show you what I understood.</span>
          )}
        </div>

        <div className={`memoria-photos relative ${isFound ? "is-found" : ""}`} aria-hidden="true">
          {order.map((p) => (
            <div
              key={p.id}
              ref={(el) => {
                if (el) tiles.current.set(p.id, el);
                else tiles.current.delete(p.id);
              }}
              className={`demo-tile ${keys.length ? (hitIds.has(p.id) ? "is-hit" : "is-out") : ""}`}
            >
              {isFound && hitIds.has(p.id) ? (
                <>
                  {p.kind === "padel" ? <FoundScene dusk={p.id !== hits[0].id} /> : <Scene kind={p.kind} id={p.id} />}
                  <span className="memoria-when">
                    {p.place}, {monthNames[p.month - 1]} {p.year}
                  </span>
                </>
              ) : (
                <Scene kind={p.kind} id={p.id} />
              )}
            </div>
          ))}
        </div>

        <div className="mt-3 flex min-h-[3em] flex-wrap items-baseline justify-between gap-x-6 text-[0.92rem] text-muted tabular-nums sm:min-h-[1.5em]">
          <p>
            {keys.length === 0 ? (
              <>
                <strong className="font-semibold text-text">All {photos.length} photos</strong>, no filters.
              </>
            ) : hits.length ? (
              <>
                <strong className="font-semibold text-text">{plural(hits.length, "photo")}</strong> across {plural(dayCount(hits), "day")}. Remove a
                filter, or type your own.
              </>
            ) : (
              "Nothing matches all of that. Try removing a filter: that's exactly why they're editable."
            )}
          </p>
          <p>A toy version of my master&apos;s thesis.</p>
        </div>
        {/* Announced only after the visitor does something, never while scrolling. */}
        <p className="sr-only" aria-live="polite">
          {announcement}
        </p>
      </div>
    </div>
  );
}
