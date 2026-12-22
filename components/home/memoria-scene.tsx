import type { Photo } from "@/lib/memoria-demo";

/**
 * The drawings that stand in for photos in the MEMORIA demo. Each follows its photo's own details: the place picks the
 * setting (Madeira's cliffs, Porto's bridge, Aveiro's striped houses), the company picks how many people are in it,
 * and the light changes from one to the next.
 */

type Light = { sky: [string, string]; sun: string; far: string; near: string };

const lights: Light[] = [
  { sky: ["#5fb4ee", "#d9f0fb"], sun: "#fff1b8", far: "#8fbfcf", near: "#4f9a72" },
  { sky: ["#4a4a93", "#ff9f7a"], sun: "#ffe2a6", far: "#6d5a92", near: "#3d3f6e" },
  { sky: ["#f7a65a", "#ffe6b3"], sun: "#fffbe6", far: "#d98f6a", near: "#7f7a4a" },
];

const ink = "#1c2233";
const skins = ["#c98a5e", "#f0c3a0", "#8d5a3b", "#e3a981"];
const shirts = ["#ffd23f", "#f2643d", "#ffffff", "#7ad0c0"];

/** A padel player; `back` is seen from behind, as from the end of the court. */
function Player({ x, y, size, look, back = false, flip = false }: { x: number; y: number; size: number; look: number; back?: boolean; flip?: boolean }) {
  const skin = skins[look % 4];
  return (
    <g transform={`translate(${x} ${y}) scale(${flip ? -size : size} ${size})`} strokeLinecap="round" strokeLinejoin="round" fill="none">
      <ellipse cx="1" cy="30" rx="11" ry="2.2" fill={ink} opacity="0.25" />
      <path d="M-3 16-6 23-5 28M4 16 7 22 10 27" stroke={skin} strokeWidth="3.6" />
      <path d="M-5 28.6H-8.5M10 27.8H13" stroke="#fff" strokeWidth="2.6" />
      <path d="M-6 2-11 7-8 12" stroke={skin} strokeWidth="3" />
      <path d="M-6.5 0Q0-3 6.5 0L6 12H-6Z" fill={shirts[look % 4]} />
      <path d="M-6.2 11H6.2L8 19 1.5 19.5 0 15-1.5 19.5-7.5 19Z" fill={ink} />
      <path d="M6 2 11 0 14-5" stroke={skin} strokeWidth="3" />
      <path d="M14-5 15.5-9" stroke="#fff" strokeWidth="1.7" />
      <path d="M15.5-9C11-13 12.5-21 18-21S25-14 19.5-9.5Q17.5-8 15.5-9Z" fill="#f2643d" stroke={ink} strokeWidth="1.3" />
      <g fill={ink} opacity="0.55">
        <circle cx="16.6" cy="-16.5" r="0.8" />
        <circle cx="19.6" cy="-16.8" r="0.8" />
        <circle cx="17.2" cy="-13.5" r="0.8" />
        <circle cx="20" cy="-13.8" r="0.8" />
      </g>
      <path d="M0-2V-4" stroke={skin} strokeWidth="3.6" />
      <circle cy="-8" r="5" fill={skin} />
      {back ? (
        <path d="M-5.3-7A5.3 5.3 0 0 1 5.3-7Q4.5-3.5 0-3.5T-5.3-7Z" fill={look % 2 ? "#6b3f25" : "#22252e"} />
      ) : (
        <path d="M-5.3-8A5.3 5.3 0 0 1 5.3-8.5Q2-9 0-11-2-8.5-5.3-8Z" fill={look % 2 ? "#6b3f25" : "#22252e"} />
      )}
    </g>
  );
}

