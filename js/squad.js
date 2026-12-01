// ===== 小队系统: 实例化渲染/阵型/膨胀动画 =====

class Squad {
    constructor(scene, profile) {
        this.scene = scene;
        this.profile = profile || null; // V5.1: 永久档案(升级属性)
        this.x = 0;
        this.z = 0;
        this.lane = 1;
        this.targetX = CONFIG.LANE_X[1];
        this.count = 0;
        this.damageBuff = 0;
        this.fireRateBuff = 0;
        // V3.3: 扩展Buff体系
        this.pierce = 0;        // 穿透层数(0-3)
        this.critChance = 0;    // 暴击率(0-0.5)
        this.freezeStacks = 0;  // 冰冻弹(命中减速)
        this.vampStacks = 0;    // 吸血(击杀回复)
        this.alive = true;

        // 士兵数据数组
        this.soldiers = [];

        // V4.1: loaded rigid GLB parts, shared by hero/LOD instance banks.
        this.renderer = new SoldierRenderer(scene);
        this.mesh = this.renderer.mesh;       // compatibility aliases used by tests/debug UI
        this.legMeshL = this.renderer.legMeshL;
        this.legMeshR = this.renderer.legMeshR;
        this._legMeshes = [this.legMeshL, this.legMeshR];
        this._moving = false;
        this._lean = 0;
        this._tilt = 0;
    }

    /** V10 QA: 小队人数上限 = 基础上限 + 科技"军团上限"加成(原科技 army_limit 定义后从未生效) */
    _maxLimit() {
        var g = this._gameRef;
        var bonus = (g && g._techStats && g._techStats.limitBonus) || 0;
        return CONFIG.SQUAD_MAX_COUNT + bonus;
    }

    /** Automatic recruitment reports actual gains after the squad cap. */
    addReinforcements(amount, source, effects) {
        if (this.count <= 0 || amount <= 0) return 0;
        var before = this.count;
        this.setCount(this.count + amount);
        var added = this.count - before;
        if (added > 0 && effects) effects.reinforcement(this, source, added);
        return added;
    }

    /** V15-GAMEPLAY-001: 临时医疗战术护盾 (全局上限2层, 持续8秒; 满层不无限续期) */
    grantMedicalShield(layers, durationSec, effects) {
        if (this.count <= 0 || !this.alive) return 0;
        var maxLayers = 2;
        var cur = this._medShield || 0;
        if (cur >= maxLayers) return 0; // 满层不叠加、不无限刷新持续时间
        var add = Math.min(maxLayers - cur, Math.max(1, Math.floor(layers || 1)));
        this._medShield = cur + add;
        this._medShieldT = durationSec || 8;
        if (effects) effects.floatText(this.x, 2.2, this.z, '战术护盾 ×' + this._medShield, '#6EE7B7', false);
        return add;
    }

    /**
     * V15-GAMEPLAY-001: 统一治疗入口 (A+B方案)
     * - 有战斗减员(recoverableLoss > 0)时优先恢复损失编制, 绝不溢出变成新增人数
     * - 满编(recoverableLoss === 0)时提供临时战术护盾(军医1层/医疗包2层, 持续8秒)
     * - 队伍归零或非战斗态不允许治疗复活
     */
    healSquad(amount, source, effects) {
        if (this.count <= 0 || !this.alive) return 0;
        var requested = Math.max(0, Math.floor(amount || 0));
        if (requested <= 0) return 0;
        var loss = this.recoverableLoss || 0;
        if (loss > 0) {
            var capRoom = Math.max(0, this._maxLimit() - this.count);
            var restored = Math.min(requested, loss, capRoom);
            if (restored > 0) {
                var actual = this.addReinforcements(restored, '恢复编制', effects);
                this.recoverableLoss = Math.max(0, loss - actual);
                return actual;
            }
            return 0;
        }
        // 满编时转临时护盾(绝不突破编制无脑加人)
        this.grantMedicalShield(source === 'medkit' ? 2 : 1, 8, effects);
        return 0;
    }

