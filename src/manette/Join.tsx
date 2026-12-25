import { useState, type FormEvent } from 'react';
import type { ClientNet } from '../shared/net/client';
import { normalizeCode } from '../shared/net/peer';
import { enterGameMode } from './device';

export function Join({ net }: { net: ClientNet }) {
  const [name, setName] = useState(net.profile.name);
  const [code, setCode] = useState(() => normalizeCode(new URLSearchParams(location.search).get('c') ?? ''));
  const [error, setError] = useState('');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setError('Choisis un pseudo.');
    if (code.length !== 4) return setError('Le code du salon fait 4 lettres (il est affiché sur la télé).');
    void enterGameMode();
    net.join(code, { ...net.profile, name: name.trim().slice(0, 12) });
  };

  return (
    <main className="screen join-screen">
      <h1 className="display brand-small">BordelParty</h1>
      <form className="join-form" onSubmit={submit} noValidate>
        <label htmlFor="name">Ton pseudo</label>
        <input id="name" value={name} maxLength={12} autoComplete="nickname" enterKeyHint="next"
          onChange={(e) => { setName(e.target.value); setError(''); }} />
        <label htmlFor="code">Code du salon</label>
        <input id="code" className="code-input" value={code} inputMode="text" autoCapitalize="characters" autoComplete="off" maxLength={4}
          onChange={(e) => { setCode(normalizeCode(e.target.value)); setError(''); }} />
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn primary big" type="submit">Rejoindre</button>
      </form>
    </main>
  );
}
