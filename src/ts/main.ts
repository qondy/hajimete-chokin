import { User } from 'firebase/auth';
import { onAuthChange, loginWithGoogle, logout } from './auth';
import { showToast, openOverlay, closeOverlay, textEl, button } from './ui';
import { submitFeedback } from './feedback';
import { todayKey, labelOf, monthKey } from './dates';
import {
  subscribeFirsts, subscribeIdeas, createFirst, updateFirst, deleteFirst, createIdea, updateIdea, deleteIdea,
  MAX_IDEAS, FirstInput, IdeaInput, loadPhotos, PhotoChange,
} from './store';
import { MAX_PHOTOS, processPhoto, makeThumb } from './image';
import {
  curiosityRank, exploredCategories, monthCount, weekStreak, daysSinceLast, nextMilestone,
  reachedMilestone, pickMemory, countByCategory, firstDateOf,
} from './stats';
import {
  CATEGORIES, NOVELTY, NEW_CATEGORY_XP, QUIET_DAYS, TITLE_EXAMPLES, MILESTONES,
  categoryById, categoryLabel, noveltyOf, VERDICTS, verdictOf,
} from './data';
import { First, Idea, Verdict } from './types';
import { initClickTracking, track } from './analytics';
import { initTextareas, autoGrow, renderMemoView } from './memo-ui';
import { createMonthCalendar } from './monthCalendar';
import { renderRankCard, announceRankUp, celebrate, showPopup } from './wakuwaku';

initClickTracking();

// ============================================================
// DOM
// ============================================================
const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

const loginScreen = $('login-screen');
const appEl = $('app');
const userInfo = $('user-info');
const userAvatar = $<HTMLImageElement>('user-avatar');
const userName = $('user-name');
const btnGoogleLogin = $<HTMLButtonElement>('btn-google-login');
const btnLogout = $<HTMLButtonElement>('btn-logout');

const tabButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.tabs__btn'));
const panels = Array.from(document.querySelectorAll<HTMLElement>('.panel'));
const btnFab = $<HTMLButtonElement>('btn-fab');

const firstOverlay = $('first-modal-overlay');
const firstForm = $<HTMLFormElement>('first-form');
const inputFirstTitle = $<HTMLInputElement>('input-first-title');
const inputFirstDate = $<HTMLInputElement>('input-first-date');
const inputFirstNote = $<HTMLTextAreaElement>('input-first-note');
const btnFirstDelete = $<HTMLButtonElement>('btn-first-delete');
const btnFirstSubmit = $<HTMLButtonElement>('btn-first-submit');

const inputIdea = $<HTMLInputElement>('input-idea');
const inputIdeaCat = $<HTMLSelectElement>('input-idea-cat');
const btnIdeaAdd = $<HTMLButtonElement>('btn-idea-add');

const ideaOverlay = $('idea-modal-overlay');
const inputIdeaText = $<HTMLInputElement>('input-idea-text');
const inputIdeaMemo = $<HTMLTextAreaElement>('input-idea-memo');
const btnIdeaDelete = $<HTMLButtonElement>('btn-idea-delete');
const btnIdeaSubmit = $<HTMLButtonElement>('btn-idea-submit');

const inputFirstPhoto = $<HTMLInputElement>('input-first-photo');
const photoViewer = $('photo-viewer-overlay');
const photoViewerImg = $<HTMLImageElement>('photo-viewer-img');

const confirmOverlay = $('confirm-dialog-overlay');
const btnConfirmOk = $<HTMLButtonElement>('btn-confirm-ok');

const feedbackOverlay = $('feedback-modal-overlay');
const inputFeedbackMessage = $<HTMLTextAreaElement>('input-feedback-message');
const btnFeedbackSend = $<HTMLButtonElement>('btn-feedback-send');

// ============================================================
// State
// ============================================================
type View = 'home' | 'log' | 'zukan' | 'ideas';
const VIEWS: View[] = ['home', 'log', 'zukan', 'ideas'];

const state = {
  uid: null as string | null,
  firsts: [] as First[],
  ideas: [] as Idea[],
  loaded: false,
  view: 'home' as View,
  logFilter: 'all',
  verdictFilter: 'all',
  memoryOpenId: '',
  pending: new Set<string>(),
  confirmAction: null as null | (() => Promise<void>),
  confirmCancel: null as null | (() => void),
  unsubscribers: [] as (() => void)[],
  editingId: null as string | null,
  fromIdeaId: null as string | null,
  formCategory: '',
  formVerdict: '' as Verdict,
  formNovelty: 'small',
  ideaEditingId: null as string | null,
  ideaFormCategory: '',
  exampleOffset: 0,
  /** 記録モーダルの写真（data URL）。photosReady=false の間は読み込み中 */
  formPhotos: [] as string[],
  photosReady: true,
  photosFailed: false,
  photosDirty: false,
  photoBusy: false,
  photoLoadSeq: 0,
};

// ============================================================
// Helpers
// ============================================================
/** 二重送信を防ぎつつ、失敗時はトーストで知らせる */
async function run(key: string, task: () => Promise<void>, errorMessage: string): Promise<boolean> {
  if (state.pending.has(key)) return false;
  state.pending.add(key);
  renderAll();
  try {
    await task();
    return true;
  } catch (err) {
    console.error(err);
    showToast(errorMessage);
    return false;
  } finally {
    state.pending.delete(key);
    renderAll();
  }
}