    /** 设置小队人数(自动处理增减与弹出动画) */
    setCount(n) {
        n = clamp(Math.floor(n), 0, this._maxLimit());
        const old = this.count;
        this.count = n;

        if (n > old) {
            // 新增士兵: 从中心弹出 (V3.7: 附带固定个体微抖动, 打破网格僵硬感)
            for (let i = old; i < n; i++) {
                this.soldiers.push({
                    fx: 0, fz: 0,
                    x: randRange(-0.15, 0.15),
                    z: randRange(-0.15, 0.15),
                    spawnT: 0,
                    phase: Math.random() * Math.PI * 2,
                    rotY: randRange(-0.09, 0.09),
                    jx: randRange(-0.07, 0.07),
                    jz: randRange(-0.05, 0.05)
                });
            }
        } else if (n < old) {
            this.soldiers.length = n;
        }

        this.alive = n > 0;
        this._updateFormation();
    }

    /** Balanced compact ranks. Adjacent rows differ by at most one soldier. */
    _updateFormation() {
        const n = this.count;
        let preferredCols, sx, sz, scale;
        if (n <= 1)        { preferredCols = 1;  sx = 0.72; sz = 0.72; scale = 1; }
        else if (n <= 12)  { preferredCols = Math.ceil(Math.sqrt(n)); sx = 0.72; sz = 0.76; scale = 0.94; }
        else if (n <= 100) { preferredCols = 7;  sx = 0.66; sz = 0.72; scale = 0.76; }
        else if (n <= 300) { preferredCols = 11; sx = 0.37; sz = 0.50; scale = 0.54; }
        else               { preferredCols = 13; sx = 0.328; sz = 0.46; scale = 0.48; }

        const rows = n > 0 ? Math.ceil(n / preferredCols) : 0;
        const shortRow = rows ? Math.floor(n / rows) : 0;
        let longRows = rows ? n % rows : 0;
        const rowLengths = [];
        // Spread longer rows through the formation rather than leaving one
        // visibly incomplete tail row.
        for (let row = 0; row < rows; row++) {
            const remainingRows = rows - row;
            const makeLong = longRows > 0 && (row % 2 === 0 || longRows === remainingRows);
            rowLengths.push(shortRow + (makeLong ? 1 : 0));
            if (makeLong) longRows--;
        }
        this._formationCols = rowLengths.length ? Math.max.apply(Math, rowLengths) : 1;
        this._formationSpacingX = sx;
        this._formationScale = scale;
        let soldierIndex = 0;
        let maxAbsX = 0;
        let maxZ = 0;
        for (let row = 0; row < rowLengths.length; row++) {
            const rowCount = rowLengths[row];
            for (let col = 0; col < rowCount; col++) {
                const s = this.soldiers[soldierIndex++];
                const staggerAmount = sx * (n <= 100 ? 0.25 : 0.18);
                const stagger = row % 2 ? staggerAmount : -staggerAmount;
                s.fx = (col - (rowCount - 1) / 2) * sx + (n > 1 ? stagger : 0) + s.jx * 0.85;
                s.fz = row * sz + s.jz * 0.85 + Math.abs(col - (rowCount - 1) / 2) * 0.065;
                maxZ=Math.max(maxZ,s.fz);
                maxAbsX = Math.max(maxAbsX, Math.abs(s.fx));
            }
        }
        // Model shoulder envelope is ~0.72 wide at scale 1.
        this._halfWidth = maxAbsX + 0.48 * scale;
        this._formationDepth=maxZ;
    }

    /** 队伍半宽(含单兵半径+交错余量) — 移动边界钳制与门触发窗口共用 */
    getHalfWidth() {
        return this._halfWidth || 0.36;
    }

    getDepth() { return this._formationDepth || 0; }

