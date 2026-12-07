/**
 * Spoken guide lines. Arabic lines are written in Palestinian dialect on purpose:
 * the local Piper voice reads them, so the wording carries the dialect.
 */
export type LineKey =
  | 'welcome'
  | 'welcomeSub'
  | 'landingPoint'
  | 'loginUser'
  | 'loginAvatar'
  | 'loginSymbols'
  | 'loginError'
  | 'loginSuccess'
  | 'voiceOn';

const AR: Record<LineKey, string> = {
  welcome: 'يا هلا ومرحبا فيك بمدينة PalMind!',
  welcomeSub: 'هون بنتعلّم وبنلعب مع بعض، وما في إشي بوقّفنا عن التعلّم. يلّا نبلّش؟',
  landingPoint: 'عشان تفوت على حسابك، اكبس على زر دخول الطالب، هون فوق.',
  loginUser: 'أول إشي، اكتب اسم المستخدم اللي أعطاك ياه معلّمك، وبعدين اكبس التالي.',
  loginAvatar: 'هلّق اختار شخصيتك، نفس الشخصية اللي اخترتها مع معلّمك.',
  loginSymbols: 'آخر خطوة يا بطل! اكبس رموزك السرية بالترتيب، وبعدين اكبس دخول.',
  loginError: 'ولا يهمك، صارت معنا كلنا. جرّب كمان مرة على مهل.',
  loginSuccess: 'أهلين فيك! يلّا عالمدينة.',
  voiceOn: 'يلّا، الصوت شغّال!',
};

const EN: Record<LineKey, string> = {
  welcome: 'Welcome to PalMind city!',
  welcomeSub: 'Here we learn and play together, and nothing can stop us from learning. Shall we start?',
  landingPoint: 'To enter your account, press the Student login button, up here.',
  loginUser: 'First, type the username your teacher gave you, then press Next.',
  loginAvatar: 'Now choose your avatar, the same one you picked with your teacher.',
  loginSymbols: 'Last step, champion! Tap your secret symbols in order, then press Enter.',
  loginError: 'No worries, it happens to all of us. Try again slowly.',
  loginSuccess: 'Welcome! Off to the city.',
  voiceOn: 'Great, the voice is on!',
};

export const voiceLine = (key: LineKey, lang: 'ar' | 'en') => (lang === 'ar' ? AR : EN)[key];

/**
 * Warm, psychosocial-support lines (Palestinian dialect). They praise effort, never only the mark,
 * normalise mistakes and feelings, and never diagnose. A rotating pick keeps them from sounding canned.
 */
export type SupportKind = 'welcomeBack' | 'morning' | 'evening' | 'passed' | 'tryAgain' | 'calmDone';

const SUPPORT_AR: Record<SupportKind, string[]> = {
  welcomeBack: [
    'اشتقنالك! منيح إنك رجعت، مكانك هون محفوظ.',
    'أهلا وسهلا فيك! كل يوم بترجع فيه للتعلّم هو يوم قوّة.',
    'نوّرت المدينة! إحنا مبسوطين إنك معنا اليوم.',
  ],
  morning: [
    'صباح الخير يا بطل! خلّينا نبلّش يومنا بهدوء وبخطوة صغيرة.',
    'صباح النور! إنت قادر، وإحنا جنبك خطوة بخطوة.',
  ],
  evening: [
    'مسا الخير! حتى لو كان يومك صعب، شوية تعلّم هلّق بتفرّحك.',
    'مسا النور! خلّينا نتعلّم إشي حلو مع بعض قبل ما يخلص اليوم.',
  ],
  passed: [
    'برافو عليك! تعبك بيبيّن، وأنا فخور فيك.',
    'يا سلام! ركّزت وحاولت ونجحت. هيك الأبطال.',
    'شغل حلو كتير! كل درس بتخلّصه بيسقي شجرة زيتون صفّك.',
  ],
  tryAgain: [
    'ولا يهمّك! الغلط جزء من التعلّم، وكلنا بنغلط وبنتعلّم.',
    'المهم إنك حاولت، وهاد بحد ذاته شجاعة. يلّا نجرّب كمان مرّة على مهل.',
    'ما في إشي اسمه فاشل هون. في إشي اسمه لسّا ما تعلّمته، وبنتعلّمه مع بعض.',
  ],
  calmDone: [
    'برافو عليك! هلّق جسمك أهدى. إنت قوي، وإذا بدك تحكي مع حدا، معلّمك جنبك.',
  ],
};

const SUPPORT_EN: Record<SupportKind, string[]> = {
  welcomeBack: ['We missed you! Your place here is always saved.', 'Welcome back! Every day you come back to learning is a strong day.'],
  morning: ['Good morning, champion! Let us start calmly, one small step.'],
  evening: ['Good evening! Even after a hard day, a little learning can make you smile.'],
  passed: ['Well done! Your effort shows and I am proud of you.', 'Great work! You focused, you tried, you did it.'],
  tryAgain: ['No worries! Mistakes are part of learning.', 'Trying is brave. Let us try again, slowly.'],
  calmDone: ['Well done! Your body is calmer now. If you want to talk, your teacher is here.'],
};

/** A support line; ``seed`` picks a different wording each time (e.g. a counter or the day). */
export function supportLine(kind: SupportKind, lang: 'ar' | 'en', seed = Date.now()): string {
  const list = (lang === 'ar' ? SUPPORT_AR : SUPPORT_EN)[kind];
  return list[Math.abs(Math.floor(seed)) % list.length];
}

/** Every fixed Arabic line, so the server can store the narrator's audio once for offline use. */
export const ALL_FIXED_AR = [...Object.values(AR), ...Object.values(SUPPORT_AR).flat()];
