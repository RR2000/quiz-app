// quiz-app: the screens. Hash routes (they work the same in Safari and in the app added to the home screen, where
// there is no browser back button: every screen has its own way back).
//   #/                         home: the subjects
//   #/s/<subject>              a subject: training, exam, mistakes, saved questions, progress
//   #/s/<subject>/topics       training by section or topic
//   #/s/<subject>/progress     progress by topic, exams
//   #/s/<subject>/exam         before an exam simulation
//   #/q/<id>                   a quiz (training, review, saved, exam)
//   #/r/<id>                   results of a quiz with every question
//   #/admin                    error reports (admins)
import { api, ApiError } from './api.js';
import { announce, fmtDate, fmtNum, h, icon } from './dom.js';
import { choiceContent, choiceName, figure, rich } from './render.js';

const view = document.getElementById('view');
const backBtn = document.getElementById('back');
const brand = document.getElementById('brand');
const barTitle = document.getElementById('bar-title');
const KEYS = ['A', 'B', 'C', 'D', 'E'];
const many = (n, one, more) => `${n} ${n === 1 ? one : more}`;
const state = { me: null, catalog: null, timer: null, renderId: 0 };

// ---------------------------------------------------------------- frame
function frame({ title, back = null, barText = '', dock = false }) {
  stopTimer();
  document.title = title ? `${title} · Quiz` : 'Quiz';
  backBtn.hidden = !back;
  brand.hidden = !!back;
  backBtn.onclick = back ? () => { location.hash = back; } : null;
  barTitle.textContent = barText;
  view.className = dock ? 'has-dock' : '';
  view.replaceChildren();
  document.querySelectorAll('.dock').forEach((d) => d.remove());
  window.scrollTo(0, 0);
  return ++state.renderId;
}

function focusTitle() {
  const t = view.querySelector('h1');
  if (t) { t.setAttribute('tabindex', '-1'); t.focus({ preventScroll: true }); }
}

function dockBar(...buttons) {
  const d = h('div', { class: 'dock' }, h('div', { class: 'dock__in' }, buttons));
  document.body.append(d);
  return d;
}

function loading(text = 'Caricamento...') {
  view.replaceChildren(h('div', { class: 'loading', role: 'status' }, h('span', { class: 'ds-spinner', 'aria-hidden': 'true' }), ' ', text));
}

function alertBox(kind, title, text) {
  return h('div', { class: `ds-alert ds-alert--${kind}`, role: kind === 'error' ? 'alert' : null },
    icon(kind === 'success' ? 'check' : kind === 'error' ? 'cross' : 'info'),
    h('p', {}, h('strong', {}, title), text ? ' ' + text : ''));
}

function showError(err, retry) {
  if (err instanceof ApiError && err.status === 401) { renderLogin(); return; }
  frame({ title: 'Errore', back: '#/' });
  view.append(h('h1', { class: 'page-title' }, 'Qualcosa non va'),
    alertBox('error', 'Errore.', err.message || 'Riprova tra poco.'),
    h('div', { class: 'foot' }, retry ? h('button', { class: 'ds-btn ds-btn--primary', type: 'button', onclick: retry }, 'Riprova') : null,
      h('a', { class: 'ds-btn ds-btn--secondary', href: '#/' }, 'Torna all\'inizio')));
  focusTitle();
}

function confirmSheet({ title, text, ok, cancel = 'Annulla', danger = false }) {
  return new Promise((resolve) => {
    const dlg = h('dialog', { 'aria-labelledby': 'dlg-title' });
    const done = (v) => { dlg.close(); dlg.remove(); resolve(v); };
    dlg.append(h('div', { class: 'sheet' },
      h('h2', { id: 'dlg-title' }, title), text ? h('p', {}, text) : null,
      h('div', { class: 'sheet__actions' },
        h('button', { class: 'ds-btn ds-btn--secondary', type: 'button', onclick: () => done(false) }, cancel),
        h('button', { class: `ds-btn ${danger ? 'ds-btn--secondary' : 'ds-btn--primary'}`, type: 'button', onclick: () => done(true) }, ok))));
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); done(false); });
    document.body.append(dlg);
    dlg.showModal();
  });
}

function subjectOf(key) { return state.catalog.find((s) => s.key === key); }

function topicLabel(subject, section, topic) {
  const sec = subject.sections.find((s) => s.key === section);
  const t = sec && sec.topics.find((x) => x.key === topic);
  return t ? t.label : topic;
}

function sectionLabel(subject, section) {
  const sec = subject.sections.find((s) => s.key === section);
  return sec ? sec.label : section;
}

function row({ href, onclick, iconName, title, meta, trail, primary = false }) {
  const inner = [
    h('span', { class: 'row__icon' }, icon(iconName)),
    h('span', { class: 'row__main' }, h('span', { class: 'row__title' }, title), meta ? h('span', { class: 'row__meta' }, meta) : null),
    h('span', { class: 'row__trail' }, trail || null, icon('next')),
  ];
  const cls = 'row' + (primary ? ' row--primary' : '');
  return h('li', {}, href ? h('a', { class: cls, href }, inner) : h('button', { class: cls, type: 'button', onclick }, inner));
}

function meter(label, right, answered, recent) {
  const acc = recent === null || recent === undefined ? null : recent;
  const level = acc === null ? null : acc < 0.5 ? 'low' : acc < 0.8 ? 'mid' : 'high';
  const value = answered ? `${right} su ${answered} giuste` + (answered >= 4 && acc !== null ? ` · ultime ${Math.round(acc * 100)}%` : '') : 'mai provato';
  return h('div', { class: 'meter' },
    h('span', { class: 'meter__label' }, label), h('span', { class: 'meter__value' }, value),
    h('span', { class: 'meter__bar', 'aria-hidden': 'true' }, h('span', { 'data-level': level, style: { width: `${Math.round((acc || 0) * 100)}%` } })));
}

