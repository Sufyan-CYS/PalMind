/**
 * Psychosocial-support content for children (Palestinian dialect, Arabic first).
 * Principles (IASC MHPSS / INEE, Hobfoll's five elements): safety, calm, connectedness,
 * self-efficacy and hope. No diagnosis, no graphic content, always point to a trusted adult.
 * Every Arabic line here is stored once in the narrator's voice (python -m app.cli voice-bake).
 */

export interface GroundStep { n: number; icon: string; ar: string; en: string }
export const GROUNDING: GroundStep[] = [
  { n: 5, icon: '👀', ar: 'تطلّع حواليك، وعدّ خمس أشياء بتشوفها.', en: 'Look around and count five things you can see.' },
  { n: 4, icon: '✋', ar: 'هلّق المس أربع أشياء جنبك، وحس فيها: ناعمة ولا خشنة؟', en: 'Touch four things near you. Are they soft or rough?' },
  { n: 3, icon: '👂', ar: 'سكّر عيونك شوي، واسمع ثلاث أصوات حواليك.', en: 'Close your eyes and listen for three sounds.' },
  { n: 2, icon: '👃', ar: 'خُد نفس، وحاول تشمّ ريحتين، أو تذكّر ريحتين بتحبهم.', en: 'Breathe in and notice two smells, or remember two you love.' },
  { n: 1, icon: '💛', ar: 'وآخر إشي: قول إشي واحد حلو عن حالك. إنت مهم.', en: 'Last one: say one nice thing about yourself. You matter.' },
];
export const GROUNDING_INTRO_AR = 'لما نحس إنّا خايفين أو متوتّرين، بنقدر نرجع لهون ولهلّق بخمس خطوات صغار. يلّا نجرّب سوا.';
export const GROUNDING_DONE_AR = 'برافو عليك! رجعت لهون ولهلّق. جسمك وعقلك أهدى هلّق.';

export const SAFE_PLACE_AR = [
  'قعود مرتاح، وحط إيدك على بطنك.',
  'خُد نفس بطيء من أنفك، وطلّعه بشويش من تمّك.',
  'هلّق تخيّل مكان بتحس فيه بالأمان. ممكن يكون حديقة فيها شجرة زيتون كبيرة، أو غرفة دافية، أو حضن حدا بتحبه.',
  'شو لونه هالمكان؟ شو الأصوات اللي بتسمعها فيه؟ يمكن عصافير، أو ضحكة ناس بتحبهم.',
  'حس بالدفا والهدوء. هاد مكانك، وبتقدر ترجعله بخيالك أي وقت.',
  'خُد نفس كمان مرّة… وبس تكون جاهز، افتح عيونك بشويش. برافو عليك.',
];
export const SAFE_PLACE_EN = [
  'Sit comfortably and put your hand on your tummy.',
  'Breathe in slowly through your nose, and out gently through your mouth.',
  'Now imagine a place where you feel safe: a garden with a big olive tree, a warm room, or a hug from someone you love.',
  'What colour is it? What sounds do you hear? Maybe birds, or the laughter of people you love.',
  'Feel the warmth and calm. This is your place, and you can come back to it any time.',
  'One more breath... and when you are ready, open your eyes slowly. Well done.',
];

export interface Story { id: string; icon: string; titleAr: string; titleEn: string; ar: string[] }
export const HOPE_STORIES: Story[] = [
  {
    id: 'olive', icon: '🫒', titleAr: 'زيتونة جدّي', titleEn: "Grandpa's olive tree",
    ar: [
      'كان عند جدّ سلمى زيتونة كبيرة، عمرها أكبر من عمر الحارة كلها.',
      'بشتوية قاسية، الريح كسرت كتير من أغصانها، وسلمى زعلت كتير.',
      'جدّها مسك إيدها وقال: الزيتونة جذورها عميقة يا حبيبتي، بتعرف كيف ترجع تخضرّ.',
      'كل يوم سلمى كانت تسقيها شوية مي، وتحكيلها عن يومها.',
      'وبالربيع، طلعت ورقات خضرا صغيرة من الغصن المكسور. وسلمى فهمت إنو إحنا كمان، متل الزيتونة، بنقدر نرجع نكبر.',
    ],
  },
  {
    id: 'kite', icon: '🪁', titleAr: 'طيّارة سامي', titleEn: "Sami's kite",
    ar: [
      'سامي عمل طيّارة ورق من دفتر قديم وخيط صغير.',
      'أول مرّة طيّرها، وقعت. وتاني مرّة، وقعت كمان.',
      'سامي زعل، بس صاحبه آدم قلّه: خلّينا نجرّب سوا، أنا بمسك الخيط وإنت بتركض.',
      'ركضوا سوا، والريح حملت الطيّارة لفوق، لفوق كتير.',
      'سامي ضحك وقال: لحالي وقعت، ومع صاحبي طرت. الصحاب بيخلّوا الصعب أسهل.',
    ],
  },
  {
    id: 'star', icon: '⭐', titleAr: 'نجمة نور', titleEn: "Noor's star",
    ar: [
      'نور كانت تخاف من العتمة بالليل.',
      'إمّها قالتلها: تعالي ندوّر على نجمة، ونسمّيها نجمتك.',
      'طلّعوا من الشبّاك، ولقوا نجمة صغيرة بتلمع، ونور سمّتها نجمة الأمل.',
      'صارت نور كل ليلة تحكي لنجمتها إشي حلو صار معها بالنهار.',
      'ومع الوقت، صارت العتمة أقل خوف، لأنو نور عرفت إنو دايماً في ضو صغير، حتى بقلب العتمة.',
    ],
  },
];

