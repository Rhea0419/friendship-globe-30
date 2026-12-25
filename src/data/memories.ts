import { publicUrl } from '../lib/publicUrl';

export type MediaKind = 'image' | 'video';

export type MemoryMedia = {
  id: string;
  type: MediaKind;
  src: string;
  alt: string;
  poster?: string;
};

export type Memory = {
  id: string;
  city: string;
  country: string;
  year: number;
  date: string;
  lat: number;
  lng: number;
  caption: string;
  media: MemoryMedia[];
  custom?: boolean;
};

export type AlbumSettings = {
  title: string;
  subtitle: string;
  tagline: string;
  letterTo: string;
  letterBody: string;
  letterSign: string;
};

export const DEFAULT_SETTINGS: AlbumSettings = {
  title: '三十年 · 我们的世界足迹',
  subtitle: '30TH FRIENDSHIP ANNIVERSARY · 1996 — 2026',
  tagline: '愿下个三十年，依然和你一起看遍世界星光',
  letterTo: '致 我最亲爱的你',
  letterBody: '三十年，一万多个日夜。\n从 1996 年的北京出发，我们一起走过山海、穿过四季。\n这颗星球很大，因为有你，每一站都闪闪发光。\n愿下个三十年，我们继续并肩看世界。',
  letterSign: '永远的闺蜜 · 1996 — 2026',
};

export const CITY_PRESETS = [
  { city: '京都', country: '日本', lat: 35.0116, lng: 135.7681 },
  { city: '纽约', country: '美国', lat: 40.7128, lng: -74.006 },
  { city: '罗马', country: '意大利', lat: 41.9028, lng: 12.4964 },
  { city: '巴厘岛', country: '印度尼西亚', lat: -8.4095, lng: 115.1889 },
  { city: '伦敦', country: '英国', lat: 51.5074, lng: -0.1278 },
  { city: '布拉格', country: '捷克', lat: 50.0755, lng: 14.4378 },
  { city: '新加坡', country: '新加坡', lat: 1.3521, lng: 103.8198 },
  { city: '开罗', country: '埃及', lat: 30.0444, lng: 31.2357 },
  { city: '里约热内卢', country: '巴西', lat: -22.9068, lng: -43.1729 },
  { city: '温哥华', country: '加拿大', lat: 49.2827, lng: -123.1207 },
] as const;