async function start(body, busyBtn) {
  if (busyBtn) { busyBtn.setAttribute('aria-busy', 'true'); busyBtn.disabled = true; }
  try {
    const q = await api.create(body);
    location.hash = `#/q/${q.id}`;
  } catch (e) {
    if (busyBtn) { busyBtn.removeAttribute('aria-busy'); busyBtn.disabled = false; }
    if (e instanceof ApiError && e.code === 'empty') { announce(e.message, true); toast(e.message); return; }
    showError(e);
  }
}

function toast(text) {
  const t = h('div', { class: 'ds-alert ds-alert--info', role: 'status', style: { margin: 'var(--space-3) 0' } }, icon('info'), h('p', {}, text));
  view.prepend(t);
  window.scrollTo({ top: 0, behavior: 'smooth' });
  setTimeout(() => t.remove(), 6000);
}

// ---------------------------------------------------------------- sign-in
function renderLogin() {
  frame({ title: 'Entra' });
  const params = new URLSearchParams(location.search);
  const why = params.get('login');
  const messages = {
    'not-invited': ['Account non abilitato.', 'Questo account non può ancora usare il quiz: chiedi a Raoul di abilitarlo.'],
    expired: ['Accesso scaduto.', 'Ci hai messo un po\': riprova.'],
    failed: ['Accesso non riuscito.', 'Riprova tra un momento.'],
    unavailable: ['Accesso non disponibile.', 'Il servizio di accesso non risponde: riprova tra poco.'],
  };
  const next = location.hash && location.hash !== '#/' ? '/' + location.hash : '/';
  view.append(h('div', { class: 'login' },
    h('img', { src: '/icons/icon-192.png', alt: '' }),
    h('h1', {}, 'Quiz'),
    h('p', { class: 'lead' }, 'Allenati per il TOLC-PSI e per l\'esame di Informatica, come con i quiz della patente.'),
    messages[why] ? alertBox(why === 'not-invited' ? 'warning' : 'error', ...messages[why]) : null,
    h('a', { class: 'ds-btn ds-btn--primary', href: '/auth/login?with=google&next=' + encodeURIComponent(next) }, 'Entra con Google'),
    h('a', { class: 'ds-btn ds-btn--ghost', href: '/auth/login?next=' + encodeURIComponent(next) }, 'Altri modi di accesso'),
    h('p', { class: 'ds-muted' }, 'L\'accesso resta attivo su questo telefono: non dovrai rifarlo ogni volta.')));
  focusTitle();
}

// ---------------------------------------------------------------- home
async function renderHome() {
  const id = frame({ title: 'Quiz' });
  loading();
  try {
    const stats = await Promise.all(state.catalog.map((s) => api.stats(s.key)));
    if (id !== state.renderId) return;
    view.replaceChildren();
    const first = (state.me.name || '').split(' ')[0];
    view.append(h('h1', { class: 'page-title' }, first ? `Ciao ${first}!` : 'Ciao!'),
      h('p', { class: 'lead' }, 'Scegli cosa allenare.'));
    const list = h('div', { class: 'stack' });
    state.catalog.forEach((s, i) => {
      const st = stats[i];
      const answered = st.sections.reduce((a, x) => a + x.answered, 0);
      const right = st.sections.reduce((a, x) => a + x.right, 0);
      const facts = h('div', { class: 'facts' },
        answered ? h('span', { class: 'ds-badge ds-badge--neutral' }, `${right}/${answered} giuste`) : h('span', { class: 'ds-badge ds-badge--neutral' }, 'Da iniziare'),
        st.review_count ? h('span', { class: 'ds-badge ds-badge--warning' }, icon('redo'), `${many(st.review_count, 'errore', 'errori')} da ripassare`) : null,
        st.exams.length && st.exams[0].score !== null ? h('span', { class: 'ds-badge ds-badge--info' }, icon('exam'), `Ultima simulazione ${fmtNum(st.exams[0].score)}`) : null);
      list.append(h('a', { class: 'subject-card', href: `#/s/${s.key}` },
        h('div', { class: 'ds-card' }, h('h2', {}, s.label), h('p', { class: 'ds-muted' }, s.description), facts)));
    });
    view.append(list, h('div', { class: 'foot' },
      state.me.admin ? h('a', { class: 'ds-btn ds-btn--ghost', href: '#/admin' }, icon('flag'), 'Segnalazioni') : null,
      h('button', { class: 'ds-btn ds-btn--ghost', type: 'button', onclick: logout }, icon('out'), 'Esci')));
    focusTitle();
  } catch (e) { showError(e, renderHome); }
}

async function logout() {
  const ok = await confirmSheet({ title: 'Vuoi uscire?', text: 'Le risposte e i progressi restano salvati nel tuo account.', ok: 'Esci' });
  if (!ok) return;
  try {
    const r = await api.logout();
    location.href = r.redirect || '/';
  } catch { location.href = '/'; }
}

