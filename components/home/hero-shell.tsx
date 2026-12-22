import { ArrowDown } from "@/components/action-icons";
import { HeroCourt } from "@/components/home/hero-court";

/** The top of the home page: the introduction, then the two versions of the portfolio side by side. */
export function HeroShell({ children, projects }: { children: React.ReactNode; projects: string[] }) {
  return (
    <section className="mx-auto max-w-6xl px-4 pt-12 pb-10 sm:px-6 sm:pt-14 sm:pb-12">
      <div className="hero-large">{children}</div>
      <div className="mt-10 grid gap-4 md:grid-cols-2">
        <a href="#work" className="group flex flex-col justify-between gap-6 md:min-h-[13rem] rounded-card border border-line bg-card p-6 transition-colors hover:border-accent">
          <span>
            <span className="block font-display text-xl leading-snug font-medium">The full version</span>
            <span className="mt-1 block">What I built, how it works and what came of it.</span>
          </span>
          <span className="flex items-end justify-between gap-4">
            <span className="text-muted">{projects.join(", ")}</span>
            <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-fill text-on-accent transition-transform group-hover:translate-y-0.5" aria-hidden="true">
              <ArrowDown />
            </span>
          </span>
        </a>
        <HeroCourt />
      </div>
    </section>
  );
}
