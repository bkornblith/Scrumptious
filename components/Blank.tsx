import type { ReactNode } from 'react';

const DRAWINGS = { pot: <Pot />, bag: <Bag /> };

/** A page with nothing on it yet: a drawing, what is missing, and how to change that. */
export function Blank({ drawing, title, hint, children }: { drawing: keyof typeof DRAWINGS; title: string; hint: string; children?: ReactNode }) {
  return (
    <div className="blank-page">
      <div className={`blank-drawing ${drawing}`} aria-hidden="true">{DRAWINGS[drawing]}</div>
      <h2>{title}</h2>
      <p>{hint}</p>
      {children}
    </div>
  );
}

/** Asleep until there is something to cook. */
function Pot() {
  return (
    <svg viewBox="0 0 240 190">
      <ellipse className="ground" cx="120" cy="177" rx="82" ry="7" />
      <path className="fill" d="M57 94c-15-3-27 1-27 11s12 14 28 12M183 94c15-3 27 1 27 11s-12 14-28 12" />
      <path className="fill" d="M54 80h132v62c0 20-13 32-33 32H87c-20 0-33-12-33-32z" />
      <path className="shade" d="M170 82h14v60c0 19-12 30-31 30h-10c18-2 27-13 27-31z" />
      <g className="lid">
        <path className="fill" d="M58 73c4-24 30-36 62-36s58 12 62 36z" />
        <rect className="fill" x="47" y="70" width="146" height="13" rx="6.5" />
        <circle className="fill" cx="120" cy="29" r="9" />
        <path className="shine" d="M80 60c6-7 14-11 24-13" />
      </g>
      <path className="line" d="M83 118c4 6 14 6 18 0M139 118c4 6 14 6 18 0M113 131c3 4 11 4 14 0" />
      <ellipse className="blush" cx="78" cy="134" rx="9" ry="5.5" />
      <ellipse className="blush" cx="162" cy="134" rx="9" ry="5.5" />
      <path className="line z" d="M190 52h11l-11 13h11" />
      <path className="line z" d="M208 28h14l-14 16h14" />
    </svg>
  );
}

/** So empty that a moth flies out. */
function Bag() {
  return (
    <svg viewBox="0 0 240 190">
      <ellipse className="ground" cx="120" cy="177" rx="66" ry="7" />
      <path className="inside" d="M72 63l10-13h76l10 13z" />
      <path className="fill" d="M70 62l9.8 8 9.8-8 9.8 8 9.8-8 10.8 8 10.8-8 9.8 8 9.8-8 9.8 8 9.8-8 5 106c0 5-3 7-7 7H72c-4 0-7-2-7-7z" />
      <path className="shade" d="M154 69l6 1 8.5-6 4.3 104c0 3-2 5-5 5h-11z" />
      <circle className="eye" cx="96" cy="111" r="5" />
      <circle className="eye" cx="144" cy="111" r="5" />
      <path className="line" d="M112 122c3 5 13 5 16 0" />
      <ellipse className="blush" cx="84" cy="124" rx="9" ry="5.5" />
      <ellipse className="blush" cx="156" cy="124" rx="9" ry="5.5" />
      <path className="trail" d="M124 50c-2-18 12-24 22-17s2 19-6 12 6-23 28-21" />
      <g className="moth">
        <path className="fill" d="M186 23c-3-13-17-15-17-5 0 7 9 9 17 5zM186 23c5-12 19-11 17-2-2 7-11 7-17 2zM186 23c-9 1-12 10-5 12 5 1 6-6 5-12zM186 23c7 3 8 12 2 13-5 0-4-8-2-13z" />
        <path className="line" d="M186 15v14M186 15l-4-6M186 15l5-6" />
      </g>
    </svg>
  );
}
