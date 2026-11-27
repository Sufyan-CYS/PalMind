# PalMind · العقل الفلسطيني — Learning Without Boundaries

منصة تعلّم تكيفية **Full-Stack** تعمل **دون إنترنت**: واجهة React على شكل **مدينة متحركة** (ستة مبانٍ للصفوف من الأول حتى السادس، وستة مبانٍ للألعاب)، وصوت باتجاهين (نطق عند الضغط + إجابة بالصوت)،
وخادم FastAPI حقيقي، وقاعدة بيانات SQLite مع Migrations، ومحرك تعلّم تكيفي، وجواز العودة إلى التعلّم، ومختبر بلا مختبر،
وكتب ثلاثية الأبعاد، وألعاب، ومرشد ذكي، ولوحة تحكم للإدارة.

An offline-first, full-stack adaptive learning platform: **React + TypeScript** frontend (animated isometric city — six
buildings for grades 1–6, six game halls, two-way voice), **FastAPI** REST backend, **SQLite** database with **Alembic** migrations.

| | |
|---|---|
| Frontend | React 18, Vite 6, TypeScript, Tailwind CSS 4, React Router, PWA (Workbox), IndexedDB, AR/EN + RTL/LTR |
| Backend | Python 3.11+, FastAPI, Pydantic 2, SQLAlchemy 2, Alembic, PyJWT, PBKDF2 hashing, RBAC |
| Database | SQLite (33 normalised tables, FKs, unique constraints, indexes) |
| Tests | pytest (75), Vitest + Testing Library (36), end-to-end integration script |

Docs: [architecture](docs/architecture.md) · [database schema & ERD](docs/database_schema.md) ·
[API](docs/api_documentation.md) (+ Swagger at `/docs`) · [user guide](docs/user_guide.md) · [testing & evidence](docs/testing.md)

---

## 1. Requirements (Windows)

* **Python 3.11+** (`python --version`) and **Node.js 20+** (`node -v`).
* Put the project in a **short path**, e.g. `C:\PalMind`. Windows' 260-character path limit
  breaks `pip`/`npm` inside very deep folders.

## 2. Quick setup (one command)

```powershell
cd C:\PalMind
powershell -ExecutionPolicy Bypass -File scripts\setup.ps1
```
This creates the Python virtual environment, installs dependencies, **runs the migrations**, loads the
**seed data**, creates the **demo student**, asks you for the **first admin password** (typed hidden, stored hashed),
and installs the frontend packages.

Then start both services:

```powershell
powershell -File scripts\start-dev.ps1
```
Open **http://localhost:5173** · API docs **http://localhost:8000/docs**.

## 3. Manual setup (step by step)

### Backend
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
alembic upgrade head                 # create the SQLite schema (data/database/palmind.db)
python -m app.cli seed               # load curriculum seed data (idempotent)
python -m app.cli create-demo-student
python -m app.cli create-admin --username admin   # prompts for a password (min 10 chars)
uvicorn app.main:app --reload --port 8000
```

### Frontend (second terminal)
```powershell
cd frontend
npm install
npm run dev                          # http://localhost:5173 (proxies /api to :8000)
```

### Check the connection
```powershell
python scripts\integration_check.py
```
(set `$env:PALMIND_ADMIN_PASSWORD` first to include the admin journey).

## 4. Logging in

* **Demo student** (seed data): username `demo.student`, avatar 🦉 *Wise Owl*, symbols ☀️ → 🫒 → 📘 (sun, olive, book), grade 5.
* **Admin**: the account you created with `create-admin` (or on the desktop app's first-run setup page). No default
  admin password exists in the code. **Forgot it?** Admin login → «نسيت كلمة السر؟»: username + one of the 8 one-time
  **recovery codes** (shown once when the account is made, or made anew in Admin → Settings with the current password;
  only salted hashes are stored; wrong codes count towards the lock-out). PalMind is offline, so there is no e-mail/SMS.
  No codes? `python -m app.cli reset-admin-password` (desktop app: Start menu → PalMind → «إعادة تعيين كلمة سر المعلّم»)
  asks for the new password twice without showing it and clears a lock-out.
* New students are created by the admin (Students → Add student): username, grade, avatar and 3–4 secret symbols.

## 5. Offline & classroom (LAN) use

* Everything runs locally; no cloud service or external API is used.
* The browser keeps the last data it loaded (IndexedDB) and **queues quiz/game/lab results** while the
  server is unreachable; they sync automatically (idempotent `client_ref`).
* The production build is a **PWA**: the service worker precaches the app shell.
* **Several devices without internet:** the backend must be hosted on the local network. Run

  ```powershell
  powershell -File scripts\start-lan.ps1
  ```
  It builds the frontend and serves app + API from one FastAPI process on port 8000 for every device on
  the LAN (`http://<server-ip>:8000`). Allow port 8000 in Windows Firewall.
