import type { ReactNode } from 'react';
import type { EventKind, SpecialKind } from '../../shared/types';

const INK = '#1e2a6b';
const SKIN = ['#8a5637', '#b97a4f', '#d9a074', '#f0c49c'];
const BACK = ['#f7b733', '#7ed0dd', '#f08fb1', '#8fd3a8', '#b9a7ee', '#ffd98a'];
const CLOTH = ['#d4286b', '#17785a', '#2f49c4', '#e06a1b', '#6b3fa0', '#b3261e'];

/** Sixteen market characters built from a face, a headpiece and a colour set. */
export function Avatar({ id, size = 36 }: { id: number; size?: number }) {
  const skin = SKIN[(id * 3 + 1) % 4]!;
  const cloth = CLOTH[(id * 5) % 6]!;
  const head: ReactNode[] = [
    <g key="tarbush"><path d="M21 9h22l3 14H18z" fill="#b3261e" /><path d="M32 9c8-3 13 2 13 9" stroke={INK} strokeWidth="2" fill="none" /></g>,
    <path key="hijab" d="M32 7c-15 0-20 12-19 25 1 12 7 20 19 20s18-8 19-20C52 19 47 7 32 7zm0 10c8 0 12 6 12 14s-5 14-12 14-12-6-12-14 4-14 12-14z" fill={cloth} fillRule="evenodd" />,
    <g key="turban"><path d="M14 24c0-20 36-20 36 0-10-5-26-5-36 0z" fill="#fff" /><path d="M16 20c10-8 22-8 32 0M20 14c8-4 16-4 24 1" stroke={INK} strokeWidth="1.5" fill="none" /></g>,
    <g key="curls" fill={INK}>{[[17, 21, 7], [24, 13, 7], [33, 11, 8], [42, 14, 7], [47, 22, 6]].map(([x, y, r]) => <circle key={x} cx={x} cy={y} r={r} />)}</g>,
    <g key="cap"><path d="M17 23c0-18 30-18 30 0z" fill={cloth} /><path d="M12 24h28" stroke={cloth} strokeWidth="5" strokeLinecap="round" /></g>,
    <g key="tails" fill="#5b2c12"><circle cx="12" cy="27" r="7" /><circle cx="52" cy="27" r="7" /><path d="M16 26c0-20 32-20 32 0-8-7-24-7-32 0z" /></g>,
    <path key="short" d="M16 27c-2-22 34-22 32 0-3-7-8-9-16-9s-13 2-16 9z" fill={INK} />,
    <path key="mo" d="M22 41c4-4 8-3 10-1 2-2 6-3 10 1-4 2-8 2-10 0-2 2-6 2-10 0z" fill={INK} />,
  ];
  const style = id % 8;
  const glasses = id >= 8 && style % 2 === 0;
  return (
    <svg className="avatar" viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
      <circle cx="32" cy="32" r="32" fill={BACK[(id + Math.floor(id / 8) * 2) % 6]} />
      <path d="M10 60c4-12 40-12 44 0a32 32 0 0 1-44 0z" fill={cloth} />
      <circle cx="32" cy="32" r="16" fill={skin} />
      {head[style]}
      <circle cx="26" cy="32" r="2.2" fill={INK} />
      <circle cx="38" cy="32" r="2.2" fill={INK} />
      {glasses && <g fill="none" stroke={INK} strokeWidth="1.8"><circle cx="26" cy="32" r="5" /><circle cx="38" cy="32" r="5" /><path d="M31 32h2" /></g>}
      {style !== 7 && <path d="M27 39c3 3 7 3 10 0" stroke={INK} strokeWidth="2" strokeLinecap="round" fill="none" />}
    </svg>
  );
}

export function KeyIcon({ size = 20 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" className="icon">
      <path d="M8 3a6 6 0 0 0-1 11.9V21h4v-2h2v-3h-2v-1.4A6 6 0 0 0 8 3zm0 4a2 2 0 1 1 0 4 2 2 0 0 1 0-4z" fill="currentColor" transform="translate(3 0)" />
    </svg>
  );
}