function askConfirm(title: string, text: string, okLabel: string, action: () => Promise<void>, onCancel?: () => void): void {
  state.confirmCancel?.();
  state.confirmCancel = onCancel ?? null;
  $('confirm-dialog-title').textContent = title;
  $('confirm-dialog-text').textContent = text;
  btnConfirmOk.textContent = okLabel;
  state.confirmAction = action;
  openOverlay(confirmOverlay);
}

function el(tag: string, className: string, children: (Node | null)[] = []): HTMLElement {
  const e = document.createElement(tag);
  if (className) e.className = className;
  children.forEach((c) => { if (c) e.appendChild(c); });
  return e;
}

function emptyState(text: string, action?: HTMLElement): HTMLElement {
  const box = el('div', 'empty-state', [textEl('p', '', text)]);
  if (action) box.appendChild(action);
  return box;
}

/** 単一選択のチップ */
function renderChips(box: HTMLElement, options: { key: string; label: string }[], selected: string, onPick: (key: string) => void): void {
  box.replaceChildren(...options.map((o) => {
    const b = button(o.label, `chip${o.key === selected ? ' is-active' : ''}`, () => onPick(o.key));
    b.setAttribute('aria-pressed', String(o.key === selected));
    return b;
  }));
}

// ============================================================
// 画面切り替え
// ============================================================
function switchView(view: View): void {
  state.view = view;
  tabButtons.forEach((b) => {
    const active = b.dataset.tab === view;
    b.classList.toggle('is-active', active);
    b.setAttribute('aria-selected', String(active));
  });
  panels.forEach((p) => p.classList.toggle('hidden', p.dataset.panel !== view));
  renderAll();
  window.scrollTo({ top: 0 });
}

// ============================================================
// 記録カード（きょう・きろくで共通）
// ============================================================
function recordCard(f: First): HTMLElement {
  const body = el('span', 'record-card__body', [
    el('span', 'record-card__head', [
      textEl('span', 'record-card__date', labelOf(f.date)),
      textEl('span', 'record-card__cat', categoryLabel(f.category)),
    ]),
    el('span', 'record-card__row', [
      textEl('span', 'record-card__title', f.title),
      textEl('span', `pill${f.novelty === 'small' ? '' : ' pill--primary'}`, noveltyOf(f.novelty).label),
    ]),
    f.verdict ? el('span', 'record-card__verdict', [
      textEl('span', `verdict-badge verdict-badge--${f.verdict}`, verdictOf(f.verdict)?.badge ?? ''),
    ]) : null,
    f.note ? textEl('span', 'record-card__note', f.note) : textEl('span', 'record-card__add', 'タップして、ひとことを残す'),
  ]);
  const card = el('button', 'record-card', [body, f.thumb ? photoThumb(f) : null]);
  (card as HTMLButtonElement).type = 'button';
  card.addEventListener('click', () => openFirstModal(f, null));
  return card;
}

/** 記録カードの右に出す写真のサムネイル（2枚以上なら枚数も出す） */
function photoThumb(f: First): HTMLElement {
  const img = document.createElement('img');
  img.src = f.thumb;
  img.alt = '';
  img.loading = 'lazy';
  const box = el('span', 'record-card__photo', [img]);
  if (f.photoCount > 1) box.appendChild(textEl('span', 'record-card__photo-count', `${f.photoCount}枚`));
  return box;
}

// ============================================================
// きょう
// ============================================================
function renderHome(): void {
  const total = state.firsts.length;
  $('bank-total').textContent = String(total);
  const next = nextMilestone(total);
  const prevIdx = MILESTONES.filter((m) => m <= total);
  const prev = prevIdx.length ? prevIdx[prevIdx.length - 1] : 0;
  const ratio = next ? (total - prev) / (next - prev) : 1;
  $('bank-fill').style.width = `${Math.round(ratio * 100)}%`;
  $('bank-next').textContent = next
    ? `次の節目「${next}個」まで あと${next - total}個`
    : 'すべての節目を達成しました。これからも、はじめてを。';

  const t = new Date();
  $('stat-month').textContent = String(monthCount(state.firsts, monthKey(t.getFullYear(), t.getMonth())));
  $('stat-streak').textContent = String(weekStreak(state.firsts));
  $('stat-cats').textContent = `${exploredCategories(state.firsts).size}/${CATEGORIES.length}`;

  renderQuietNotice();

  const rank = curiosityRank(state.firsts);
  renderRankCard($('rank-card'), rank, `ちょっと新しい10・かなり新しい20・人生初40・新しい分野+${NEW_CATEGORY_XP}`);
  if (state.uid) {
    announceRankUp(`hajimete-chokin:rank:${state.uid}`, rank, state.loaded, 'はじめてを重ねるほど、好奇心のレベルが上がっていきます。');
  }

  renderMemory();

  const recent = state.firsts.slice(0, 5);
  const recentList = $('recent-list');
  if (!state.loaded) {
    recentList.replaceChildren(textEl('p', 'loading', '読み込み中…'));
  } else if (recent.length === 0) {
    recentList.replaceChildren(emptyState(
      '新しいことをやったら「はじめてをやった！」から記録しましょう。\n小さなことでも、ひとつの貯金です。',
    ));
  } else {
    recentList.replaceChildren(...recent.map(recordCard));
  }
}

