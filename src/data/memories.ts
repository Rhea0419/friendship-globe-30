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
  letterTo: '亲爱的菲：',
  letterBody: `展信佳。
翻到我们一起拍下的照片，才惊觉，一晃，已是三十年。
这些年你定居奥地利，我留在国内，我们各自按自己的心意往前走，把日子活成想要的模样，却始终稳稳地，在对方的世界里留着一席之地。我们相隔最远，却在一众好友里，联系得最勤。年年赴约，一起旅行、吃饭、拍照，纵使各自忙碌，也总要挤出时间相见。因为每次约着见一面，前后几天都沾着光，变成好日子。人的生命我认为有一半是活在朋友中的，而你，是我最开心快乐的那一半。
很早之前说过，有生之年，要一起走遍世界的每个角落。而早在这句之前，我们就已经出发了。一路走走停停，足迹慢慢伸向更远的远方。我们的旅行有很多高光时刻，奥地利，德国，匈牙利，意大利，特内里费，马耳他，瑞士，泰国，很多很多，太多太多。
我们在火山崖壁吹过的风，在每一个上班的午后，又偷偷吹回心里。西班牙吃海鲜大餐，南意海边沐浴盛夏阳光，阿玛尔菲在柠檬香气里酿酒，瑞士盖尔莫雪山坐过山车，这些瞬间会自己回来找我，那些珍贵浪漫的moment 都是我生命中的 golden memory balls.
虽然每次出门总会忙手乱脚，状况不断（至今没有打破纪录hhhh），但最让我念念不忘、一想起来就忍不住弯起嘴角的，也正是这些兵荒马乱。
在匈牙利的公路上狂奔，只为赶上返程的列车；意大利半山公路，一路追着将要开走的船；那不勒斯陌生街巷，和一群素不相识的人碰杯闲谈；泰国的深夜，房顶有不知名的动物窜动，半夜紧急找人调换房间；瑞士山顶，没带衣服冻的狼狈不堪。
你陪我滑冰，摔得浑身青紫；我弄丢行李，你比我还要焦灼慌乱。我们看过对方最窘迫难堪的样子，熟知彼此性格里所有棱角与柔软。我们是映照彼此的镜子，也是最可靠的伙伴，可以放心把后背交给对方，欢喜共享，难处共担。你每次回国停留的时间总是短暂，可在有限的相聚里，我永远是你的优先。
像这样每年挑一两个国家一起旅行，随机出现在地球的各个地方，一起吃米其林开心，一起吃路边小吃也开心，住豪华酒店开心，住普通民宿也无所谓。熟悉的校园门口，静静回望少年时光，发现最难得的，是能有人跟你一起心安理得地浪费时间，而我很幸运，30年前就遇到了。
如果说奥德赛时期是人不断向外寻找意义，那友谊大概是一种反向的力量。它从不回答问题，但让人在漂流的时候有个坐标。“哦，在那儿我可以得到短短的休息。”或许这就是友谊最接近命运的样子：它不受契约和承诺捆绑，却比许多承诺更加绵长牢固。
人生冥冥之中藏着很多惊喜，你是我收到最好的那一个。纵使世间喧嚣纷扰，只要想到，有这样一个人，愿意陪我一起走，便觉得这辈子挺值了。
谢谢你，徐菲。希望未来的若干年还能和你一起漫游世界。`,
  letterSign: '你的老朋友川',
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