// ---------------------------------------------------------------- subject
async function renderSubject(key) {
  const s = subjectOf(key);
  if (!s) { location.hash = '#/'; return; }
  const id = frame({ title: s.label, back: '#/', barText: s.label });
  loading();
  try {
    const [st, hist] = await Promise.all([api.stats(key), api.history(key)]);
    if (id !== state.renderId) return;
    view.replaceChildren();
    view.append(h('h1', { class: 'page-title' }, s.label), h('p', { class: 'lead' }, s.description));
    const open = hist.quizzes.filter((q) => !q.finished && q.answered < q.total);
    if (open.length) {
      view.append(h('h2', { class: 'section-title' }, 'Da finire'),
        h('ul', { class: 'rows' }, open.slice(0, 3).map((q) => row({
          href: `#/q/${q.id}`, iconName: q.mode === 'exam' ? 'clock' : 'redo', title: q.title,
          meta: `${q.answered} di ${q.total} risposte · ${fmtDate(q.created_at)}`,
        }))));
    }
    view.append(h('h2', { class: 'section-title' }, 'Allenati'),
      h('ul', { class: 'rows' },
        row({ onclick: (e) => start({ subject: key, mode: 'train', count: 10 }, e.currentTarget), iconName: 'target', primary: true,
          title: 'Allenamento mirato', meta: '10 domande, prima gli argomenti dove sbagli di più. Soluzione subito dopo ogni risposta.' }),
        row({ href: `#/s/${key}/topics`, iconName: 'list', title: 'Per argomento', meta: 'Scegli una sezione o un argomento' }),
        row({ onclick: (e) => start({ subject: key, mode: 'review', count: 20 }, e.currentTarget), iconName: 'redo',
          title: 'Ripassa gli errori', meta: st.review_count ? `${many(st.review_count, 'domanda sbagliata', 'domande sbagliate')} da rifare` : 'Nessun errore da ripassare',
          trail: st.review_count ? h('span', { class: 'ds-badge ds-badge--warning' }, String(st.review_count)) : null }),
        row({ onclick: (e) => start({ subject: key, mode: 'saved', count: 30 }, e.currentTarget), iconName: 'star',
          title: 'Domande salvate', meta: st.saved_count ? many(st.saved_count, 'domanda', 'domande') : 'Salva una domanda con la stella per ritrovarla qui' })),
      h('h2', { class: 'section-title' }, 'Esame'),
      h('ul', { class: 'rows' },
        row({ href: `#/s/${key}/exam`, iconName: 'exam', title: s.exam.label, meta: s.exam.note }),
        row({ href: `#/s/${key}/progress`, iconName: 'chart', title: 'Progressi', meta: 'Come vai in ogni argomento e nelle simulazioni' })));
    if (st.exams.length) {
      view.append(h('h2', { class: 'section-title' }, 'Ultime simulazioni'),
        h('ul', { class: 'rows' }, st.exams.slice(0, 5).map((e) => row({
          href: `#/r/${e.id}`, iconName: 'exam', title: `Punteggio ${fmtNum(e.score ?? 0)}`, meta: fmtDate(e.created_at) }))));
    }
    if (s.links.length) {
      view.append(h('h2', { class: 'section-title' }, 'Materiale ufficiale'),
        h('div', { class: 'links' }, s.links.map((l) => h('a', { href: l.url, target: '_blank', rel: 'noopener' }, l.label, ' ', icon('link', 'ext')))));
    }
    focusTitle();
  } catch (e) { showError(e, () => renderSubject(key)); }
}

async function renderTopics(key) {
  const s = subjectOf(key);
  const id = frame({ title: 'Per argomento', back: `#/s/${key}`, barText: s.label });
  loading();
  try {
    const st = await api.stats(key);
    if (id !== state.renderId) return;
    view.replaceChildren(h('h1', { class: 'page-title' }, 'Per argomento'),
      h('p', { class: 'lead' }, '10 domande alla volta, con la soluzione subito dopo ogni risposta. Il livello sale quando rispondi bene.'));
    st.sections.forEach((sec) => {
      view.append(h('h2', { class: 'section-title' }, sec.label),
        h('ul', { class: 'rows' },
          sec.topics.length > 1 ? row({ onclick: (e) => start({ subject: key, mode: 'train', section: sec.key, count: 10 }, e.currentTarget),
            iconName: 'grid', title: 'Tutta la sezione', meta: sec.answered ? `${sec.right}/${sec.answered} giuste` : 'Domande da tutti gli argomenti' }) : null,
          sec.topics.map((t) => row({
            onclick: (e) => start({ subject: key, mode: 'train', section: sec.key, topic: t.key, count: 10 }, e.currentTarget),
            iconName: 'book', title: t.label,
            meta: t.answered ? `${t.right}/${t.answered} giuste · livello ${t.level} di 3` : 'Mai provato',
          }))));
    });
    focusTitle();
  } catch (e) { showError(e, () => renderTopics(key)); }
}

async function renderProgress(key) {
  const s = subjectOf(key);
  const id = frame({ title: 'Progressi', back: `#/s/${key}`, barText: s.label });
  loading();
  try {
    const st = await api.stats(key);
    if (id !== state.renderId) return;
    view.replaceChildren(h('h1', { class: 'page-title' }, 'Progressi'));
    const all = st.sections.flatMap((sec) => sec.topics.map((t) => ({ ...t, section: sec.label })));
    const weak = all.filter((t) => t.answered >= 3 && t.recent_accuracy !== null && t.recent_accuracy < 0.6)
      .sort((a, b) => a.recent_accuracy - b.recent_accuracy);
    const answered = all.reduce((a, t) => a + t.answered, 0);
    if (!answered) view.append(h('div', { class: 'ds-empty' }, icon('chart'), h('p', { class: 'ds-empty__title' }, 'Ancora nessuna risposta'),
      h('p', {}, 'Fai un allenamento: qui vedrai come vai in ogni argomento.')));
    if (weak.length) {
      view.append(h('h2', { class: 'section-title' }, 'Argomenti da ripassare'),
        h('div', { class: 'ds-card stack' }, weak.slice(0, 5).map((t) => meter(`${t.label} (${t.section})`, t.right, t.answered, t.recent_accuracy))));
    }
    st.sections.forEach((sec) => {
      view.append(h('h2', { class: 'section-title' }, sec.label),
        h('div', { class: 'ds-card stack' }, sec.topics.map((t) => meter(t.label, t.right, t.answered, t.recent_accuracy))));
    });
    if (st.exams.length) {
      view.append(h('h2', { class: 'section-title' }, 'Simulazioni'),
        h('ul', { class: 'rows' }, st.exams.map((e) => row({ href: `#/r/${e.id}`, iconName: 'exam', title: `Punteggio ${fmtNum(e.score ?? 0)}`, meta: fmtDate(e.created_at) }))));
    }
    focusTitle();
  } catch (e) { showError(e, () => renderProgress(key)); }
}

