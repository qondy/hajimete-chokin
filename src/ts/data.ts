import { RankDef } from './wakuwaku';
import { Novelty, Verdict } from './types';

export interface Category {
  key: string; // 保存に使うので変更しないこと
  label: string;
  hint: string; // 図鑑で「？？？」のときに出すヒント
  examples: string[]; // ネタ帳のおすすめ
}

export const CATEGORIES: Category[] = [
  { key: 'food', label: '食べもの', hint: '食べたことのない料理や食材', examples: ['食べたことのない国の料理を食べる', '普段は頼まないメニューを頼む', '旬の野菜を初めて料理する'] },
  { key: 'place', label: '場所・おでかけ', hint: '行ったことのない場所', examples: ['降りたことのない駅で降りる', '入ったことのないお店に入る', 'いつもと違う道で帰る'] },
  { key: 'people', label: '人・会話', hint: 'はじめての人や話し方', examples: ['はじめての人に自分から話しかける', '久しぶりの友人に連絡する', 'お店の人におすすめを聞く'] },
  { key: 'learn', label: '学び・知識', hint: '知らなかった分野', examples: ['知らない分野の本を1冊読む', '気になった言葉の由来を調べる', 'オンライン講座を1回受ける'] },
  { key: 'tool', label: '道具・アプリ', hint: '使ったことのない道具', examples: ['使ったことのないアプリを試す', '家電の知らなかった機能を使う', '新しい文房具を使ってみる'] },
  { key: 'move', label: '体を動かす', hint: 'やったことのない運動', examples: ['やったことのないスポーツを体験する', '新しいストレッチを覚える', '利き手と逆の手で歯みがき'] },
  { key: 'make', label: 'つくる', hint: 'つくったことのないもの', examples: ['作ったことのない料理に挑戦', '絵や工作をしてみる', '短い文章や詩を書く'] },
  { key: 'play', label: '遊び・趣味', hint: 'はじめての遊び', examples: ['やったことのないゲームを遊ぶ', '楽器にさわってみる', 'パズルや謎解きに挑戦'] },
  { key: 'culture', label: '文化・芸術', hint: 'ふれたことのない作品', examples: ['美術館や博物館に行く', '聴いたことのないジャンルの音楽を聴く', '観たことのない国の映画を観る'] },
  { key: 'nature', label: '自然', hint: 'はじめて見る景色や生きもの', examples: ['朝日や夕日をじっくり見る', '名前を知らない花を調べる', 'はじめての公園や山を歩く'] },
  { key: 'work', label: '仕事', hint: '仕事での新しいやり方', examples: ['いつもと違う手順でやってみる', '新しい担当や役割を引き受ける', '他の部署の人と話す'] },
  { key: 'life', label: '暮らし', hint: '暮らしの中のはじめて', examples: ['部屋の模様替えをする', '新しい掃除のやり方を試す', '朝の過ごし方を変えてみる'] },
];

export const categoryById = (key: string): Category | null => CATEGORIES.find((c) => c.key === key) ?? null;
export const categoryLabel = (key: string): string => categoryById(key)?.label ?? 'そのほか';

export interface NoveltyDef {
  key: Novelty;
  label: string;
  xp: number;
}

export const NOVELTY: NoveltyDef[] = [
  { key: 'small', label: 'ちょっと新しい', xp: 10 },
  { key: 'big', label: 'かなり新しい', xp: 20 },
  { key: 'life', label: '人生初', xp: 40 },
];

export const noveltyOf = (key: string): NoveltyDef => NOVELTY.find((n) => n.key === key) ?? NOVELTY[0];

export interface VerdictDef {
  key: Exclude<Verdict, ''>;
  label: string; // 記録画面の選択肢
  badge: string; // 記録カードのバッジ
}

/** やってみてどうだったか（どちらでもなければ選ばない） */
export const VERDICTS: VerdictDef[] = [
  { key: 'again', label: 'またやりたい', badge: 'またやりたい' },
  { key: 'nope', label: '合わなかった・もうやらない', badge: 'もうやらない' },
];

export const verdictOf = (key: string): VerdictDef | null => VERDICTS.find((v) => v.key === key) ?? null;

/** 新しい分野ではじめて記録したときのボーナス経験値 */
export const NEW_CATEGORY_XP = 30;

/** 好奇心レベル（累計経験値） */
export const RANKS: RankDef[] = [
  { name: 'はじめの一歩', min: 0 },
  { name: 'ちょっと冒険', min: 50 },
  { name: '好奇心の芽', min: 150 },
  { name: '新しもの好き', min: 300 },
  { name: 'はじめて上手', min: 600 },
  { name: '冒険家', min: 1000 },
  { name: '好奇心マスター', min: 1600 },
  { name: 'はじめての達人', min: 2500 },
  { name: '永遠の初心者', min: 4000 },
];

/** 貯金の節目（この個数に届いたらお祝いする） */
export const MILESTONES = [1, 10, 30, 50, 100, 200, 365, 500, 1000];

/** 何日あいたら「最近はじめてが少なめ」を出すか */
export const QUIET_DAYS = 7;

/** 記録モーダルの入力例 */
export const TITLE_EXAMPLES = [
  'はじめてタイ料理を食べた',
  '降りたことのない駅で降りた',
  'はじめてヨガのクラスに出た',
  '知らないジャンルの本を読んだ',
];
