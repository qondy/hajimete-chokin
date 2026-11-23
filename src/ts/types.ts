/** 新しさの度合い（data.ts の NOVELTY の key） */
export type Novelty = 'small' | 'big' | 'life';

/** やってみてどうだったか（data.ts の VERDICTS の key。空文字 = まだ決めていない） */
export type Verdict = '' | 'again' | 'nope';

/** はじめての記録（Firestore: users/{uid}/firsts） */
export interface First {
  id: string;
  title: string;
  category: string; // CATEGORIES の key
  novelty: Novelty;
  date: string; // YYYY-MM-DD
  note: string;
  verdict: Verdict;
  thumb: string; // 1枚目の写真の正方形サムネイル（data URL。写真なしは空文字）
  photoCount: number; // 写真の枚数（本体は users/{uid}/firstPhotos/{id}）
  createdAt: number;
}

/** やってみたいことのネタ帳（Firestore: users/{uid}/ideas） */
export interface Idea {
  id: string;
  text: string;
  category: string; // CATEGORIES の key（空文字 = 指定なし）
  memo: string; // どこで・なぜやりたいか・参考URLなど
  createdAt: number;
}