function renderExamIntro(key) {
  const s = subjectOf(key);
  frame({ title: s.exam.label, back: `#/s/${key}`, barText: s.label });
  const total = s.exam.blocks.reduce((a, b) => a + b.count, 0);
  const minutes = s.exam.blocks.reduce((a, b) => a + b.minutes, 0);
  const sc = s.exam.scoring;
  view.append(h('h1', { class: 'page-title' }, s.exam.label),
    h('p', { class: 'lead' }, `${total} domande in ${minutes} minuti. ${s.exam.note}`),
    h('div', { class: 'ds-card' }, h('table', { class: 'ds-table blocks' },
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Sezione'), h('th', { scope: 'col', class: 'ds-num' }, 'Domande'), h('th', { scope: 'col', class: 'ds-num' }, 'Minuti'))),
      h('tbody', {}, s.exam.blocks.map((b) => h('tr', {}, h('td', {}, b.label), h('td', { class: 'ds-num' }, b.count), h('td', { class: 'ds-num' }, b.minutes)))))),
    h('h2', { class: 'section-title' }, 'Punteggio'),
    h('p', {}, `Giusta ${fmtNum(sc.right) > 0 ? '+' : ''}${fmtNum(sc.right)}, sbagliata ${fmtNum(sc.wrong)}, non data ${fmtNum(sc.blank)}. ` +
      (sc.wrong < 0 ? 'Se non sai, conviene lasciare in bianco piuttosto che tirare a caso.' : 'Nessuna penalità: rispondi a tutto.')),
    h('p', { class: 'ds-muted' }, 'I risultati e le soluzioni arrivano alla fine. Il tempo parte quando premi "Inizia".'));
  const btn = h('button', { class: 'ds-btn ds-btn--primary', type: 'button' }, 'Inizia la simulazione');
  btn.onclick = () => start({ subject: key, mode: 'exam' }, btn);
  view.className = 'has-dock';
  dockBar(btn);
  focusTitle();
}

// ---------------------------------------------------------------- quiz
async function renderQuiz(qid) {
  const id = frame({ title: 'Quiz', dock: true });
  loading();
  let quiz;
  try { quiz = await api.quiz(qid); } catch (e) { showError(e, () => renderQuiz(qid)); return; }
  if (id !== state.renderId) return;
  if (quiz.finished) { location.replace(`#/r/${qid}`); return; }
  if (quiz.mode === 'exam') examFlow(quiz, id); else trainFlow(quiz, id);
}

function questionBody(item, s, { passageOpen, onPassageToggle, showTopic = true }) {
  const parts = [];
  if (item.passage) {
    const pid = 'passage-' + item.position;
    const toggle = h('button', { class: 'passage__toggle', type: 'button', 'aria-expanded': String(passageOpen), 'aria-controls': pid },
      h('span', {}, item.passage_title ? `Testo: ${item.passage_title}` : 'Testo da leggere'), icon('next'));
    toggle.querySelector('svg').style.transform = passageOpen ? 'rotate(270deg)' : 'rotate(90deg)';
    const text = h('div', { class: 'passage__text', id: pid, hidden: !passageOpen }, item.passage.split('\n').map((p) => h('p', {}, p)));
    toggle.onclick = () => {
      const open = toggle.getAttribute('aria-expanded') !== 'true';
      toggle.setAttribute('aria-expanded', String(open));
      text.hidden = !open;
      toggle.querySelector('svg').style.transform = open ? 'rotate(270deg)' : 'rotate(90deg)';
      onPassageToggle(open);
    };
    parts.push(h('div', { class: 'ds-card passage' }, toggle, text));
  }
  if (showTopic) parts.push(h('p', { class: 'ds-eyebrow' }, topicLabel(s, item.section, item.topic)));
  const prompt = rich(item.prompt, 'prompt');
  prompt.id = 'prompt';
  parts.push(prompt, figure(item.figure));
  return parts;
}

function choiceButtons(item, { selected, reveal, onPick }) {
  return h('ul', { class: 'choices', 'aria-labelledby': 'prompt' }, item.choices.map((c, i) => {
    let result = null;
    let mark = null;
    if (reveal) {
      if (i === item.answer) { result = 'right'; mark = h('span', { class: 'choice__mark' }, icon('check'), i === item.choice ? 'Giusta' : 'Era questa'); }
      else if (i === item.choice) { result = 'wrong'; mark = h('span', { class: 'choice__mark' }, icon('cross'), 'La tua'); }
    }
    const btn = h('button', {
      class: 'choice', type: 'button', 'data-result': result, 'aria-pressed': reveal ? null : String(selected === i),
      disabled: reveal || null,
    }, h('span', { class: 'choice__key' }, KEYS[i]), h('span', { class: 'choice__text' }, choiceContent(c)), mark);
    if (!reveal) btn.onclick = () => onPick(i);
    return h('li', {}, btn);
  }));
}

function itemTools(item, quizSubject) {
  const save = h('button', { class: 'ds-btn ds-btn--secondary', type: 'button', 'aria-pressed': String(!!item.saved) },
    icon('star'), item.saved ? 'Salvata' : 'Salva');
  save.onclick = async () => {
    const on = save.getAttribute('aria-pressed') !== 'true';
    try {
      await api.bookmark(item.id, on);
      item.saved = on;
      save.setAttribute('aria-pressed', String(on));
      save.lastChild.textContent = on ? 'Salvata' : 'Salva';
      announce(on ? 'Domanda salvata' : 'Domanda tolta dalle salvate');
    } catch (e) { announce(e.message, true); }
  };
  const report = h('button', { class: 'ds-btn ds-btn--ghost', type: 'button', onclick: () => reportSheet(item) }, icon('flag'), 'Segnala errore');
  return h('div', { class: 'tools' }, save, report);
}