    /** 僵尸击杀士兵 (V3.3: 复活无敌期间免疫; V15-GAMEPLAY-001: 医疗护盾逐层抵挡1人减员 + 记录可恢复战斗损失) */
    killSoldiers(n, effects, options) {
        if (this.invulnT > 0) return; // 复活无敌
        var rawN = Math.max(0, Math.floor(n || 0));
        if (rawN <= 0) return;
        // V15-GAMEPLAY-001: 临时医疗护盾(每层抵挡1人实际减员, 绝不1层免疫整次Boss高额伤害)
        if (this._medShield > 0 && !(options && options.ignoreShield)) {
            var blocked = Math.min(this._medShield, rawN);
            this._medShield -= blocked;
            if (this._medShield <= 0) this._medShieldT = 0;
            rawN -= blocked;
            if (effects) effects.floatText(this.x, 2.0, this.z, '护盾抵挡 -' + blocked, '#6EE7B7', false);
            if (rawN <= 0) return;
        }
        n = rawN;
        var lethal = n >= this.count;
        // VNext: 伤害减免(科技/职业/装备, 上限60%) — 只作用于非致命伤害, 致命一击保留护盾判定
        // 概率化取整: 期望值精确且保持整数(避免小数人数破坏 setCount)
        if (!lethal && this._totalDr > 0) {
            var reduced = n * (1 - this._totalDr);
            n = Math.floor(reduced) + (Math.random() < reduced % 1 ? 1 : 0);
            if (n <= 0) {
                if (effects) effects.floatText(this.x, 1.8, this.z, '减伤!', '#75DFFF', false);
                return;
            }
        }
        // V6.0: 能量护盾技能 — 挡致命伤害, 冷却恢复
        if (this._skillShieldMax && this._skillShield > 0 && lethal && this._shieldCd <= 0) {
            this._skillShield--;
            this._shieldCd = this._comboUndying ? 3 : 6; // V8.0: 不灭意志组合减冷却
            if (effects) effects.floatText(this.x, 2.2, this.z, '护盾格挡!', '#4DA8FF', true);
            // V8.0: 毒性护盾组合 — 格挡时毒化周围敌人(由combat下一帧读取)
            if (this._comboToxicWard) this._toxicWardPulse = true;
            return;
        }
        const before = this.count;
        var removed = Math.min(before, Math.max(0, Math.floor(n)));
        var removedStart = before - removed;
        if (removed > 0) this.renderer.captureDeaths(removedStart, before, this);
        // V2.2修复: 先保存被杀士兵位置，再截断数组(原代码先截断再读取导致undefined)
        var deathPos = [];
        if (effects && n > 0) {
            var startIdx = removedStart;
            for (let i = startIdx; i < Math.min(before, startIdx + 3); i++) {
                if (this.soldiers[i]) {
                    deathPos.push({ x: this.soldiers[i].x, z: this.soldiers[i].z });
                }
            }
        }
        this.setCount(this.count - n);
        if (removed > 0 && !(options && options.unrecoverable)) {
            this.recoverableLoss = (this.recoverableLoss || 0) + removed;
        }
        if (this.count > 0 && removed > 0) this.renderer.triggerHit();
        // V18.0: 每一次真实减员必有红色 -N 飘字 + 右上角人数红闪 + DamageTrace 追踪记录
        if (removed > 0) {
            if (effects) {
                var hx = (options && options.hitPosition && options.hitPosition.x !== undefined) ? options.hitPosition.x : this.x;
                var hz = (options && options.hitPosition && options.hitPosition.z !== undefined) ? options.hitPosition.z : this.z;
                effects.floatText(hx, 1.55, hz, '-' + removed, '#FF4444', removed >= 2);
            }
            if (typeof document !== 'undefined') {
                var badge = document.getElementById('hud-count');
                if (badge) {
                    badge.style.color = '#FF5555';
                    clearTimeout(this._hudFlashTimer);
                    this._hudFlashTimer = setTimeout(function() { if (badge) badge.style.color = ''; }, 240);
                }
            }
        }
        if (typeof window !== 'undefined') {
            window.__damageTrace = window.__damageTrace || [];
            window.__damageTrace.push({
                sourceType: (options && options.sourceType) || 'unknown',
                damage: n,
                actualLoss: removed,
                before: before,
                after: this.count,
                t: Date.now()
            });
            if (window.__damageTrace.length > 40) window.__damageTrace.shift();
        }
        // 在被杀士兵位置生成蓝色死亡粒子
        if (effects && deathPos.length > 0) {
            for (let i = 0; i < deathPos.length; i++) {
                effects.burst(
                    this.x + deathPos[i].x, 0.5, this.z + deathPos[i].z,
                    0x4A90D9, 5, 2.5, 0.4
                );
            }
        }
    }