function Padel({ photo, light }: { photo: Photo; light: Light }) {
  const n = photo.month % 3;
  const look = photo.id + photo.month;
  return (
    <>
      <path d="M0 42Q10 34 20 38T44 35 66 38 84 33 100 38V56H0Z" fill={light.far} />
      <path d="M0 46Q8 38 16 44 24 36 34 44 46 38 54 45 66 37 76 44 88 37 100 45V60H0Z" fill={light.near} />
      {/* Glass at the far end, mesh above it, and the side walls coming towards us. */}
      <path d="M22 36H78V54H22ZM22 36 0 24V66L22 54ZM78 36 100 24V66L78 54Z" fill="#e9f6ff" opacity="0.26" />
      <path d="M22 30H78M22 36H78M22 30V54M36 30V54M50 30V54M64 30V54M78 30V54M22 30-2 14M78 30 102 14M22 36-2 23M78 36 102 23" stroke={ink} strokeWidth="0.9" fill="none" />
      <path d="M29 36 25 54H32L36 36ZM71 36 67 54H69L73 36Z" fill="#fff" opacity="0.3" />
      <path d="M22 54H78L122 104H-22Z" fill="#2f6bc9" />
      <path d="M22 54H78L83 60H17Z" fill="#245aae" />
      <path d="M19 58H81M50 58V92M-10 92H110M22 54-22 104M78 54 122 104" stroke="#fff" strokeWidth="1" fill="none" opacity="0.9" />
      <Player x={36 + n * 5} y={49} size={0.42} look={look + 2} />
      <Player x={67 - n} y={50} size={0.42} look={look + 3} flip />
      <path d="M12 66H88V73H12Z" fill={ink} opacity="0.5" />
      <path d="M12 65.5H88" stroke="#fff" strokeWidth="1.8" />
      <path d="M12 65V74M88 65V74" stroke={ink} strokeWidth="1.6" />
      <Player x={photo.who === "alone" ? 46 : 24 - n * 2} y={68} size={0.98} look={look} back />
      {photo.who === "friends" ? <Player x={72 + (n % 2) * 6} y={64 + n * 2} size={0.92} look={look + 1} back flip={n === 1} /> : null}
      <path d={`M${58 - n * 4} 60Q${54 - n * 2} 36 ${50 + n * 3} 27`} stroke="#eaff4d" strokeWidth="1" strokeDasharray="0.5 2.5" strokeLinecap="round" fill="none" />
      <circle cx={50 + n * 3} cy="26" r="2.4" fill="#eaff4d" />
    </>
  );
}

function Beach({ photo }: { photo: Photo }) {
  const madeira = photo.place === "Madeira";
  return (
    <>
      <path d="M0 46H100V80H0Z" fill="#2389c4" />
      <path d="M0 46H100V53H0Z" fill="#1b6fae" />
      <path d="M60 50H88M66 55H82M12 56H30M40 62H62" stroke="#fff" strokeWidth="0.9" opacity="0.55" strokeLinecap="round" />
      {madeira ? (
        <>
          <path d="M100 14Q84 16 78 28 70 32 68 46H100Z" fill="#5d8a5b" />
          <path d="M100 26Q90 28 86 40L84 47H68Q70 34 78 29 88 24 100 26Z" fill="#6b5148" />
          <path d="M58 46Q62 40 66 46Z" fill="#6b5148" />
        </>
      ) : (
        <path d="M22 45 27 34 32 45ZM27 34V28" fill="#fff" stroke={ink} strokeWidth="0.7" />
      )}
      <path d="M0 68Q18 62 38 69T76 71 100 66V100H0Z" fill="#8fd9dc" />
      <path d="M0 72Q18 66 38 73T76 75 100 70V100H0Z" fill="#fff" />
      <path d="M0 75Q18 69 38 76T76 78 100 73V100H0Z" fill={madeira ? "#8a7a72" : "#f3cf8e"} />
      <path d="M30 60 35 92" stroke={ink} strokeWidth="1.4" strokeLinecap="round" />
      <path d="M9 67A22 17 0 0 1 51 58.5Z" fill="#f2643d" />
      <path d="M17.5 65.3Q18 52 28 47.5 26 55 28 63.2ZM38 61.2Q38 52 31 47.5 41 48 46 59.5Z" fill="#fff" />
      <path d="M46 88 66 84 73 90 52 95Z" fill={shirts[(photo.id + 1) % 4]} />
      <path d="M50 87.2 57 93.8M58 85.6 65 91.9" stroke="#2f6bc9" strokeWidth="1.5" />
      <path d="M52 22Q55 19 57 22 59 19 62 22M66 29Q68 27 69.5 29 71 27 73 29" stroke={ink} strokeWidth="1" fill="none" strokeLinecap="round" />
    </>
  );
}