function renderQuietNotice(): void {
  const box = $('quiet-notice');
  const days = daysSinceLast(state.firsts);
  if (!state.loaded || days === null || days < QUIET_DAYS) {
    box.classList.add('hidden');
    return;
  }
  const idea = state.ideas[0];
  const actions = el('div', 'notice__actions', [
    idea
      ? button(`ネタ帳から「${idea.text}」`, 'btn btn--primary btn--sm', () => openFirstModal(null, idea))
      : button('ネタ帳を見る', 'btn btn--primary btn--sm', () => switchView('ideas')),
  ]);
  box.replaceChildren(
    textEl('div', 'notice__title', '最近、はじめてが少なめです'),
    textEl('p', 'notice__text', `最後の記録から${days}日たちました。いつもと違う道で帰る、などの小さなことでも大丈夫です。`),
    actions,
  );
  box.classList.remove('hidden');
}

function renderMemory(): void {
  const box = $('memory-box');
  const memory = state.loaded ? pickMemory(state.firsts) : null;
  if (!memory) {
    box.replaceChildren(textEl('p', 'muted-text', '1週間以上前の記録がたまると、ここで「あのときのはじめて」を思い出せます'));
    return;
  }
  const f = memory.first;
  const open = state.memoryOpenId === f.id;
  const children: HTMLElement[] = [
    textEl('div', 'memory__label', memory.label),
    textEl('div', 'memory__title', f.title),
    textEl('div', 'memory__meta', `${labelOf(f.date)}・${categoryLabel(f.category)}`),
  ];
  if (!open) {
    children.push(
      textEl('p', 'memory__q', 'どんなだったか、思い出せますか？ 少し考えてから見てみましょう'),
      button('思い出した！ ひとことを見る', 'btn btn--ghost btn--sm', () => {
        state.memoryOpenId = f.id;
        track('memory_reveal');
        renderMemory();
      }),
    );
  } else if (f.note) {
    if (f.thumb) children.push(memoryPhoto(f));
    const note = el('div', 'memory__note');
    renderMemoView(note, f.note);
    children.push(note);
  } else {
    if (f.thumb) children.push(memoryPhoto(f));
    children.push(
      textEl('p', 'memory__q', 'ひとことは残っていません。いま思い出したことを書き足しておきましょう'),
      button('ひとことを書く', 'btn btn--ghost btn--sm', () => openFirstModal(f, null)),
    );
  }
  box.replaceChildren(el('div', 'memory', children));
}

function memoryPhoto(f: First): HTMLElement {
  const img = document.createElement('img');
  img.src = f.thumb;
  img.alt = `「${f.title}」の写真`;
  const b = el('button', 'memory__photo', [img]);
  (b as HTMLButtonElement).type = 'button';
  b.setAttribute('aria-label', '写真を大きく見る');
  b.addEventListener('click', async () => {
    const uid = state.uid;
    if (!uid) return;
    openViewer(f.thumb);
    try {
      const photos = await loadPhotos(uid, f.id);
      if (photos[0] && photoViewer.classList.contains('is-open')) photoViewerImg.src = photos[0];
    } catch (err) {
      console.error(err);
    }
  });
  return b;
}

// ============================================================
// きろく
// ============================================================
let monthCalendar: ReturnType<typeof createMonthCalendar> | null = null;

/** はじめてを貯金した日を月カレンダーに表示（記録の date = YYYY-MM-DD で数える） */
function renderCalendar(): void {
  if (!monthCalendar) {
    monthCalendar = createMonthCalendar($('month-calendar'), { unit: '個', summaryLabel: 'はじめてを貯金した日' });
  }
  const counts = new Map<string, number>();
  state.firsts.forEach((f) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f.date)) return;
    counts.set(f.date, (counts.get(f.date) ?? 0) + 1);
  });
  monthCalendar.update(counts);
}

