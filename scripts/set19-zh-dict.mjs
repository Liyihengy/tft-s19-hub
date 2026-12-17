// Set 19 常用中英文映射词典（含弈子费用、装备、羁绊、海克斯）
export const UNIT_MAP = {
  // 1-cost
  'taric': { zh: '塔里克', cost: 1 },
  'olaf': { zh: '奥拉夫', cost: 1 },
  'gnar': { zh: '纳尔', cost: 1 },
  'ziggs': { zh: '吉格斯', cost: 1 },
  'kennen': { zh: '凯南', cost: 1 },
  'lillia': { zh: '莉莉娅', cost: 1 },
  'kayn': { zh: '凯隐', cost: 1 },
  'sett': { zh: '瑟提', cost: 1 },
  'kobuko': { zh: '可酷伯', cost: 1 },
  'neeko': { zh: '妮蔻', cost: 1 },
  'elise': { zh: '伊莉丝', cost: 1 },
  'yunara': { zh: '尤娜拉', cost: 1 },
  'vi': { zh: '蔚', cost: 5 },
  'corki': { zh: '库奇', cost: 1 },
  'jinx': { zh: '金克丝', cost: 4 },
  // 2-cost
  'ashe': { zh: '艾希', cost: 2 },
  'annie': { zh: '安妮', cost: 2 },
  'lulu': { zh: '璐璐', cost: 2 },
  'jax': { zh: '贾克斯', cost: 2 },
  'seraphine': { zh: '萨勒芬妮', cost: 2 },
  'nasus': { zh: '内瑟斯', cost: 2 },
  'qiyana': { zh: '奇亚娜', cost: 2 },
  'evelynn': { zh: '伊芙琳', cost: 2 },
  'gragas': { zh: '酒桶', cost: 2 },
  'samira': { zh: '莎弥拉', cost: 2 },
  'illaoi': { zh: '俄洛伊', cost: 2 },
  'lucian': { zh: '卢锡安', cost: 2 },
  'karthus': { zh: '卡尔萨斯', cost: 2 },
  'camille': { zh: '卡蜜尔', cost: 2 },
  'lux': { zh: '拉克丝', cost: 2 },
  'tristana': { zh: '小炮', cost: 2 },
  'senna': { zh: '赛娜', cost: 2 },
  'renekton': { zh: '雷克顿', cost: 2 },
  // 3-cost
  'syndra': { zh: '辛德拉', cost: 3 },
  'draven': { zh: '德莱文', cost: 3 },
  'braum': { zh: '布隆', cost: 3 },
  'kaisa': { zh: '卡莎', cost: 3 },
  'swain': { zh: '斯维因', cost: 3 },
  'ksante': { zh: '奎桑提', cost: 3 },
  'ekko': { zh: '艾克', cost: 3 },
  'malzahar': { zh: '玛尔扎哈', cost: 3 },
  'galio': { zh: '加里奥', cost: 3 },
  'bard': { zh: '巴德', cost: 3 },
  'janna': { zh: '迦娜', cost: 3 },
  'viego': { zh: '佛耶戈', cost: 3 },
  'amumu': { zh: '阿木木', cost: 3 },
  'briar': { zh: '贝蕾亚', cost: 3 },
  'teemo': { zh: '提莫', cost: 3 },
  'mordekaiser': { zh: '莫德凯撒', cost: 5 },
  // 4-cost
  'zac': { zh: '扎克', cost: 4 },
  'yorick': { zh: '约里克', cost: 4 },
  'vayne': { zh: '薇恩', cost: 4 },
  'graves': { zh: '男枪', cost: 4 },
  'ahri': { zh: '阿狸', cost: 4 },
  'garen': { zh: '盖伦', cost: 4 },
  'alune': { zh: '阿卢妮', cost: 4 },
  'leona': { zh: '蕾欧娜', cost: 4 },
  'yone': { zh: '永恩', cost: 4 },
  'kayle': { zh: '凯尔', cost: 4 },
  'mel': { zh: '梅尔', cost: 4 },
  'locke': { zh: '洛克', cost: 4 },
  'aurora': { zh: '阿萝拉', cost: 4 },
  'alistar': { zh: '牛头', cost: 4 },
  'wukong': { zh: '悟空', cost: 4 },
  'xayah': { zh: '霞', cost: 4 },
  'yuumi': { zh: '悠米', cost: 4 },
  'jhin': { zh: '烬', cost: 4 },
  'thresh': { zh: '锤石', cost: 4 },
  'yasuo': { zh: '亚索', cost: 4 },
  'gwen': { zh: '格温', cost: 4 },
  // 5-cost
  'twistedfate': { zh: '卡牌', cost: 5 },
  'pyke': { zh: '派克', cost: 5 },
  'nidalee': { zh: '奈德丽', cost: 5 },
  'zeri': { zh: '泽丽', cost: 5 },
  'leesin': { zh: '李青', cost: 5 },
  'akali': { zh: '阿卡丽', cost: 5 },
  'drmundo': { zh: '蒙多', cost: 5 },
  'rell': { zh: '芮尔', cost: 5 },
  'vladimir': { zh: '吸血鬼', cost: 5 },
  'rakan': { zh: '洛', cost: 5 },
  'missfortune': { zh: '女枪', cost: 5 },
  'nunuwillump': { zh: '努努', cost: 5 },
  'nunu': { zh: '努努', cost: 5 },
  // 7-cost
  'sona': { zh: '娑娜', cost: 7 },
  'smeech': { zh: '史密奇', cost: 7 },
  'tibbers': { zh: '提伯斯', cost: 7 },
};