function Food({ photo }: { photo: Photo }) {
  const n = photo.id % 3;
  const cloth = ["#c9573a", "#e8b04b", "#2c7a74"][n];
  return (
    <>
      <rect width="100" height="100" fill={cloth} />
      <path d="M0 14H100M0 44H100M0 74H100M16 0V100M46 0V100M76 0V100" stroke="#fff" strokeWidth="6" opacity="0.16" />
      <ellipse cx="50" cy="57" rx="35" ry="34" fill={ink} opacity="0.22" />
      <circle cx="50" cy="53" r="34" fill="#fffaf0" />
      <circle cx="50" cy="53" r="27" fill="none" stroke="#2f6bc9" strokeWidth="1.3" strokeDasharray="1.5 3" />
      {n === 0 ? (
        <>
          <path d="M26 56Q38 38 60 47L73 39Q71 51 75 61L61 57Q42 70 26 56Z" fill="#8fa3b5" />
          <path d="M31 55Q42 45 58 50 44 47 31 55Z" fill="#d6e0e8" />
          <path d="M42 48 38 61M49 47 45 62M56 48 53 60" stroke="#51647a" strokeWidth="1.4" />
          <circle cx="32" cy="54" r="1.4" fill={ink} />
          <path d="M52 71A8 8 0 0 1 67 66Z" fill="#ffd23f" stroke="#fff3b8" strokeWidth="1.5" />
          <path d="M34 70Q38 64 42 70 38 74 34 70ZM40 35Q46 30 49 37 43 40 40 35Z" fill="#4f9a52" />
        </>
      ) : n === 1 ? (
        <>
          <circle cx="50" cy="53" r="25" fill="#d98a3d" />
          <circle cx="50" cy="53" r="21.5" fill="#ffcf5c" />
          <g fill="#d8412f">
            <circle cx="42" cy="43" r="4.2" />
            <circle cx="60" cy="45" r="4.2" />
            <circle cx="40" cy="60" r="4.2" />
            <circle cx="56" cy="64" r="4.2" />
          </g>
          <path d="M49 50Q54 46 56 53 51 56 49 50ZM46 69Q50 65 51 71ZM62 55Q67 54 66 60Z" fill="#3f8a45" />
          <path d="M50 53 74 46M50 53 34 35M50 53 45 77" stroke="#c9762e" strokeWidth="1.3" />
        </>
      ) : (
        <>
          <circle cx="50" cy="53" r="24" fill="#a6402a" />
          <circle cx="50" cy="53" r="21" fill="#ef8d3c" />
          <path d="M36 50Q42 38 52 46 46 56 36 50ZM52 62Q62 50 66 62 60 70 52 62Z" fill="#fff0da" />
          <path d="M40 62A6 6 0 1 1 48 66M58 45A5 5 0 1 1 64 50" stroke="#e7573d" strokeWidth="3.6" fill="none" strokeLinecap="round" />
          <path d="M50 55Q54 50 57 55 53 59 50 55ZM45 38Q49 35 50 39Z" fill="#3f8a45" />
        </>
      )}
      <path d="M8 26V48M4 26V34Q4 38 8 38T12 34V26M8 48V84" stroke="#eef1f7" strokeWidth="2" fill="none" strokeLinecap="round" />
      <path d="M92 84V26Q97 34 96 52H92" fill="#eef1f7" stroke="#eef1f7" strokeWidth="2" strokeLinejoin="round" />
      <circle cx="87" cy="11" r="11" fill="#eef6fb" opacity="0.9" />
      <circle cx="87" cy="11" r="8" fill={n === 2 ? "#8c1f3a" : "#ffd98a"} />
    </>
  );
}