function renderLog(): void {
  renderCalendar();
  const filterOptions = [{ key: 'all', label: 'すべて' }, ...CATEGORIES
    .filter((c) => state.firsts.some((f) => f.category === c.key))
    .map((c) => ({ key: c.key, label: c.label }))];
  if (!filterOptions.some((o) => o.key === state.logFilter)) state.logFilter = 'all';
  renderChips($('record-filter'), filterOptions, state.logFilter, (key) => {
    state.logFilter = key;
    renderLog();
  });

  // どうだった（またやりたい・もうやらない）での絞り込み。どちらかの記録があるときだけ出す
  const verdictBox = $('verdict-filter');
  const hasVerdict = state.firsts.some((f) => f.verdict);
  verdictBox.classList.toggle('hidden', !hasVerdict);
  if (!hasVerdict) state.verdictFilter = 'all';
  const verdictOptions = [{ key: 'all', label: 'どれでも' }, ...VERDICTS.map((v) => ({
    key: v.key,
    label: `${v.badge}（${state.firsts.filter((f) => f.verdict === v.key).length}）`,
  }))];
  renderChips(verdictBox, verdictOptions, state.verdictFilter, (key) => {
    state.verdictFilter = key;
    renderLog();
  });

  const list = state.firsts
    .filter((f) => state.logFilter === 'all' || f.category === state.logFilter)
    .filter((f) => state.verdictFilter === 'all' || f.verdict === state.verdictFilter);
  $('log-count').textContent = `${list.length}個`;
  const box = $('log-list');
  if (!state.loaded) {
    box.replaceChildren(textEl('p', 'loading', '読み込み中…'));
    return;
  }
  if (list.length === 0) {
    box.replaceChildren(emptyState(
      'まだ記録はありません。',
      button('はじめてを記録', 'btn btn--primary', () => openFirstModal(null, null)),
    ));
    return;
  }
  const groups = new Map<string, First[]>();
  list.forEach((f) => {
    const key = f.date.slice(0, 7);
    groups.set(key, [...(groups.get(key) ?? []), f]);
  });
  const nodes: HTMLElement[] = [];
  groups.forEach((items, key) => {
    const [y, m] = key.split('-').map(Number);
    const head = el('h3', 'month-head', [document.createTextNode(`${y}年${m}月`), textEl('span', '', `${items.length}個`)]);
    nodes.push(head, el('div', 'record-list', items.map(recordCard)));
  });
  box.replaceChildren(...nodes);
}

// ============================================================
// 図鑑
// ============================================================
function renderZukan(): void {
  const counts = countByCategory(state.firsts);
  const explored = exploredCategories(state.firsts);
  $('zukan-count').textContent = `${explored.size}/${CATEGORIES.length}`;
  $('cat-grid').replaceChildren(...CATEGORIES.map((c) => {
    const n = counts.get(c.key) ?? 0;
    if (n === 0) {
      return el('div', 'cat-item', [
        textEl('span', 'cat-item__name', '？？？'),
        textEl('span', 'cat-item__meta', `ヒント：${c.hint}`),
      ]);
    }
    const item = el('button', 'cat-item is-got', [
      textEl('span', 'cat-item__name', c.label),
      textEl('span', 'cat-item__count', `${n}個`),
      textEl('span', 'cat-item__meta', `第1号 ${labelOf(firstDateOf(state.firsts, c.key))}`),
    ]);
    (item as HTMLButtonElement).type = 'button';
    item.addEventListener('click', () => {
      state.logFilter = c.key;
      switchView('log');
    });
    return item;
  }));

  $('novelty-row').replaceChildren(...NOVELTY.map((n) => el('div', 'stat-card', [
    textEl('div', 'stat-card__value', String(state.firsts.filter((f) => f.novelty === n.key).length)),
    textEl('div', 'stat-card__label', n.label),
  ])));
}

// ============================================================
// ネタ帳
// ============================================================
const EXAMPLES_PER_PAGE = 6;

function renderIdeas(): void {
  $('idea-count').textContent = state.ideas.length ? `${state.ideas.length}個` : '';
  btnIdeaAdd.disabled = state.pending.has('idea-add');
  const list = $('idea-list');
  if (!state.loaded) {
    list.replaceChildren(textEl('p', 'loading', '読み込み中…'));
  } else if (state.ideas.length === 0) {
    list.replaceChildren(textEl('p', 'muted-text', 'まだネタはありません。下のおすすめからも追加できます'));
  } else {
    list.replaceChildren(...state.ideas.map((idea) => {
      const done = button('やった！', 'btn btn--primary btn--sm', () => openFirstModal(null, idea));
      const title = button(idea.text, 'idea__text', () => openIdeaModal(idea));
      let memo: HTMLElement;
      if (idea.memo) {
        memo = el('div', 'idea__memo');
        renderMemoView(memo, idea.memo, { clampLines: 3 });
      } else {
        memo = button('＋ メモを書く', 'idea__add', () => openIdeaModal(idea));
      }
      return el('div', 'idea', [
        el('div', 'idea__body', [
          idea.category ? textEl('span', 'pill pill--primary idea__cat', categoryLabel(idea.category)) : null,
          title,
          memo,
        ]),
        done,
      ]);
    }));
  }

  // まだ記録のない分野のおすすめを優先し、足りなければ他の分野からも出す
  const explored = exploredCategories(state.firsts);
  const existing = new Set(state.ideas.map((i) => i.text));
  const ordered = [...CATEGORIES.filter((c) => !explored.has(c.key)), ...CATEGORIES.filter((c) => explored.has(c.key))];
  const examples = ordered.flatMap((c) => c.examples.map((text) => ({ text, cat: c.key })))
    .filter((e) => !existing.has(e.text) && !findNope(e.text)); // 「もうやらない」と記録したことは出さない
  // 一度に出すのは少なめにして、「ほかのおすすめを見る」で入れ替える
  if (state.exampleOffset >= examples.length) state.exampleOffset = 0;
  const shown = examples.slice(state.exampleOffset, state.exampleOffset + EXAMPLES_PER_PAGE);
  $('idea-examples').replaceChildren(...shown.map((e) => button(`＋ ${e.text}`, 'chip chip--example', () => {
    void addIdea({ text: e.text, category: e.cat, memo: '' });
  })));
  $('btn-idea-more').classList.toggle('hidden', examples.length <= EXAMPLES_PER_PAGE);
}

