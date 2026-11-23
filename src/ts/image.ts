// 写真はブラウザ側で縮小し、JPEGのdata URLとしてFirestoreに保存する
// （Cloud Storage は新規プロジェクトだと有料プランが必要なため使わない）

/** 記録1件あたりの写真の枚数の上限 */
export const MAX_PHOTOS = 3;
/** 写真1枚あたりの上限（data URLの文字数）。3枚でもFirestoreの1MiB制限に収まる */
export const MAX_PHOTO_CHARS = 280_000;
/** 一覧用サムネイル（正方形）の上限 */
export const MAX_THUMB_CHARS = 40_000;

const DATA_URL_RE = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/;

export function isSafeImageDataUrl(v: unknown, max: number): v is string {
  return typeof v === 'string' && v.length <= max && DATA_URL_RE.test(v);
}

function loadFromSrc(src: string, revoke: boolean): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      if (revoke) URL.revokeObjectURL(src);
      resolve(img);
    };
    img.onerror = () => {
      if (revoke) URL.revokeObjectURL(src);
      reject(new Error('この画像は読み込めませんでした'));
    };
    img.src = src;
  });
}

interface Rect { sx: number; sy: number; sw: number; sh: number }

function draw(img: HTMLImageElement, r: Rect, w: number, h: number, quality: number): string {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('画像を処理できませんでした');
  // 透過PNGが黒くならないよう白で塗ってから描く
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, r.sx, r.sy, r.sw, r.sh, 0, 0, w, h);
  return canvas.toDataURL('image/jpeg', quality);
}

/** 上限サイズに収まるまで画質→解像度の順に落として圧縮する（縦横比はそのまま） */
function compress(img: HTMLImageElement, r: Rect, maxSide: number, maxChars: number): string {
  let side = Math.min(maxSide, Math.max(r.sw, r.sh));
  for (let attempt = 0; attempt < 6; attempt++) {
    const scale = side / Math.max(r.sw, r.sh);
    const w = Math.max(1, Math.round(r.sw * scale));
    const h = Math.max(1, Math.round(r.sh * scale));
    for (const q of [0.8, 0.68, 0.56]) {
      const url = draw(img, r, w, h, q);
      if (url.length <= maxChars) return url;
    }
    side = Math.round(side * 0.8);
  }
  throw new Error('画像を十分に小さくできませんでした');
}

/** 選んだ写真を長辺1200px以内のJPEGにする */
export async function processPhoto(file: File): Promise<string> {
  const img = await loadFromSrc(URL.createObjectURL(file), true);
  return compress(img, { sx: 0, sy: 0, sw: img.naturalWidth, sh: img.naturalHeight }, 1200, MAX_PHOTO_CHARS);
}

/** 保存する写真の1枚目から、一覧用の正方形サムネイルを作る */
export async function makeThumb(dataUrl: string): Promise<string> {
  const img = await loadFromSrc(dataUrl, false);
  const size = Math.min(img.naturalWidth, img.naturalHeight);
  const r = { sx: (img.naturalWidth - size) / 2, sy: (img.naturalHeight - size) / 2, sw: size, sh: size };
  return compress(img, r, 240, MAX_THUMB_CHARS);
}
