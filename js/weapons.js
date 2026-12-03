// ===== V8.0 武器系统 =====
// 8种武器 × 5级升级 × 进化路线。战斗效果真实注入 combat.js。
// 配置集中: WEAPON_DEFS / EVOLUTION_DEFS。应用: WeaponSystem。

// V19.2 商业数值重平衡: 消除狙击/火箭8倍、散弹7倍导致"升级武器后随便通关"的数值崩坏,
// 每把武器拥有差异化战术定位(单点/穿透/扇形/慢速重炮/控场), 升级曲线平滑克制(+12%~+58%)。
var WEAPON_DEFS = {
    rifle: {
        name: '标准步枪', icon: '🔫', type: 'single', tier: 'R', tierLabel: '标准',
        desc: '均衡稳定的单体曳光火力',
        unlockCondition: null,
        levels: [{ dmg: 1 }, { dmg: 1.12 }, { dmg: 1.25 }, { dmg: 1.4 }, { dmg: 1.58 }],
        effect: function(lv) { return { dmgMul: [1, 1.12, 1.25, 1.4, 1.58][lv] }; }
    },
    shotgun: {
        name: '散弹枪', icon: '💥', type: 'spread', tier: 'R', tierLabel: '近战',
        desc: '多发扇形压制(克制怪群)',
        unlockCondition: { type: 'clear', level: 1 },
        levels: [{ pellets: 2, dmg: 0.55 }, { pellets: 3, dmg: 0.48 }, { pellets: 3, dmg: 0.54 }, { pellets: 4, dmg: 0.50 }, { pellets: 5, dmg: 0.46 }],
        effect: function(lv) { return { pellets: [2,3,3,4,5][lv], dmgMul: [0.55,0.48,0.54,0.50,0.46][lv] }; }
    },
    sniper: {
        name: '狙击枪', icon: '🎯', type: 'pierce', tier: 'SR', tierLabel: '穿甲',
        desc: '高压穿透激光束(直线破盾)',
        unlockCondition: { type: 'clear', level: 1 },
        levels: [{ dmg: 1.55, pierce: 1 }, { dmg: 1.78, pierce: 1 }, { dmg: 2.0, pierce: 2 }, { dmg: 2.25, pierce: 2 }, { dmg: 2.55, pierce: 3 }],
        effect: function(lv) { return { dmgMul: [1.55,1.78,2.0,2.25,2.55][lv], rateMul: 0.66, pierceBonus: [1,1,2,2,3][lv] }; }
    },
    mg: {
        name: '机枪', icon: '🌀', type: 'rapid', tier: 'SR', tierLabel: '连射',
        desc: '超高射速密集金色弹链',
        unlockCondition: { type: 'clear', level: 2 },
        levels: [{ rateMul: 1.5 }, { rateMul: 1.65 }, { rateMul: 1.82 }, { rateMul: 2.0 }, { rateMul: 2.2 }],
        effect: function(lv) { return { rateMul: [1.5,1.65,1.82,2.0,2.2][lv], dmgMul: 0.70 }; }
    },
    flamethrower: {
        name: '火焰喷射器', icon: '🔥', type: 'cone', tier: 'SR', tierLabel: '灼烧',
        desc: '炽热火球范围爆燃怪潮',
        unlockCondition: { type: 'clear', level: 3 },
        levels: [{ dmg: 0.85, radius: 1.2 }, { dmg: 0.98, radius: 1.35 }, { dmg: 1.12, radius: 1.5 }, { dmg: 1.28, radius: 1.65 }, { dmg: 1.45, radius: 1.85 }],
        effect: function(lv) { return { dmgMul: [0.85,0.98,1.12,1.28,1.45][lv], radius: [1.2,1.35,1.5,1.65,1.85][lv] }; }
    },
    rocket: {
        name: '火箭炮', icon: '🚀', type: 'explosive', tier: 'SR+', tierLabel: '广告特供', adUnlockable: true,
        desc: '强力范围爆破轰炸(看广告可提前领)',
        unlockCondition: { type: 'clear', level: 3 },
        levels: [{ dmg: 1.85, radius: 1.45 }, { dmg: 2.1, radius: 1.6 }, { dmg: 2.38, radius: 1.78 }, { dmg: 2.68, radius: 1.98 }, { dmg: 3.0, radius: 2.2 }],
        effect: function(lv) { return { dmgMul: [1.85,2.1,2.38,2.68,3.0][lv], rateMul: 0.60, radius: [1.45,1.6,1.78,1.98,2.2][lv] }; }
    },
    freeze: {
        name: '冰冻枪', icon: '❄️', type: 'freeze', tier: 'SR', tierLabel: '控场',
        desc: '极寒冰霜射线减速控场',
        unlockCondition: { type: 'clear', level: 4 },
        levels: [{ slow: .38 }, { slow: .45 }, { slow: .52 }, { slow: .60 }, { slow: .68 }],
        effect: function(lv) { return { slowMul: [0.38,0.45,0.52,0.60,0.68][lv], dmgMul: [0.88,0.98,1.1,1.22,1.36][lv] }; }
    },
    tesla: {
        name: '电磁枪', icon: '⚡', type: 'chain', tier: 'SSR', tierLabel: '最强神武',
        desc: '顶级神武 · 真实连锁闪电弧清屏',
        unlockCondition: { type: 'clear', level: 4 },
        levels: [{ chain: 3 }, { chain: 3 }, { chain: 4 }, { chain: 5 }, { chain: 6 }],
        effect: function(lv) { return { chain: [3,3,4,5,6][lv], dmgMul: [1.15,1.32,1.50,1.72,1.98][lv], critBonus: [0.05,0.08,0.10,0.12,0.15][lv] }; }
    }
};

