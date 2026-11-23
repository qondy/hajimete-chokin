import {
  collection, doc, onSnapshot, getDoc, updateDoc, serverTimestamp, writeBatch, addDoc, deleteDoc,
} from 'firebase/firestore';
import { db } from './firebase';
import { First, Idea, Novelty, Verdict } from './types';
import { CATEGORIES, NOVELTY, VERDICTS } from './data';
import { MAX_PHOTOS, MAX_PHOTO_CHARS, MAX_THUMB_CHARS, isSafeImageDataUrl } from './image';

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
        thumb: isSafeImageDataUrl(data.thumb, MAX_THUMB_CHARS) ? data.thumb : '',
        photoCount: typeof data.photoCount === 'number' ? Math.max(0, Math.min(MAX_PHOTOS, Math.floor(data.photoCount))) : 0,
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

/** 写真の変更（null = 変更なし）。thumb は1枚目から作った正方形サムネイル */
export interface PhotoChange {
  photos: string[];
  thumb: string;
}

function photoFields(change: PhotoChange) {
  const photos = change.photos.filter((p) => isSafeImageDataUrl(p, MAX_PHOTO_CHARS)).slice(0, MAX_PHOTOS);
  const thumb = photos.length && isSafeImageDataUrl(change.thumb, MAX_THUMB_CHARS) ? change.thumb : '';
  return { photos, meta: { thumb, photoCount: photos.length } };
}

/** 記録を追加する。ネタ帳から実行した場合は、そのネタも同時に消す */
export async function createFirst(uid: string, input: FirstInput, doneIdeaId: string | null, photo: PhotoChange | null): Promise<void> {
  const batch = writeBatch(db);
  const firstRef = doc(col(uid, 'firsts'));
  const p = photoFields(photo ?? { photos: [], thumb: '' });
  batch.set(firstRef, { ...firstPayload(input), ...p.meta, createdAt: serverTimestamp() });
  if (p.photos.length) batch.set(ref(uid, 'firstPhotos', firstRef.id), { photos: p.photos });
  if (doneIdeaId) batch.delete(ref(uid, 'ideas', doneIdeaId));
  await batch.commit();
}

export async function updateFirst(uid: string, id: string, input: FirstInput, photo: PhotoChange | null): Promise<void> {
  if (!photo) {
    await updateDoc(ref(uid, 'firsts', id), firstPayload(input));
    return;
  }
  const p = photoFields(photo);
  const batch = writeBatch(db);
  batch.update(ref(uid, 'firsts', id), { ...firstPayload(input), ...p.meta });
  if (p.photos.length) batch.set(ref(uid, 'firstPhotos', id), { photos: p.photos });
  else batch.delete(ref(uid, 'firstPhotos', id));
  await batch.commit();
}

export async function deleteFirst(uid: string, id: string): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(ref(uid, 'firsts', id));
  batch.delete(ref(uid, 'firstPhotos', id));
  await batch.commit();
}

/** 記録の写真（本体）を読み込む */
export async function loadPhotos(uid: string, id: string): Promise<string[]> {
  const snap = await getDoc(ref(uid, 'firstPhotos', id));
  const list = snap.exists() ? (snap.data().photos as unknown) : [];
  return Array.isArray(list) ? list.filter((p) => isSafeImageDataUrl(p, MAX_PHOTO_CHARS)).slice(0, MAX_PHOTOS) : [];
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
