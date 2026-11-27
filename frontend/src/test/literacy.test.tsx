/** Phonics game, story read-along, ASER-style level check, parent messages. */
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import LevelCheckPage from '../features/admin/LevelCheck';
import ParentMessagesPage from '../features/admin/ParentMessages';
import { makeRounds, PhonicsGame } from '../features/student/games/PhonicsGame';
import { StoryReader } from '../features/student/StoriesPage';
import { mockFetch, renderWithProviders } from './helpers';

afterEach(() => vi.unstubAllGlobals());

const CONFIG = {
  first_letter: [['أرنب', '🐇', 'أ'], ['بطّة', '🦆', 'ب'], ['تفّاحة', '🍎', 'ت'], ['جمل', '🐪', 'ج'], ['دبّ', '🐻', 'د']],
  syllables: [['سَمَكَة', '🐟', ['سَ', 'مَ', 'كَة']]],
  rounds: 2,
};

describe('phonics game', () => {
  it('alternates first-sound and syllable rounds, with the answer among 4 options', () => {
    const rounds = makeRounds({ ...CONFIG, rounds: 6 });
    expect(rounds.map((r) => r.kind)).toEqual(['letter', 'syllables', 'letter', 'syllables', 'letter', 'syllables']);
    for (const r of rounds) {
      if (r.kind === 'letter') {
        expect(new Set(r.options).size).toBe(4);
        expect(r.options).toContain(r.answer);
      } else expect(r.shuffled.every((v, k) => v === k)).toBe(false);
    }
  });

  it('plays a letter round and a syllable round and reports the score', async () => {
    const onFinish = vi.fn();
    const user = userEvent.setup();
    renderWithProviders(<PhonicsGame config={CONFIG} onFinish={onFinish} />);
    // round 1: first letter - one wrong try, then right (no point)
    const emoji = screen.getByText(/🐇|🦆|🍎|🐪|🐻/).textContent!;
    const word = CONFIG.first_letter.find((w) => w[1] === emoji)!;
    const wrong = screen.getAllByRole('button', { name: /^الحرف / }).find((b) => b.textContent !== word[2])!;
    await user.click(wrong);
    await user.click(screen.getByRole('button', { name: `الحرف ${word[2]}` }));
    await user.click(screen.getByRole('button', { name: /التالي/ }));
    // round 2: syllables in order (first try)
    for (const s of ['سَ', 'مَ', 'كَة']) await user.click(screen.getByRole('button', { name: `المقطع ${s}` }));
    await user.click(screen.getByRole('button', { name: /التالي/ }));
    expect(onFinish).toHaveBeenCalledWith(expect.objectContaining({ score: 1, max: 2 }));
  });
});

describe('story read-along', () => {
  it('shows the story by sentence, lets the child tap words, and records the reading', async () => {
    const posts: string[] = [];
    mockFetch((url, init) => {
      if (url.endsWith('/api/stories/3')) return { body: { id: 3, title: 'قطّتي', level: 1, emoji: '🐱', source: 'builtin', sentences: ['عندي قطّة صغيرة.', 'القطّة بيضاء.'], words: 5, read: false } };
      if (url.endsWith('/api/stories/3/read')) { posts.push(String(init?.body)); return { body: { points_earned: 10, first_time: true } }; }
      if (url.includes('/api/voice')) return { status: 404, body: {} };
      return { body: {} };
    });
    const user = userEvent.setup();
    renderWithProviders(<Routes><Route path="/app/stories/:id" element={<StoryReader />} /></Routes>, { route: '/app/stories/3' });
    expect(await screen.findByRole('button', { name: 'اسمع بيضاء.' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /اقرأ معي/ })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /خلّصت القصة/ }));
    expect(await screen.findByText('+10 نقطة 🌟')).toBeInTheDocument();
    expect(posts).toEqual([JSON.stringify({ listened: false })]);
  });
});

describe('teacher level check', () => {
  it('walks the ASER ladder (paragraph fails, words pass -> words level) and saves it', async () => {
    const saved: unknown[] = [];
    mockFetch((url, init) => {
      if (url.includes('/api/admin/levels/cards')) return { body: {
        set: 'A', guide: { reading: [], math: [] },
        levels: { reading: [0, 1, 2, 3, 4].map((l) => ({ level: l, ar: ['مبتدئ', 'يعرف الحروف', 'يقرأ كلمات', 'يقرأ فقرة', 'يقرأ قصة'][l], en: '' })), math: [] },
        cards: { letters: ['ب'], words: ['قلم', 'باب'], paragraph: 'هذا بيت سامي.', story: 'قصة.', numbers_1_9: [1], numbers_10_99: [10], subtraction: [[52, 17]], division: [846, 3] },
      } };
      if (url.endsWith('/api/admin/levels') && init?.method === 'POST') { saved.push(JSON.parse(String(init.body))); return { status: 201, body: { id: 1, level: 2, label: 'يقرأ كلمات' } }; }
      if (url.includes('/api/admin/levels/')) return { body: {
        grade: 'الصف الخامس', levels: { reading: [], math: [] }, distribution: { reading: { first: [0, 0, 0, 0, 0], latest: [0, 0, 0, 0, 0] }, math: { first: [0, 0, 0, 0, 0], latest: [0, 0, 0, 0, 0] } },
        students: [{ user_id: 7, name: 'سارة', reading: { first: null, latest: null, checked_at: null, count: 0 }, math: { first: null, latest: null, checked_at: null, count: 0 } }],
      } };
      return { body: {} };
    });
    const user = userEvent.setup();
    renderWithProviders(<LevelCheckPage />, { route: '/admin/class/levels?grade=5' });
    await user.click(await screen.findByRole('button', { name: /📖 قراءة/ }));
    expect(await screen.findByText('هذا بيت سامي.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /ما نجح/ })); // paragraph -> words
    expect(screen.getByText('قلم')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /✓ نجح/ })); // words pass -> level 2
    expect(screen.getByText('يقرأ كلمات')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /احفظ النتيجة/ }));
    await waitFor(() => expect(saved).toEqual([{ student_user_id: 7, domain: 'reading', level: 2, card_set: 'A' }]));
  });
});

describe('parent messages', () => {
  it('shows a message per child with a copy button and the call guide', async () => {
    mockFetch(() => ({ body: {
      grade: 'الصف الخامس', since: '2026-11-20', note: 'رسالة ومكالمة.', call_guide: ['كيف كان الأسبوع؟'],
      messages: [{ user_id: 1, name: 'سارة', lessons_this_week: 2, text: 'السلام عليكم، أهل سارة الكرام 🌱\n🏠 نشاط' }],
    } }));
    const user = userEvent.setup(); // installs its own clipboard
    const writeText = vi.spyOn(navigator.clipboard, 'writeText');
    renderWithProviders(<ParentMessagesPage />, { route: '/admin/class/parents?grade=5' });
    expect(await screen.findByText(/أهل سارة الكرام/)).toBeInTheDocument();
    expect(screen.getByText('كيف كان الأسبوع؟')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^📋 انسخ$/ }));
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('أهل سارة'));
  });
});