    /** V18.0: 统一小队伤害入口 (记录伤害源、坐标与追踪日志, 禁止绕过) */
    applySquadDamage(payload, effects) {
        if (!payload || !payload.damage || payload.damage <= 0) return;
        this.killSoldiers(payload.damage, effects, {
            sourceType: payload.sourceType || 'unknown',
            hitPosition: payload.hitPosition || null,
            unrecoverable: !!payload.unrecoverable
        });
    }

    /** 应用状态门效果 (V3.3: 完整Buff体系; V19.2: 技能门清晰反馈 + 满级Buff自动转输出+1防选门无效) */
    applyGate(gate, effects) {
        var added = 0;
        var convertedToDmg = false;
        var appliedSkillDef = null;
        var appliedSkillLv = 0;
        if (gate.op === 'add') {
            added = gate.value;
            this.setCount(this.count + gate.value);
        } else if (gate.op === 'addpct') {
            // V5.1: 百分比人数门(+20%/+50%), 至少+1
            added = Math.max(1, Math.floor(this.count * gate.value / 100));
            this.setCount(this.count + added);
        } else if (gate.op === 'skill') {
            // V6.0: 肉鸽技能门 — 技能升层, 立即生效; V19.2: 若意外未解析('roll')则兜底加伤害
            if (typeof Skills !== 'undefined' && typeof SKILL_DEFS !== 'undefined' && SKILL_DEFS[gate.value]) {
                Skills.apply(this, gate.value);
                appliedSkillDef = SKILL_DEFS[gate.value];
                appliedSkillLv = (this._skills && this._skills[gate.value]) || 1;
            } else {
                this.damageBuff = Math.min(99, this.damageBuff + 1);
                convertedToDmg = true;
            }
            added = 0;
        } else if (gate.op === 'nuke') {
            // V5.1: 史诗门 全屏爆炸 — 由 Game 在下帧对所有场上怪结算(this.nukePending)
            this.nukePending = true;
        } else if (gate.op === 'mul') {
            added = this.count * (gate.value - 1);
            this.setCount(this.count * gate.value);
        } else if (gate.op === 'coin') {
            // V11.1: 金币奖励门 — 真实入账
            if (this.profile) this.profile.addCoins(gate.value);
            if (effects) effects.floatText(this.x, 2.0, this.z, '+' + gate.value + ' 金币', '#FFC247', true);
            added = 0;
        } else if (gate.op === 'risk') {
            // V3.3: 风险门 — 红色, 人数-30%换输出+2
            var lost = Math.floor(this.count * 0.3);
            this.setCount(Math.max(1, this.count - lost));
            this.damageBuff = Math.min(99, this.damageBuff + 2);
            added = -lost;
        } else if (gate.op === 'buff') {
            var beforeRate = this.getFireRate();
            switch (gate.value) {
                case 'damage':  this.damageBuff = Math.min(99, this.damageBuff + 1); break;
                case 'damage2': this.damageBuff = Math.min(99, this.damageBuff + 2); break;
                case 'firerate10':
                    if (this.fireRateBuff >= 0.5 || beforeRate >= 2.99) { this.damageBuff = Math.min(99, this.damageBuff + 1); convertedToDmg = true; }
                    else this.fireRateBuff = Math.min(0.5, this.fireRateBuff + 0.1);
                    break;
                case 'firerate':
                    if (this.fireRateBuff >= 0.5 || beforeRate >= 2.99) { this.damageBuff = Math.min(99, this.damageBuff + 1); convertedToDmg = true; }
                    else this.fireRateBuff = Math.min(0.5, this.fireRateBuff + 0.2);
                    break;
                case 'pierce':
                    if (this.pierce >= 3) { this.damageBuff = Math.min(99, this.damageBuff + 1); convertedToDmg = true; }
                    else this.pierce = Math.min(3, this.pierce + 1);
                    break;
                case 'crit':
                    if (this.critChance >= 0.5) { this.damageBuff = Math.min(99, this.damageBuff + 1); convertedToDmg = true; }
                    else this.critChance = Math.min(0.5, this.critChance + 0.05);
                    break;
                case 'crit2':
                    if (this.critChance >= 0.5) { this.damageBuff = Math.min(99, this.damageBuff + 1); convertedToDmg = true; }
                    else this.critChance = Math.min(0.5, this.critChance + 0.1);
                    break;
                case 'freeze':
                    if (this.freezeStacks >= 2) { this.damageBuff = Math.min(99, this.damageBuff + 1); convertedToDmg = true; }
                    else this.freezeStacks = Math.min(2, this.freezeStacks + 1);
                    break;
                case 'vamp':
                    if (this.vampStacks >= 2) { this.damageBuff = Math.min(99, this.damageBuff + 1); convertedToDmg = true; }
                    else this.vampStacks = Math.min(2, this.vampStacks + 1);
                    break;
                case 'explosive':
                    if ((this.explosive || 0) >= 2) { this.damageBuff = Math.min(99, this.damageBuff + 1); convertedToDmg = true; }
                    else this.explosive = Math.min(2, (this.explosive || 0) + 1);
                    break;
                case 'chain':
                    if ((this.chain || 0) >= 2) { this.damageBuff = Math.min(99, this.damageBuff + 1); convertedToDmg = true; }
                    else this.chain = Math.min(2, (this.chain || 0) + 1);
                    break;
                case 'arsenal':
                    this.damageBuff = Math.min(99, this.damageBuff + 2);
                    this.fireRateBuff = Math.min(0.5, this.fireRateBuff + 0.2);
                    this.critChance = Math.min(0.5, this.critChance + 0.1);
                    break;
            }
        }
        // V5.0: 穿门音效(人数增长用grow, 其余用gate)
        if (typeof Platform !== 'undefined' && Platform.audio) {
            Platform.audio.play(added > 0 ? 'grow' : 'gate');
        }
        // 穿门反馈: 冲击波 + 膨胀文字 + 粒子
        if (effects) {
            var isMul = gate.op === 'mul';
            var isRisk = gate.op === 'risk';
            var isBuff = gate.op === 'buff';
            // 冲击波(乘法门更大/风险门红色)
            effects.shockwave(this.x, 0.05, this.z, isRisk ? 0xFF5B58 : (isMul ? 0xFFC247 : 0x75DFFF));
            if (isMul) effects.shockwave(this.x, 0.05, this.z, 0x75DFFF);
            // 人数变化文字
            if (added > 0) {
                effects.floatText(this.x, 1.6, this.z, '+' + added, '#75DFFF', isMul);
            } else if (added < 0) {
                effects.floatText(this.x, 1.6, this.z, String(added), '#FF5B58', true);
            }
            // V19.2: 技能门穿门即时反馈(原实现完全无文字无粒子!)
            if (appliedSkillDef) {
                effects.floatText(this.x, 1.9, this.z, appliedSkillDef.icon + ' ' + appliedSkillDef.name + ' Lv.' + appliedSkillLv, '#38BDF8', true);
                effects.burst(this.x, 0.7, this.z, 0x38BDF8, 12, 3.4, 0.55);
            } else if (convertedToDmg) {
                effects.floatText(this.x, 1.8, this.z, '满级转化 · 输出+1', '#FFE66D', true);
                effects.burst(this.x, 0.6, this.z, 0xFFE66D, 10, 3, 0.5);
            } else if (isBuff || isRisk) {
                var texts = {
                    damage:     ['输出+1', '#FFE66D'],
                    damage2:    ['输出+2', '#FFE66D'],
                    firerate10: ['射速+10%', '#66D68F'],
                    firerate:   ['射速+20%', '#66D68F'],
                    pierce:     ['穿透+1', '#75DFFF'],
                    crit:       ['暴击+5%', '#FFC247'],
                    crit2:      ['暴击+10%', '#FFC247'],
                    freeze:     ['冰冻弹', '#9AD8FF'],
                    vamp:       ['吸血', '#66D68F'],
                    explosive:  ['爆炸弹', '#FF9C47'],
                    chain:      ['连锁闪电', '#66D9FF'],
                    arsenal:    ['军备强化!', '#FFC247'],
                    risk:       ['输出+2', '#FF5B58']
                };
                var t = texts[gate.value] || ['BUFF', '#A14DFF'];
                effects.floatText(this.x, 1.7, this.z, t[0], t[1], true);
                var burstCol = (gate.value === 'crit' || gate.value === 'crit2') ? 0xFFC247 :
                    gate.value === 'freeze' ? 0x9AD8FF :
                    gate.value === 'vamp' ? 0x66D68F : 0xA14DFF;
                effects.burst(this.x, 0.6, this.z, burstCol, 10, 3, 0.5);
            }
            // 蓝色粒子扩散(人数增加时)
            if (added > 0) {
                var pCount = Math.min(12, 4 + Math.floor(added / 5));
                effects.burst(this.x, 0.5, this.z, 0x75DFFF, pCount, 3.5, 0.6);
            }
        }
    }

