// 角色数据：全部原创。单位：距离/速度用“格”（tile），时间用秒，伤害为整数。
// attack / super 的 kind 对应 sim/attacks.js 中注册的攻击类型；新游戏可注册新 kind。
// charge：每命中一个目标为超级技能充能的比例（1 = 充满）。
export const HEROES = {
  spark: {
    name: '火花', title: '近身散弹手', role: '突击',
    desc: '短距离五连散弹，贴脸爆发高。超级技能：飞跃砸地，落点范围伤害并摧毁掩体。',
    colors: { body: '#ff8a3d', accent: '#ffd23f', dark: '#9c3d12' },
    hp: 3800, speed: 2.8, radius: 0.38,
    ammo: { max: 3, reload: 1.5 }, attackCooldown: 0.45,
    attack: { kind: 'spread', count: 5, spread: 34, speed: 13, range: 6.2, damage: 320, radius: 0.13, fx: 'pellet', charge: 0.055 },
    super: { kind: 'dash', leap: true, range: 6.5, speed: 13, damage: 1300, radius: 1.6, breaksWalls: true, landing: true, fx: 'slam' },
    ai: { preferredRange: 3.5 },
  },
  needle: {
    name: '长针', title: '远程狙击手', role: '狙击',
    desc: '超远射程单发高伤害。超级技能：穿透一切的巨型光矛，可击穿墙体。',
    colors: { body: '#2ec4b6', accent: '#e8fffb', dark: '#145b55' },
    hp: 2600, speed: 2.6, radius: 0.36,
    ammo: { max: 3, reload: 2.0 }, attackCooldown: 0.5,
    attack: { kind: 'line', speed: 18, range: 10, damage: 1100, radius: 0.15, fx: 'bolt', charge: 0.26 },
    super: { kind: 'line', speed: 20, range: 11, damage: 1500, radius: 0.42, pierce: true, breaksWalls: true, fx: 'lance' },
    ai: { preferredRange: 8 },
  },
  gulu: {
    name: '咕噜', title: '抛投爆破手', role: '投掷',
    desc: '炸弹可越过墙体抛投，落地范围爆炸。超级技能：巨型炸弹，大范围伤害并炸毁掩体。',
    colors: { body: '#7bc950', accent: '#e94f37', dark: '#3a6b22' },
    hp: 2800, speed: 2.6, radius: 0.38,
    ammo: { max: 3, reload: 1.9 }, attackCooldown: 0.55,
    attack: { kind: 'lob', range: 7, minRange: 1.2, flight: 0.7, peak: 1.6, damage: 900, splash: 1.1, fx: 'bomb', charge: 0.2 },
    super: { kind: 'lob', range: 7.5, minRange: 1.5, flight: 0.95, peak: 2.4, damage: 1800, splash: 2.2, breaksWalls: true, fx: 'bigbomb' },
    ai: { preferredRange: 5.5 },
  },
  boulder: {
    name: '磐石', title: '岩甲坦克', role: '坦克',
    desc: '血量极高，近距离连射碎石。超级技能：直线冲锋，撞飞敌人并撞碎墙体。',
    colors: { body: '#8d99ae', accent: '#9bdb5f', dark: '#4a5263' },
    hp: 6200, speed: 2.75, radius: 0.44,
    ammo: { max: 3, reload: 1.25 }, attackCooldown: 0.5,
    attack: { kind: 'burst', count: 4, interval: 0.07, spread: 24, speed: 12, range: 3.3, damage: 430, radius: 0.18, fx: 'shard', charge: 0.045 },
    super: { kind: 'dash', range: 7.5, speed: 11, damage: 1000, radius: 0.9, breaksWalls: true, knockback: 2.2, fx: 'charge' },
    ai: { preferredRange: 1.2 },
  },
  fluff: {
    name: '绒绒', title: '云朵治疗师', role: '支援',
    desc: '中距离三连发光球。超级技能：放置治愈花灯，持续为范围内队友回血。',
    colors: { body: '#ff9ecd', accent: '#fff3a3', dark: '#b24c84' },
    hp: 3400, speed: 2.65, radius: 0.38,
    ammo: { max: 3, reload: 1.6 }, attackCooldown: 0.5,
    attack: { kind: 'burst', count: 3, interval: 0.11, spread: 6, speed: 14, range: 8.3, damage: 400, radius: 0.15, fx: 'orb', charge: 0.065 },
    super: { kind: 'deploy', prop: 'healTotem', range: 4, selfCast: true, hp: 2500, heal: 700, auraRadius: 3, duration: 12, fx: 'totem' },
    ai: { preferredRange: 6.5 },
  },
};
export const HERO_IDS = Object.keys(HEROES);
