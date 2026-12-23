/**
 * 营地经营的配置表：建筑、专长、配方、委托、居民与剧情。
 *
 * 数值在 economy.ts 的 `CAMP`，规则在 systems/camp.ts。新增内容只加本表。
 * 设计稿见 `artifacts/camp-design.md`。
 */
import type { CampBuildingId, CampGoodId } from '../model/types.ts'

/** 全部营地物资。名称与说明登记在 resources.ts */
export const CAMP_GOOD_IDS = ['campGrain', 'campWood', 'campRation', 'campHotMeal'] as const satisfies readonly CampGoodId[]

export type CampGoods = Partial<Record<CampGoodId, number>>

// ─────────────────────────── 建筑 ───────────────────────────

export type CampSkill = '农事' | '水利' | '营造' | '医药' | '商贸' | '文教' | '守备'

export const CAMP_SKILLS: readonly CampSkill[] = ['农事', '水利', '营造', '医药', '商贸', '文教', '守备']

interface CampBuildingBase {
  id: CampBuildingId
  name: string
  desc: string
  /** 对口专长 */
  skills: readonly CampSkill[]
}

/** 原料建筑：按时间产出一种物资 */
export interface CampFarmDef extends CampBuildingBase {
  kind: 'raw'
  good: CampGoodId
  /** 1 级每天的基础产量 */
  perDay: number
}

/** 加工建筑：按队列把原料做成成品 */
export interface CampWorkshopDef extends CampBuildingBase {
  kind: 'workshop'
  /** 1 级每天的工时 */
  perDay: number
}

export type CampBuildingDef = CampFarmDef | CampWorkshopDef

/** 页面与结算都按本表顺序遍历 */
export const CAMP_BUILDINGS: readonly CampBuildingDef[] = [
  {
    id: 'farm', name: '农圃', kind: 'raw', good: 'campGrain', perDay: 120,
    desc: '渠水进了田，荒地重新翻垦，供应全营粮食。',
    skills: ['农事', '水利'],
  },
  {
    id: 'woodlot', name: '林场', kind: 'raw', good: 'campWood', perDay: 80,
    desc: '伐木队在外沿采木，需要懂营造的人选料，也需要人护卫。',
    skills: ['营造', '守备'],
  },
  {
    id: 'kitchen', name: '灶房', kind: 'workshop', perDay: 40,
    desc: '把粮食做成干粮和热食。采买、药膳都用得上人。',
    skills: ['商贸', '医药'],
  },
]

export const CAMP_BUILDING_INDEX: ReadonlyMap<string, CampBuildingDef> = new Map(CAMP_BUILDINGS.map((b) => [b.id, b]))

// ─────────────────────────── 配方 ───────────────────────────

export interface CampRecipeDef {
  /** 成品 id，同时是配方 id */
  id: CampGoodId
  buildingId: CampBuildingId
  /** 每份消耗的原料 */
  cost: CampGoods
  /** 每份占用的工时 */
  work: number
  /** 「按委托安排」补足委托后，额外备下的份数 */
  buffer: number
}

export const CAMP_RECIPES: readonly CampRecipeDef[] = [
  { id: 'campRation', buildingId: 'kitchen', cost: { campGrain: 3, campWood: 1 }, work: 1, buffer: 12 },
  { id: 'campHotMeal', buildingId: 'kitchen', cost: { campGrain: 5, campWood: 2 }, work: 2, buffer: 6 },
]

export const CAMP_RECIPE_INDEX: ReadonlyMap<string, CampRecipeDef> = new Map(CAMP_RECIPES.map((r) => [r.id, r]))

// ─────────────────────────── 委托 ───────────────────────────

export interface CampOrderDef {
  id: string
  title: string
  text: string
  need: CampGoods
}