function City({ photo, light }: { photo: Photo; light: Light }) {
  if (photo.place === "Porto")
    return (
      <>
        <path d="M0 40Q30 30 60 36T100 30V70H0Z" fill={light.far} />
        {/* Ribeira's stacked houses */}
        {[
          ["#f2b84b", 0, 46, 11],
          ["#e9e4da", 11, 41, 10],
          ["#d9583b", 21, 48, 11],
          ["#7fb0c9", 32, 44, 9],
        ].map(([fill, x, y, w]) => (
          <g key={x}>
            <path d={`M${x} ${y}h${w}V74H${x}Z`} fill={fill as string} />
            <path d={`M${Number(x) - 0.8} ${y}L${Number(x) + Number(w) / 2} ${Number(y) - 6}L${Number(x) + Number(w) + 0.8} ${y}Z`} fill="#a8452f" />
            <path d={`M${Number(x) + 2.5} ${Number(y) + 5}v4m${Number(w) - 5} -4v4m0 5v4m-${Number(w) - 5} -4v4`} stroke={ink} strokeWidth="1.8" />
          </g>
        ))}
        <path d="M80 50H100V74H80Z" fill={light.near} />
        {/* The two-deck iron bridge */}
        <path d="M28 32H104" stroke={ink} strokeWidth="2.2" />
        <path d="M40 72Q66 16 94 72" stroke={ink} strokeWidth="2.4" fill="none" />
        <path d="M44 73Q66 26 90 73" stroke={ink} strokeWidth="1.2" fill="none" />
        <path d="M41 32V68M47 32V58M53 32V50M79 32V50M85 32V58M91 32V68M60 32V43M73 32V43" stroke={ink} strokeWidth="0.9" />
        <path d="M36 69H98" stroke={ink} strokeWidth="1.8" />
        <path d="M0 74H100V100H0Z" fill="#2b6f9c" />
        <path d="M6 80H24M36 84H60M70 79H92M14 90H36M56 93H84" stroke="#bfe3f2" strokeWidth="1.2" opacity="0.7" strokeLinecap="round" />
        <path d="M52 86H80Q77 93 70 93H58Q53 92 52 86Z" fill="#6b3f25" />
        <path d="M62 86V70L76 82H62" fill="#fff" stroke={ink} strokeWidth="0.8" />
      </>
    );
  return (
    <>
      {/* Aveiro: striped houses by the canal, and a moliceiro */}
      {[
        ["#d9422f", 2, 38, 22],
        ["#2f6bc9", 26, 32, 22],
        ["#3f9a62", 50, 38, 22],
        ["#f2b84b", 74, 34, 23],
      ].map(([color, x, y, w]) => {
        const [left, top, width] = [Number(x), Number(y), Number(w)];
        return (
          <g key={left}>
            <path d={`M${left} ${top}L${left + width / 2} ${top - 13}L${left + width} ${top}V70H${left}Z`} fill="#fffaf0" />
            <path d={[0.09, 0.27, 0.45, 0.63, 0.81].map((s) => `M${left + width * s + 1.4} ${top - 4 + Math.abs(s - 0.45) * 8}V70`).join("")} stroke={color as string} strokeWidth="2.5" />
            <path d={`M${left - 1} ${top + 0.5}L${left + width / 2} ${top - 13.5}L${left + width + 1} ${top + 0.5}`} stroke={color as string} strokeWidth="2.4" fill="none" />
            <path d={`M${left + width / 2 - 3.5} 56h7V70h-7ZM${left + width / 2 - 3.5} ${top + 4}h7v7h-7Z`} fill="#26406e" stroke="#fff" strokeWidth="1.2" />
          </g>
        );
      })}
      <path d="M0 70H100V75H0Z" fill="#cbbfa9" />
      <path d="M0 75H100V100H0Z" fill="#2f8f9c" />
      <path d="M4 81H22M70 80H94M8 96H30M66 96H90" stroke="#d2f0ee" strokeWidth="1.2" opacity="0.7" strokeLinecap="round" />
      <path d="M14 74Q18 88 30 88H72Q86 88 90 71 83 80 72 80H32Q20 81 14 74Z" fill="#ffd23f" />
      <path d="M22 85.5Q26 88 30 88H72Q79 88 83 84.5Q78 85 72 85H32Q26 85.5 22 85.5Z" fill={ink} />
      <path d="M14 74Q18 81 26 80.5L23 85Q16 81 14 74ZM90 71Q85 79 78 80L81 85Q88 79 90 71Z" fill="#d9422f" />
      {(photo.who === "friends" ? [38, 49, 60] : [49]).map((x, i) => (
        <g key={x}>
          <path d={`M${x} 80V76`} stroke={shirts[(photo.id + i + 1) % 4]} strokeWidth="5.5" strokeLinecap="round" />
          <circle cx={x} cy="70.5" r="2.5" fill={skins[(photo.id + i) % 4]} />
          <path d={`M${x - 2.7} 70.2A2.7 2.7 0 0 1 ${x + 2.7} 70.2Z`} fill={ink} />
        </g>
      ))}
    </>
  );
}

