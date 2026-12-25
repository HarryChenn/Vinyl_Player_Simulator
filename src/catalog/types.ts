export type VinylStyle =
  | 'black' | 'solid' | 'translucent' | 'clear' | 'marble' | 'splatter' | 'swirl'
  | 'half' | 'tri' | 'colorInColor' | 'smoke' | 'picture' | 'glow' | 'galaxy';

/** 一张唱片胶体的外观 */
export interface VinylLook {
  style: VinylStyle;
  /** 主色在前 */
  colors: string[];
  /** 0 = 完全透明，1 = 不透明 */
  opacity: number;
  /** 原始描述，例如 "Red Translucent" */
  text: string;
}

export type DiscSize = 7 | 10 | 12;
export type Rpm = 33 | 45 | 78;
export type Packaging = 'single' | 'gatefold' | 'paper';
export type InnerSleeve = 'white' | 'kraft' | 'black' | 'printed';
export type Grade = 'M' | 'NM' | 'VG+' | 'VG' | 'G';

export interface Track {
  id: string;
  title: string;
  /** 曲目真实时长（秒），决定沟槽宽度 */
  duration: number;
  /** 资料没写时长，duration 是估的 */
  assumed?: boolean;
  /** 可播放的音频地址；没有时只有底噪 */
  audioUrl?: string;
  /** 音频本身的时长（试听片段会比曲目短） */
  audioDuration?: number;
}

export interface Side { name: string; tracks: Track[] }

export interface Pressing {
  id: string;
  title?: string;
  year: string;
  country: string;
  label: string;
  catno: string;
  barcode?: string;
  size: DiscSize;
  rpm: Rpm;
  weight: number;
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
  coverUrl?: string;
  backUrl?: string;
  /** 描述里没有写明、由程序补上的字段 */
  assumed?: string[];
}

export interface Album {
  id: string;
  source: 'picks' | 'musicbrainz' | 'discogs';
  title: string;
  artist: string;
  year: string;
  genre: string;
  coverUrl?: string;
  /** 译名等，只用于搜索 */
  alias?: string;
  /** 封面的主要颜色，书脊和标芯跟着它走 */
  palette?: string[];
  /** 当年没有画封面，只有纸套 */
  plain?: boolean;
  apple?: { id: number; store: string };
  link?: string;
  pressings: Pressing[];
}
