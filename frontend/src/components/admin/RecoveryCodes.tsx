import { useState } from 'react';

/** Shows freshly made recovery codes once: print or save them, then confirm before continuing. */
export function RecoveryCodes({ codes, username, ar, onDone, doneLabel }: {
  codes: string[]; username: string; ar: boolean; onDone: () => void; doneLabel?: string;
}) {
  const [saved, setSaved] = useState(false);
  const text = [
    'PalMind — رموز استرجاع كلمة السر / Password recovery codes',
    `${ar ? 'اسم المستخدم' : 'Username'}: ${username}`,
    ar ? 'كل رمز يُستخدم مرة واحدة. احفظها بمكان آمن بعيدًا عن الطلاب.' : 'Each code works once. Keep them somewhere safe, away from students.',
    '',
    ...codes.map((c, i) => `${i + 1}. ${c}`),
  ].join('\n');
  const download = () => {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `palmind-recovery-codes-${username}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <div className="space-y-4" role="region" aria-label={ar ? 'رموز الاسترجاع' : 'Recovery codes'}>
      <div className="rounded-xl bg-orange/15 p-4 text-sm text-orange">
        🔑 {ar
          ? 'هاي رموز «نسيت كلمة السر؟». إذا نسيت كلمة السر، بتدخل اسم المستخدم وواحد من هالرموز وبتختار كلمة سر جديدة. كل رمز بيشتغل مرة وحدة. اطبعها أو انسخها على ورقة وخبّيها بمكان آمن: ما رح تظهر مرة ثانية.'
          : 'These are your “Forgot password?” codes. If you forget the password, enter your username, one code, and a new password. Each code works once. Print or copy them now and keep them safe: they will not be shown again.'}
      </div>
      <ol className="grid grid-cols-2 gap-2 font-mono text-lg" dir="ltr">
        {codes.map((c, i) => (
          <li key={c} className="rounded-lg bg-white/10 px-3 py-2 text-center tracking-widest"><span className="text-cream/40">{i + 1}. </span>{c}</li>
        ))}
      </ol>
      <div className="flex flex-wrap gap-3">
        <button type="button" className="btn btn-ghost" onClick={() => window.print()}>🖨️ {ar ? 'اطبع' : 'Print'}</button>
        <button type="button" className="btn btn-ghost" onClick={download}>⬇️ {ar ? 'نزّل ملف' : 'Download file'}</button>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} />
        {ar ? 'حفظت الرموز بمكان آمن' : 'I saved the codes somewhere safe'}
      </label>
      <button type="button" className="btn btn-primary w-full" disabled={!saved} onClick={onDone}>
        {doneLabel ?? (ar ? 'متابعة' : 'Continue')}
      </button>
    </div>
  );
}
