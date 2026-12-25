import type { Album, Pressing, Side, VinylLook } from './types';
import { parseVinylLook } from './parseVinyl';

/** 示例目录：专辑、艺人、厂牌全部虚构；乐曲由 audio/synth.ts 生成 */
const sides = (id: string, style: string, ...names: [string, number][][]): Side[] =>
  names.map((ts, i) => ({
    name: String.fromCharCode(65 + i),
    tracks: ts.map(([title, duration], j) => ({ id: `${id}-${i}${j}`, title, duration, synth: `${style}:${id}${i}${j}` })),
  }));

type P = Partial<Omit<Pressing, 'look'>> & { look: string | VinylLook };
function album(a: Omit<Album, 'source' | 'pressings'>, s: Side[], ps: P[]): Album {
  return {
    ...a, source: 'demo',
    pressings: ps.map((p, i) => ({
      year: a.year, country: '中国', label: '', catno: '', size: 12, rpm: 33, weight: 140, packaging: 'single', inner: 'white', sides: s,
      ...p, id: `${a.id}-${i + 1}`, look: typeof p.look === 'string' ? parseVinylLook(p.look) : p.look,
    })),
  };
}

export const DEMO: Album[] = [
  album({ id: 'night-tram', title: '夜班电车', artist: '城南四重奏', year: '1961', genre: '爵士', art: { kind: 'tram', palette: ['#17324a', '#f2b632', '#e9e2cf', '#c8452c'], seed: 3 } },
    sides('nt', 'jazz', [['末班 23:40', 372], ['雨刷', 285], ['第七站', 341]], [['空座位', 418], ['扶手', 256], ['回库', 322]]), [
      { look: 'Black', label: '南岸唱片', catno: 'NA-1007', weight: 160, inner: 'kraft', notes: '首版，深槽标芯' },
      { look: 'Black', year: '1978', country: '日本', label: '南岸唱片', catno: 'NA-1007J', notes: '再版，带歌词内页' },
      { look: '180 Gram Black', year: '2016', country: '德国', label: '复刻室', catno: 'RR-021', weight: 180, inner: 'black', notes: '母带重制' },
      { look: 'Blue Translucent', year: '2021', country: '欧洲', label: '复刻室', catno: 'RR-021B', weight: 180, inner: 'black', notes: '限量 500 张' },
      { look: 'Gold', year: '2024', country: '中国', label: '复刻室', catno: 'RR-021G', weight: 180, inner: 'black', notes: '唱片店日特别版' },
    ]),
  album({ id: 'static-garden', title: '静电花园', artist: '林檎电路', year: '1983', genre: '合成器流行', art: { kind: 'garden', palette: ['#f3c9d3', '#1f6f5c', '#e8472f', '#21245c'], seed: 11 } },
    sides('sg', 'synth', [['开机', 214], ['塑料郁金香', 247], ['220 伏', 263], ['示波器情歌', 301]], [['温室', 288], ['短路', 199], ['蜜蜂程序', 234], ['关机', 326]]), [
      { look: 'Black', country: '日本', label: '回路', catno: 'KR-8304', notes: '首版' },
      { look: 'Pink and Green Splatter', year: '2019', country: '美国', label: '晚安盒带', catno: 'GN-044', weight: 180, inner: 'printed' },
      { look: 'Glow In The Dark', year: '2020', country: '美国', label: '晚安盒带', catno: 'GN-044G', weight: 180, inner: 'black', notes: '夜光胶' },
      { look: 'Picture Disc', year: '1984', country: '日本', label: '回路', catno: 'KR-8304P', inner: 'white', notes: '画胶，底噪略高' },
      { look: 'Galaxy Purple Blue', year: '2023', country: '欧洲', label: '晚安盒带', catno: 'GN-101', weight: 180, inner: 'black' },
    ]),
  album({ id: 'tidal-index', title: 'Tidal Index', artist: 'Marrow Coast', year: '2014', genre: '氛围', art: { kind: 'tide', palette: ['#d9ded6', '#6f8f96', '#23404a', '#e0a06b'], seed: 7 } },
    sides('ti', 'ambient', [['Low Water', 512], ['Shelf', 433]], [['Kelp Clock', 604], ['Salt Line', 388]], [['Undertow Study', 702]], [['Harbour, Unlit', 566], ['High Water', 351]]), [
      { look: 'Clear', country: '英国', label: 'Foreshore', catno: 'FS-09LP', weight: 180, packaging: 'gatefold', inner: 'printed', notes: '2×LP，折门封套' },
      { look: 'Sea Glass Marble', country: '英国', label: 'Foreshore', catno: 'FS-09X', weight: 180, packaging: 'gatefold', inner: 'printed', notes: '2×LP，邮购限定' },
      { look: 'Smoke', year: '2022', country: '加拿大', label: 'Foreshore', catno: 'FS-09R', weight: 140, packaging: 'gatefold', inner: 'white', notes: '2×LP，再版' },
    ]),
  album({ id: 'iron-hymnal', title: 'Iron Hymnal', artist: 'The Furrow', year: '1972', genre: '布鲁斯摇滚', art: { kind: 'sun', palette: ['#e7d3a8', '#b5361d', '#2a1b17', '#d98324'], seed: 5 } },
    sides('ih', 'rock', [['Plough Song', 274], ['Rust Never Asked', 318], ['Anvil Boogie', 405]], [['Iron Hymnal', 486], ['Dry County', 233], ['Last Furlong', 367]]), [
      { look: 'Black', country: '美国', label: 'Threshold', catno: 'TH-2210', weight: 130, inner: 'printed', packaging: 'gatefold', notes: '首版，折门封套' },
      { look: 'Red', year: '1973', country: '新西兰', label: 'Threshold', catno: 'THNZ-2210', inner: 'white' },
      { look: 'Half Red Half Black', year: '2018', country: '美国', label: 'Threshold', catno: 'TH-2210H', weight: 180, inner: 'black' },
      { look: 'Tri-Color Red Yellow Orange', year: '2022', country: '美国', label: 'Threshold', catno: 'TH-2210T', weight: 180, inner: 'black', notes: '50 周年版' },
    ]),
  album({ id: 'tropical-post', title: '热带邮局', artist: 'Os Carteiros', year: '1967', genre: '波萨诺瓦', art: { kind: 'stamp', palette: ['#f0e4c8', '#1d8a78', '#f08a3c', '#27406e'], seed: 21 } },
    sides('tp', 'bossa', [['Selo Azul', 171], ['挂号信', 203], ['Maré de Março', 188], ['Rua Sem Nome', 226], ['午睡', 195]], [['Carta Aberta', 214], ['Guarda-Chuva', 177], ['航空邮件', 241], ['Domingo', 262]]), [
      { look: 'Black', country: '巴西', label: 'Correio', catno: 'CR-503', inner: 'white' },
      { look: 'Orange and Yellow Swirl', year: '2017', country: '法国', label: '复刻室', catno: 'RR-034', weight: 180, inner: 'kraft' },
      { look: 'Mint', year: '2023', country: '韩国', label: '复刻室', catno: 'RR-034M', weight: 180, inner: 'white' },
    ]),
  album({ id: 'slow-road', title: '慢速公路', artist: '十里店', year: '2020', genre: '节拍', art: { kind: 'road', palette: ['#2c2a33', '#e96f4a', '#f2d9b8', '#5b7f8c'], seed: 9 } },
    sides('sr', 'beats', [['收费站', 142], ['服务区的猫', 168], ['70 迈', 155], ['隧道', 187], ['雾灯', 133]], [['应急车道', 151], ['辅路', 164], ['加油站便当', 139], ['出口 12B', 222]]), [
      { look: 'Black', label: '边走边录', catno: 'BZ-018', inner: 'kraft' },
      { look: 'Orange in Cream Color in Color', label: '边走边录', catno: 'BZ-018C', weight: 180, inner: 'kraft', notes: '双色套胶，首批 300 张' },
      { look: 'Clear with Orange Splatter', year: '2022', label: '边走边录', catno: 'BZ-018S', weight: 180, inner: 'black', rpm: 45, notes: '45 转加大音量版' },
    ]),
  album({ id: 'soda', title: '汽水', artist: '小周末', year: '1985', genre: '城市流行', art: { kind: 'soda', palette: ['#f7d154', '#e2472f', '#fdf6e6', '#2f7dbd'], seed: 14 } },
    sides('sd', 'synth', [['汽水', 223]], [['玻璃瓶（器乐版）', 241]]), [
      { look: 'Black', country: '日本', label: '回路', catno: 'KR-07-112', size: 7, rpm: 45, weight: 40, packaging: 'paper', inner: 'white', largeHole: true, notes: '7 寸单曲，大孔' },
      { look: 'Red Translucent', country: '日本', label: '回路', catno: 'KR-07-112R', size: 7, rpm: 45, weight: 40, packaging: 'paper', inner: 'white', largeHole: true, notes: '电台宣传版' },
    ]),
  album({ id: 'rainy-porch', title: 'Rag for a Rainy Porch', artist: 'Abel Quince', year: '1927', genre: '拉格泰姆', art: { kind: 'shellac', palette: ['#b99a6b', '#3b2a1d', '#7a2a1e', '#e9dcc0'], seed: 2 } },
    sides('rp', 'rag', [['Rag for a Rainy Porch', 178]], [['Tin Bucket Two-Step', 169]]), [
      { look: 'Black', country: '美国', label: 'Pelican', catno: '4418', size: 10, rpm: 78, weight: 200, packaging: 'paper', inner: 'kraft', notes: '虫胶，78 转，单声道' },
    ]),
];
