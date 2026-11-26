import { Link } from 'react-router-dom';
import { Logo } from '../components/ui/Logo';

/**
 * Privacy notice for children and caregivers, and a printable consent form.
 * Every statement here matches what the code really stores (see backend/app/models and the routes).
 */
const DATA_ROWS: [string, string, string, string][] = [
  // what, why, who can see it, where it is kept
  ['الاسم المعروض واسم المستخدم والصف', 'لنعرف الطفل ونعرض له دروس صفّه', 'الطفل والمعلّم/الإدارة', 'جهاز المدرسة فقط'],
  ['الشخصية والرموز السرّية', 'للدخول بدون كلمة سر', 'لا أحد: الرموز تُحفظ مشفّرة (hash) ولا يمكن قراءتها', 'جهاز المدرسة فقط'],
  ['نتائج الدروس والاختبارات والألعاب والمختبرات', 'لبناء مسار تعلّم مناسب وتقرير التقدّم', 'الطفل والمعلّم', 'جهاز المدرسة فقط'],
  ['مستوى «اختبار العودة» وطلاقة القراءة', 'لمعرفة من أين نبدأ ولقياس التحسّن', 'الطفل والمعلّم', 'جهاز المدرسة فقط'],
  ['نصّ ما يقوله الطفل في التسميع والقراءة', 'لتقييم الحفظ والقراءة كلمة كلمة', 'الطفل والمعلّم', 'جهاز المدرسة فقط — التسجيل الصوتي نفسه لا يُحفظ'],
  ['أسئلة الطفل للمرشد الذكي وردوده', 'للمساعدة في الدروس ولمتابعة المعلّم', 'الطفل والمعلّم', 'جهاز المدرسة فقط'],
  ['مزاج اليوم (اختياري)', 'ليطمئنّ المعلّم على الطفل — بدون أي تشخيص', 'الطفل، والمعلّم يرى ملخّصًا وتنبيهًا لطيفًا', 'جهاز المدرسة فقط'],
  ['«دفتري» (كتابة ورسم)', 'مساحة خاصة للتعبير عن الأشياء الجميلة', 'الطفل فقط — لا يظهر للمعلّم في المنصّة', 'جهاز المدرسة فقط'],
  ['تنبيه حماية (عند كتابة كلام عن أذى أو خطر)', 'ليصل الطفلَ شخصٌ كبير يساعده بسرعة', 'المعلّم/المرشد التربوي', 'جهاز المدرسة فقط'],
];

const NOT_COLLECTED = [
  'لا نطلب رقم هاتف ولا بريدًا إلكترونيًّا ولا عنوانًا ولا رقم هوية.',
  'لا نحفظ تسجيلات صوت الطفل: الصوت يتحوّل إلى نص على جهاز المدرسة ثم يُحذف.',
  'لا نحفظ صور الدفتر: الصورة تُفحص على جهاز المدرسة ثم تُحذف.',
  'لا نحفظ صورًا لوجه الطفل، ولا نحدّد مكانه.',
  'لا إعلانات، ولا بيع أو مشاركة لأي بيانات مع أي جهة.',
];

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-8" dir="rtl">
      <div className="no-print mb-6 flex flex-wrap items-center gap-3">
        <Link to="/"><Logo size={34} /></Link>
        <span className="me-auto" />
        <Link to="/privacy/consent" className="btn btn-primary">📝 نموذج موافقة الأهل</Link>
        <button className="btn btn-ghost" onClick={() => window.print()}>🖨️ طباعة</button>
      </div>
      <article className="print-sheet rounded-2xl bg-cream p-8 leading-loose text-navy">
        <h1 className="text-3xl font-black">خصوصية أطفالنا في PalMind</h1>

        <section className="mt-5 rounded-2xl bg-teal/15 p-5">
          <h2 className="text-xl font-black">🦉 للأطفال: باختصار</h2>
          <ul className="mt-2 list-disc ps-6">
            <li>كل إشي بتعمله بالمنصّة بيضل على جهاز مدرستك، مش على الإنترنت.</li>
            <li>دفترك إلك إنت بس، حتى المعلّم ما بيشوفه.</li>
            <li>صوتك وصورة دفترك ما بنحفظهم.</li>
            <li>إذا كتبت إشي بيخوّفك أو حدا بأذيك، معلّمك رح يعرف عشان يساعدك. إنت مش لحالك.</li>
          </ul>
        </section>

        <section className="mt-6">
          <h2 className="text-xl font-black">لأولياء الأمور: ماذا نحفظ، ولماذا، ومن يراه؟</h2>
          <p>تعمل PalMind بالكامل على جهاز داخل المدرسة، دون إنترنت ودون خدمات سحابية. نماذج الذكاء الاصطناعي (المرشد، والاستماع، والصوت، وفحص صورة الدفتر) تعمل على الجهاز نفسه، فلا تخرج بيانات الطفل منه.</p>
          <table className="mt-3 w-full text-sm">
            <thead><tr className="border-b-2 border-navy/30"><th className="p-2 text-start">البيانات</th><th className="p-2 text-start">لماذا</th><th className="p-2 text-start">من يراها</th><th className="p-2 text-start">أين تُحفظ</th></tr></thead>
            <tbody>{DATA_ROWS.map(([a, b, c, d]) => <tr key={a} className="border-b border-navy/10 align-top"><td className="p-2 font-bold">{a}</td><td className="p-2">{b}</td><td className="p-2">{c}</td><td className="p-2">{d}</td></tr>)}</tbody>
          </table>
        </section>

        <section className="mt-6">
          <h2 className="text-xl font-black">ما الذي لا نجمعه أبدًا</h2>
          <ul className="list-disc ps-6">{NOT_COLLECTED.map((x) => <li key={x}>{x}</li>)}</ul>
        </section>

        <section className="mt-6">
          <h2 className="text-xl font-black">الحماية والحقوق</h2>
          <ul className="list-disc ps-6">
            <li>الدخول للطفل بشخصية ورموز، وللإدارة بكلمة مرور قوية مشفّرة، ويُسجَّل كل إجراء إداري في سجلّ تدقيق.</li>
            <li>ملف «المزامنة بالفلاشة» بين المدارس يحتوي بيانات الطلاب: يُحفظ في مكان آمن ويُحذف بعد نقله.</li>
            <li>يحقّ لكم الاطّلاع على بيانات طفلكم، وطلب تصحيحها أو حذفها كاملة في أي وقت، وسحب الموافقة دون أي أثر على حقّ الطفل في التعلّم.</li>
            <li>عند حذف حساب الطفل تُحذف كل بياناته من الجهاز.</li>
          </ul>
        </section>

        <section className="mt-6">
          <h2 className="text-xl font-black">للتواصل</h2>
          <p>إدارة المدرسة: [الاسم] · [رقم أو مكان التواصل]</p>
        </section>
      </article>
    </div>
  );
}