var EVOLUTION_DEFS = {
    storm_mg: {
        base: 'mg', req: { rapid: 2 },
        name: '风暴机枪', icon: '🌪️',
        desc: '高射速 + 双弹道压制',
        effect: { rateMul: 2.3, dmgMul: 0.52, dualLane: true }
    },
    hell_rocket: {
        base: 'rocket', req: { explosive: 2 },
        name: '地狱火箭', icon: '🌋',
        desc: '大范围爆破 + 持续燃烧',
        effect: { dmgMul: 2.75, rateMul: 0.58, radius: 2.4, burn: true }
    },
    arctic_pierce: {
        base: 'freeze', req: { pierce: 2 },
        name: '极寒穿透炮', icon: '🧊',
        desc: '强效冰冻 + 穿透2',
        effect: { slowMul: 0.7, pierceBonus: 2, dmgMul: 1.32 }
    },
    thunder_chain: {
        base: 'tesla', req: { crit: 2 },
        name: '雷霆链式炮', icon: '⚡',
        desc: '5链电弧 + 暴击+12%',
        effect: { chain: 5, critBonus: 0.12, dmgMul: 1.12 }
    },
    // ===== V11.3: 补齐步枪/散弹/狙击/火焰四条进化 =====
    twin_rifle: {
        base: 'rifle', req: { pierce: 1 },
        name: '双管步枪', icon: '🔫',
        desc: '伤害×1.75 + 射速×1.12',
        effect: { dmgMul: 1.75, rateMul: 1.12 }
    },
    storm_shotgun: {
        base: 'shotgun', req: { pierce: 1 },
        name: '散弹风暴', icon: '🌪️',
        desc: '5发扇形弹丸 + 伤害提升',
        effect: { pellets: 5, dmgMul: 0.5 }
    },
    phantom_sniper: {
        base: 'sniper', req: { crit: 2 },
        name: '幻影狙击', icon: '👁️',
        desc: '暴击率+20% + 穿透3',
        effect: { critBonus: 0.2, pierceBonus: 3, dmgMul: 2.55, rateMul: 0.7 }
    },
    inferno_thrower: {
        base: 'flamethrower', req: { crit: 2 },
        name: '炼狱喷射', icon: '🌋',
        desc: '灼烧范围2.1 + 伤害×1.55',
        effect: { radius: 2.1, dmgMul: 1.55 }
    }
};