function reportSheet(item) {
  const dlg = h('dialog', { 'aria-labelledby': 'rep-title' });
  const area = h('textarea', { id: 'rep-text', maxlength: '2000', required: true, placeholder: 'Per esempio: la risposta giusta secondo me è la C perché...' });
  const err = h('p', { class: 'ds-field__error', role: 'alert', hidden: true });
  const close = () => { dlg.close(); dlg.remove(); };
  const send = h('button', { class: 'ds-btn ds-btn--primary', type: 'button' }, 'Invia');
  send.onclick = async () => {
    send.disabled = true;
    try {
      await api.report(item.id, area.value);
      close();
      announce('Segnalazione inviata, grazie!');
      toast('Segnalazione inviata, grazie! Raoul la controllerà.');
    } catch (e) { err.hidden = false; err.textContent = e.message; send.disabled = false; }
  };
  dlg.append(h('div', { class: 'sheet' }, h('h2', { id: 'rep-title' }, 'Segnala un errore'),
    h('p', { class: 'ds-muted' }, 'Domanda ambigua, risposta sbagliata, testo poco chiaro? Scrivi cosa non va.'),
    h('label', { for: 'rep-text', class: 'ds-sr-only' }, 'Cosa non va'), area, err,
    h('div', { class: 'sheet__actions' }, h('button', { class: 'ds-btn ds-btn--secondary', type: 'button', onclick: close }, 'Annulla'), send)));
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  document.body.append(dlg);
  dlg.showModal();
  area.focus();
}

function feedbackBox(item) {
  const right = item.correct;
  return h('div', { class: 'feedback', id: 'feedback', tabindex: '-1' },
    right ? alertBox('success', 'Giusta!', '') : alertBox('error', 'Sbagliata.', `La risposta giusta è la ${KEYS[item.answer]}.`),
    h('div', { class: 'ds-card explain' }, h('h3', {}, 'Spiegazione'), rich(item.explanation)));
}

async function exitQuiz(quiz) {
  const exam = quiz.mode === 'exam';
  const ok = await confirmSheet({
    title: exam ? 'Uscire dalla simulazione?' : 'Uscire dal quiz?',
    text: exam ? 'Le risposte date restano salvate, ma il tempo della sezione continua a scorrere. Puoi riprenderla dalla pagina della materia.'
      : 'Le risposte date restano salvate: puoi riprendere da dove eri.',
    ok: 'Esci', cancel: 'Resta',
  });
  if (ok) location.hash = `#/s/${quiz.subject}`;
}

function quizBar(quiz, { count, total, label, timerEl, extra }) {
  const close = h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Esci dal quiz', onclick: () => exitQuiz(quiz) }, icon('close'));
  const pct = total ? Math.round((count.answered / total) * 100) : 0;
  return h('div', { class: 'qbar' },
    h('div', { class: 'qbar__row' }, close, h('span', { class: 'qbar__count' }, `Domanda ${count.n} di ${total}`), timerEl || extra || h('span')),
    label ? h('div', { class: 'qbar__row' }, h('span', { class: 'qbar__section' }, label), timerEl && extra ? extra : null) : null,
    h('div', { class: 'progress', role: 'progressbar', 'aria-label': 'Risposte date', 'aria-valuemin': '0', 'aria-valuemax': String(total), 'aria-valuenow': String(count.answered) },
      h('span', { style: { width: pct + '%' } })));
}

function trainFlow(quiz, id) {
  const s = subjectOf(quiz.subject);
  const items = quiz.items;
  let idx = items.findIndex((i) => !i.answered);
  if (idx < 0) idx = items.length - 1;
  let selected = null;
  const passageOpen = {};
  const mixed = new Set(items.map((i) => i.topic)).size > 1;
  barTitle.textContent = quiz.title;
  backBtn.hidden = true;
  brand.hidden = true;

  const draw = (focusWhat) => {
    if (id !== state.renderId) return;
    const item = items[idx];
    view.replaceChildren();
    document.querySelectorAll('.dock').forEach((d) => d.remove());
    const answered = items.filter((i) => i.answered).length;
    view.append(quizBar(quiz, { count: { n: idx + 1, answered }, total: items.length }));
    view.append(h('h1', { class: 'ds-sr-only' }, `${quiz.title}, domanda ${idx + 1} di ${items.length}`));
    view.append(...questionBody(item, s, {
      passageOpen: passageOpen[item.passage] ?? true, showTopic: mixed,
      onPassageToggle: (open) => { passageOpen[item.passage] = open; },
    }).filter(Boolean));
    view.append(choiceButtons(item, {
      selected, reveal: item.answered,
      onPick: (i) => { selected = i; draw('keep'); },
    }));
    if (item.answered) view.append(feedbackBox(item), itemTools(item, quiz.subject));
    const last = idx === items.length - 1;
    if (!item.answered) {
      const ok = h('button', { class: 'ds-btn ds-btn--primary', type: 'button', disabled: selected === null || null }, 'Conferma');
      ok.onclick = async () => {
        ok.disabled = true;
        ok.setAttribute('aria-busy', 'true');
        try {
          const r = await api.answer(quiz.id, item.position, selected);
          Object.assign(item, { answered: true, choice: selected, correct: r.correct, answer: r.answer, explanation: r.explanation });
          selected = null;
          announce(r.correct ? 'Giusta!' : `Sbagliata. La risposta giusta è la ${KEYS[r.answer]}.`, true);
          draw('feedback');
        } catch (e) {
          if (e instanceof ApiError && e.status === 401) { renderLogin(); return; }
          ok.disabled = false; ok.removeAttribute('aria-busy');
          announce(e.message, true); toast(e.message);
        }
      };
      dockBar(ok);
    } else {
      const next = h('button', { class: 'ds-btn ds-btn--primary', type: 'button' }, last ? 'Vedi il risultato' : 'Avanti', icon('next'));
      next.onclick = async () => {
        if (!last) { idx += 1; selected = null; draw('top'); return; }
        next.disabled = true;
        try { await api.finish(quiz.id); location.hash = `#/r/${quiz.id}`; } catch (e) { showError(e); }
      };
      const prev = idx > 0 ? h('button', { class: 'ds-btn ds-btn--secondary', type: 'button', 'aria-label': 'Domanda precedente',
        onclick: () => { idx -= 1; selected = null; draw('top'); } }, icon('back')) : null;
      dockBar(prev, next);
    }
    if (focusWhat === 'feedback') {
      const fb = document.getElementById('feedback');
      fb.scrollIntoView({ behavior: 'smooth', block: 'start' });
      fb.focus({ preventScroll: true });
    } else if (focusWhat === 'top') {
      window.scrollTo(0, 0);
      view.querySelector('h1').focus({ preventScroll: true });
    }
  };
  draw('top');
}