    update(dt, time, stopZ) {
        // V3.3: 复活无敌倒计时
        if (this.invulnT > 0) this.invulnT -= dt;
        // 前进 (Boss战时在Boss前方停下，击败Boss后继续)
        var moving = (stopZ === undefined || stopZ === null || this.z > stopZ);
        if (moving) {
            // V5.1: 前进方向统一走 BattleKinematics(CONFIG.DIRS.FORWARD_SIGN = -Z)
            this.z = BattleKinematics.advanceZ(this.z, CONFIG.SQUAD_SPEED, dt);
            if (stopZ !== undefined && stopZ !== null) this.z = Math.max(this.z, stopZ);
        }

        // V4.0: 连续目标位置 + 帧率无关平滑跟随(替代旧跳道急吸附)
        // 目标与实际位置都钳制在随队伍宽度变化的可移动边界内
        var bound = MovementMath.centerBounds(this.getHalfWidth());
        this.targetX = MovementMath.clampCenter(this.targetX, bound);
        this.x = MovementMath.clampCenter(
            damp(this.x, this.targetX, MovementMath.followLambda(), dt), bound);
        // V8.0: game 引用(武器/科技读取)
        if (this._gameRef === undefined && typeof window !== 'undefined' && window.__game) this._gameRef = window.__game;
        // V6.0: 背水阈值 + 护盾冷却
        this._halfCount = Math.floor(CONFIG.SQUAD_MAX_COUNT / (this._comboDesperate ? 1.67 : 2)); // V8.0: 绝境锋芒60%
        if (this._shieldCd > 0) this._shieldCd -= dt;
        if (this._skillShieldMax && this._shieldCd <= 0 && this._skillShield < this._skillShieldMax) this._skillShield = this._skillShieldMax;
        // V8.0: 随机事件限时buff衰减
        if (this._evDmgMulT > 0) { this._evDmgMulT -= dt; if (this._evDmgMulT <= 0) this._evDmgMul = 0; }
        if (this._evRateMulT > 0) { this._evRateMulT -= dt; if (this._evRateMulT <= 0) this._evRateMul = 0; }
        if (this._evCritT > 0) { this._evCritT -= dt; if (this._evCritT <= 0) this._evCritBonus = 0; }
        if (this._evPierceT > 0) { this._evPierceT -= dt; if (this._evPierceT <= 0) this._evPierce = 0; }
        // V15-GAMEPLAY-001: 临时医疗护盾计时衰减 (暂停时随update冻结)
        if (this._medShield > 0) {
            this._medShieldT = (this._medShieldT || 0) - dt;
            if (this._medShieldT <= 0) { this._medShield = 0; this._medShieldT = 0; }
        }
        // VNext / V15-GAMEPLAY-001: 职业被动(战地军医) + 科技"战地医疗"统一走 healSquad (12s间隔, 单次上限3人, 满编给1层护盾不无脑刷人)
        var cls = this._gameRef && this._gameRef._classStats;
        var techRegen = (this._gameRef && this._gameRef._techStats && this._gameRef._techStats.regen) || 0;
        var regenN = Math.min(3, ((cls && cls.regenN) || 0) + techRegen);
        if (regenN > 0 && this.count > 0) {
            var regenIv = (cls && cls.regenN) ? (cls.regenInterval || 12) : 12;
            this._regenT = (this._regenT === undefined ? regenIv : this._regenT) - dt;
            if (this._regenT <= 0) {
                this._regenT = regenIv;
                this.healSquad(regenN, 'passive', this._gameRef.effects);
            }
        }
        if (cls && this.count > 0) {
            this._classSkillT = (this._classSkillT === undefined ? cls.skill.firstCd : this._classSkillT) - dt;
            if (this._classSkillT <= 0) {
                this._classSkillT = cls.skill.cd;
                cls.skill.apply(this, cls.tier);
                if (this._gameRef.effects) this._gameRef.effects.floatText(this.x, 2.2, this.z, cls.skill.icon + ' ' + cls.skill.name + '!', cls.color, true);
            }
        }
        // V3.2: 换道倾斜(速度感) + 跑动前倾
        const tilt = clamp((this.x - this.targetX) * 0.28, -0.28, 0.28);
        // V5.1: 防守阵地时完全站立(无残余前倾漂移感)
        const lean = moving ? 0.1 : 0;

        this._moving = moving;
        this._lean = lean;
        this._tilt = tilt;
        // Logical positions remain independent from GLB rendering.
        for (let i = 0; i < this.count; i++) {
            const s = this.soldiers[i];

            // 弹出动画进度
            if (s.spawnT < 1) {
                s.spawnT = Math.min(1, s.spawnT + dt * 3.2);
            }

            // 平滑移向阵型位置
            s.x = damp(s.x, s.fx, 9, dt);
            s.z = damp(s.z, s.fz, 9, dt);

        }
        this.renderer.update(dt, time, this, moving, lean, tilt);
        this.mesh = this.renderer.mesh;
        this.legMeshL = this.renderer.legMeshL;
        this.legMeshR = this.renderer.legMeshR;
        this._legMeshes[0] = this.legMeshL;
        this._legMeshes[1] = this.legMeshR;
    }

