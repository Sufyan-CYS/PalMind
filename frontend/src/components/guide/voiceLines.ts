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