/**
 * ネタと同じ内容を「もうやらない」と記録していれば、その記録を返す。
 * 「〜で降りる」と「〜で降りた」のような語尾の違いは同じとみなす（最後の1文字を除いて前方一致）
 */
const normalize = (t: string): string => t.replace(/[\s　。、！!？?「」]/g, '').replace(/^はじめて(の|で|に)?/, '').slice(0, -1);
function findNope(text: string): First | null {
  const key = normalize(text);
  if (key.length < 3) return null;
  return state.firsts.find((f) => {
    if (f.verdict !== 'nope') return false;
    const t = normalize(f.title);
    return t.length >= 3 && (t.startsWith(key) || key.startsWith(t));
  }) ?? null;
}

function confirmAsync(title: string, message: string, okLabel: string): Promise<boolean> {
  return new Promise((resolve) => {
    askConfirm(title, message, okLabel, async () => { resolve(true); }, () => resolve(false));
  });
}

async function addIdea(input: IdeaInput): Promise<boolean> {
  const uid = state.uid;
  if (!uid) return false;
  if (!input.text.trim()) {
    showToast('やってみたいことを入力してください');
    return false;
  }
  if (state.ideas.length >= MAX_IDEAS) {
    showToast(`ネタ帳は${MAX_IDEAS}個までです`);
    return false;
  }
  const nope = findNope(input.text);
  if (nope && !(await confirmAsync(
    '前に「もうやらない」と記録しています',
    `「${nope.title}」（${labelOf(nope.date)}）を合わなかったと記録しています。それでもネタ帳に入れますか？`,
    'それでも入れる',
  ))) return false;
  const ok = await run('idea-add', async () => {
    await createIdea(uid, input);
    track('idea_add', { with_memo: input.memo.trim() ? 1 : 0 });
  }, '追加に失敗しました');
  if (ok) showToast('ネタ帳にストックしました');
  return ok;
}

// ============================================================
// ネタの追加・編集モーダル
// ============================================================
function renderIdeaCatChips(): void {
  renderChips($('idea-modal-cat'), CATEGORIES, state.ideaFormCategory, (key) => {
    state.ideaFormCategory = key === state.ideaFormCategory ? '' : key;
    renderIdeaCatChips();
  });
}

function openIdeaModal(idea: Idea | null): void {
  state.ideaEditingId = idea?.id ?? null;
  $('idea-modal-title').textContent = idea ? 'やってみたいことを編集' : 'やってみたいことをストック';
  inputIdeaText.value = idea?.text ?? inputIdea.value.trim();
  inputIdeaMemo.value = idea?.memo ?? '';
  state.ideaFormCategory = idea?.category ?? inputIdeaCat.value;
  btnIdeaDelete.classList.toggle('hidden', !idea);
  btnIdeaSubmit.textContent = idea ? '保存する' : 'ストックする';
  renderIdeaCatChips();
  openOverlay(ideaOverlay);
  autoGrow(inputIdeaMemo);
  window.setTimeout(() => (idea ? inputIdeaMemo : inputIdeaText).focus(), 50);
}

$('idea-modal-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const uid = state.uid;
  if (!uid || btnIdeaSubmit.disabled) return;
  const input: IdeaInput = { text: inputIdeaText.value, category: state.ideaFormCategory, memo: inputIdeaMemo.value };
  const editingId = state.ideaEditingId;
  let ok: boolean;
  btnIdeaSubmit.disabled = true;
  if (editingId) {
    if (!input.text.trim()) {
      showToast('やってみたいことを入力してください');
      btnIdeaSubmit.disabled = false;
      return;
    }
    ok = await run('idea-save', async () => {
      await updateIdea(uid, editingId, input);
      track('idea_update');
    }, '保存に失敗しました');
    if (ok) showToast('保存しました');
  } else {
    ok = await addIdea(input);
    if (ok) inputIdea.value = '';
  }
  btnIdeaSubmit.disabled = false;
  if (ok) closeOverlay(ideaOverlay);
});

btnIdeaDelete.addEventListener('click', () => {
  const id = state.ideaEditingId;
  const uid = state.uid;
  const idea = state.ideas.find((i) => i.id === id);
  if (!id || !uid || !idea) return;
  askConfirm('ネタを削除しますか？', `「${idea.text}」をネタ帳から削除します。元に戻せません。`, '削除する', async () => {
    const ok = await run(`idea-del:${id}`, async () => {
      await deleteIdea(uid, id);
      track('idea_delete');
    }, '削除に失敗しました');
    if (ok) {
      closeOverlay(ideaOverlay);
      showToast('削除しました');
    }
  });
});

// ============================================================
// 記録モーダル
// ============================================================
function renderFormChips(): void {
  renderChips($('first-cat'), CATEGORIES, state.formCategory, (key) => {
    state.formCategory = key;
    renderFormChips();
  });
  // どうだった：もう一度押すと選択を外せる
  renderChips($('first-verdict'), VERDICTS, state.formVerdict, (key) => {
    state.formVerdict = (key === state.formVerdict ? '' : key) as Verdict;
    renderFormChips();
  });
  const nope = state.formVerdict === 'nope';
  $('verdict-tip').classList.toggle('hidden', !nope);
  inputFirstNote.placeholder = nope
    ? '例：人が多くて落ち着かなかった。自分には静かな場所のほうが合いそう'
    : '例：思ったより辛くなくて、香りがよかった。また別のお店も行ってみたい';
  renderChips($('first-novelty'), NOVELTY, state.formNovelty, (key) => {
    state.formNovelty = key;
    renderFormChips();
  });
}