function Hike({ photo, light }: { photo: Photo; light: Light }) {
  const walkers = photo.who === "friends" ? [46, 55] : [50];
  return (
    <>
      <path d="M0 52 16 32 28 42 46 20 62 40 74 28 100 52V70H0Z" fill={light.far} />
      <path d="M46 20 53 29 48 27 44 31 40 27.5Z" fill="#fff" opacity="0.85" />
      <path d="M0 50Q14 47 24 50T50 47 78 50 100 46V56H0Z" fill="#fff" opacity="0.55" />
      <path d="M0 60 18 46 34 58 56 44 78 60 100 48V100H0Z" fill={light.near} />
      <path d="M0 74Q24 60 50 70T100 66V100H0Z" fill="#2f7a4f" />
      <path d="M36 100Q58 90 48 82T56 70L59 70Q56 77 62 82T56 100Z" fill="#f0d9a6" />
      <path d="M0 86Q14 78 30 88T44 100H0ZM100 78Q82 78 74 88T66 100H100Z" fill="#1f5c3c" />
      {[
        [10, 74, 1],
        [21, 79, 0.75],
        [88, 68, 1.05],
        [77, 74, 0.7],
      ].map(([x, y, s]) => (
        <g key={x} transform={`translate(${x} ${y}) scale(${s})`}>
          <path d="M0 8V13" stroke="#5b3a26" strokeWidth="2" />
          <path d="M0-14 7-2H4L9 8H-9L-4-2H-7Z" fill="#1a4d35" />
          <path d="M0-14V8H-9L-4-2H-7Z" fill="#2c6b48" />
        </g>
      ))}
      {walkers.map((x, i) => (
        <g key={x} transform={`translate(${x + 4} ${78 + i * 4})`} strokeLinecap="round">
          <path d="M-0.5 6-2 11M1 6 3 11" stroke={ink} strokeWidth="1.8" />
          <path d="M-2.2 0H2.6L2.2 7H-2Z" fill={shirts[(photo.id + i) % 4]} />
          <path d="M-4.6 0.5H-1.5V6H-4.6Z" fill="#d9422f" />
          <circle cx="0.3" cy="-2.8" r="2.2" fill={skins[(photo.id + i) % 4]} />
          <path d="M4 2 5.5 11" stroke="#fff" strokeWidth="0.8" />
        </g>
      ))}
    </>
  );
}

const drawings = { padel: Padel, beach: Beach, food: Food, city: City, hike: Hike };

export function Scene({ photo }: { photo: Photo }) {
  const Drawing = drawings[photo.kind];
  // Neighbouring months get different light, so the same place never looks copied.
  const light = lights[(photo.month + 1) % 3];
  const sun = [80, 58, 88][photo.month % 3];
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 size-full">
      <defs>
        <linearGradient id={`photo-sky-${photo.id}`} x1="0" y1="0" x2="0" y2="0.6">
          <stop offset="0" stopColor={light.sky[0]} />
          <stop offset="1" stopColor={light.sky[1]} />
        </linearGradient>
      </defs>
      <rect width="100" height="100" fill={`url(#photo-sky-${photo.id})`} />
      <circle cx={sun} cy="20" r="12" fill={light.sun} opacity="0.3" />
      <circle cx={sun} cy="20" r="7" fill={light.sun} />
      <Drawing photo={photo} light={light} />
    </svg>
  );
}