export const ITEM_MAP = {
  'infinityedge': '无尽',
  'deathblade': '杀人剑',
  'lastwhisper': '轻语',
  'spearofshojin': '青龙刀',
  'bluebuff': '蓝霸符',
  'rabadonsdeathcap': '帽子',
  'jeweledgauntlet': '法爆',
  'archangelsstaff': '大天使',
  'nashorstooth': '纳什',
  'morellonomicon': '鬼书',
  'redbuff': '红霸符',
  'voidstaff': '虚空杖',
  'guinsoosrageblade': '羊刀',
  'krakensfury': '海妖',
  'runaanshurricane': '飓风',
  'giantslayer': '巨杀',
  'strikersflail': '破防者',
  'guardbreaker': '破防者',
  'bloodthirster': '饮血',
  'handofjustice': '正义',
  'edgeofnight': '夜刃',
  'titansresolve': '泰坦',
  'steraksgage': '血手',
  'hextechgunblade': '科技枪',
  'quicksilver': '水银',
  'gargoylestoneplate': '石像鬼',
  'crownguard': '冕卫',
  'warmogsarmor': '狂徒',
  'spiritvisage': '振奋',
  'redemption': '救赎',
  'evenshroud': '薄暮法袍',
  'ionicspark': '离子火花',
  'sunfirecape': '日炎',
  'protectorsvow': '冰甲',
  'steadfastheart': '坚定之心',
  'bramblevest': '反甲',
  'dragonsclaw': '龙牙',
  'adaptivehelm': '头盔',
  'thiefsgloves': '窃贼手套',
  // Artifacts
  'goldcollector': '收集者',
  'dawncore': '黎明核心',
  'silvermeredawn': '秘银黎明',
  'manazane': '魔蕴',
  'eternalpact': '永恒契约',
  'lichbane': '巫妖之祸',
  'blightingjewel': '枯萎珠宝',
  'seekersarmguard': '探索者护臂',
  'mogulsmail': '大亨之铠',
  'flickerblades': '烁刃',
  'titanichydra': '巨型九头蛇',
  'statikkshiv': '电刃',
  'gamblersblade': '投机者之刃',
  'hellfirehatchet': '地狱火战斧',
  'witsend': '智慧末刃',
  'lightshieldcrest': '光盾徽章',
  // Emblems
  'renegadeemblem': '非主流转',
  'kdaemblem': 'K/DA转',
  'truedamageemblem': '真伤转',
  'bodyguardemblem': '护卫转',
  'juggernautemblem': '主宰转',
  'slayeremblem': '裁决转',
  'swiftstrikeremblem': '迅击转',
  'hitmakeremblem': '热门转',
  'choreographeremblem': '编舞转',
  'frontmanemblem': '主唱转',
  'prodigyemblem': '奇才转',
  'arcanistemblem': '法师转',
  'manageremblem': '经纪人转',
  'jazzemblem': '爵士转',
  'heartsteelemblem': '心之钢转',
  'illbeatsemblem': '恶拍转',
  'beachpopemblem': '海之歌转',
  'rockemblem': '摇滚转',
  'pentakillemblem': '五杀转',
  'hyperpopemblem': '高能转',
  'ionicsparkemblem': '离子转',
  'classicalemblem': '古典转',
};

export function normKey(raw = '') {
  return String(raw)
    .replace(/^TFT\d*_/i, '')
    .replace(/^DA_/i, '')
    .replace(/^Item_/i, '')
    .replace(/^Artifact_/i, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

export function translateUnit(enName = '', costHint = null) {
  const k = normKey(enName);
  const hit = UNIT_MAP[k];
  if (hit) return { key: k, name: hit.zh, cost: costHint || hit.cost };
  return { key: k, name: String(enName).trim() || '未知弈子', cost: costHint || 3 };
}

export function translateItem(enName = '') {
  const cleaned = String(enName).replace(/^Radiant\s+/i, '光明');
  if (cleaned.startsWith('光明')) {
    const base = enName.replace(/^Radiant\s+/i, '');
    const k = normKey(base);
    return ITEM_MAP[k] ? `光明${ITEM_MAP[k]}` : cleaned;
  }
  const k = normKey(enName);
  return ITEM_MAP[k] || String(enName).trim();
}
