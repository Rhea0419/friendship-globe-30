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
    year: 0,
    date: '',
    lat: 39.9042,
    lng: 116.4074,
    caption: '北京。2018 年 8 月的室内合影，还有 2024 年冬天的一师附小。',
    media: [
      { id: 'bj18-1', type: 'image', src: publicUrl('memories/beijing-2018.jpg'), alt: '北京室内市场合影' },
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
    caption: '圣吉尔根的沃尔夫冈湖边。',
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
      { id: 'tf-4', type: 'image', src: publicUrl('memories/tenerife-2024-04.jpg'), alt: '2024 年特内里费红褐色岩壁前的合影' },
    ],
  },
  {
    id: 'vienna-2024',
    city: '维也纳',
    country: '奥地利',
    year: 2024,
    date: '',
    lat: 48.21,
    lng: 16.357,
    caption: '2024 年，维也纳市政厅。',
    media: [
      { id: 'vie-1', type: 'image', src: publicUrl('memories/vienna-2024.jpg'), alt: '维也纳市政厅前的合影' },
    ],
  },
  {
    id: 'valletta-malta',
    city: '瓦莱塔',
    country: '马耳他',
    year: 0,
    date: '',
    lat: 35.8989,
    lng: 14.5146,
    caption: '马耳他瓦莱塔。',
    media: [
      { id: 'mt-1', type: 'image', src: publicUrl('memories/valletta-ferry.jpg'), alt: '瓦莱塔渡轮前的合影' },
      { id: 'mt-2', type: 'image', src: publicUrl('memories/malta-red-01.jpg'), alt: '马耳他红裙合影' },
      { id: 'mt-3', type: 'image', src: publicUrl('memories/malta-red-02.jpg'), alt: '马耳他红裙镜前合影' },
    ],
  },
  {
    id: 'positano-2025',
    city: '波西塔诺',
    country: '意大利',
    year: 2025,
    date: '2025.06',
    lat: 40.62413,
    lng: 14.50172,
    caption: '2025 年 6 月，波西塔诺。',
    media: [
      { id: 'pos-1', type: 'image', src: publicUrl('memories/positano-2025-01.jpg'), alt: '波西塔诺黄色菲亚特旁的合影' },
      { id: 'pos-2', type: 'image', src: publicUrl('memories/positano-2025-02.jpg'), alt: '波西塔诺黄色菲亚特旁的另一种姿势' },
      { id: 'pos-3', type: 'image', src: publicUrl('memories/positano-2025-03.jpg'), alt: '波西塔诺海边与帆船' },
      { id: 'pos-4', type: 'image', src: publicUrl('memories/positano-2025-04.jpg'), alt: '波西塔诺海边格子裙合影' },
    ],
  },
  {
    id: 'amalfi-2025',
    city: '阿马尔菲',
    country: '意大利',
    year: 2025,
    date: '2025.06',
    lat: 40.62212,
    lng: 14.57894,
    caption: '2025 年 6 月，阿马尔菲。',
    media: [
      { id: 'ama-1', type: 'image', src: publicUrl('memories/amalfi-lemon-01.jpg'), alt: '阿马尔菲柠檬园' },
      { id: 'ama-2', type: 'image', src: publicUrl('memories/amalfi-lemon-02.jpg'), alt: '阿马尔菲柠檬园合影' },
      { id: 'ama-3', type: 'image', src: publicUrl('memories/amalfi-lemon-shop.jpg'), alt: '阿马尔菲柠檬陶瓷店' },
    ],
  },
  {
    id: 'naples-2025',
    city: '那不勒斯',
    country: '意大利',
    year: 2025,
    date: '2025.06',
    lat: 40.84759,
    lng: 14.25404,
    caption: '2025 年 6 月，那不勒斯的露天餐厅。',
    media: [
      { id: 'nap-1', type: 'image', src: publicUrl('memories/naples-2025.jpg'), alt: '那不勒斯露天餐厅' },
    ],
  },
  {
    id: 'praia-2025',
    city: 'Marina di Praia',
    country: '意大利',
    year: 2025,
    date: '2025.06',
    lat: 40.60055,
    lng: 14.53452,
    caption: '2025 年 6 月，富罗雷的普拉亚码头。',
    media: [
      { id: 'praia-1', type: 'image', src: publicUrl('memories/praia-boat.jpg'), alt: '普拉亚码头的船上' },
    ],
  },
  {
    id: 'sicily',
    city: '西西里',
    country: '意大利',
    year: 2025,
    date: '2025.06',
    lat: 37.5999,
    lng: 14.0154,
    caption: '西西里的海边。',
    media: [
      { id: 'sic-1', type: 'image', src: publicUrl('memories/sicily-beach.jpg'), alt: '西西里海边' },
    ],
  },
  {
    id: 'south-italy',
    city: '意大利南部',
    country: '意大利',
    year: 0,
    date: '',
    lat: 40.64,
    lng: 15.80,
    caption: '意大利南部的海边栏杆前。',
    media: [
      { id: 'si-1', type: 'image', src: publicUrl('memories/south-italy-railing.jpg'), alt: '意大利南部海边栏杆前的合影' },
    ],
  },
  {
    id: 'zurich',
    city: '苏黎世',
    country: '瑞士',
    year: 2025,
    date: '2025.06',
    lat: 47.3769,
    lng: 8.5417,
    caption: '苏黎世的桥边。',
    media: [
      { id: 'zur-1', type: 'image', src: publicUrl('memories/zurich-bridge.jpg'), alt: '苏黎世桥边合影' },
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