var WeaponSystem = {
    /** 获取当前武器(存档持久化) */
    current: function(profile) { return profile.data.weapon || 'rifle'; },
    level: function(profile) { return profile.data.weaponLevel || 0; },
    evolved: function(profile) { return profile.data.weaponEvolved || null; },

    /** 解析当前武器战斗参数 */
    stats: function(profile) {
        var id = this.current(profile);
        var lv = this.level(profile);
        var def = WEAPON_DEFS[id];
        var evo = this.evolved(profile);
        var evoDef = evo ? EVOLUTION_DEFS[evo] : null;
        var base = def.effect(lv);
        if (evoDef) {
            var e = evoDef.effect;
            for (var k in e) base[k] = e[k];
            base.evolvedName = evoDef.name;
            base.evolvedId = evo;
        }
        // V11.3: 武器词条合并(伤害/射速乘区, 暴击/穿透加值)
        var affix = profile.data.weaponAffix;
        if (affix) {
            base.affixName = affix.name;
            if (affix.k === 'dmg') base.dmgMul = (base.dmgMul || 1) * (1 + affix.v);
            else if (affix.k === 'rate') base.rateMul = (base.rateMul || 1) * (1 + affix.v);
            else if (affix.k === 'crit') base.critBonus = (base.critBonus || 0) + affix.v;
            else if (affix.k === 'pierce') base.pierceBonus = (base.pierceBonus || 0) + affix.v;
        }
        base.weaponId = id;
        base.weaponLevel = lv;
        return base;
    },

    /** 解锁/切换/升级/进化 (V20.0: 支持看广告提前永久解锁 adUnlockedWeapons) */
    canUnlock: function(profile, id) {
        var def = WEAPON_DEFS[id];
        if (!def) return false;
        if (profile && profile.data && profile.data.adUnlockedWeapons && profile.data.adUnlockedWeapons[id]) return true;
        if (!def.unlockCondition) return true;
        var cond = def.unlockCondition;
        if (cond.type === 'clear') return (profile.data.unlockedLevel || 1) > cond.level;
        return false;
    },
    unlockByAd: function(profile, id) {
        if (!profile || !profile.data || !WEAPON_DEFS[id]) return false;
        if (!profile.data.adUnlockedWeapons) profile.data.adUnlockedWeapons = {};
        profile.data.adUnlockedWeapons[id] = true;
        profile.data.weapon = id;
        profile.save();
        return true;
    },
    switchTo: function(profile, id) {
        if (WEAPON_DEFS[id]) { profile.data.weapon = id; profile.save(); return true; }
        return false;
    },
    upgradeCost: function(profile) {
        var lv = this.level(profile);
        return [300, 650, 1150, 1800, 2600][lv] || null;
    },
    upgrade: function(profile) {
        var cost = this.upgradeCost(profile);
        if (cost === null) return { ok: false, reason: 'maxed' };
        if (profile.coins < cost) return { ok: false, reason: 'insufficient' };
        if (!profile.spend(cost)) return { ok: false, reason: 'insufficient' };
        profile.data.weaponLevel = (profile.data.weaponLevel || 0) + 1;
        // V11.3: 3级首次掉落武器词条
        var affix = null;
        if (profile.data.weaponLevel === 3 && !profile.data.weaponAffix) affix = this.rollAffix(profile);
        profile.save();
        return { ok: true, level: profile.data.weaponLevel, affix: affix };
    },
    /** 进化: 检查前置科技 */
    canEvolve: function(profile) {
        var id = this.current(profile);
        var evoId = null;
        for (var k in EVOLUTION_DEFS) { if (EVOLUTION_DEFS[k].base === id) { evoId = k; break; } }
        if (!evoId) return { ok: false, reason: 'no_evolution' };
        if (this.evolved(profile)) return { ok: false, reason: 'already_evolved' };
        var def = EVOLUTION_DEFS[evoId];
        if (!def.req) return { ok: true, evoId: evoId };
        for (var tech in def.req) {
            if ((profile.data.tech || {})[tech] < def.req[tech]) return { ok: false, reason: 'tech_required', tech: tech, need: def.req[tech] };
        }
        return { ok: true, evoId: evoId };
    },
    evolve: function(profile) {
        var check = this.canEvolve(profile);
        if (!check.ok) return check;
        profile.data.weaponEvolved = check.evoId;
        // V11.3: 进化时重roll词条
        this.rollAffix(profile);
        profile.save();
        return { ok: true, evolved: check.evoId };
    },

    // ===== V11.3: 武器词条 (升至3级随机掉落1条; 进化重roll; 全部真实进战斗) =====
    AFFIX_POOL: [
        { k: 'dmg', v: 0.10, name: '伤害 +10%' },
        { k: 'rate', v: 0.08, name: '射速 +8%' },
        { k: 'crit', v: 0.05, name: '暴击 +5%' },
        { k: 'pierce', v: 1, name: '穿透 +1' }
    ],
    rollAffix: function(profile) {
        var pool = this.AFFIX_POOL;
        var affix = pool[Math.floor(Math.random() * pool.length)];
        profile.data.weaponAffix = { k: affix.k, v: affix.v, name: affix.name };
        return profile.data.weaponAffix;
    },
    affix: function(profile) {
        return profile.data.weaponAffix || null;
    }
};
