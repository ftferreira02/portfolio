import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { site } from "@/content/site";

/*
 * The image shown when a page is shared (WhatsApp, LinkedIn, Slack...). Rendered by next/og, so inline styles and
 * flexbox only. It follows the identity sheet's link preview: Paper background, the two CV blues as a diagonal slab
 * on the right with the logo on the darker blue, the title in Fraunces and the rest in DM Sans.
 */

const ogSize = { width: 1200, height: 630 };

const font = (file: string) => readFile(join(process.cwd(), "assets/fonts", file));
const fonts = Promise.all([font("fraunces-700.ttf"), font("dm-sans-400.ttf"), font("dm-sans-500.ttf")]);

const C = { paper: "#f7f9fc", ink: "#22252e", muted: "#5c6376", blue: "#3d6db5", deep: "#2f5797", pale: "#dce6f5" };

function Logo({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32">
      <path d="M4 19 11 8.5l3.6 4.8L19 6l9 13z" fill="#fff" stroke="#fff" strokeWidth="2" strokeLinejoin="round" />
      <path d="M2.5 26q3.4-3.6 6.75 0t6.75 0 6.75 0 6.75 0" fill="none" stroke={C.pale} strokeWidth="3.4" strokeLinecap="round" />
    </svg>
  );
}

/** title: the big line (the name on the home card, the project name elsewhere); subtitle: one line under it. */
export function OgCard({ title, subtitle }: { title: string; subtitle: string }) {
  const isHome = title === site.name;
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        position: "relative",
        color: C.ink,
        fontFamily: "DM Sans",
        backgroundColor: C.paper,
        backgroundImage: `linear-gradient(105deg, ${C.paper} 0%, ${C.paper} 71%, ${C.blue} 71%, ${C.blue} 81%, ${C.deep} 81%, ${C.deep} 100%)`,
      }}
    >
      <div style={{ position: "absolute", right: 56, top: 247, display: "flex" }}>
        <Logo size={136} />
      </div>
      <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", padding: "0 0 0 88px", width: 760 }}>
        {isHome ? null : (
          <div style={{ fontSize: 26, fontWeight: 500, color: C.muted, marginBottom: 18 }}>
            {`${site.name} · ${site.role}`}
          </div>
        )}
        <div style={{ fontFamily: "Fraunces", fontWeight: 700, fontSize: title.length > 14 ? 76 : 96, lineHeight: 1.02, letterSpacing: "-0.02em" }}>
          {title}
        </div>
        <div style={{ fontSize: 34, fontWeight: 500, lineHeight: 1.3, marginTop: 20, color: C.deep, maxWidth: 640 }}>{subtitle}</div>
        <div style={{ fontSize: 26, color: C.muted, marginTop: 44 }}>{new URL(site.url).host}</div>
      </div>
    </div>
  );
}

export async function ogImage(props: { title: string; subtitle: string }) {
  const [fraunces, dm400, dm500] = await fonts;
  return new ImageResponse(<OgCard {...props} />, {
    ...ogSize,
    fonts: [
      { name: "Fraunces", data: fraunces, weight: 700, style: "normal" },
      { name: "DM Sans", data: dm400, weight: 400, style: "normal" },
      { name: "DM Sans", data: dm500, weight: 500, style: "normal" },
    ],
  });
}