* **One-click portable server:** `python backend\palmind_server.py` (or `PalMind.exe` built with
  `powershell -File scripts\build-portable.ps1` after `pip install pyinstaller==6.11.1`) migrates and seeds the
  database, serves app + API on port 8000 and opens the browser. Copy `dist\PalMind` to a USB stick.
  Admin → 🧰 Tools shows the server address as a QR code for tablets and phones.
* **Windows desktop app:** `powershell -File scripts\build-desktop.ps1` (needs `pip install pyinstaller==6.22.3 pillow`
  and Inno Setup 7) builds `installer\Output\PalMind-Setup.exe` (~690 MB): a per-user install (no admin rights) with
  desktop and Start-menu shortcuts. PalMind opens in its own window (Edge app mode); closing it stops the server.
  It serves this computer only (`127.0.0.1`, port 8710 so it never mixes with a server on 8000); use the portable server above for tablets and phones on the LAN.
  * Inside: offline speech recognition (Whisper small), the Piper voices and Saad's stored lines (played with no
    narrator server, `PALMIND_STORED_VOICE=Saad`). `python -m app.cli voice-bake` (with the Leva server running)
    records every fixed line in Saad's voice: interface text, stories (sentences and words), game words and
    syllables, lesson titles, questions and options (~1,900 lines), so school computers hear Saad without a GPU.
  * On a computer that has Leva-TTS, `data\narrator.json` (`{"python": "...\\tts-venv\\Scripts\\python.exe",
    "script": "...\\leva_server.py", "speaker": "Saad", "port": 8020}`) makes the app start Saad's server itself
    (and stop it on exit), so every new sentence is spoken by Saad as well. Not inside: Ollama + Qwen2.5/Gemma (install Ollama for the smart
    mentor; the app starts it if installed) and Whisper large-v3-turbo.
  * First run opens **/setup** to create the teacher/admin account (and an optional demo student). The setup page
    works only while no admin exists and only from the computer itself; requests through a proxy or tunnel are refused.
  * **«شارك مع الصف» (share with the class):** Admin → 🧰 Tools → 📡 opens the app to phones and tablets on the same
    Wi-Fi (a second server on `0.0.0.0:8711`, shown as a QR code); one more click, or closing the app, stops it.
    Windows may ask once to allow it through the firewall (private networks).
  * **Smart mentor on school computers:** the setup file's optional task «المرشد الذكي» runs
    `mentor\install-mentor.ps1`: it installs Ollama (signature checked) and `qwen2.5:3b` (~1.9 GB) for modest
    computers. Offline: `powershell -File scripts\make-mentor-pack.ps1` builds `installer\Output\mentor-pack`
    (OllamaSetup.exe + the model in Ollama's folder layout); put it next to PalMind-Setup.exe and nothing is
    downloaded. The app uses `qwen2.5:7b` when present, else `qwen2.5:3b`; a Start-menu shortcut reruns the setup.
  * Each voice library is checked in a separate process at start-up and switched off if it fails, so a broken
    voice never stops the app. Logs: `data\logs\desktop.log`. Uninstalling keeps `data\database` (the school's data).
* **Raspberry Pi:** `bash scripts/raspberry-pi-setup.sh` installs PalMind as a boot-time service
  (written for Raspberry Pi OS Bookworm 64-bit; *not yet tested on real Pi hardware*; use `qwen2.5:3b` there).
* **Backups of the school's data:** PalMind copies its database to `data\backups` at start-up and then once a
  day (SQLite online backup, consistent while in use; the newest 14 are kept). Admin → 🧰 Tools → 🛟 makes a copy
  now, saves one onto a plugged-in USB stick (`PalMind-Backups` folder), downloads one, or restores one after an
  integrity and version check; restoring first saves the current data as a `before-restore` copy.
  `PALMIND_AUTO_BACKUP=0` turns the automatic copies off, `PALMIND_BACKUP_DIR` moves them. Copies on a USB stick are
  **encrypted with a password** (AES-256-GCM, key from scrypt; `.db.enc`), so a lost stick does not expose children's
  data; restoring one asks for its password, and a wrong password or a changed file is refused.
* **Literacy & family tools (Admin → 🗺️ Class):** 📋 a two-minute one-to-one **level check** modelled on ASER /
  Teaching at the Right Level (reading: letters → words → paragraph → story; maths: 1-9 → 10-99 → subtraction →
  division; card sets A/B for before/after; class distribution «أول فحص / الآن»), and 💬 **weekly parent messages**
  per child (this week's lessons, reading level, a ten-minute home activity) to copy into WhatsApp/SMS, with a
  five-minute call guide. No parent phone numbers are stored.
* **Leveled stories «اقرأ معي»:** 10 built-in stories at 4 levels; the narrator reads sentence by sentence while the
  sentence lights up, and a tap on any word says it. The suggested shelf follows the child's latest reading level.
  Teachers add stories in Admin → 📖 Stories (the local AI can draft one for review).
* **Mentor answers only from PalMind (RAG, offline):** `app/services/knowledge.py` indexes lesson text, tips,
  examples, question explanations, books, stories and labs (the child's grade and below) and searches them with
  BM25 on normalised Arabic (definite article, broken plurals, Palestinian forms such as بجمع/بتعمل/بالخلية).
  A strict gate sends questions PalMind does not cover to a polite "not in your lessons" without the model. The
  local model gets numbered sources and must return JSON with a sentence quoted from one of them; the quote is
  checked against that source, every number in the answer must come from the sources, and most of its words
  too. Otherwise the mentor answers with the source passage itself. The source is shown under each answer.
* **Power save «وضع توفير الطاقة» (🔋 in the student header):** the light 2D city instead of 3D, no decorative
  animations, a dimmer picture. "Auto" (default) switches it on at 30% battery or less when not charging (where the
  browser can read the battery). Devices report battery / charging / power-save every 5 minutes; Admin → 🗺️ Class →
  🔋 «أجهزة الصف» lists them with low batteries first. A web page cannot change the real screen brightness: the dim
  layer helps OLED screens, the 2D city and still screens help every device.
* **«اسمع وركّب» (grades 1-2 Arabic):** phonological awareness game: hear a word, pick its first letter; hear a word,
  build it from its syllables.
* **USB sync between servers:** Admin → 🧰 Tools → export a `palmind-sync*.json` file (students, passport,
  lesson/skill progress, memorisation, placement, mood check-ins), import it on another server. Matching is by
  username and stable content keys; importing twice changes nothing; a checksum rejects damaged/edited files.
* **QR progress card:** Student → passport shows a QR card (no secrets inside); a teacher scans it in Admin → Tools.

## 6. Local AI & two-way voice (all offline)

Everything below runs on the PalMind server itself. No cloud service is used and no student data
leaves the machine. Each part is optional: if it is missing, PalMind falls back automatically.
Check what is active with `GET /api/ai/status`.

| Part | What it does | Model / size |
|---|---|---|
| **Smart mentor** | natural Arabic/English answers grounded in the student's own lessons and progress; "🤖 Explain it" on wrong quiz answers; AI-drafted questions for teachers (saved only after review) | Ollama + `qwen2.5:7b` (4.7 GB, needs ~8 GB RAM/VRAM) or `qwen2.5:3b` (1.9 GB) for weaker servers |
| **Natural voice (speak on press)** | press 🔈: every button, option, question and mentor reply is read aloud with a natural voice served by the server, so tablets without Arabic voices also speak | Piper `ar_JO-kareem-medium` + `en_US-lessac-medium` (63 MB each) |
| **Voice answers** | 🎤 in quizzes and in the mentor: say the option text, number ("الثاني", "رقم 3") or letter ("ب") | faster-whisper `small` (~480 MB) |

### Install (one time, needs internet once)
```powershell
# 1) language model - install Ollama from https://ollama.com, then:
ollama pull qwen2.5:7b          # or: ollama pull qwen2.5:3b  (then set $env:PALMIND_OLLAMA_MODEL="qwen2.5:3b")

# 2) voice in both directions
cd backend
.\.venv\Scripts\pip install -r requirements-voice.txt
.\.venv\Scripts\python -m app.cli download-voice-model --size small
.\.venv\Scripts\python -m app.cli download-tts-voices
```
Ollama must be running (its tray app starts with Windows, or run `ollama serve`). The backend loads the
model in the background at start-up so the first question is fast.

### Safety for children
* The mentor answers only from the student's lessons. Questions outside the curriculum (e.g. "capital of
  France?") get a fixed safe reply and are never sent to the model.
* Replies are checked: a reply in the wrong language (Qwen sometimes drifts into Chinese) is cut back to its
  complete Arabic sentences, retried, or replaced by the rule-based answer.
* Every mentor conversation is stored and visible to the admin (Students → 📈 → Mentor conversations).
* AI-drafted questions are never saved automatically; a teacher reviews and presses **Add**.
* A 7B model can still make factual mistakes. Explanations are labelled "Local AI", and the teacher's own
  explanation is always shown above them.

### 3D city, welcome & guide, pop-up book
* **3D city:** on devices with WebGL the city is real 3D (three.js / React Three Fiber): lit windows with
  bloom glow, shadows, moving students and buses, a camera that flies into any building. Weak or old devices
  automatically get the animated 2D city; the **2D/3D** button in the student city switches manually. Quality
  drops automatically (no bloom, lower resolution) if the frame rate falls.
* **Welcome & guide:** the first visit shows an animated welcome in Palestinian dialect (spoken after the
  visitor presses «يلّا نبلّش»), then a guide mascot points at «دخول الطالب» and walks the child through the
  login steps with a pulsing ring, a bouncing hand and spoken lines. The ❔ button replays it.
* **Voice quality:** the Piper voice is slowed slightly for children, sentences get natural pauses and soft
  fades, emojis/symbols are removed before speaking, and spoken lines are written in Palestinian dialect.
* **Pop-up science book** («كتاب العلوم المنبثق») is a lab (Lab-without-a-Lab → 📖). Its three.js, GSAP and
  Amiri / Aref Ruqaa fonts are stored in `frontend/public/books/science-popup/`, so it works offline.

### Grade 1 textbooks, recitation, practical labs, cartoon videos
* **Grade 1 = the real books (part 1):** لغتنا الجميلة (18 letter lessons + reviews), الرياضيات (numbers 1-20,
  comparing, adding, subtracting, measuring), English for Palestine 1A (7 units), التربية الإسلامية (14 lessons) and
  التنشئة الوطنية (10 lessons), built by `backend/app/database/grade1.py`. Existing databases get it with
  `python -m app.cli seed` (old grade-1 sample lessons are replaced; a backup is advised).
* **تسميع (recitation):** Student → 🎙️ التسميع. Learn mode hides words gradually; recite mode records the child,
  Whisper transcribes locally, and every word is marked correct / wrong / missing. Memorisation levels 0-5 with
  spaced review dates. Quran is never read by a synthetic voice: teachers upload a recorded recitation
  (`POST /api/admin/recitations/{id}/audio`).
* **Practical labs:** letter tracing (canvas, coverage + accuracy), ten-frame counting (build / add / subtract),
  senses & environment sorting - next to the pop-up science book.
* **Cartoon lesson videos:** every lesson plays an animated cartoon (Hakeem the owl, Noor and Sami) with scenes,
  props, subtitles and the local narration voice; older lessons are converted automatically.
### Return-to-school support (مدرسة بعد انقطاع)
* **اختبار العودة (placement):** short adaptive test per core subject (Arabic, Maths, English). It searches the
  grade levels from the enrolled grade down (2 correct = pass, 2 wrong = fail, max 10 questions) and stores the
  level actually mastered. A gap **opens the lower-grade lessons of that subject** to the student, adds them to the
  learning path and shows a catch-up plan. Answers are graded on the server only.
* **Wellbeing:** a daily one-tap mood check-in ("كيف حاسس اليوم؟") and a guided breathing corner (🌬️) with
  Hakeem's dialect voice. Teachers see weekly mood totals and a gentle alert after 3+ low days. *No diagnosis.*
* **Class olive tree:** a shared goal for the whole grade; it grows in 6 stages with everyone's points.
* **Teacher class view (Admin → 🗺️):** skill-mastery heatmap per grade, support groups per weak skill, printable
  worksheets with an answer key.
* **Notebook photo check:** in lessons and the tracing lab the child photographs the notebook; **Gemma 3 4B**
  (local, via Ollama) gives short dialect feedback and stars. A server-side check stops praise for the wrong
  letter/number, and the language guard applies. Hidden when the vision model is not installed.
* **PDF → lesson drafts (Admin → 🧰):** upload a textbook PDF, choose 1-6 pages, the local model drafts a lesson
  (explanation, cartoon lines, questions); the teacher edits it and saves it **unpublished**. Scanned pages
  without a text layer are flagged.

* **Source code:** private GitHub repository `Sufyan-CYS/PalMind`; every change is committed and pushed.

## 7. Tests

```powershell
cd backend;  .\.venv\Scripts\python -m pytest -v      # 100 tests: unit, API, auth, RBAC, DB integrity, voice, local AI, support, sync
cd frontend; npm test                                  # 52 tests: components, interactions, API/offline layer, voice, local AI, guide, support
python scripts\integration_check.py                    # 21 end-to-end checks against running servers
```
Latest outputs: `docs/test-reports/`.

## 8. Configuration (environment variables)

| Variable | Default | |
|---|---|---|
| `PALMIND_DATABASE_URL` | `sqlite:///data/database/palmind.db` | database location |
| `PALMIND_SECRET_KEY` | generated once into `data/database/.secret_key` | JWT signing key (never committed) |
| `PALMIND_TOKEN_MINUTES` | `480` | session length |
| `PALMIND_COOKIE_SECURE` | `0` | set `1` when served over HTTPS |
| `PALMIND_CORS_ORIGINS` | localhost:5173,… | allowed dev origins |
| `PALMIND_MEDIA_DIR` | `data/content/media` | uploaded videos/images |
| `PALMIND_WHISPER_SIZE` | best downloaded | force a speech model size (`tiny`, `base`, `small`) |
| `PALMIND_OLLAMA_URL` | `http://127.0.0.1:11434` | Ollama server |
| `PALMIND_OLLAMA_MODEL` | `qwen2.5:7b` | local language model (mentor, drafts) |
| `PALMIND_OLLAMA_VISION_MODEL` | `gemma3:4b` | notebook photo check |
| `PALMIND_ROOT` | repository folder | data/app location (set by the portable server) |
| `PALMIND_AI_WARMUP` | `1` | pre-load the model at start-up |

## 9. Project structure

```
PalMind/
├── frontend/            React + Vite + TS (src/components/city = the animated city)
│   └── src/{components,pages,layouts,features/{student,admin},services,hooks,context,i18n,styles,test}
├── backend/
│   ├── app/{api/routes,core,models,schemas,services,database,auth,adaptive_learning}, main.py, cli.py
│   ├── migrations/      Alembic
│   └── tests/           pytest
├── data/{database,content}   SQLite file (git-ignored) · curriculum seed JSON · local media
├── docs/                architecture, ERD, API, user guide, testing + reports
└── scripts/             setup / start / LAN / integration check
```

> **Seed data:** the lessons, questions, books and labs in `data/content/curriculum.json` (and the
> generated math lessons with computed answers) are prototype test content, clearly labelled as such.
> The logo assets in `frontend/src/assets` are cropped from the provided PalMind brand sheet.
