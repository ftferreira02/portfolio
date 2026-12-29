import { education, jobs } from "./experience";
import { getProject } from "./projects";
import { site } from "./site";

export type MatchCopy = {
  title: string;
  body: string;
  links?: { href: string; label: string }[];
  /** A picture of the real thing for the stadium screen. `crop` is x, y, width and height as shares of the picture, about 16:9. */
  screen?: { src: string; crop: [number, number, number, number] };
};

const memoria = getProject("memoria");
const edufiable = getProject("edufiable");
const quests = getProject("quests");
const projectLink = (slug: string, title: string) => [{ href: `/projects/${slug}`, label: `Explore ${title}` }];

// These keys join the biography to the choreography. Changing copy never changes a rally.
export const matchStory = {
  hello: { title: site.headline, body: `${site.role} in ${site.location}. This is my portfolio as a padel game: play as my partner, choose the shots and see the highlights.` },
  approach: { title: site.tagline, body: "I work across the stack when a product needs it, from the database to machine learning features." },
  tools: { title: "My day to day", body: `${site.dayToDay.join(", ")}.` },
  madeira: { title: "It started in Madeira", body: `${education[1].degree}, ${education[1].school}, ${education[1].period}.` },
  internship: { title: "First internship", body: `${jobs[2].period} at ${jobs[2].org}: ${jobs[2].note}.` },
  firstJob: { title: "First job", body: `${jobs[1].role} at ${jobs[1].org}, ${jobs[1].period}. ${jobs[1].note}.` },
  aveiro: { title: "Over to the mainland", body: `${education[0].degree}, ${education[0].school}, ${education[0].period}.` },
  research: { title: "Research in Aveiro", body: `${jobs[0].role} at ${jobs[0].org}, ${jobs[0].period}.`, links: projectLink(edufiable.slug, edufiable.title) },
  memoria: { title: memoria.title, body: "My master's thesis, graded 19/20: a personal photo app that finds a moment from a description.", links: projectLink(memoria.slug, memoria.title), screen: { src: "/images/memoria/memoria-search-history.webp", crop: [0.25, 0.185, 0.6875, 0.5125] } },
  results: { title: "And it works", body: `${memoria.stats[2].value} people searched their own photo libraries: ${memoria.stats[0].value} study tasks completed within 3 minutes, and a mean usability (SUS) score of ${memoria.stats[1].value} out of 100.`, links: [{ href: "/projects/memoria#results", label: "Read the study results" }] },
  edufiable: { title: edufiable.title, body: "University diplomas as verifiable credentials. I built the checks that catch bad records before a diploma is issued, and connected the flow students use to claim it.", links: projectLink(edufiable.slug, edufiable.title) },
  quests: { title: quests.title, body: "A rewards platform for the students' association. I built the calendar, QR check-in, first leaderboard and points history.", links: projectLink(quests.slug, quests.title), screen: { src: "/images/quests/calendar.webp", crop: [0, 0.05, 1, 0.66] } },
  kitswipe: { title: "KitSwipe", body: "A side project in progress: a swipe feed for football shirts that learns your taste." },
  now: { title: "Right now", body: `${site.intro} ${site.availability}.` },
  offCourt: { title: "A different kind of portfolio", body: "A little padel, a few projects, and the route from Madeira to Aveiro." },
  matchPoint: { title: "One last shot", body: "You've seen my work and how I got here. You call the last one, partner." },
  // Shown on the closing card, once there is nothing left to choose.
  contact: { title: "Let's talk", body: "Have a role or a project in mind? I'd like to hear about it.", links: [{ href: `mailto:${site.email}`, label: "Email me" }, { href: site.github, label: "GitHub" }, { href: site.linkedin, label: "LinkedIn" }, { href: site.cv, label: "Download CV" }] },
} satisfies Record<string, MatchCopy>;

// The bonus point tells its own rally, one caption per shot of `tieBreak`.
export const bonusStory: MatchCopy[] = [
  {
    title: "Secret bonus point unlocked",
    body: "Four wins together earned us an encore. In a hurry? Here's how to reach me.",
    links: [{ href: `mailto:${site.email}`, label: "Email me" }, { href: site.cv, label: "Download CV" }],
  },
  { title: "One last rally", body: "No more CV in this one. Just padel." },
  { title: "You're at the net", body: "Keep them deep, partner." },
  { title: "Over our heads", body: "I'll run back and take it off the glass." },
  { title: "Buying time", body: "A high ball, so we can get back into position." },
  { title: "Here comes the smash", body: "In padel, a ball can bounce out of the court and the rally still goes on." },
  { title: "Through the door", body: "So I run outside and play it from there." },
  { title: "Still alive", body: "They only just reach it. Get ready for a short one." },
  { title: "Finish it, partner", body: "The last shot of the match is yours." },
];

export const crowdSigns = [memoria.title, edufiable.title, quests.title, matchStory.kitswipe.title];