function stopTimer() { if (state.timer) { clearInterval(state.timer); state.timer = null; } }

function examFlow(quiz, id) {
  const s = subjectOf(quiz.subject);
  let deadline = Date.now() + (quiz.seconds_left ?? 0) * 1000;
  let banner = null;
  const passageOpen = {};
  const blockItems = () => quiz.items.filter((i) => i.block === quiz.block_index);
  let idx = Math.max(0, blockItems().findIndex((i) => i.choice === null));
  barTitle.textContent = quiz.title;
  backBtn.hidden = true;
  brand.hidden = true;
  let announced = {};

  const timerEl = h('span', { class: 'timer', role: 'timer', 'aria-label': 'Tempo rimasto per la sezione' }, icon('clock'), h('span', {}, '--:--'));
  const tick = () => {
    const left = Math.max(0, Math.round((deadline - Date.now()) / 1000));
    timerEl.lastChild.textContent = `${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}`;
    if (left <= 60) timerEl.setAttribute('data-low', ''); else timerEl.removeAttribute('data-low');
    for (const m of [5, 1]) {
      if (left <= m * 60 && left > m * 60 - 5 && !announced[m]) { announced[m] = true; announce(`Ancora ${m} ${m === 1 ? 'minuto' : 'minuti'} per questa sezione`, true); }
    }
    if (left === 0) { stopTimer(); closeBlock(true); }
  };

  const closeBlock = async (timeUp) => {
    stopTimer();
    const lastBlock = quiz.block_index === quiz.blocks.length - 1;
    try {
      const q = await api.nextBlock(quiz.id);
      if (q.finished) { location.hash = `#/r/${quiz.id}`; return; }
      quiz = q;
      deadline = Date.now() + (quiz.seconds_left ?? 0) * 1000;
      announced = {};
      idx = 0;
      const b = quiz.blocks[quiz.block_index];
      banner = (timeUp ? 'Tempo scaduto. ' : '') + `Sezione ${quiz.block_index + 1} di ${quiz.blocks.length}: ${b.label}, ${b.count} domande in ${b.minutes} minuti.`;
      announce(banner, true);
      draw('top');
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) { renderLogin(); return; }
      if (!lastBlock || !timeUp) showError(e, () => renderQuiz(quiz.id));
    }
  };

  const askClose = async () => {
    const items = blockItems();
    const blank = items.filter((i) => i.choice === null).length;
    const lastBlock = quiz.block_index === quiz.blocks.length - 1;
    const left = Math.max(0, Math.round((deadline - Date.now()) / 60000));
    const ok = await confirmSheet({
      title: lastBlock ? 'Consegnare la simulazione?' : 'Chiudere la sezione?',
      text: (blank ? `${blank} ${blank === 1 ? 'domanda è' : 'domande sono'} senza risposta. ` : 'Hai risposto a tutte le domande. ') +
        (lastBlock ? 'Dopo vedrai il punteggio e le soluzioni.' : `Non potrai tornare a questa sezione e perderai il tempo rimasto (circa ${left} min).`),
      ok: lastBlock ? 'Consegna' : 'Chiudi sezione', cancel: 'Continua',
    });
    if (ok) closeBlock(false);
  };

  const indexSheet = () => {
    const items = blockItems();
    const dlg = h('dialog', { 'aria-labelledby': 'idx-title' });
    const close = () => { dlg.close(); dlg.remove(); };
    const answered = items.filter((i) => i.choice !== null).length;
    dlg.append(h('div', { class: 'sheet' }, h('h2', { id: 'idx-title' }, quiz.blocks[quiz.block_index].label),
      h('p', { class: 'ds-muted' }, `${many(answered, 'risposta', 'risposte')} su ${items.length}. Tocca un numero per andare a quella domanda.`),
      h('div', { class: 'index' }, items.map((it, i) => h('button', {
        type: 'button', 'data-answered': it.choice !== null || null, 'aria-current': i === idx ? 'true' : null,
        'aria-label': `Domanda ${i + 1}, ${it.choice !== null ? 'risposta ' + KEYS[it.choice] : 'senza risposta'}`,
        onclick: () => { idx = i; close(); draw('top'); },
      }, String(i + 1), h('small', { 'aria-hidden': 'true' }, it.choice !== null ? KEYS[it.choice] : '–')))),
      h('div', { class: 'sheet__actions' }, h('button', { class: 'ds-btn ds-btn--secondary', type: 'button', onclick: close }, 'Torna alla domanda'),
        h('button', { class: 'ds-btn ds-btn--primary', type: 'button', onclick: () => { close(); askClose(); } },
          quiz.block_index === quiz.blocks.length - 1 ? 'Consegna' : 'Chiudi sezione'))));
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
    document.body.append(dlg);
    dlg.showModal();
  };

  const draw = (focusWhat) => {
    if (id !== state.renderId) return;
    const items = blockItems();
    const item = items[idx];
    const b = quiz.blocks[quiz.block_index];
    view.replaceChildren();
    document.querySelectorAll('.dock').forEach((d) => d.remove());
    const answered = items.filter((i) => i.choice !== null).length;
    const label = quiz.blocks.length > 1 ? `Sezione ${quiz.block_index + 1} di ${quiz.blocks.length} · ${b.label}` : b.label;
    const idxBtn = h('button', { class: 'chip-btn', type: 'button', onclick: indexSheet }, 'Indice');
    view.append(quizBar(quiz, { count: { n: idx + 1, answered }, total: items.length, label, timerEl, extra: idxBtn }));
    view.append(h('h1', { class: 'ds-sr-only' }, `${label}, domanda ${idx + 1} di ${items.length}`));
    if (banner) {
      const bn = alertBox('info', banner, '');
      view.append(bn);
      banner = null;
    }
    view.append(...questionBody(item, s, {
      passageOpen: passageOpen[item.passage] ?? true,
      onPassageToggle: (open) => { passageOpen[item.passage] = open; },
    }).filter(Boolean));
    view.append(choiceButtons(item, {
      selected: item.choice, reveal: false,
      onPick: async (i) => {
        const before = item.choice;
        const choice = before === i ? null : i;
        item.choice = choice;
        draw('keep');
        try {
          await api.answer(quiz.id, item.position, choice);
          announce(choice === null ? 'Risposta tolta' : `Risposta ${KEYS[choice]} salvata`);
        } catch (e) {
          item.choice = before;
          if (e instanceof ApiError && e.code === 'time-up') { closeBlock(true); return; }
          if (e instanceof ApiError && e.status === 401) { renderLogin(); return; }
          draw('keep');
          toast(e.message);
        }
      },
    }));
    view.append(h('p', { class: 'ds-muted', style: { marginTop: 'var(--space-3)' } },
      'Tocca di nuovo la risposta scelta per toglierla (risposta non data).'));
    const last = idx === items.length - 1;
    const prev = h('button', { class: 'ds-btn ds-btn--secondary', type: 'button', 'aria-label': 'Domanda precedente', disabled: idx === 0 || null,
      onclick: () => { idx -= 1; draw('top'); } }, icon('back'));
    const next = last
      ? h('button', { class: 'ds-btn ds-btn--primary', type: 'button', onclick: askClose }, quiz.block_index === quiz.blocks.length - 1 ? 'Consegna' : 'Chiudi sezione')
      : h('button', { class: 'ds-btn ds-btn--primary', type: 'button', onclick: () => { idx += 1; draw('top'); } }, 'Avanti', icon('next'));
    dockBar(prev, next);
    if (focusWhat === 'top') { window.scrollTo(0, 0); view.querySelector('h1').focus({ preventScroll: true }); }
  };

  if ((quiz.seconds_left ?? 0) <= 0) { closeBlock(true); return; }
  draw('top');
  tick();
  state.timer = setInterval(tick, 1000);
}

