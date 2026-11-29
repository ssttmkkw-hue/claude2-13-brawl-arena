// 通用战斗规则常数（新游戏可整体替换）
export const RULES = {
  regenDelay: 3.0,        // 未受伤/未攻击多少秒后开始回血
  regenRate: 0.13,        // 每秒回复最大生命的比例
  revealDist: 2.0,        // 敌人靠近到此距离（格）时，草丛内的单位会暴露
  revealOnAttack: 1.0,    // 在草丛中攻击后暴露的秒数
  revealOnHurt: 0.4,      // 在草丛中受伤后暴露的秒数
  pickupRadius: 0.7,
  cubeHp: 400,            // 每个能量块增加的生命
  cubeDamage: 0.1,        // 每个能量块增加的伤害比例
};
export const NO_COMMAND = Object.freeze({ mx: 0, my: 0, attack: null, super: null });
