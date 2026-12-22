export const site = {
  name: "Francisco Ferreira",
  role: "Frontend Developer",
  url: process.env.NEXT_PUBLIC_SITE_URL ?? "https://ftferreira.vercel.app",
  headline: "Hi, I'm Francisco",
  tagline: "Frontend developer building web interfaces, including for AI-powered products.",
  /** The home page's large first line; `tagline` is the same idea as one full sentence. */
  opening: "Frontend developer building web interfaces",
  openingNote: "Including for AI-powered products.",
  intro: "MSc in Software Engineering, University of Aveiro.",
  availability: "Available for full-time roles",
  description:
    "Frontend developer in Aveiro, Portugal. I build web interfaces with React, Next.js and TypeScript, and work across the stack when a product needs it, including ML features.",
  location: "Aveiro, Portugal",
  dayToDay: ["React", "Next.js", "TypeScript", "Django"],
  email: "tomasfreitas4054@gmail.com",
  github: "https://github.com/ftferreira02",
  linkedin: "https://www.linkedin.com/in/ftferreira02",
  cv: "/cv.pdf",
} as const;