// ---------------------------------------------------------------- results
async function renderResults(qid) {
  const id = frame({ title: 'Risultato', back: '#/' });
  loading();
  let quiz;
  try { quiz = await api.quiz(qid); } catch (e) { showError(e, () => renderResults(qid)); return; }
  if (id !== state.renderId) return;
  if (!quiz.finished) {
    try { quiz = await api.finish(qid); } catch (e) { showError(e); return; }
  }
  const s = subjectOf(quiz.subject);
  backBtn.onclick = () => { location.hash = `#/s/${quiz.subject}`; };
  barTitle.textContent = s.label;
  view.replaceChildren();
  const res = quiz.result;
  const right = res.blocks.reduce((a, b) => a + b.right, 0);
  const wrong = res.blocks.reduce((a, b) => a + b.wrong, 0);
  const blank = res.blocks.reduce((a, b) => a + b.blank, 0);
  const exam = quiz.mode === 'exam';
  view.append(h('h1', { class: 'page-title' }, exam ? 'Risultato della simulazione' : 'Risultato'),
    h('p', { class: 'lead' }, `${quiz.title} · ${fmtDate(quiz.created_at)}`),
    h('div', { class: 'ds-card score' },
      exam ? h('p', { class: 'score__value' }, fmtNum(res.score), h('small', {}, ` / ${fmtNum(res.max)}`))
        : h('p', { class: 'score__value' }, String(right), h('small', {}, ` / ${quiz.items.length}`)),
      h('p', { class: 'ds-muted' }, exam ? 'punti' : 'risposte giuste'),
      h('div', { class: 'facts', style: { justifyContent: 'center' } },
        h('span', { class: 'status status--right' }, icon('check'), many(right, 'giusta', 'giuste')),
        h('span', { class: 'status status--wrong' }, icon('cross'), many(wrong, 'sbagliata', 'sbagliate')),
        blank ? h('span', { class: 'status status--blank' }, icon('dash'), many(blank, 'non data', 'non date')) : null)));
  if (exam && res.blocks.length > 1) {
    view.append(h('h2', { class: 'section-title' }, 'Per sezione'),
      h('div', { class: 'ds-card' }, h('table', { class: 'ds-table blocks' },
        h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Sezione'), h('th', { scope: 'col', class: 'ds-num' }, 'G'),
          h('th', { scope: 'col', class: 'ds-num' }, 'S'), h('th', { scope: 'col', class: 'ds-num' }, 'N'), h('th', { scope: 'col', class: 'ds-num' }, 'Punti'))),
        h('tbody', {}, res.blocks.map((b) => h('tr', {}, h('td', {}, b.label), h('td', { class: 'ds-num' }, b.right), h('td', { class: 'ds-num' }, b.wrong),
          h('td', { class: 'ds-num' }, b.blank), h('td', { class: 'ds-num' }, `${fmtNum(b.score)}/${fmtNum(b.max)}`))))),
      h('p', { class: 'ds-muted' }, 'G = giuste, S = sbagliate, N = non date.')));
  }
  const actions = h('div', { class: 'tools', style: { margin: 'var(--space-4) 0' } });
  if (wrong + blank > 0 && wrong > 0) {
    const b = h('button', { class: 'ds-btn ds-btn--primary', type: 'button' }, icon('redo'), 'Ripassa gli errori');
    b.onclick = () => start({ subject: quiz.subject, mode: 'review', count: 20 }, b);
    actions.append(b);
  }
  actions.append(h('a', { class: 'ds-btn ds-btn--secondary', href: `#/s/${quiz.subject}` }, `Torna a ${s.label}`));
  view.append(actions);
  view.append(h('h2', { class: 'section-title' }, 'Tutte le domande'));
  const list = h('div', { class: 'ds-card ds-card--flush' });
  quiz.items.forEach((item, i) => {
    const st = item.correct === true ? ['right', 'check', 'Giusta'] : item.correct === false ? ['wrong', 'cross', 'Sbagliata'] : ['blank', 'dash', 'Non data'];
    const body = h('div', { class: 'review-item__body', hidden: true, id: `rv-${i}` });
    const btn = h('button', { type: 'button', 'aria-expanded': 'false', 'aria-controls': `rv-${i}` },
      h('span', { class: 'row__main' }, h('span', { class: `status status--${st[0]}` }, icon(st[1]), st[2]),
        h('span', { class: 'row__title' }, `${i + 1}. ${topicLabel(s, item.section, item.topic)}`),
        h('span', { class: 'row__meta' }, item.prompt.replaceAll('`', '').slice(0, 90) + (item.prompt.length > 90 ? '…' : ''))),
      icon('next'));
    btn.onclick = () => {
      const open = btn.getAttribute('aria-expanded') !== 'true';
      btn.setAttribute('aria-expanded', String(open));
      body.hidden = !open;
      if (open && !body.childNodes.length) {
        body.append(...questionBody(item, s, { passageOpen: false, onPassageToggle: () => {} }).filter(Boolean),
          choiceButtons(item, { reveal: true }),
          h('div', { class: 'ds-card explain', style: { marginTop: 'var(--space-3)' } }, h('h3', {}, 'Spiegazione'), rich(item.explanation)),
          h('div', { style: { marginTop: 'var(--space-3)' } }, itemTools(item, quiz.subject)));
        body.querySelectorAll('#prompt').forEach((p) => p.removeAttribute('id'));
      }
    };
    list.append(h('div', { class: 'review-item' }, btn, body));
  });
  view.append(list);
  focusTitle();
}