    /** 获取随机士兵世界位置(射击出弹点) */
    getRandomSoldierPos() {
        if (this.count === 0) return null;
        const i = Math.floor(Math.random() * this.count);
        const p = this.renderer.getMuzzlePosition(i, this);
        return { x: p.x, y: p.y, z: p.z, shooterIndex: i };
    }

    /** 获取多个射击点(分散取) */
    getShootPositions(n) {
        const positions = [];
        if (this.count === 0) return positions;
        n = Math.min(n, this.count);
        const step = this.count / n;
        for (let i = 0; i < n; i++) {
            const idx = Math.floor(i * step + Math.random() * step) % this.count;
            this.renderer.triggerShoot(idx);
            const p = this.renderer.getMuzzlePosition(idx, this);
            positions.push({ x: p.x, y: p.y, z: p.z, shooterIndex: idx });
        }
        return positions;
    }

    /** 获取伤害值(永久枪械升级 + 门buff) V5.1: 上限99 */
    getDamage() {
        var gun = this.profile && typeof UpgradeShop !== 'undefined' ? UpgradeShop.damageBonus(this.profile) : 0;
        var dmg = CONFIG.BULLET_DAMAGE_BASE + gun + this.damageBuff;
        // V8.0: 科技伤害加成(火力科技"弹药强化") + 武器伤害乘区 — 修复: 原先只算了不 consuming
        if (this._gameRef) {
            var tech = this._gameRef._techStats;
            if (tech && tech.dmgBonus) dmg += tech.dmgBonus;
            var w = this._gameRef._weaponStats;
            if (w && w.dmgMul) dmg *= w.dmgMul;
            // VNext: 职业伤害乘区
            var c = this._gameRef._classStats;
            if (c && c.dmgMul) dmg *= c.dmgMul;
        }
        return Math.min(99, Math.round(dmg * 10) / 10);
    }

