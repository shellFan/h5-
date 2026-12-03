// Boss abilities are part of an active encounter, never a second pacing wave.
var V42BossController = {
    update:function(e,dt,squad,manager,effects) {
        var fraction=Math.max(0,e.hp/e.maxHp), final=e.artStyle==='overlord';
        var phase=final?(fraction<=.33?3:fraction<=.66?2:1):(fraction<=.5?2:1);
        if(e.phaseIndex!==phase) {
            e.phaseIndex=phase;
            e.abilityTimer=.35;e.pendingAttack=null;e.chargeT=0;
            if(final&&phase>1)e.shieldT=0;
            effects.floatText(e.x,2.8,e.z,final?'⚡ 核心阶段 '+phase:(phase===1?'☠ 领主现身':'🔥 领主强化阶段!'),phase===3?'#ff666c':'#ffaa44',true);
            effects.shockwave(e.x,.04,e.z,phase===3?0xff5a65:0x9b78ff);
        }
        e.shieldT=Math.max(0,(e.shieldT||0)-dt);
        e.abilityTimer=(e.abilityTimer===undefined?2.6:e.abilityTimer)-dt;
        if(e.pendingAttack) {
            e.pendingAttack.t-=dt;e.chargeT=Math.min(1,1-e.pendingAttack.t/1.1);
            if(e.pendingAttack.t<=0) {
                var a=e.pendingAttack;e.pendingAttack=null;e.chargeT=0;e.attackT=1;
                if(effects.explosion)effects.explosion(a.x,.35,a.z,3);
                effects.shockwave(a.x,.06,a.z,e.phaseIndex>=3?0xff535f:0xffbe55);
                effects.burst(a.x,.3,a.z,0xffc558,14,3.4,.55);
                if(Math.abs(squad.x-a.x)<1.1&&Math.abs(squad.z-a.z)<1.6)squad.killSoldiers(final?6:3,effects);
            }
        }
        if(e.abilityTimer>0||e.pendingAttack)return;
        e.abilityTimer=final?(phase===3?2.5:3.8):(phase===2?3.4:4.2);
        e._skillCycle=(e._skillCycle||0)+1;
        var kind=e.artStyle;
        // V20.0: 所有 Boss 均具备多技能轮换(红圈震地轰炸 / 扇形酸液齐射 / 能量护盾+召唤护卫), 可清晰识别并走位躲避
        var roll=e._skillCycle%3;
        if((kind==='bulwark' && roll!==2) || (final && phase===1 && roll===1)) {
            e.shieldT=2.0;e.attackT=.7;
            effects.shockwave(e.x,.05,e.z,0x70d9ff);
            effects.floatText(e.x,2.6,e.z,'🛡️ 领主展开能量护盾!','#70d9ff',true);
        } else if((kind==='spitking' && roll!==0) || roll===2) {
            e.chargeT=.8;
            for(var i=-1;i<=1;i++)manager.spawnSpit(e.x+i*.65,1.2,e.z,squad);
            effects.burst(e.x,1.2,e.z,0x9eff7b,8,2.4,.45);
            effects.floatText(e.x,2.6,e.z,'☠ 毒液扇形齐射!','#86efac',true);
        } else if((kind==='hivelord' && roll===1) || (final && phase===2 && roll===1)) {
            var cap=Math.min(2,Math.max(0,24-manager.aliveCount));
            for(var j=0;j<cap;j++)manager.spawnEnemy(j%2?'fast':'split',e.x+(j-.5)*1.2,e.z-1.5,phase===2?8:5);
            effects.shockwave(e.x,.05,e.z,0xbe79ff);
            effects.floatText(e.x,2.6,e.z,'👾 领主召唤护卫!','#d8b4fe',true);
        } else if(manager && manager.spawnBomb) {
            // 红圈预警震地轰炸(2枚投弹: 1枚瞄准小队, 1枚封锁相邻跑道, 1.5s预警可走位躲避)
            e.attackT=1.0;
            var offsetLane=(squad.x>=0?-1.9:1.9);
            manager.spawnBomb(e.x,2.2,e.z,squad.x,squad.z);
            manager.spawnBomb(e.x,2.2,e.z,clamp(squad.x+offsetLane,-2.6,2.6),squad.z-1.2);
            effects.shockwave(e.x,.08,e.z,0xff5533);
            effects.floatText(e.x,2.6,e.z,'🔥 领主技能: 震地轰炸!','#ff7b54',true);
        } else {
            e.pendingAttack={t:1.1,x:squad.x,z:squad.z};e.chargeT=0;
            effects.shockwave(squad.x,.045,squad.z,0xff616b);
            effects.floatText(squad.x,1.5,squad.z,'⚠ 闪避重击!','#ffb06c',true);
        }
    }
};