// ============================================================
// 記録の写真
// ============================================================
function openViewer(src: string): void {
  photoViewerImg.src = src;
  openOverlay(photoViewer);
}

function closeViewer(): void {
  closeOverlay(photoViewer);
  photoViewerImg.removeAttribute('src');
}

function renderFormPhotos(): void {
  const box = $('first-photos');
  if (!state.photosReady) {
    box.replaceChildren(textEl('p', 'muted-text', '写真を読み込み中…'));
    return;
  }
  if (state.photosFailed) {
    box.replaceChildren(textEl('p', 'muted-text', '写真を読み込めませんでした。写真以外は保存できます。写真を変えるときは開き直してください'));
    return;
  }
  const items: HTMLElement[] = state.formPhotos.map((src, i) => {
    const img = document.createElement('img');
    img.src = src;
    img.alt = `写真${i + 1}`;
    const view = el('button', 'photo-grid__view', [img]);
    (view as HTMLButtonElement).type = 'button';
    view.setAttribute('aria-label', `写真${i + 1}を大きく見る`);
    view.addEventListener('click', () => openViewer(src));
    const remove = button('×', 'photo-grid__remove', () => {
      state.formPhotos.splice(i, 1);
      state.photosDirty = true;
      renderFormPhotos();
    });
    remove.setAttribute('aria-label', `写真${i + 1}を外す`);
    return el('div', 'photo-grid__item', [view, remove]);
  });
  if (state.formPhotos.length < MAX_PHOTOS) {
    const add = button(state.photoBusy ? '処理中…' : '＋ 写真', 'photo-grid__add', () => {
      if (state.photoBusy) return;
      inputFirstPhoto.value = '';
      inputFirstPhoto.click();
    });
    (add as HTMLButtonElement).disabled = state.photoBusy;
    items.push(add);
  }
  box.replaceChildren(...items);
}

inputFirstPhoto.addEventListener('change', async () => {
  const files = Array.from(inputFirstPhoto.files ?? []).filter((file) => file.type.startsWith('image/') || file.type === '');
  inputFirstPhoto.value = '';
  if (!files.length || state.photoBusy) return;
  const room = MAX_PHOTOS - state.formPhotos.length;
  if (files.length > room) showToast(`写真は${MAX_PHOTOS}枚までです。先頭の${room}枚を追加します`);
  state.photoBusy = true;
  renderFormPhotos();
  let failed = 0;
  for (const file of files.slice(0, room)) {
    try {
      state.formPhotos.push(await processPhoto(file));
      state.photosDirty = true;
    } catch (err) {
      console.error(err);
      failed += 1;
    }
  }
  state.photoBusy = false;
  renderFormPhotos();
  if (failed) showToast('読み込めない写真がありました。別の写真でお試しください');
});

async function loadFormPhotos(f: First): Promise<void> {
  const uid = state.uid;
  const seq = ++state.photoLoadSeq;
  if (!uid || f.photoCount === 0) return;
  state.photosReady = false;
  renderFormPhotos();
  try {
    const photos = await loadPhotos(uid, f.id);
    if (seq !== state.photoLoadSeq) return;
    state.formPhotos = photos;
  } catch (err) {
    console.error(err);
    if (seq !== state.photoLoadSeq) return;
    // 読み込めなかった写真を消してしまわないよう、この画面では写真を変更できないようにする
    state.photosFailed = true;
  }
  state.photosReady = true;
  renderFormPhotos();
}

/** 保存する写真の変更（変更なしは null） */
async function photoChange(): Promise<PhotoChange | null> {
  if (!state.photosDirty || state.photosFailed) return null;
  const photos = [...state.formPhotos];
  return { photos, thumb: photos[0] ? await makeThumb(photos[0]) : '' };
}

function openFirstModal(f: First | null, idea: Idea | null): void {
  state.editingId = f?.id ?? null;
  state.fromIdeaId = idea?.id ?? null;
  $('first-modal-title').textContent = f ? '記録を編集' : 'はじめてを記録';
  inputFirstTitle.value = f?.title ?? idea?.text ?? '';
  inputFirstDate.value = f?.date ?? todayKey();
  inputFirstDate.max = todayKey();
  inputFirstNote.value = f?.note ?? '';
  state.formCategory = f?.category ?? idea?.category ?? '';
  state.formNovelty = f?.novelty ?? 'small';
  state.formVerdict = f?.verdict ?? '';
  btnFirstDelete.classList.toggle('hidden', !f);
  btnFirstSubmit.textContent = f ? '保存する' : '貯金する';
  state.formPhotos = [];
  state.photosDirty = false;
  state.photosReady = true;
  state.photosFailed = false;
  state.photoBusy = false;
  if (f) void loadFormPhotos(f);
  else state.photoLoadSeq += 1;
  renderFormPhotos();
  $('title-examples').replaceChildren(...(f || idea ? [] : TITLE_EXAMPLES.map((text) => button(text, 'chip chip--example', () => {
    inputFirstTitle.value = text;
  }))));
  renderFormChips();
  openOverlay(firstOverlay);
  autoGrow(inputFirstNote);
  if (!f) window.setTimeout(() => inputFirstTitle.focus(), 50);
}

firstForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const uid = state.uid;
  if (!uid) return;
  const input: FirstInput = {
    title: inputFirstTitle.value,
    category: state.formCategory,
    novelty: state.formNovelty,
    date: inputFirstDate.value,
    note: inputFirstNote.value,
    verdict: state.formVerdict,
  };
  if (!input.title.trim()) {
    showToast('やったことを入力してください');
    return;
  }
  if (!categoryById(input.category)) {
    showToast('分野を選んでください');
    return;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date) || input.date > todayKey()) {
    showToast('やった日を正しく入力してください');
    return;
  }
  if (!state.photosReady || state.photoBusy) {
    showToast('写真の準備ができるまでお待ちください');
    return;
  }
  const editingId = state.editingId;
  const fromIdeaId = state.fromIdeaId;
  const before = state.firsts.length;
  const wasExplored = exploredCategories(state.firsts).has(input.category);
  btnFirstSubmit.disabled = true;
  const ok = await run('first-save', async () => {
    const photo = await photoChange();
    if (editingId) {
      await updateFirst(uid, editingId, input, photo);
      track('first_update', { verdict: input.verdict || 'none', photos: photo ? photo.photos.length : -1 });
    } else {
      await createFirst(uid, input, fromIdeaId, photo);
      track('first_create', {
        novelty: input.novelty, category: input.category, from_idea: fromIdeaId ? 1 : 0, verdict: input.verdict || 'none',
        photos: photo ? photo.photos.length : 0,
      });
    }
  }, '保存に失敗しました。もう一度お試しください');
  btnFirstSubmit.disabled = false;
  if (!ok) return;
  closeOverlay(firstOverlay);
  if (editingId) {
    showToast('保存しました');
    return;
  }
  const xp = noveltyOf(input.novelty).xp + (wasExplored ? 0 : NEW_CATEGORY_XP);
  const milestone = reachedMilestone(before, before + 1);
  if (milestone) {
    celebrate();
    showPopup(
      milestone === 1 ? 'はじめての貯金！' : `はじめて貯金 ${milestone}個！`,
      milestone === 1
        ? '最初のひとつが貯まりました。小さな「はじめて」を重ねて、好奇心を育てていきましょう。'
        : `新しいことを${milestone}個やってきました。次の節目を目指して、また新しいことを。`,
    );
  } else if (!wasExplored) {
    celebrate(18);
    showPopup(`新しい分野「${categoryLabel(input.category)}」！`, `図鑑に新しい分野が増えました。ボーナス +${NEW_CATEGORY_XP} XP`, 'やった！');
  } else if (input.verdict === 'nope') {
    showToast(`合わなかったのも発見。貯金しました +${xp} XP`);
  } else {
    showToast(`はじめてを貯金しました +${xp} XP`);
  }
});

btnFirstDelete.addEventListener('click', () => {
  const id = state.editingId;
  const uid = state.uid;
  if (!id || !uid) return;
  askConfirm('この記録を削除しますか？', '削除すると元に戻せません。', '削除する', async () => {
    const ok = await run(`first-del:${id}`, async () => {
      await deleteFirst(uid, id);
      track('first_delete');
    }, '削除に失敗しました');
    if (ok) {
      closeOverlay(firstOverlay);
      showToast('削除しました');
    }
  });
});

$('idea-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const ok = await addIdea({ text: inputIdea.value, category: inputIdeaCat.value, memo: '' });
  if (ok) inputIdea.value = '';
});

inputIdeaCat.replaceChildren(
  (() => { const o = document.createElement('option'); o.value = ''; o.textContent = '分野（任意）'; return o; })(),
  ...CATEGORIES.map((c) => {
    const o = document.createElement('option');
    o.value = c.key;
    o.textContent = c.label;
    return o;
  }),
);

// ============================================================
// 描画
// ============================================================
function renderAll(): void {
  btnFab.classList.toggle('hidden', state.view === 'home' || !state.uid);
  btnFab.setAttribute('aria-label', state.view === 'ideas' ? 'やってみたいことをストックする' : 'はじめてを記録する');
  btnFirstSubmit.disabled = state.pending.has('first-save');
  if (state.view === 'home') renderHome();
  else if (state.view === 'log') renderLog();
  else if (state.view === 'zukan') renderZukan();
  else renderIdeas();
}

// ============================================================
// 確認ダイアログ・フィードバック
// ============================================================
function cancelConfirm(): void {
  const onCancel = state.confirmCancel;
  state.confirmCancel = null;
  state.confirmAction = null;
  onCancel?.();
  closeOverlay(confirmOverlay);
}
$('btn-confirm-cancel').addEventListener('click', cancelConfirm);
btnConfirmOk.addEventListener('click', () => {
  const action = state.confirmAction;
  state.confirmAction = null;
  state.confirmCancel = null;
  closeOverlay(confirmOverlay);
  if (action) void action();
});

