import Link from "next/link";
import { ArrowDown, ArrowRight, ArrowDot } from "@/components/action-icons";
import { CopyEmail } from "@/components/copy-email";
import { CheckinDemo } from "@/components/home/checkin-demo";
import { HeroShell } from "@/components/home/hero-shell";
import { ImportDemo } from "@/components/home/import-demo";
import { MemoriaStory } from "@/components/home/memoria-story";
import { Route, type Stop } from "@/components/home/route";
import { TechList } from "@/components/home/tech";
import { alsoBuilt, education, jobs } from "@/content/experience";
import { getProject } from "@/content/projects";
import { site } from "@/content/site";

const personJsonLd = {
  "@context": "https://schema.org",
  "@type": "Person",
  name: site.name,
  jobTitle: site.role,
  url: site.url,
  email: `mailto:${site.email}`,
  address: { "@type": "PostalAddress", addressLocality: "Aveiro", addressCountry: "PT" },
  alumniOf: [
    { "@type": "CollegeOrUniversity", name: "University of Aveiro" },
    { "@type": "CollegeOrUniversity", name: "University of Madeira" },
  ],
  sameAs: [site.github, site.linkedin],
};

const memoria = getProject("memoria");
const edufiable = getProject("edufiable");
const quests = getProject("quests");

const [found, sus, people] = memoria.stats;

/** The index at the top of Projects: one line per project, linking to its section below. */
const index = [
  { project: memoria, outcome: "Photo search from a description, for my master's thesis." },
  { project: edufiable, outcome: "Record validation and batch imports for university diplomas." },
  { project: quests, outcome: "QR check-in, calendar and leaderboard for a students' association." },
];

/** Jobs and degrees together, newest first, each placed on the map. */
const stops: Stop[] = [
  ...jobs.map((j) => ({
    since: j.since,
    when: j.period,
    title: `${j.role}, ${j.org}`,
    logo: j.logo,
    org: j.org,
    note: `${j.partTime ? "Part-time, " : ""}${j.place}.${j.note ? ` ${j.note}.` : ""}`,
    place: j.region,
  })),
  ...education.map((e) => ({ since: e.since, when: e.period, title: `${e.degree}, ${e.school}`, logo: e.logo, org: e.school, place: e.region })),
]
  .sort((x, y) => y.since.localeCompare(x.since));

const h2 = "font-display text-title leading-[1.05] font-medium tracking-[-0.02em]";
const h3 = h2;
/** A group heading inside a section, between h2 and the project titles. */
const h3Group = "font-display text-xl font-medium tracking-[-0.01em]";

/** Each project's main link: the arrow marks it apart from the underlined secondary links beside it. */
function ProjectLink({ project }: { project: { slug: string; linkLabel: string } }) {
  return (
    <Link href={`/projects/${project.slug}`} className="group inline-flex items-center gap-2 hover:text-accent">
      <ArrowDot />
      <span className="underline decoration-transparent underline-offset-4 transition-colors group-hover:decoration-current">{project.linkLabel}</span>
    </Link>
  );
}