export const SAMPLE_MEMORIES: Memory[] = [
  {
    id: 'beijing-1996',
    city: '北京',
    country: '中国',
    year: 1996,
    date: '1996.10.02',
    lat: 39.9042,
    lng: 116.4074,
    caption: '那年秋天的风里，我们第一次把对方的名字，轻轻放进了往后的岁月。',
    media: [
      { id: 'bj-1', type: 'image', src: publicUrl('memories/beijing-palace.jpg'), alt: '北京故宫暮色' },
      { id: 'bj-2', type: 'image', src: publicUrl('memories/beijing-hutong.jpg'), alt: '北京胡同灯笼' },
      {
        id: 'bj-3',
        type: 'video',
        src: publicUrl('memories/beijing.mp4'),
        poster: publicUrl('memories/beijing-palace.jpg'),
        alt: '北京暮色缓缓掠过',
      },
    ],
  },
  {
    id: 'shanghai-2004',
    city: '上海',
    country: '中国',
    year: 2004,
    date: '2004.05.16',
    lat: 31.2304,
    lng: 121.4737,
    caption: '外滩的灯刚刚亮起，我们约定，下一次还要一起走得更远。',
    media: [
      { id: 'sh-1', type: 'image', src: publicUrl('memories/shanghai-bund.jpg'), alt: '上海外滩夜色' },
      { id: 'sh-2', type: 'image', src: publicUrl('memories/shanghai-garden.jpg'), alt: '上海豫园灯影' },
      {
        id: 'sh-3',
        type: 'video',
        src: publicUrl('memories/shanghai.mp4'),
        poster: publicUrl('memories/shanghai-bund.jpg'),
        alt: '外滩灯火缓缓流动',
      },
    ],
  },
  {
    id: 'lijiang-2009',
    city: '丽江',
    country: '中国',
    year: 2009,
    date: '2009.04.11',
    lat: 26.8721,
    lng: 100.2299,
    caption: '古城的石板路很慢，慢到刚好听完彼此没说完的话。',
    media: [
      { id: 'lj-1', type: 'image', src: publicUrl('memories/lijiang-town.jpg'), alt: '丽江古城夜色' },
      { id: 'lj-2', type: 'image', src: publicUrl('memories/lijiang-mountain.jpg'), alt: '玉龙雪山晨光' },
      {
        id: 'lj-3',
        type: 'video',
        src: publicUrl('memories/lijiang.mp4'),
        poster: publicUrl('memories/lijiang-town.jpg'),
        alt: '丽江灯火与雪山',
      },
    ],
  },
  {
    id: 'tokyo-2013',
    city: '东京',
    country: '日本',
    year: 2013,
    date: '2013.11.08',
    lat: 35.6762,
    lng: 139.6503,
    caption: '夜色里的灯轻轻闪着，像我们一路攒下的小小欢喜。',
    media: [
      { id: 'tk-1', type: 'image', src: publicUrl('memories/tokyo-night.jpg'), alt: '东京雨夜与塔影' },
      { id: 'tk-2', type: 'image', src: publicUrl('memories/tokyo-sakura.jpg'), alt: '东京樱花石阶' },
      {
        id: 'tk-3',
        type: 'video',
        src: publicUrl('memories/tokyo.mp4'),
        poster: publicUrl('memories/tokyo-night.jpg'),
        alt: '东京夜巷缓缓前行',
      },
    ],
  },
  {
    id: 'paris-2016',
    city: '巴黎',
    country: '法国',
    year: 2016,
    date: '2016.06.21',
    lat: 48.8566,
    lng: 2.3522,
    caption: '塞纳河边的风很轻，我们把这些年的故事，又慢慢讲了一遍。',
    media: [
      { id: 'pr-1', type: 'image', src: publicUrl('memories/paris-seine.jpg'), alt: '巴黎塞纳河暮色' },
      { id: 'pr-2', type: 'image', src: publicUrl('memories/paris-cafe.jpg'), alt: '巴黎街角咖啡座' },
      {
        id: 'pr-3',
        type: 'video',
        src: publicUrl('memories/paris.mp4'),
        poster: publicUrl('memories/paris-seine.jpg'),
        alt: '塞纳河与铁塔夜色',
      },
    ],
  },
  {
    id: 'iceland-2019',
    city: '雷克雅未克',
    country: '冰岛',
    year: 2019,
    date: '2019.09.28',
    lat: 64.1466,
    lng: -21.9426,
    caption: '极光落下的时候，世界安静得只剩下我们并肩的呼吸。',
    media: [
      { id: 'is-1', type: 'image', src: publicUrl('memories/iceland-aurora.jpg'), alt: '冰岛极光海岸' },
      { id: 'is-2', type: 'image', src: publicUrl('memories/iceland-coast.jpg'), alt: '冰岛黑沙滩暮色' },
      {
        id: 'is-3',
        type: 'video',
        src: publicUrl('memories/iceland.mp4'),
        poster: publicUrl('memories/iceland-aurora.jpg'),
        alt: '极光在夜空缓缓流动',
      },
    ],
  },
  {
    id: 'switzerland-2022',
    city: '因特拉肯',
    country: '瑞士',
    year: 2022,
    date: '2022.07.14',
    lat: 46.6863,
    lng: 7.8632,
    caption: '雪山顶上的阳光金得像祝福。我们站了很久，谁也不想先离开。',
    media: [
      { id: 'ch-1', type: 'image', src: publicUrl('memories/switzerland-alps.jpg'), alt: '瑞士阿尔卑斯湖光' },
      { id: 'ch-2', type: 'image', src: publicUrl('memories/switzerland-village.jpg'), alt: '瑞士山间小镇' },
      {
        id: 'ch-3',
        type: 'video',
        src: publicUrl('memories/switzerland.mp4'),
        poster: publicUrl('memories/switzerland-alps.jpg'),
        alt: '雪山与湖面倒影',
      },
    ],
  },
  {
    id: 'sydney-2024',
    city: '悉尼',
    country: '澳大利亚',
    year: 2024,
    date: '2024.02.03',
    lat: -33.8688,
    lng: 151.2093,
    caption: '海风把笑声吹得很远，远到像能吹过下一个十年。',
    media: [
      { id: 'sy-1', type: 'image', src: publicUrl('memories/sydney-opera.jpg'), alt: '悉尼歌剧院暮色' },
      { id: 'sy-2', type: 'image', src: publicUrl('memories/sydney-bridge.jpg'), alt: '悉尼海港大桥夜色' },
      {
        id: 'sy-3',
        type: 'video',
        src: publicUrl('memories/sydney.mp4'),
        poster: publicUrl('memories/sydney-opera.jpg'),
        alt: '悉尼港湾暮色',
      },
    ],
  },
  {
    id: 'santorini-2026',
    city: '圣托里尼',
    country: '希腊',
    year: 2026,
    date: '2026.05.20',
    lat: 36.3932,
    lng: 25.4615,
    caption: '爱琴海的暮色把白墙染成玫瑰金。三十年了，还好一直是你。',
    media: [
      { id: 'sa-1', type: 'image', src: publicUrl('memories/santorini-sunset.jpg'), alt: '圣托里尼日落白墙' },
      { id: 'sa-2', type: 'image', src: publicUrl('memories/santorini-caldera.jpg'), alt: '圣托里尼火山口海景' },
      {
        id: 'sa-3',
        type: 'video',
        src: publicUrl('memories/santorini.mp4'),
        poster: publicUrl('memories/santorini-sunset.jpg'),
        alt: '圣托里尼暮色',
      },
    ],
  },
  {
    id: 'salzburg-2019',
    city: '萨尔茨堡',
    country: '奥地利',
    year: 2019,
    date: '2019.09.28',
    lat: 47.7988,
    lng: 13.0461,
    caption: '2019 年 9 月，萨尔茨堡老城。',
    media: [
      { id: 'salzburg-1', type: 'image', src: publicUrl('memories/salzburg-2019-01.jpg'), alt: '萨尔茨堡老城，绿色洋葱顶教堂与城堡山' },
      { id: 'salzburg-2', type: 'image', src: publicUrl('memories/salzburg-2019-02.jpg'), alt: '萨尔茨堡高处俯瞰城区与山谷' },
      { id: 'salzburg-3', type: 'image', src: publicUrl('memories/salzburg-2019-03.jpg'), alt: '萨尔茨堡主教座堂广场' },
    ],
  },
  {
    id: 'sankt-gilgen-2019',
    city: '圣吉尔根',
    country: '奥地利',
    year: 2019,
    date: '2019.09.29',
    lat: 47.7655,
    lng: 13.3681,
    caption: '2019 年 9 月，圣吉尔根的湖边。',
    media: [
      { id: 'gilgen-1', type: 'image', src: publicUrl('memories/gilgen-2019-01.jpg'), alt: '湖边黄外套合影' },
      { id: 'gilgen-2', type: 'image', src: publicUrl('memories/gilgen-2019-02.jpg'), alt: '圣吉尔根湖边码头与帆船' },
      { id: 'gilgen-3', type: 'image', src: publicUrl('memories/gilgen-2019-03.jpg'), alt: '湖边黄外套合影' },
    ],
  },
  {
    id: 'budapest-2019',
    city: '布达佩斯',
    country: '匈牙利',
    year: 2019,
    date: '2019.10.01',
    lat: 47.5021,
    lng: 19.0349,
    caption: '2019 年 10 月，布达佩斯渔人堡。',
    media: [
      { id: 'budapest-1', type: 'image', src: publicUrl('memories/budapest-2019.jpg'), alt: '布达佩斯渔人堡前的合影' },
    ],
  },
  {
    id: 'wiener-neustadt-2019',
    city: '维也纳新城',
    country: '奥地利',
    year: 2019,
    date: '2019.10.04',
    lat: 47.8447,
    lng: 16.2568,
    caption: '2019 年 10 月，维也纳新城。',
    media: [
      { id: 'wn-1', type: 'image', src: publicUrl('memories/wiener-neustadt-2019.jpg'), alt: '维也纳新城直升机机库合影' },
    ],
  },
  {
    id: 'beijing-2024',
    city: '北京',
    country: '中国',
    year: 2024,
    date: '2024.01.02',
    lat: 39.9042,
    lng: 116.4074,
    caption: '2024 年冬天，北京一师附小。',
    media: [
      { id: 'bj24-1', type: 'image', src: publicUrl('memories/beijing-2024-01.jpg'), alt: '北京冬日街头' },
      { id: 'bj24-2', type: 'image', src: publicUrl('memories/beijing-2024-02.jpg'), alt: '北京一师附小门口' },
      { id: 'bj24-3', type: 'image', src: publicUrl('memories/beijing-2024-03.jpg'), alt: '北京冬日合影' },
    ],
  },
  {
    id: 'austria-ski-2017',
    city: '奥地利',
    country: '奥地利',
    year: 2017,
    date: '2017.01.21',
    lat: 47.5162,
    lng: 14.5501,
    caption: '2017 年 1 月，奥地利的雪场。',
    media: [
      { id: 'ski-1', type: 'image', src: publicUrl('memories/austria-ski-2017-01.jpg'), alt: '奥地利雪场合影' },
      { id: 'ski-2', type: 'image', src: publicUrl('memories/austria-ski-2017-02.jpg'), alt: '奥地利滑雪场合影' },
    ],
  },
  {
    id: 'beijing-2018',
    city: '北京',
    country: '中国',
    year: 2018,
    date: '2018.08.10',
    lat: 39.9042,
    lng: 116.4074,
    caption: '2018 年 8 月，北京。',
    media: [
      { id: 'bj18-1', type: 'image', src: publicUrl('memories/beijing-2018.jpg'), alt: '北京室内市场合影' },
    ],
  },
  {
    id: 'spain-seafood',
    city: '西班牙',
    country: '西班牙',
    year: 0,
    date: '',
    lat: 40.4637,
    lng: -3.7492,
    caption: '西班牙的海鲜餐厅。',
    media: [
      { id: 'spain-1', type: 'image', src: publicUrl('memories/spain-seafood-01.jpg'), alt: '西班牙海鲜餐厅' },
      { id: 'spain-2', type: 'image', src: publicUrl('memories/spain-seafood-02.jpg'), alt: '西班牙海鲜拼贴' },
    ],
  },
  {
    id: 'germany-lake',
    city: '德国',
    country: '德国',
    year: 0,
    date: '',
    lat: 51.1657,
    lng: 10.4515,
    caption: '德国的冬天湖边。',
    media: [
      { id: 'de-1', type: 'image', src: publicUrl('memories/germany-lake.jpg'), alt: '德国冬天湖边' },
    ],
  },
  {
    id: 'tenerife-2024',
    city: '特内里费',
    country: '西班牙',
    year: 2024,
    date: '2024.02.11',
    lat: 28.2916,
    lng: -16.6291,
    caption: '2024 年 2 月，特内里费岛。',
    media: [
      { id: 'tf-1', type: 'image', src: publicUrl('memories/tenerife-01.jpg'), alt: '特内里费红褐色岩壁前' },
      { id: 'tf-2', type: 'image', src: publicUrl('memories/tenerife-02.jpg'), alt: '特内里费红褐色岩壁' },
      { id: 'tf-3', type: 'image', src: publicUrl('memories/tenerife-03.jpg'), alt: '特内里费层状岩壁合影' },
    ],
  },
];

export function sortMemories(memories: Memory[]): Memory[] {
  return [...memories].sort((a, b) => {
    const ay = a.year || 9999;
    const by = b.year || 9999;
    return ay - by || a.date.localeCompare(b.date);
  });
}