// ---------------------------------------------------------------- admin
async function renderAdmin() {
  const id = frame({ title: 'Segnalazioni', back: '#/', barText: 'Segnalazioni' });
  loading();
  try {
    const { reports } = await api.reports();
    if (id !== state.renderId) return;
    view.replaceChildren(h('h1', { class: 'page-title' }, 'Segnalazioni'));
    if (!reports.length) view.append(h('div', { class: 'ds-empty' }, icon('check'), h('p', { class: 'ds-empty__title' }, 'Nessuna segnalazione aperta')));
    reports.forEach((r) => {
      const done = h('button', { class: 'ds-btn ds-btn--secondary', type: 'button' }, 'Risolta');
      done.onclick = async () => { await api.resolve(r.id); renderAdmin(); };
      view.append(h('div', { class: 'ds-card stack', style: { marginBottom: 'var(--space-3)' } },
        h('p', { class: 'ds-eyebrow' }, `${r.item_id} · ${r.by || '?'} · ${fmtDate(r.created_at)}`),
        h('p', {}, h('strong', {}, 'Messaggio: '), r.message),
        r.item ? rich(r.item.prompt) : h('p', {}, 'Domanda non più disponibile'),
        r.item ? h('p', {}, `Risposta giusta: ${KEYS[r.item.answer]} (${choiceName(r.item.choices[r.item.answer])})`) : null,
        done));
    });
    focusTitle();
  } catch (e) { showError(e, renderAdmin); }
}

// ---------------------------------------------------------------- router
async function route() {
  const hash = location.hash || '#/';
  const parts = hash.slice(2).split('/').filter(Boolean);
  if (!state.me) {
    try {
      state.me = await api.me();
      state.catalog = (await api.catalog()).subjects;
      const env = document.getElementById('env');
      if (state.me.env && state.me.env !== 'prod') { env.hidden = false; env.textContent = state.me.env; }
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) { renderLogin(); return; }
      showError(e, route);
      return;
    }
  }
  if (new URLSearchParams(location.search).has('login')) history.replaceState(null, '', '/' + hash);
  if (parts[0] === 's' && parts[1]) {
    if (parts[2] === 'topics') return renderTopics(parts[1]);
    if (parts[2] === 'progress') return renderProgress(parts[1]);
    if (parts[2] === 'exam') return renderExamIntro(parts[1]);
    return renderSubject(parts[1]);
  }
  if (parts[0] === 'q' && /^\d+$/.test(parts[1] || '')) return renderQuiz(parts[1]);
  if (parts[0] === 'r' && /^\d+$/.test(parts[1] || '')) return renderResults(parts[1]);
  if (parts[0] === 'admin' && state.me.admin) return renderAdmin();
  return renderHome();
}

window.addEventListener('hashchange', route);
route();