$('feedback-btn').addEventListener('click', () => {
  openOverlay(feedbackOverlay);
  window.setTimeout(() => inputFeedbackMessage.focus(), 50);
});
$('btn-feedback-close').addEventListener('click', () => closeOverlay(feedbackOverlay));
feedbackOverlay.addEventListener('click', (e) => {
  if (e.target === feedbackOverlay) closeOverlay(feedbackOverlay);
});

btnFeedbackSend.addEventListener('click', async () => {
  const message = inputFeedbackMessage.value.trim();
  if (!message) {
    showToast('内容を入力してください');
    return;
  }
  if (btnFeedbackSend.disabled) return;
  btnFeedbackSend.disabled = true;
  btnFeedbackSend.textContent = '送信中…';
  const ok = await submitFeedback(message);
  btnFeedbackSend.disabled = false;
  btnFeedbackSend.textContent = '送信する';
  if (ok) {
    inputFeedbackMessage.value = '';
    closeOverlay(feedbackOverlay);
    showToast('送信しました。ありがとうございます！');
  } else {
    showToast('送信に失敗しました。時間をおいて再度お試しください');
  }
});

// ============================================================
// モーダルの開閉・ボタン
// ============================================================
['btn-first-close', 'btn-first-cancel'].forEach((id) => $(id).addEventListener('click', () => closeOverlay(firstOverlay)));
['btn-idea-close', 'btn-idea-cancel'].forEach((id) => $(id).addEventListener('click', () => closeOverlay(ideaOverlay)));
$('btn-photo-viewer-close').addEventListener('click', closeViewer);
photoViewer.addEventListener('click', (e) => {
  if (e.target === photoViewer) closeViewer();
});
$('btn-idea-memo').addEventListener('click', () => openIdeaModal(null));
$('btn-idea-more').addEventListener('click', () => {
  state.exampleOffset += EXAMPLES_PER_PAGE;
  renderIdeas();
});

document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (confirmOverlay.classList.contains('is-open')) {
    cancelConfirm();
    return;
  }
  if (photoViewer.classList.contains('is-open')) {
    closeViewer();
    return;
  }
  [firstOverlay, ideaOverlay, feedbackOverlay].forEach(closeOverlay);
});

tabButtons.forEach((b) => b.addEventListener('click', () => {
  const tab = b.dataset.tab as View;
  if (tab === 'log') state.logFilter = 'all';
  switchView(VIEWS.includes(tab) ? tab : 'home');
}));
$('btn-record').addEventListener('click', () => openFirstModal(null, null));
btnFab.addEventListener('click', () => {
  if (state.view === 'ideas') openIdeaModal(null);
  else openFirstModal(null, null);
});

// ============================================================
// Auth
// ============================================================
btnGoogleLogin.addEventListener('click', async () => {
  if (btnGoogleLogin.disabled) return;
  btnGoogleLogin.disabled = true;
  try {
    await loginWithGoogle();
    track('login');
  } catch (err) {
    console.error(err);
    const code = (err as { code?: string }).code;
    if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
      showToast('ログインに失敗しました。もう一度お試しください');
    }
  } finally {
    btnGoogleLogin.disabled = false;
  }
});

btnLogout.addEventListener('click', async () => {
  try {
    await logout();
  } catch (err) {
    console.error(err);
    showToast('ログアウトに失敗しました');
  }
});

function stopSubscriptions(): void {
  state.unsubscribers.forEach((u) => u());
  state.unsubscribers = [];
}

onAuthChange((user: User | null) => {
  stopSubscriptions();
  if (!user) {
    Object.assign(state, { uid: null, firsts: [], ideas: [], loaded: false, view: 'home', memoryOpenId: '' });
    loginScreen.classList.remove('hidden');
    appEl.classList.add('hidden');
    userInfo.classList.add('hidden');
    [firstOverlay, ideaOverlay, confirmOverlay, feedbackOverlay, photoViewer].forEach(closeOverlay);
    return;
  }
  state.uid = user.uid;
  loginScreen.classList.add('hidden');
  appEl.classList.remove('hidden');
  userInfo.classList.remove('hidden');
  userAvatar.src = user.photoURL ?? '';
  userAvatar.classList.toggle('hidden', !user.photoURL);
  userName.textContent = user.displayName ?? '';
  switchView('home');

  const onError = (err: Error): void => {
    console.error(err);
    showToast('データの読み込みに失敗しました。再読み込みしてください');
  };
  const waiting = new Set(['firsts', 'ideas']);
  const loadedOne = (key: string): void => {
    if (waiting.delete(key) && waiting.size === 0) state.loaded = true;
  };
  state.unsubscribers.push(
    subscribeFirsts(user.uid, (items) => { state.firsts = items; loadedOne('firsts'); renderAll(); }, onError),
    subscribeIdeas(user.uid, (items) => { state.ideas = items; loadedOne('ideas'); renderAll(); }, onError),
  );
});

// 日付が変わったら思い出しカードなどを更新する
let lastDay = todayKey();
window.setInterval(() => {
  const t = todayKey();
  if (t !== lastDay) {
    lastDay = t;
    state.memoryOpenId = '';
    renderAll();
  }
}, 60 * 1000);

initTextareas();