const line = { fill: 'none', stroke: 'currentColor', strokeWidth: 2.4, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

const EVENT_ART: Record<EventKind, ReactNode> = {
  stability: <path {...line} d="M12 4v16M7 20h10M4 8h16M4 8l-2 6h5zM20 8l-3 6h5z" />,
  boom: <><circle cx="12" cy="12" r="4.5" fill="currentColor" /><path {...line} d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M5 5l1.7 1.7M17.3 17.3 19 19M19 5l-1.7 1.7M6.7 17.3 5 19" /></>,
  recession: <path {...line} d="M3 5l6 6 4-3 8 10M21 12v6h-6" />,
  subsidy: <><circle {...line} cx="12" cy="12" r="9" /><path {...line} d="M12 8v8M8 12h8" /></>,
  tax: <><circle {...line} cx="12" cy="12" r="9" /><path {...line} d="M8 12h8" /></>,
  collapse: <path {...line} d="M4 21V9l8-6 8 6v12M12 3l-2 6 4 3-3 4 2 5" />,
};
export const EventIcon = ({ kind, size = 24 }: { kind: EventKind; size?: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" className="icon">{EVENT_ART[kind]}</svg>
);

const SPECIAL_ART: Record<SpecialKind, ReactNode> = {
  block: <><circle {...line} cx="12" cy="12" r="9" /><path {...line} d="M5.6 5.6l12.8 12.8" /></>,
  protection: <path {...line} d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z" />,
  info: <><path {...line} d="M2 12c5-8 15-8 20 0-5 8-15 8-20 0z" /><circle cx="12" cy="12" r="3" fill="currentColor" /></>,
  freeEntry: <path {...line} d="M3 7h18v3a2 2 0 0 0 0 4v3H3v-3a2 2 0 0 0 0-4zM14 7v10" />,
};
export const SpecialIcon = ({ kind, size = 22 }: { kind: SpecialKind; size?: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" className="icon">{SPECIAL_ART[kind]}</svg>
);

/** Wall, trim and door colours of each house, in street order. */
const HOUSES = [
  ['#f7b733', '#d4286b', '#1e2a6b'],
  ['#ffffff', '#2f6fd0', '#d4286b'],
  ['#f28bb0', '#ffffff', '#17785a'],
  ['#58b9a0', '#f7b733', '#8c2a1c'],
  ['#f4f0ff', '#e06a1b', '#6b3fa0'],
  ['#4f8fe0', '#ffffff', '#f7b733'],
] as const;

/** A painted Nubian house front whose door really opens. */
export function House({ id, open = false, inside }: { id: number; open?: boolean; inside?: ReactNode }) {
  const [wall, trim, door] = HOUSES[(id - 1) % HOUSES.length]!;
  const pattern = (id - 1) % 3;
  return (
    <div className={`house${open ? ' open' : ''}`}>
      <svg viewBox="0 0 120 132" aria-hidden="true">
        <path d="M4 132V22h14V12h16V4h52v8h16v10h14v110z" fill={wall} />
        <g fill={trim}>
          {Array.from({ length: 8 }, (_, i) => <path key={i} d={`M${8 + i * 13} 36l6.5-10 6.5 10z`} />)}
          {pattern === 0 && [48, 66, 84, 102].map((y) => <g key={y}><path d={`M8 ${y + 10}l5-10 5 10z`} /><path d={`M102 ${y + 10}l5-10 5 10z`} /></g>)}
          {pattern === 1 && [54, 74, 94, 114].map((y) => <g key={y}><circle cx="13" cy={y} r="4.5" /><circle cx="107" cy={y} r="4.5" /></g>)}
          {pattern === 2 && [50, 70, 90, 110].map((y) => <g key={y}><path d={`M13 ${y - 7}l5 7-5 7-5-7z`} /><path d={`M107 ${y - 7}l5 7-5 7-5-7z`} /></g>)}
          <path d="M23 132V78a37 37 0 0 1 74 0v54z" />
        </g>
        <path d="M29 132V78a31 31 0 0 1 62 0v54z" fill="#121a48" />
        <g className="leaf right">
          <path d="M60 132V47a31 31 0 0 1 31 31v54z" fill={door} />
          <path d="M66 126v-20h19v20zM66 100V80h19v20z" fill="#fff" opacity=".22" />
          <circle cx="65" cy="103" r="2.6" fill="#ffe08a" />
        </g>
        <g className="leaf left">
          <path d="M60 132V47a31 31 0 0 0-31 31v54z" fill={door} />
          <path d="M54 126v-20H35v20zM54 100V80H35v20z" fill="#fff" opacity=".22" />
          <circle cx="55" cy="103" r="2.6" fill="#ffe08a" />
        </g>
      </svg>
      {inside && <div className="inside">{inside}</div>}
    </div>
  );
}
