import { useEffect, useRef } from 'react';
import { applyEvent } from '../../shared/economy';
import type { BidEntry, DoorResult, GameView } from '../../shared/types';
import { Avatar, EventIcon, House, KeyIcon, SpecialIcon } from './art';
import { EVENTS, num, pct, signed, signedPct, SPECIALS } from './text';
import { byId, Name } from './ui';

interface Props {
  view: GameView;
  selected?: number | null;
  onSelect?: (doorId: number) => void;
  onSell?: (doorId: number) => void;
  /** During the reveal: results of the doors opened so far. */
  opened?: DoorResult[];
  current?: number | null;
}

const MOVES: Record<BidEntry['kind'], string> = { enter: 'عرض', raise: 'رفع إلى', switch: 'انتقال بعرض', pass: 'تمرير' };

/** The street: every door with its percentage, the people in front of it and their live bids. */
export function Market({ view, selected, onSelect, onSell, opened, current }: Props) {
  const live = view.phase === 'selection' || view.phase === 'bidding';
  const move = live ? view.log.findLast((e) => e.kind === 'bid') : undefined;
  const list = useRef<HTMLOListElement>(null);
  // Bring the door into view, unless the player is busy choosing one.
  const watching = view.turnPlayerId !== view.me.id && !selected;
  useEffect(() => { if (move && watching) list.current?.querySelector('.moved')?.scrollIntoView({ block: 'nearest' }); }, [move?.id]);
  const { me } = view;
  const myDoor = byId(view, me.id).doorId;
  const people = (doorId: number) => view.players.filter((p) => p.doorId === doorId).sort((a, b) => b.bid - a.bid);
  return (
    <ol ref={list} className={`market${view.doors.length > 6 || view.doors.length === 3 ? ' many' : ''}`} aria-label="الأبواب">
      {view.doors.map((door) => {
        const here = people(door.id);
        const top = here[0]?.bid ?? 0;
        const result = opened?.find((d) => d.doorId === door.id);
        const known = me.inspected.find((i) => i.doorId === door.id)?.card;
        const blocked = view.blocks.some((b) => b.target === me.id && b.doorId === door.id && !b.cancelled);
        const classes = ['door'];
        if (myDoor === door.id) classes.push('mine');
        if (selected === door.id) classes.push('selected');
        if (blocked) classes.push('blocked');
        const action = move?.entry.doorId === door.id ? move : null;
        if (action) classes.push('moved');
        if (current === door.id) classes.push('current');
        const front = (
          <>
            <House
              id={door.id}
              open={Boolean(result)}
              inside={result && <span className={`event ${result.card.event}`}><EventIcon kind={result.card.event} size={34} /><b>{signedPct(result.finalValue)}</b></span>}
            />
            <span className={`plate${result ? ` opened ${result.card.event}` : ''}`}><small>باب {num(door.id)}</small><b>{result ? EVENTS[result.card.event].name : pct(door.value)}</b></span>
            {known && !result && (
              <span className={`known ${known.event}`} title={`${EVENTS[known.event].name}: ${EVENTS[known.event].effect}`}>
                <EventIcon kind={known.event} size={16} /> {signedPct(applyEvent(door.value, known.event))}
                {known.special && <SpecialIcon kind={known.special} size={15} />}
              </span>
            )}
            {view.phase === 'info' && view.config.infoStep > 0 && !known && <span key={door.infoPrice} className="known price">النظرة {door.infoPrice ? <>{num(door.infoPrice)} <KeyIcon size={15} /></> : 'مجانًا'}</span>}
            {blocked && <span className="ban"><SpecialIcon kind="block" size={16} /> محظور عليك</span>}
          </>
        );
        return (
          <li key={door.id} className={classes.join(' ')}>
            {action && <p key={action.id} className={`shout ${action.entry.kind}`} role="status"><b><Name player={byId(view, action.entry.playerId)} me={me.id} /></b> <span>{MOVES[action.entry.kind]}{action.entry.kind !== 'pass' && ` ${num(action.entry.amount)}`}</span></p>}
            {onSelect ? (
              <button className="front" aria-pressed={selected === door.id} aria-label={`الباب ${num(door.id)}، نسبته ${pct(door.value)}${blocked ? '، محظور عليك' : ''}`} onClick={() => onSelect(door.id)}>{front}</button>
            ) : (
              <div className="front">{front}</div>
            )}
            {onSell && known && <button className="sell" onClick={() => onSell(door.id)}>بِع نظرة</button>}
            {result?.card.special && <p className="found"><SpecialIcon kind={result.card.special} size={16} /> {SPECIALS[result.card.special].name}</p>}
            <ul className="crowd">
              {here.map((p) => (
                <li key={p.id} className={`${p.bid === top ? 'lead' : ''}${p.id === me.id ? ' me' : ''}${p.connected ? '' : ' away'}${action?.entry.playerId === p.id ? ' acted' : ''}`}>
                  <Avatar id={p.avatar} size={22} />
                  <span className="who"><Name player={p} me={me.id} /></span>
                  <b className={(result?.payouts[p.id] ?? 0) < 0 ? 'loss' : ''}>{result && result.payouts[p.id] !== undefined ? signed(result.payouts[p.id]!) : num(p.bid)}</b>
                </li>
              ))}
            </ul>
          </li>
        );
      })}
    </ol>
  );
}