export interface Feeling { id: string; emoji: string; ar: string; en: string; when: string; body: string; help: string }
export const FEELINGS: Feeling[] = [
  { id: 'happy', emoji: '😄', ar: 'فرحان', en: 'Happy', when: 'لما ألعب مع صحابي، أو أتعلّم إشي جديد.', body: 'بحس قلبي خفيف، وبدي أضحك.', help: 'بشارك فرحتي مع حدا بحبه.' },
  { id: 'sad', emoji: '😢', ar: 'زعلان', en: 'Sad', when: 'لما أشتاق لحدا، أو يصير إشي ما بحبه.', body: 'بحس صدري تقيل، ويمكن بدي أبكي.', help: 'بحكي مع حدا كبير بثق فيه، والبكا مش عيب.' },
  { id: 'scared', emoji: '😨', ar: 'خايف', en: 'Scared', when: 'لما أسمع صوت عالي، أو أكون لحالي.', body: 'قلبي بدق بسرعة، وإيديّ بتبرد.', help: 'بتنفّس ببطء، وبقرّب من حدا بحسّسني بالأمان.' },
  { id: 'angry', emoji: '😠', ar: 'معصّب', en: 'Angry', when: 'لما حدا يزعجني أو ما يسمعني.', body: 'وجهي بسخن، وإيديّ بتشد.', help: 'بعدّ للعشرة، وبنفخ الشمعة، وبحكي شو بزعّلني.' },
  { id: 'worried', emoji: '😟', ar: 'قلقان', en: 'Worried', when: 'لما أفكّر بإشي ممكن يصير بكرا.', body: 'بطني بيوجعني، ومخّي ما بوقّف تفكير.', help: 'بحكي عن قلقي، وبعمل تمرين ٥-٤-٣-٢-١.' },
  { id: 'tired', emoji: '🥱', ar: 'تعبان', en: 'Tired', when: 'لما ما أنام منيح، أو أشتغل كتير.', body: 'جسمي تقيل، وعيوني بدها تسكّر.', help: 'بشرب مي، وبرتاح شوي، وبكمّل على مهلي.' },
  { id: 'proud', emoji: '🥹', ar: 'فخور', en: 'Proud', when: 'لما أخلّص إشي صعب، أو أساعد حدا.', body: 'بحس حالي طويل وقوي.', help: 'بقول لحالي: برافو عليّ!' },
  { id: 'missing', emoji: '🫶', ar: 'مشتاق', en: 'Missing someone', when: 'لما أتذكّر حدا بحبه ومش جنبي.', body: 'بحس بحنين ودفا بنفس الوقت.', help: 'برسمه، أو بكتبله رسالة بدفتري.' },
];

export interface Situation { ar: string; likely: string[] }
export const SITUATIONS: Situation[] = [
  { ar: 'سامي خلّص الدرس كلّه لحاله.', likely: ['proud', 'happy'] },
  { ar: 'نور ما شافت صاحبتها من زمان.', likely: ['missing', 'sad'] },
  { ar: 'آدم سمع صوت عالي بالليل.', likely: ['scared', 'worried'] },
  { ar: 'حدا أخد قلم لينا بدون ما يسأل.', likely: ['angry'] },
  { ar: 'سلمى بكرا عندها اختبار.', likely: ['worried'] },
  { ar: 'سامي لعب كرة كل النهار.', likely: ['tired', 'happy'] },
];
export const FEELING_OK_AR = 'صح! وكل المشاعر طبيعية، المهم نعرف نسمّيها ونحكي عنها.';
export const FEELING_MAYBE_AR = 'ممكن كمان! كل واحد فينا بيحس بطريقته، وما في شعور غلط.';