/** 同一份委托不会同时出现两次，所以条目数必须多于积压上限 */
export const CAMP_ORDERS: readonly CampOrderDef[] = [
  { id: 'porridge', title: '伤棚的粥', text: '伤棚今晚多了几个人，得添米熬粥。', need: { campGrain: 18 } },
  { id: 'roof', title: '补屋顶', text: '东头几户的屋顶漏了，赶在下雨前补上。', need: { campWood: 14 } },
  { id: 'canal_patrol', title: '巡渠干粮', text: '巡渠队明早出发，要带够一天的吃食。', need: { campRation: 6 } },
  { id: 'night_watch', title: '夜哨热饭', text: '守夜的人站了半宿，想吃口热的。', need: { campHotMeal: 3 } },
  { id: 'new_family', title: '新来的人家', text: '有户人家刚到营地，先帮他们安顿下来。', need: { campGrain: 10, campWood: 6 } },
  { id: 'bridge', title: '搭便桥', text: '水渠上要架座便桥，干活的人自带干粮。', need: { campRation: 4, campWood: 8 } },
  { id: 'seed', title: '留种', text: '挑些好粮留作种子，也让挑种的人吃饱。', need: { campGrain: 8, campHotMeal: 2 } },
  { id: 'convoy', title: '补给车队', text: '车队连夜赶路，路上和到站都要吃东西。', need: { campRation: 3, campHotMeal: 2 } },
  { id: 'brew', title: '酿醋', text: '想酿两坛醋，好把菜存过冬。', need: { campGrain: 14, campWood: 4 } },
  { id: 'fence', title: '修围栏', text: '羊又跑出去了，围栏该换新木头。', need: { campGrain: 4, campWood: 10 } },
  { id: 'gathering', title: '开渠聚餐', text: '挖渠的人忙完一段，大家凑一桌。', need: { campHotMeal: 4 } },
  { id: 'far_post', title: '远哨补给', text: '远处的哨所半个月没见到补给车了。', need: { campRation: 8 } },
  { id: 'school_stove', title: '学棚的炉子', text: '学棚里冷，孩子们也该吃顿热饭。', need: { campHotMeal: 2, campWood: 8 } },
  { id: 'well', title: '淘井', text: '淘井的人下去一趟要大半天，备些吃的。', need: { campRation: 5, campGrain: 6 } },
  { id: 'messenger', title: '送信人', text: '送信人歇一晚就走，热饭和路上的干粮都要。', need: { campRation: 4, campHotMeal: 1 } },
  { id: 'watchtower', title: '加高哨楼', text: '哨楼矮了看不远，再往上搭一层。', need: { campWood: 16 } },
]

export const CAMP_ORDER_INDEX: ReadonlyMap<string, CampOrderDef> = new Map(CAMP_ORDERS.map((o) => [o.id, o]))

// ─────────────────────────── 居民与剧情 ───────────────────────────

/** 居民一律虚构，不用历史人物 */
export interface CampStoryDef {
  id: string
  /** 通关本章后出现 */
  chapter: number
  resident: { name: string; role: string }
  title: string
  /** 委托出现时的话 */
  ask: string
  /** 完成后的话 */
  done: string
  need: CampGoods
  /** 只给营地物资 */
  reward: CampGoods
  /** 完成后出现在聚落全景里的外观 */
  decor: { id: string; name: string }
}

/** 首次进入聚落时的开场白 */
export const CAMP_OPENING = {
  title: '水到了',
  lines: [
    '上游闸口夺回后的第三天，渠水流进了村。',
    '守渠人姜满沿着渠走了一遍，回来时裤脚全是泥。',
    '「地能种了，灶也能生火了。就是缺人手。」',
    '营里还有不少没出征的队员，正好派得上用场。',
  ],
} as const

export const CAMP_STORIES: readonly CampStoryDef[] = [
  {
    id: 'ch1_waterwheel',
    chapter: 1,
    resident: { name: '姜满', role: '守渠人' },
    title: '架起水车',
    ask: '渠里有水，高处的田却浇不着。给我木料和几顿热饭，我带人把水车架起来。',
    done: '水车转了一夜，没停过。早上去看，最高那块田也湿了。',
    need: { campWood: 40, campHotMeal: 4 },
    reward: { campGrain: 80, campRation: 6 },
    decor: { id: 'waterwheel', name: '水车' },
  },
]

export const CAMP_STORY_INDEX: ReadonlyMap<string, CampStoryDef> = new Map(CAMP_STORIES.map((s) => [s.id, s]))

// ─────────────────────────── 队员专长 ───────────────────────────

/**
 * 每名队员的 [主专长, 副专长]，行尾是史实或史料记载的依据。
 * 守备留给没有突出生产事迹的武将。
 */
