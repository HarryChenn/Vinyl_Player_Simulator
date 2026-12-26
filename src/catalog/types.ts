export type VinylStyle =
  | 'black' | 'solid' | 'translucent' | 'clear' | 'marble' | 'splatter' | 'swirl'
  | 'half' | 'tri' | 'colorInColor' | 'smoke' | 'picture' | 'glow' | 'galaxy'
  /** 两色交融 | 风车、放射楔形 | 从中心炸开 | 四拼 | 两面各一色 */
  | 'merge' | 'pinwheel' | 'burst' | 'quad' | 'sides';

/** 一张唱片胶体的外观 */
export interface VinylLook {
  style: VinylStyle;
  /** 主色在前 */
  colors: string[];
  /** 0 = 完全透明，1 = 不透明 */
  opacity: number;
  /** 溅在花纹上面的点子的颜色 */
  drops?: string[];
  /** 有一项资料没写、按样子猜的：两种颜色怎么分布，或随机混色是什么颜色 */
  loose?: '花纹' | '胶色';
  /** 原始描述，例如 "Red Translucent" */
  text: string;
}

/** 圆形以外的外形 */
export type Shape = 'heart' | 'star' | 'square' | 'triangle' | 'hexagon' | 'octagon' | 'nonagon' | 'decagon' | 'saw' | 'pumpkin' | 'egg' | 'flower' | 'cloud' | 'cross';
/** 盘面上的光学图案。hologram：浮在盘面上的立体图像；laser：激光刻在整个盘面上的彩虹花纹；foil：整面镭射膜；etched：空白面上的蚀刻，没有彩虹。side 是第几面（0 起），资料没写时为空 */
export interface Holo { kind: 'hologram' | 'laser' | 'foil' | 'etched'; side?: number }

export type DiscSize = 7 | 10 | 12;
export type Rpm = 33 | 45 | 78;
export type Packaging = 'single' | 'gatefold' | 'paper';
export type InnerSleeve = 'white' | 'kraft' | 'black' | 'printed';

export interface Track {
  id: string;
  title: string;
  /** 曲目真实时长（秒），决定沟槽宽度 */
  duration: number;
  /** 合辑里这首是谁唱的 */
  by?: string;
  /** 试听是同一首歌的另一个版本（原版顶混音版、录音室版顶现场） */
  other?: boolean;
  /** 资料没写时长，duration 是估的 */
  assumed?: boolean;
  /** YouTube 上的整首：编号、几秒（Discogs 用户挂在这张专辑上的） */
  video?: { id: string; len: number };
  /** audioUrl 只是 30 秒试听，有整首时让给整首 */
  clip?: boolean;
  /** 可播放的音频地址；没有时只有底噪 */
  audioUrl?: string;
  /** 整首录音在哪里、多大（字节）：先整个取下来，再交给 audioUrl */
  full?: { url: string; size: number };
  /** 音频本身的时长（试听片段会比曲目短） */
  audioDuration?: number;
  /** 整面录成一个文件时，这首从文件的第几秒开始 */
  audioFrom?: number;
}

/** label：真标芯的照片，只有老唱片有 */
export interface Side { name: string; tracks: Track[]; label?: string }

export interface Pressing {
  id: string;
  title?: string;
  year: string;
  country: string;
  label: string;
  catno: string;
  barcode?: string;
  size: DiscSize;
  /** 资料写的尺寸不是 7/10/12 寸时，照原样显示 */
  inch?: string;
  shape?: Shape;
  holo?: Holo;
  /** 唱机上用哪一档 */
  rpm: Rpm;
  /** 老唱片规定的转速不是 78 时（Edison 80，早年的有 70 到 90 多），照实写，唱盘按它转 */
  spin?: number;
  weight: number;
  /** 厚几毫米：只有不按克重算的才写 */
  thick?: number;
  look: VinylLook;
  /** 多碟而且各张颜色不同时，每张一个 */
  looks?: VinylLook[];
  packaging: Packaging;
  inner: InnerSleeve;
  /** 45 转大孔 */
  largeHole?: boolean;
  notes?: string;
  /** 每张碟两面：[A,B,C,D…]；未加载时为空 */
  sides: Side[];
  /** 曲目不是这一版登记的，借自这里；none 是都没有，missed 是这次没问到，不存 */
  borrowed?: 'MusicBrainz' | 'Apple Music' | 'none' | 'missed';
  coverUrl?: string;
  backUrl?: string;
  /** 描述里没有写明、由程序补上的字段 */
  assumed?: string[];
}

export interface Album {
  id: string;
  source: 'picks' | 'musicbrainz' | 'discogs' | 'archive';
  title: string;
  artist: string;
  year: string;
  genre: string;
  coverUrl?: string;
  /** coverUrl 打不开时改用的 */
  spareUrl?: string;
  /** 译名等，只用于搜索 */
  alias?: string;
  /** 封面的主要颜色，书脊和标芯跟着它走 */
  palette?: string[];
  /** 当年没有画封面，只有纸套。列表里用唱片本身的照片或所在专辑的封面，3D 里不贴 */
  plain?: boolean;
  /** 单曲或 EP；专辑不写 */
  kind?: 's' | 'e';
  apple?: { id: number; store: string; /** 店里写的艺人名，日本区常写成日文 */ who?: string };
  /** 同一张专辑在 MusicBrainz 上的编号，用来取封面和版本 */
  mb?: string;
  link?: string;
  /** 没有黑胶资料：曲目来自这里，分面和规格是估的。none 是连曲目也没有 */
  guess?: 'Apple Music' | 'MusicBrainz' | 'none' | 'missed';
  /** 先展示哪个版本 */
  star?: string;
  pressings: Pressing[];
}