    /** 获取射速(永久快速射击升级 + 门buff) V5.1: 全局上限3.0 */
    getFireRate() {
        var mul = this.profile && typeof UpgradeShop !== 'undefined' ? UpgradeShop.fireRateMul(this.profile) : 1;
        // V8.0: 武器+科技射速(从 game 引用)
        if (this._gameRef && this._gameRef._weaponStats && this._gameRef._weaponStats.rateMul) mul *= this._gameRef._weaponStats.rateMul;
        if (this._gameRef && this._gameRef._techStats && this._gameRef._techStats.rateBonus) mul *= (1 + this._gameRef._techStats.rateBonus);
        // V6.0: 无人机技能 — 每层+15%射速 (V8.0: 火力全开组合+25%/层)
        if (this._skillDrones) mul *= 1 + (this._comboFullBarrage ? 0.25 : 0.15) * this._skillDrones;
        // V11.2: 迅捷弹幕 — 每层+12%射速
        if (this._skillSwiftness) mul *= 1 + 0.12 * this._skillSwiftness;
        // V11.2: 火力流派 — 射速 +10%
        if (this._comboFireFlow) mul *= 1.1;
        // V8.0: 毒雾僚机组合 — 毒液层附带射速
        if (this._comboSwarmVenom && this._skillVenom) mul *= 1 + 0.08 * this._skillVenom;
        // V8.0: 随机事件射速buff
        if (this._evRateMul) mul *= this._evRateMul;
        // VNext: 职业射速乘区
        if (this._gameRef && this._gameRef._classStats && this._gameRef._classStats.rateMul) mul *= this._gameRef._classStats.rateMul;
        return Math.min(3.0, CONFIG.BULLET_FIRE_RATE_BASE * mul * (1 + this.fireRateBuff));
    }

