import { useState, type FormEvent } from 'react';
import { Avatar, House } from './art';
import { enter, invitedCode } from './net';
import { num, toDigits } from './text';
import { Tutorial } from './tutorial';

export function Home() {
  const [mode, setMode] = useState<'create' | 'join'>(invitedCode ? 'join' : 'create');
  const [name, setName] = useState('');
  const [avatar, setAvatar] = useState(() => Math.floor(Math.random() * 16));
  const [code, setCode] = useState(invitedCode);
  const [busy, setBusy] = useState(false);
  const [learning, setLearning] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    await enter(mode, { name, avatar, code });
    setBusy(false);
  };

  return (
    <main className="home">
      <header className="hero">
        <div className="street" aria-hidden="true">
          {[1, 2, 3, 4, 5].map((id) => <House key={id} id={id} open={id === 3} inside={id === 3 ? <span className="gold">؟</span> : undefined} />)}
        </div>
        <h1>الأبواب والمفاتيح</h1>
        <p>استثمر مفاتيحك في باب، فتعود إليك زائدة أو ناقصة. وراء كل باب حدث لا يعرفه إلا من دفع ليراه. صاحب أكثر المفاتيح يفوز.</p>
        <button className="secondary" onClick={() => setLearning(true)}>تعلّم اللعب في دقيقتين</button>
      </header>

      <form className="panel" onSubmit={submit}>
        <div className="tabs" role="tablist">
          <button type="button" role="tab" aria-selected={mode === 'create'} onClick={() => setMode('create')}>غرفة جديدة</button>
          <button type="button" role="tab" aria-selected={mode === 'join'} onClick={() => setMode('join')}>دخول برمز</button>
        </div>
        {mode === 'join' && (
          <label className="field">
            رمز الغرفة
            <input className="code" inputMode="numeric" autoComplete="off" required value={num0(code)} onChange={(e) => setCode(toDigits(e.target.value).slice(0, 6))} placeholder="٦ أرقام" />
          </label>
        )}
        <label className="field">
          اسمك في اللعبة
          <input required maxLength={16} autoComplete="nickname" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <fieldset className="avatars">
          <legend>شخصيتك</legend>
          {Array.from({ length: 16 }, (_, i) => (
            <label key={i}>
              <input type="radio" name="avatar" checked={avatar === i} onChange={() => setAvatar(i)} aria-label={`شخصية ${num(i + 1)}`} />
              <Avatar id={i} size={44} />
            </label>
          ))}
        </fieldset>
        <button className="primary" disabled={busy || !name.trim() || (mode === 'join' && code.length !== 6)}>
          {mode === 'create' ? 'أنشئ الغرفة' : 'ادخل الغرفة'}
        </button>
      </form>
      {learning && <Tutorial onClose={() => setLearning(false)} />}
    </main>
  );
}

/** Room codes keep their leading digits, so convert digit by digit. */
export const num0 = (code: string) => code.replace(/\d/g, (d) => num(Number(d)));
