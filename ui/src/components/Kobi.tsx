/** What Kobi, the interviewer, is doing; one face for each moment of a round (docs/adr/0008). */
export type KobiMood = "idle" | "talk" | "listen" | "think" | "happy" | "sad";

const INK = "var(--primary)";

/** Kobi, drawn in the two riso inks. Decorative: the words beside it say what is happening. */
export function Kobi({ mood, size = 120 }: { mood: KobiMood; size?: number }) {
  const closedEyes = mood === "idle" || mood === "talk" || mood === "think" || mood === "happy";
  return (
    <svg
      className="kobi"
      data-mood={mood}
      width={size}
      height={(size * 140) / 120}
      viewBox="0 0 120 140"
      aria-hidden="true"
    >
      <g className="kobi-body">
        <line x1="60" y1="22" x2="60" y2="9" stroke={INK} strokeWidth="3.5" strokeLinecap="round" />
        <circle cx="60" cy="7" r="4.5" fill="var(--coral)" stroke={INK} strokeWidth="3" />
        <circle cx="64" cy="64" r="38" fill="var(--tint)" />
        <circle cx="60" cy="60" r="38" fill="none" stroke={INK} strokeWidth="3.5" />
        <path
          d="M22 60 Q20 21 60 21 Q100 21 98 60 L93 60 Q91 42 76 37 Q67 46 53 41 Q35 46 29 60 Z"
          fill={INK}
        />
        <ellipse cx="40" cy="74" rx="6" ry="3.5" fill="var(--coral)" opacity="0.8" />
        <ellipse cx="82" cy="74" rx="6" ry="3.5" fill="var(--coral)" opacity="0.8" />
        {closedEyes && (
          <path
            d="M42 64 Q48 57 54 64 M66 64 Q72 57 78 64"
            fill="none"
            stroke={INK}
            strokeWidth="3.5"
            strokeLinecap="round"
          />
        )}
        {mood === "listen" && (
          <g className="kobi-eyes">
            <ellipse cx="48" cy="62" rx="3.5" ry="4" fill={INK} />
            <ellipse cx="72" cy="62" rx="3.5" ry="4" fill={INK} />
          </g>
        )}
        {mood === "sad" && (
          <>
            <path
              d="M42 61 Q48 67 54 61 M66 61 Q72 67 78 61"
              fill="none"
              stroke={INK}
              strokeWidth="3.5"
              strokeLinecap="round"
            />
            <path d="M86 44 q4 7 0 10 q-4 -3 0 -10 Z" fill={INK} />
          </>
        )}
        {mood === "talk" && (
          <ellipse className="kobi-mouth" cx="60" cy="78" rx="5" ry="3" fill={INK} />
        )}
        {(mood === "idle" || mood === "listen") && (
          <path
            d="M55 77 Q60 81 65 77"
            fill="none"
            stroke={INK}
            strokeWidth="3"
            strokeLinecap="round"
          />
        )}
        {mood === "happy" && <path d="M52 75 Q60 86 68 75 Z" fill={INK} />}
        {mood === "sad" && (
          <path
            d="M55 80 Q60 75 65 80"
            fill="none"
            stroke={INK}
            strokeWidth="3"
            strokeLinecap="round"
          />
        )}
        {mood === "think" && (
          <>
            <path d="M55 78 H65" stroke={INK} strokeWidth="3" strokeLinecap="round" />
            <path
              className="kobi-swirl"
              d="M100 26 m-1 0 a1 1 0 1 1 2 0 a3 3 0 1 1 -5 0 a5 5 0 1 1 9 0 a7 7 0 1 1 -12 0"
              fill="none"
              stroke={INK}
              strokeWidth="2.5"
              strokeLinecap="round"
            />
          </>
        )}
        {mood === "listen" && (
          <path
            className="kobi-waves"
            d="M104 52 q7 8 0 16 M110 47 q11 13 0 26"
            fill="none"
            stroke="var(--coral)"
            strokeWidth="3"
            strokeLinecap="round"
          />
        )}
        <rect x="45" y="104" width="40" height="30" rx="10" fill="var(--tint)" />
        <rect
          x="41"
          y="100"
          width="40"
          height="30"
          rx="10"
          fill="none"
          stroke={INK}
          strokeWidth="3.5"
        />
        <text
          x="61"
          y="121"
          textAnchor="middle"
          fontFamily="var(--headline)"
          fontSize="13"
          fill={INK}
        >
          K?
        </text>
      </g>
    </svg>
  );
}

/** The "K?" verdict stamp: Kobayashi's logo. */
export function Logo({ size = 44 }: { size?: number }) {
  return (
    <svg width={size} height={(size * 120) / 140} viewBox="0 0 140 120" aria-hidden="true">
      <g transform="rotate(-8 70 60)">
        <rect
          x="14"
          y="20"
          width="112"
          height="80"
          rx="10"
          fill="none"
          stroke="var(--coral)"
          strokeWidth="7"
        />
        <rect
          x="24"
          y="30"
          width="92"
          height="60"
          rx="5"
          fill="none"
          stroke="var(--coral)"
          strokeWidth="3"
        />
        <text
          x="70"
          y="77"
          textAnchor="middle"
          fontFamily="var(--headline)"
          fontSize="40"
          fill="var(--primary)"
        >
          K?
        </text>
      </g>
    </svg>
  );
}