const CONSENTS = [
  'أوافق على أن يستخدم طفلي منصّة PalMind في المدرسة للتعلّم.',
  'أوافق على استخدام الميكروفون في التسميع والقراءة والإجابة بالصوت (يتحوّل الصوت إلى نص ولا يُحفظ التسجيل).',
  'أوافق على تصوير دفتر طفلي داخل المنصّة لتلقّي ملاحظات (لا تُحفظ الصورة).',
  'أوافق على سؤال «كيف حاسس اليوم؟» ليطمئنّ المعلّم على طفلي (دون أي تشخيص).',
  'أوافق على استخدام بيانات تقدّم طفلي — دون اسمه — في تقارير أثر مجمّعة لتحسين المنصّة.',
];

/** Printable consent form (one per child). */
export function ConsentForm() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-8" dir="rtl">
      <div className="no-print mb-4 flex gap-2">
        <Link to="/privacy" className="btn btn-ghost">→ صفحة الخصوصية</Link>
        <button className="btn btn-primary" onClick={() => window.print()}>🖨️ طباعة</button>
      </div>
      <article className="print-sheet rounded-2xl bg-cream p-8 leading-loose text-navy">
        <p className="text-sm">PalMind — العقل الفلسطيني · مدرسة بعد انقطاع</p>
        <h1 className="text-2xl font-black">نموذج موافقة وليّ الأمر</h1>
        <p className="mt-2">اسم المدرسة: ............................................ &nbsp; الصف: ..........</p>
        <p>اسم الطفل: ................................................................</p>
        <p className="mt-3">تعمل منصّة PalMind على جهاز داخل المدرسة دون إنترنت، ولا تُخرج بيانات طفلكم منه. تفاصيل ما نحفظه ومن يراه موجودة في «صفحة الخصوصية» المرفقة.</p>
        <p className="mt-3 font-bold">ضع إشارة ✓ أمام ما توافق عليه:</p>
        <ul className="mt-1 space-y-2">{CONSENTS.map((c) => <li key={c} className="flex gap-3"><span className="inline-block h-6 w-6 shrink-0 rounded border-2 border-navy" /> {c}</li>)}</ul>
        <p className="mt-4 text-sm">يمكنكم سحب الموافقة أو طلب حذف بيانات طفلكم في أي وقت بالتواصل مع إدارة المدرسة، دون أي أثر على حقّه في التعلّم.</p>
        <div className="mt-8 grid gap-6 sm:grid-cols-2">
          <p>اسم وليّ الأمر: ..............................</p>
          <p>صلة القرابة: ..............................</p>
          <p>التوقيع: ..............................</p>
          <p>التاريخ: ....../....../..........</p>
        </div>
      </article>
    </div>
  );
}
