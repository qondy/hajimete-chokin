import {
  collection, doc, onSnapshot, addDoc, updateDoc, deleteDoc, serverTimestamp, writeBatch,
} from 'firebase/firestore';
import { db } from './firebase';
import { First, Idea, Novelty, Verdict } from './types';
import { CATEGORIES, NOVELTY, VERDICTS } from './data';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export const MAX_TITLE = 40;
export const MAX_NOTE = 500;
export const MAX_IDEA = 40;
export const MAX_IDEAS = 100;
export const MAX_IDEA_MEMO = 500;

const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const dateStr = (v: unknown): string => (typeof v === 'string' && DATE_RE.test(v) ? v : '');
const millis = (v: unknown): number =>
  (v && typeof (v as { toMillis?: unknown }).toMillis === 'function'
    ? (v as { toMillis: () => number }).toMillis() : Date.now());
const clip = (s: string, max: number): string => s.trim().slice(0, max);
const oneOf = (v: unknown, keys: string[]): string => (typeof v === 'string' && keys.includes(v) ? v : '');

const CATEGORY_KEYS = CATEGORIES.map((c) => c.key);
const NOVELTY_KEYS = NOVELTY.map((n) => n.key as string);
const VERDICT_KEYS = VERDICTS.map((v) => v.key as string);

const col = (uid: string, name: string) => collection(db, 'users', uid, name);
const ref = (uid: string, name: string, id: string) => doc(db, 'users', uid, name, id);

type OnError = (err: Error) => void;

// ============================================================
// 購読
// ============================================================
export function subscribeFirsts(uid: string, onData: (items: First[]) => void, onError: OnError): () => void {
  return onSnapshot(col(uid, 'firsts'), (snap) => {
    const list: First[] = [];
    snap.forEach((d) => {
      const data = d.data();
      const title = clip(str(data.title), MAX_TITLE);
      const date = dateStr(data.date);
      if (!title || !date) return;
      list.push({
        id: d.id,
        title,
        category: oneOf(data.category, CATEGORY_KEYS) || 'life',
        novelty: (oneOf(data.novelty, NOVELTY_KEYS) || 'small') as Novelty,
        date,
        note: str(data.note).slice(0, MAX_NOTE),
        verdict: oneOf(data.verdict, VERDICT_KEYS) as Verdict,
        createdAt: millis(data.createdAt),
      });
    });
    list.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
    onData(list);
  }, onError);
}

export function subscribeIdeas(uid: string, onData: (items: Idea[]) => void, onError: OnError): () => void {
  return onSnapshot(col(uid, 'ideas'), (snap) => {
    const list: Idea[] = [];
    snap.forEach((d) => {
      const data = d.data();
      const text = clip(str(data.text), MAX_IDEA);
      if (!text) return;
      list.push({
        id: d.id,
        text,
        category: oneOf(data.category, CATEGORY_KEYS),
        memo: str(data.memo).slice(0, MAX_IDEA_MEMO),
        createdAt: millis(data.createdAt),
      });
    });
    list.sort((a, b) => b.createdAt - a.createdAt);
    onData(list);
  }, onError);
}

// ============================================================
// はじめての記録
// ============================================================
export interface FirstInput {
  title: string;
  category: string;
  novelty: string;
  date: string;
  note: string;
  verdict: string;
}

function firstPayload(input: FirstInput) {
  return {
    title: clip(input.title, MAX_TITLE),
    category: oneOf(input.category, CATEGORY_KEYS) || 'life',
    novelty: oneOf(input.novelty, NOVELTY_KEYS) || 'small',
    date: dateStr(input.date),
    note: clip(input.note, MAX_NOTE),
    verdict: oneOf(input.verdict, VERDICT_KEYS),
  };
}

/** 記録を追加する。ネタ帳から実行した場合は、そのネタも同時に消す */
export async function createFirst(uid: string, input: FirstInput, doneIdeaId: string | null): Promise<void> {
  if (!doneIdeaId) {
    await addDoc(col(uid, 'firsts'), { ...firstPayload(input), createdAt: serverTimestamp() });
    return;
  }
  const batch = writeBatch(db);
  batch.set(doc(col(uid, 'firsts')), { ...firstPayload(input), createdAt: serverTimestamp() });
  batch.delete(ref(uid, 'ideas', doneIdeaId));
  await batch.commit();
}

export function updateFirst(uid: string, id: string, input: FirstInput): Promise<void> {
  return updateDoc(ref(uid, 'firsts', id), firstPayload(input));
}

export function deleteFirst(uid: string, id: string): Promise<void> {
  return deleteDoc(ref(uid, 'firsts', id));
}

// ============================================================
// ネタ帳
// ============================================================
export interface IdeaInput {
  text: string;
  category: string;
  memo: string;
}

function ideaPayload(input: IdeaInput) {
  return {
    text: clip(input.text, MAX_IDEA),
    category: oneOf(input.category, CATEGORY_KEYS),
    memo: clip(input.memo, MAX_IDEA_MEMO),
  };
}

export async function createIdea(uid: string, input: IdeaInput): Promise<void> {
  await addDoc(col(uid, 'ideas'), { ...ideaPayload(input), createdAt: serverTimestamp() });
}

export function updateIdea(uid: string, id: string, input: IdeaInput): Promise<void> {
  return updateDoc(ref(uid, 'ideas', id), ideaPayload(input));
}

export function deleteIdea(uid: string, id: string): Promise<void> {
  return deleteDoc(ref(uid, 'ideas', id));
}