export const HERO_CAMP_SKILLS: Readonly<Record<string, readonly [CampSkill, CampSkill]>> = {
  xiangyu: ['守备', '水利'], // 渡漳河破釜沉舟
  hanxin: ['守备', '水利'], // 潍水囊沙壅流
  zhugeliang: ['农事', '营造'], // 渭滨屯田，木牛流马
  libai: ['文教', '医药'], // 诗文，访道采药
  zuchongzhi: ['营造', '文教'], // 指南车、水碓磨，算学历法
  sunwu: ['守备', '文教'], // 兵法十三篇
  alexander: ['守备', '营造'], // 沿途建城
  napoleon: ['守备', '文教'], // 民法典，埃及学考察
  caesar: ['守备', '营造'], // 莱茵河桥
  hannibal: ['守备', '商贸'], // 战后整顿迦太基财政
  archimedes: ['水利', '营造'], // 螺旋提水器，杠杆滑轮
  jeannedarc: ['守备', '农事'], // 农家出身
  nangdengel: ['医药', '文教'], // 护理与护士学校
  tesla: ['营造', '水利'], // 交流电机，尼亚加拉水电
  turing: ['文教', '营造'], // 计算理论，译码机
  luban: ['营造', '农事'], // 木工器械，石磨
  chengjisihan: ['守备', '商贸'], // 驿站与商路
  libing: ['水利', '营造'], // 都江堰
  zhangqian: ['商贸', '农事'], // 通西域，引种苜蓿葡萄
  elizabeth: ['商贸', '文教'], // 特许贸易公司，文艺兴盛
  galileo: ['文教', '营造'], // 天文力学，制望远镜
  davinci: ['营造', '水利'], // 工程设计，运河规划
  qijiguang: ['守备', '营造'], // 空心敌台
  zhouyu: ['守备', '水利'], // 操练水军
  newton: ['文教', '商贸'], // 力学光学，执掌铸币局
  curie: ['医药', '文教'], // 战地放射诊断车
  liguang: ['守备', '农事'], // 罢官后居蓝田乡野
  sunbin: ['守备', '文教'], // 兵法传世
  zhangliang: ['文教', '医药'], // 运筹定策，习导引辟谷
  huoqingbing: ['守备', '商贸'], // 打通河西走廊
  octave: ['营造', '商贸'], // 重修罗马城，安定地中海商路
  aristotle: ['文教', '医药'], // 讲学，生物解剖
  huatuo: ['医药', '农事'], // 外科，采药
  bianque: ['医药', '文教'], // 四诊，授徒
  yuefei: ['守备', '农事'], // 兼营田使
  sugeliadi: ['文教', '营造'], // 问答讲学，石匠家庭
  weiqing: ['守备', '农事'], // 少年牧羊
  mayuan: ['农事', '守备'], // 北地田牧，陇西屯垦
  banchao: ['守备', '商贸'], // 重通西域
  caocao: ['农事', '文教'], // 许下屯田，建安文学
  hanfei: ['文教', '农事'], // 著书，主张重农
  shangyang: ['农事', '商贸'], // 垦草令，统一度量衡
  tiandan: ['守备', '商贸'], // 曾任市掾
  zhaoyun: ['守备', '农事'], // 劝归还田宅、使民耕作
  zhangfei: ['守备', '水利'], // 据水断桥
  huangzhong: ['守备', '营造'], // 定军山争夺营垒
  mengtian: ['营造', '守备'], // 长城、直道
  fankuai: ['守备', '商贸'], // 早年屠狗为业
  lijing: ['守备', '水利'], // 乘江水上涨进兵
  yuchigong: ['守备', '营造'], // 传说早年打铁
  suqin: ['商贸', '文教'], // 周游列国，苦读
  fanli: ['商贸', '农事'], // 陶朱公，耕于海畔
  direnjie: ['文教', '农事'], // 断狱理政，奏免灾区租赋
  guoziyi: ['守备', '农事'], // 军中自耕百亩
  likui: ['农事', '商贸'], // 尽地力，平籴
  shenkuo: ['水利', '医药'], // 疏浚沭水、汴河，良方
  bisheng: ['营造', '文教'], // 活字印刷
  cailun: ['营造', '文教'], // 尚方造器，造纸
  zhangheng: ['文教', '营造'], // 天文，浑天仪
  xuanzang: ['文教', '营造'], // 译经，参与建大雁塔
  fuhao: ['守备', '农事'], // 封地纳粮
  caiwenji: ['文教', '农事'], // 诵录典籍，久居草原牧地
  banzhao: ['文教', '农事'], // 续汉书，教授女工蚕织
  wangzhaojun: ['商贸', '农事'], // 汉匈边市长期安定
  xuanwenjun: ['文教', '营造'], // 传授周官，樵采自给
  xianfuren: ['守备', '商贸'], // 安定岭南海路
  taoyuanming: ['农事', '文教'], // 躬耕，田园诗
  zhenghe: ['商贸', '水利'], // 下西洋，航海
  wentianxiang: ['文教', '守备'], // 状元，起兵抗元
  yuanchonghuan: ['守备', '营造'], // 筑宁远城
  lishizhen: ['医药', '农事'], // 本草，辨识作物
  xuxiake: ['水利', '文教'], // 溯江纪源，游记
}