export default function Home() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(personJsonLd) }} />

      {/* Hero: who I am, over a field that reacts to the pointer */}
      <HeroShell projects={index.map(({ project }) => project.title)}>
        <h1 className="font-display leading-[1.02] font-medium tracking-[-0.02em]">
          <span className="mb-4 block text-xl leading-snug tracking-normal text-muted">{site.headline}</span>{" "}
          {site.opening}
        </h1>
        <p className="mt-6 max-w-[40ch] text-xl leading-snug text-pretty text-muted">
          {site.openingNote} {site.intro}
        </p>
        <div className="mt-8 flex flex-wrap items-center gap-3">
          <a href="#contact" className="btn-primary">
            Get in touch
          </a>
          <a href={site.cv} className="btn-secondary">
            Download CV <ArrowDown />
          </a>
          <p className="flex items-baseline gap-2.5 text-meta text-muted before:size-2 before:shrink-0 before:translate-y-[-1px] before:rounded-full before:bg-accent before:content-[''] max-sm:mt-2 max-sm:w-full sm:ml-3">
            {site.availability}
          </p>
        </div>
      </HeroShell>

      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        {/* Work */}
        <section id="work" aria-labelledby="work-title" className="pt-12">
          <h2 id="work-title" className={h2}>
            Projects
          </h2>

          <ul className="mt-6 border-t border-line" aria-label="Project index">
            {index.map(({ project, outcome }) => (
              <li key={project.slug} className="border-b border-line">
                <a
                  href={`#${project.slug}`}
                  className="group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-1 py-4 md:grid-cols-[11rem_minmax(0,1fr)_auto_auto]"
                >
                  <span className="font-display text-xl font-medium group-hover:text-accent">{project.title}</span>
                  <span className="col-start-1 text-muted md:col-start-auto">{outcome}</span>
                  <span className="col-start-1 hidden flex-wrap gap-1.5 sm:flex md:col-start-auto">
                    {project.stack.slice(0, 3).map((t) => (
                      <span key={t} className="rounded-full bg-chip px-2.5 py-0.5 text-sm text-accent">
                        {t}
                      </span>
                    ))}
                  </span>
                  <ArrowRight className="col-start-2 row-span-3 row-start-1 size-5 text-muted transition-transform group-hover:translate-x-1 group-hover:text-accent md:col-start-auto md:row-span-1 md:row-start-auto" />
                </a>
              </li>
            ))}
          </ul>

          <div id={memoria.slug} className="scroll-mt-16 pt-12 pb-10">
            <MemoriaStory
              title={
                <>
                  <h3 className={h3}>{memoria.title}</h3>
                  <p className="mt-2 text-xl leading-snug">A personal photo app that finds moments from a description.</p>
                </>
              }
            />
            <div className="mt-6 grid grid-cols-1 gap-x-12 gap-y-6 lg:grid-cols-2">
              <div>
                <p className="mb-group text-meta text-muted tabular-nums">
                  {memoria.context.replace(" · ", ", ")}, {memoria.period}
                </p>
                <p className="max-w-[58ch]">I rebuilt the frontend and extended the backend for uploads, photo organisation, and search with editable filters.</p>
                <TechList items={memoria.stack} className="mt-group block text-meta text-muted" />
              </div>
              <div>
                <p className="max-w-[58ch] font-display text-xl leading-snug tabular-nums">
                  <b className="font-medium">{found.value}</b> study tasks completed within 3 minutes
                  {" · "}<b className="font-medium">{sus.value}</b> mean SUS score
                  {" · "}<b className="font-medium">{people.value}</b> participants using their own libraries.
                </p>
                <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 font-medium">
                  <ProjectLink project={memoria} />
                  {memoria.links?.map((l) => (
                    <a key={l.href} href={l.href} rel="noopener noreferrer" className="underline underline-offset-4 hover:text-accent">
                      {l.label}
                    </a>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div id={edufiable.slug} className="grid scroll-mt-24 grid-cols-1 items-start gap-6 py-10 lg:grid-cols-2 lg:gap-12">
            <div>
              <h3 className={h3}>{edufiable.title}</h3>
              <p className="mt-2 mb-group text-meta text-muted tabular-nums">
                {edufiable.context.replace(" · ", ", ")}, {edufiable.period}
              </p>
              <p className="max-w-[58ch]">On a platform for verifiable university diplomas, I built the import steps that check academic records before anything is issued, and connected the flow students use to claim a diploma into their wallet.</p>
              <TechList items={edufiable.stack} className="mt-group block text-meta text-muted" />
              <div className="mt-group font-medium">
                <ProjectLink project={edufiable} />
              </div>
            </div>
            <ImportDemo />
          </div>

          <div id={quests.slug} className="grid scroll-mt-24 grid-cols-1 items-start gap-6 py-10 lg:grid-cols-2 lg:gap-12">
            <div>
              <h3 className={h3}>{quests.title}</h3>
              <p className="mt-2 mb-group text-meta text-muted tabular-nums">
                {quests.context.replace(" · ", ", ")}, {quests.period}
              </p>
              <p className="max-w-[58ch]">A platform that rewards students for taking part in their association&apos;s activities. On the team&apos;s web app I built the activity calendar and pages, the QR check-in organisers use at the door, the first leaderboard and the points history.</p>
              <TechList items={quests.stack} className="mt-group block text-meta text-muted" />
              <div className="mt-group flex flex-wrap items-center gap-x-6 gap-y-2 font-medium">
                <ProjectLink project={quests} />
                {quests.links?.map((l) => (
                  <a key={l.href} href={l.href} rel="noopener noreferrer" className="underline underline-offset-4 hover:text-accent">
                    {l.label}
                  </a>
                ))}
              </div>
            </div>
            <CheckinDemo />
          </div>

          <h3 className={`${h3Group} pt-8`}>Also worked on</h3>
          <div className="grid grid-cols-1 gap-8 pt-6 md:grid-cols-2 md:gap-10">
            {alsoBuilt.map((p) => (
              <div key={p.title}>
                <h4 className="flex flex-wrap items-baseline gap-x-3 font-semibold">
                  {p.title}
                  {p.status ? <span className="text-sm font-normal text-muted">{p.status}</span> : null}
                </h4>
                <p className="mt-1 mb-2 text-meta text-muted">{p.context}</p>
                <p>{p.text}</p>
                <TechList items={p.stack} className="mt-2 block text-meta text-muted" />
                {p.href ? (
                  <Link href={p.href} className="mt-2 inline-flex min-h-11 items-center font-medium underline underline-offset-4 hover:text-accent">
                    {p.linkLabel}
                  </Link>
                ) : null}
              </div>
            ))}
          </div>
        </section>

        {/* Experience and education */}
        <section id="experience" aria-labelledby="exp-title" className="pt-section">
          <h2 id="exp-title" className={h2}>
            How I got here
          </h2>
          <p className="mt-2 mb-9 max-w-[60ch] text-muted">
            A degree and my first jobs in Madeira, then over to the mainland for the master&apos;s in Aveiro.
          </p>
          <Route stops={stops} />
        </section>

      </div>

      {/* Contact: the one diagonal on the page */}
      <section id="contact" aria-labelledby="contact-title" className="contact-band mt-section">
        <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 sm:py-24">
          <h2 id="contact-title" className="font-display text-title leading-[1.05] font-medium tracking-[-0.02em]">
            Let&apos;s talk
          </h2>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <a href={`mailto:${site.email}`} className="font-display text-xl break-all underline underline-offset-4 hover:text-accent">
              {site.email}
            </a>
            <CopyEmail email={site.email} />
          </div>
          <div className="mt-8 flex flex-wrap gap-3">
            <a href={site.cv} className="btn-secondary">
              Download CV <ArrowDown />
            </a>
          </div>
        </div>
      </section>
    </>
  );
}