    setAnimationState(name) {
        this.renderer.setState(name);
    }

    reset(startCount) {
        this.renderer.clearGhosts();
        this.renderer.setState(null);
        this.renderer._shootT.fill(0);
        this.renderer._hitT = 0;
        this.x = 0;
        this.z = 0;
        this.lane = 1;
        this.targetX = CONFIG.LANE_X[1];
        this.damageBuff = 0;
        this.fireRateBuff = 0;
        this.pierce = 0;
        this.critChance = 0;
        this.freezeStacks = 0;
        this.vampStacks = 0;
        this.explosive = 0;
        this.chain = 0;
        this.nukePending = false;
        this._skillRage = 0; this._skillDrones = 0; this._skillVenom = 0;
        this._skillShieldMax = 0; this._skillShield = 0; this._shieldCd = 0;
        this._skillMagnet = 0; this._skillBerserk = 0; this._skills = null;
        // V8.0: 技能组合+事件buff复位
        this._comboPlagueFury = 0; this._comboDesperate = 0; this._comboSwarmVenom = 0;
        this._comboUndying = 0; this._comboGreedFire = 0; this._comboRecycle = 0;
        this._comboToxicWard = 0; this._comboFullBarrage = 0; this._comboVenomBounty = 0;
        this._comboGuardianFury = 0; this._toxicWardPulse = false;
        this._evDmgMul = 0; this._evDmgMulT = 0; this._evRateMul = 0; this._evRateMulT = 0;
        this._evCritBonus = 0; this._evCritT = 0; this._evPierce = 0; this._evPierceT = 0;
        this._skillSwiftness = 0; this._skillDeadly = 0; this._critMul = 0;
        this._skillHarvest = 0; this._skillFortune = 0;
        this._comboFireFlow = 0; this._comboPierceFlow = 0; this._comboSwarmFlow = 0;
        this._regenT = undefined; this._classSkillT = undefined;
        this.recoverableLoss = 0; this._medShield = 0; this._medShieldT = 0;
        this._totalDr = 0; this._classBulletSpeed = 1.0;
        this.invulnT = 0; // V12: 复活无敌时间复位, 防残留到下一局
        this.alive = true;
        this.soldiers = [];
        this.count = 0; // 必须重置count, 否则setCount认为人数未变不补充士兵
        this.setCount(startCount);
    }
}
