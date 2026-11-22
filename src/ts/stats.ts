import { First } from './types';
import { CATEGORIES, MILESTONES, NEW_CATEGORY_XP, RANKS, noveltyOf } from './data';
import { RankState, rankOf } from './wakuwaku';
import { addDays, hashString, parseKey, todayKey, weekStart } from './dates';

/** 経験値 = 新しさごとの経験値の合計 + 記録したことのある分野の数 × ボーナス */
export function totalXp(firsts: First[]): number {
  const base = firsts.reduce((sum, f) => sum + noveltyOf(f.novelty).xp, 0);
  return base + exploredCategories(firsts).size * NEW_CATEGORY_XP;
}

export function curiosityRank(firsts: First[]): RankState {
  return rankOf(totalXp(firsts), RANKS);
}

export function exploredCategories(firsts: First[]): Set<string> {
  const keys = new Set(CATEGORIES.map((c) => c.key));
  return new Set(firsts.map((f) => f.category).filter((k) => keys.has(k)));
}

export function monthCount(firsts: First[], month: string): number {
  return firsts.filter((f) => f.date.startsWith(month)).length;
}

/** 今週（まだ記録がなければ先週）から何週続けて「はじめて」を記録できているか */
export function weekStreak(firsts: First[]): number {
  const weeks = new Set(firsts.map((f) => weekStart(f.date)));
  let cursor = weekStart(todayKey());
  if (!weeks.has(cursor)) cursor = addDays(cursor, -7);
  let count = 0;
  while (weeks.has(cursor)) {
    count += 1;
    cursor = addDays(cursor, -7);
  }
  return count;
}

/** 最後の記録から何日たったか（記録なしは null） */
export function daysSinceLast(firsts: First[]): number | null {
  if (firsts.length === 0) return null;
  const latest = firsts.reduce((max, f) => (f.date > max ? f.date : max), firsts[0].date);
  const diff = parseKey(todayKey()).getTime() - parseKey(latest).getTime();
  return Math.max(0, Math.round(diff / 86_400_000));
}

/** 次の節目（もう全部超えていたら null） */
export function nextMilestone(count: number): number | null {
  return MILESTONES.find((m) => m > count) ?? null;
}

/** before → after で新しく届いた節目（なければ null） */
export function reachedMilestone(before: number, after: number): number | null {
  const hit = MILESTONES.filter((m) => m > before && m <= after);
  return hit.length ? hit[hit.length - 1] : null;
}

export interface Memory {
  first: First;
  label: string;
}

/**
 * 思い出す「はじめて」を選ぶ。1年前・半年前・1か月前・1週間前（前後3日）を優先し、
 * なければ1週間以上前の記録から日替わりで1つ選ぶ。
 */
export function pickMemory(firsts: First[]): Memory | null {
  const today = todayKey();
  const targets: { days: number; label: string }[] = [
    { days: 365, label: '1年前のはじめて' },
    { days: 182, label: '半年前のはじめて' },
    { days: 30, label: '1か月前のはじめて' },
    { days: 7, label: '1週間前のはじめて' },
  ];
  for (const t of targets) {
    const center = addDays(today, -t.days);
    const from = addDays(center, -3);
    const to = addDays(center, 3);
    const hits = firsts.filter((f) => f.date >= from && f.date <= to);
    if (hits.length) return { first: hits[hashString(today) % hits.length], label: t.label };
  }
  const weekAgo = addDays(today, -7);
  const older = firsts.filter((f) => f.date <= weekAgo);
  if (older.length === 0) return null;
  return { first: older[hashString(today) % older.length], label: '前のはじめて' };
}

/** 記録の多い順の分野ごとの件数 */
export function countByCategory(firsts: First[]): Map<string, number> {
  const map = new Map<string, number>();
  firsts.forEach((f) => map.set(f.category, (map.get(f.category) ?? 0) + 1));
  return map;
}

/** その分野で最初に記録した日 */
export function firstDateOf(firsts: First[], category: string): string {
  return firsts.filter((f) => f.category === category).reduce((min, f) => (!min || f.date < min ? f.date : min), '');
}
