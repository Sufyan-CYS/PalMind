/** Safe corner, journal, reading fluency, safeguarding panel and the care guide. */
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import CareGuide from '../features/admin/CareGuide';
import ClassDashboard from '../features/admin/ClassDashboard';
import { JournalPage, ReadingPage } from '../features/student/support/CarePages';
import SafeCorner from '../features/student/support/SafeCorner';
import { mockFetch, renderWithProviders } from './helpers';

afterEach(() => vi.unstubAllGlobals());

describe('safe corner', () => {
  it('walks through 5-4-3-2-1 grounding step by step', async () => {
    const user = userEvent.setup();
    renderWithProviders(<SafeCorner />);
    await user.click(screen.getByRole('tab', { name: /٥-٤-٣-٢-١/ }));
    await user.click(screen.getByRole('button', { name: 'يلّا نبلّش' }));
    expect(screen.getByText(/عدّ خمس أشياء بتشوفها/)).toBeInTheDocument();
    for (let i = 0; i < 5; i++) await user.click(screen.getByRole('button', { name: 'خلصت ←' }));
    expect(screen.getByText(/رجعت لهون ولهلّق/)).toBeInTheDocument();
  });

  it('names feelings and plays the gentle feelings game (no wrong answers)', async () => {
    const user = userEvent.setup();
    renderWithProviders(<SafeCorner />);
    await user.click(screen.getByRole('tab', { name: /قاموس المشاعر/ }));
    await user.click(screen.getByRole('button', { name: /خايف/ }));
    expect(screen.getByText(/بتنفّس ببطء/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /لعبة: شو حاسس/ }));
    await user.click(screen.getAllByRole('button', { name: /فخور/ })[0]);
    expect(screen.getByRole('status')).toHaveTextContent(/المشاعر طبيعية|ما في شعور غلط/);
  });

  it('opens a hope story', async () => {
    const user = userEvent.setup();
    renderWithProviders(<SafeCorner />);
    await user.click(screen.getByRole('tab', { name: /قصص أمل/ }));
    await user.click(screen.getByRole('button', { name: /زيتونة جدّي/ }));
    expect(screen.getByText(/جذورها عميقة/)).toBeInTheDocument();
  });
});

describe('journal and reading', () => {
  it('saves a journal entry', async () => {
    const posted: unknown[] = [];
    mockFetch((url, init) => {
      if (url === '/api/journal/prompt') return { body: { prompt: 'شو إشي حلو صار معك اليوم؟' } };
      if (url === '/api/journal' && init?.method === 'POST') { posted.push(JSON.parse(String(init.body))); return { status: 201, body: { id: 1, prompt: '', text: 'لعبت', has_drawing: false, created_at: '2026-11-26T10:00:00Z' } }; }
      if (url === '/api/journal') return { body: posted.length ? [{ id: 1, prompt: 'شو إشي حلو صار معك اليوم؟', text: 'لعبت مع أخوي', has_drawing: false, created_at: '2026-11-26T10:00:00Z' }] : [] };
      return { body: {} };
    });
    const user = userEvent.setup();
    renderWithProviders(<JournalPage />);
    expect(await screen.findByText(/شو إشي حلو صار معك اليوم/)).toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: 'النص' }), 'لعبت مع أخوي');
    await user.click(screen.getByRole('button', { name: /احفظ بدفتري/ }));
    expect(await screen.findByText(/حفظنا صفحتك/)).toBeInTheDocument();
    expect(posted[0]).toMatchObject({ text: 'لعبت مع أخوي', drawing_png: null });
  });

  it('lists reading passages with the last result', async () => {
    mockFetch(() => ({ body: [{ id: 3, title: 'بيتنا', text: 'هذا بيتي', words: 2, last: { wcpm: 42, accuracy: 0.9, at: '2026-11-26' } }] }));
    renderWithProviders(<ReadingPage />);
    expect(await screen.findByText(/بيتنا/)).toBeInTheDocument();
    expect(screen.getByText(/42/)).toBeInTheDocument();
  });
});

describe('teacher care tools', () => {
  it('shows safeguarding alerts and marks them followed up', async () => {
    let resolved = false;
    mockFetch((url, init) => {
      if (url === '/api/admin/safeguarding') return { body: resolved ? [] : [{ id: 9, student: 'سارة', user_id: 4, category: 'abuse', excerpt: 'حدا بيضربني', created_at: '2026-11-26T09:00:00Z', resolved: false, note: '' }] };
      if (url.endsWith('/resolve')) { resolved = true; expect(JSON.parse(String(init?.body))).toEqual({ note: 'تواصلت مع المرشد' }); return { body: { ok: true } }; }
      if (url.startsWith('/api/admin/wellbeing')) return { body: { since: '', totals: {}, alerts: [] } };
      return { body: { grade: { number: 1, name_ar: 'الصف الأول', name_en: 'G1' }, skills: [], students: [], remediation_groups: [] } };
    });
    const user = userEvent.setup();
    renderWithProviders(<ClassDashboard />);
    expect(await screen.findByText(/تنبيهات حماية/)).toBeInTheDocument();
    expect(screen.getByText(/ذكر تعرّض لأذى/)).toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: 'ملاحظة' }), 'تواصلت مع المرشد');
    await user.click(screen.getByRole('button', { name: /تمت المتابعة/ }));
    await waitFor(() => expect(screen.queryByText(/تنبيهات حماية/)).not.toBeInTheDocument());
  });

  it('switches the care guide between teachers and parents', async () => {
    const user = userEvent.setup();
    renderWithProviders(<CareGuide />);
    expect(screen.getByText(/انظر - اسمع - اربط/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'لأولياء الأمور' }));
    expect(screen.getByText(/كيف ندعم أطفالنا في البيت/)).toBeInTheDocument();
  });
});

describe('privacy and teacher guide', () => {
  it('tells caregivers what is stored and what is never collected', async () => {
    const { default: PrivacyPage, ConsentForm } = await import('../pages/PrivacyPage');
    renderWithProviders(<PrivacyPage />);
    expect(screen.getByText(/دفترك إلك إنت بس/)).toBeInTheDocument();
    expect(screen.getByText(/لا نحفظ تسجيلات صوت الطفل/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /نموذج موافقة الأهل/ })).toHaveAttribute('href', '/privacy/consent');
    renderWithProviders(<ConsentForm />);
    expect(screen.getByText('نموذج موافقة وليّ الأمر')).toBeInTheDocument();
  });

  it('lists the eight teacher steps with links', async () => {
    const { default: TeacherGuide } = await import('../features/admin/TeacherGuide');
    renderWithProviders(<TeacherGuide />);
    expect(screen.getAllByText(/الخطوة \d/)).toHaveLength(8);
    expect(screen.getByRole('link', { name: /افتح لوحة الصف/ })).toHaveAttribute('href', '/admin/class');
  });
});
