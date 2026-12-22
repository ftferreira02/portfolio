import type { Kind } from "@/lib/memoria-demo";

const scenes: Record<Kind, { from: string; to: string; art: React.ReactNode }> = {
  padel: {
    from: "#2f5797",
    to: "#3d6db5",
    art: (
      <>
        <rect x="14" y="20" width="72" height="60" fill="none" stroke="#fff" strokeWidth="3" />
        <line x1="14" y1="50" x2="86" y2="50" stroke="#fff" strokeWidth="3" />
        <line x1="50" y1="30" x2="50" y2="70" stroke="#fff" strokeWidth="2" />
        <circle cx="68" cy="34" r="6" fill="#f9e04b" />
      </>
    ),
  },
  beach: {
    from: "#7cc7f2",
    to: "#f6d58e",
    art: (
      <>
        <rect y="58" width="100" height="42" fill="#f3d08a" />
        <path d="M0 58c12-6 24 6 36 0s24 6 36 0 20 4 28 0v8H0z" fill="#2f8fd6" />
        <circle cx="74" cy="26" r="11" fill="#ffd34d" />
      </>
    ),
  },
  food: {
    from: "#ffb38a",
    to: "#ffd9a8",
    art: (
      <>
        <circle cx="50" cy="54" r="28" fill="#fff" />
        <circle cx="50" cy="54" r="19" fill="#e9573f" />
        <circle cx="44" cy="49" r="4" fill="#ffe08a" />
        <circle cx="56" cy="58" r="4" fill="#7ac36a" />
      </>
    ),
  },
  city: {
    from: "#c9d3ea",
    to: "#eef1f7",
    art: (
      <>
        <rect x="12" y="44" width="18" height="44" fill="#5c6376" />
        <rect x="34" y="28" width="22" height="60" fill="#22252e" />
        <rect x="60" y="50" width="26" height="38" fill="#7d86a0" />
        <rect x="40" y="36" width="4" height="4" fill="#f9c65d" />
        <rect x="47" y="46" width="4" height="4" fill="#f9c65d" />
      </>
    ),
  },
  hike: {
    from: "#a6dcae",
    to: "#e3f3d8",
    art: (
      <>
        <path d="M0 86 34 34l18 26 14-18 34 44z" fill="#3f8a55" />
        <path d="M34 34l8 12h-16z" fill="#fff" />
      </>
    ),
  },
};

/** The small drawings that stand in for photos in the MEMORIA demo. */
export function Scene({ kind, id }: { kind: Kind; id: number }) {
  const s = scenes[kind];
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 size-full">
      <defs>
        <linearGradient id={`demo-g${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={s.from} />
          <stop offset="1" stopColor={s.to} />
        </linearGradient>
      </defs>
      <rect width="100" height="100" fill={`url(#demo-g${id})`} />
      {s.art}
    </svg>
  );
}

function Player({ x, y, size, shirt, hair, skin, flip = false }: { x: number; y: number; size: number; shirt: string; hair: string; skin: string; flip?: boolean }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${flip ? -size : size} ${size})`}>
      <path d="M-4 15-5 25M4 15 6 25" stroke={skin} strokeWidth="3.4" strokeLinecap="round" />
      <path d="M-7 1Q0-3 7 1L6 13H-6Z" fill={shirt} />
      <path d="M-6 11H6L7 18H1L0 15-1 18H-7Z" fill="#22252e" />
      <path d="M6 3 13-3" stroke={skin} strokeWidth="3" strokeLinecap="round" />
      <path d="M13-3 15-7" stroke="#22252e" strokeWidth="1.6" strokeLinecap="round" />
      <ellipse cx="17.5" cy="-12" rx="4.6" ry="5.6" transform="rotate(24 17.5 -12)" fill="#22252e" />
      <path d="M-6 3-10 9" stroke={skin} strokeWidth="3" strokeLinecap="round" />
      <circle cy="-6" r="5" fill={skin} />
      <path d="M-5.2-6A5.2 5.2 0 0 1 5.2-7Q1-7.4-1-9-2-6.4-5.2-6Z" fill={hair} />
    </g>
  );
}

/** The padel photos the search ends on, drawn in full because they're shown large: a rally by day, and one at dusk. */
export function FoundScene({ dusk }: { dusk: boolean }) {
  const id = dusk ? "found-dusk" : "found-day";
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 size-full">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={dusk ? "#46508f" : "#7cc7f2"} />
          <stop offset="1" stopColor={dusk ? "#ffb38a" : "#dff1fb"} />
        </linearGradient>
      </defs>
      <rect width="100" height="100" fill={`url(#${id})`} />
      <circle cx={dusk ? 24 : 80} cy={dusk ? 37 : 15} r="7" fill={dusk ? "#ffe0a3" : "#ffd34d"} />
      <path d="M0 47Q12 35 26 43 40 33 54 42 70 32 82 41 92 36 100 42V60H0Z" fill={dusk ? "#3a4a6b" : "#5fa777"} />
      <path d="M12 28H88V54H12Z" fill="#fff" opacity="0.22" />
      <path d="M12 28H88M12 28V54M31 28V54M50 28V54M69 28V54M88 28V54" stroke="#22252e" strokeWidth="1" fill="none" />
      <path d="M12 54H88L112 100H-12Z" fill={dusk ? "#2f5797" : "#3d6db5"} />
      <path d="M17 58H83M3 82H97M50 58V82M14 54-9 100M86 54 109 100" stroke="#fff" strokeWidth="1.1" fill="none" opacity="0.9" />
      {dusk ? (
        <>
          <Player x={36} y={63} size={1.05} shirt="#f9c65d" hair="#22252e" skin="#d99a6c" />
          <Player x={72} y={60} size={0.95} shirt="#ffffff" hair="#7a4a2b" skin="#f0c3a0" flip />
          <circle cx="54" cy="24" r="2.3" fill="#e5f04b" />
        </>
      ) : (
        <>
          <Player x={28} y={59} size={0.95} shirt="#e9573f" hair="#22252e" skin="#c98a5e" />
          <Player x={66} y={65} size={1.1} shirt="#f9c65d" hair="#3b2a20" skin="#eebb95" />
          <circle cx="54" cy="38" r="2.3" fill="#e5f04b" />
        </>
      )}
    </svg>
  );
}
