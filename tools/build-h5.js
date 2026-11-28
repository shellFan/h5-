// ===== H5 构建脚本 (Phase 8) =====
// 产物: dist/h5/ — 可直接静态部署(含全部资源, 无CDN依赖)
// 运行: npm run build:h5  (node tools/build-h5.js)

const fs = require('fs');
const path = require('path');
const { includeAsset } = require('./runtime-assets');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'dist', 'h5');

// 需要复制到产物中的静态资源
const COPY_LIST = [
    'index.html',
    'style.css',
    'style-v42.css',
    'style-v51.css',
    'style-v60.css', // V10 QA修复: V6.0 UI样式此前未入包, 生产构建中九页界面全部无样式
    'style-v120.css', // V12视觉升级层: 设计令牌/HUD精修/结算/排行榜/手机安全区
    'style-art-military.css',
    'style-v118.css', // Approved navy/gold UI and local weapon illustration atlas.
    'style-v130.css', // V13视觉精修层: 动效统一/军械库剪影/科技树连线/排行榜状态
    'style-tutorial.css', // V17新手教程: 指南弹窗 + 首页入口
    'js/vendor/three.min.js',
    'js/vendor/GLTFLoader.js',
    'js/vendor/THREE-LICENSE.txt',
    'assets',
    'js/art-ui.js',
    'js/military-art.js',
    'js/config.js',
    'js/economy.js',
    'js/energy-core.js',
    'js/ui-v60.js',
    'js/tutorial.js', // V17: 新手教程(触发判定纯逻辑 + 懒装配弹窗DOM)
    'js/weapon-showcase.js',
    'js/skills.js',
    'js/affixes.js',
    'js/growth.js',
    'js/classes.js',
    'js/weapons.js',
    'js/tech-tree.js',
    'js/random-events.js',
    'js/progression.js',
    'js/challenge.js',
    'js/leaderboard.js',
    'js/upgrades.js',
    'js/utils.js',
    'js/movement.js',   // V4.0
    'js/soldier-loader.js',
    'js/soldier-renderer.js',
    'js/enemy-models.js',
    'js/boss-v42.js',
    'js/art-v42.js',
    'js/world.js',
    'js/scenery-v121.js',
    'js/effects.js',
    'js/squad.js',
    'js/gates.js',
    'js/enemies.js',
    'js/pacing.js',    // V4.0
    'js/combat.js',
    'js/game.js',
    'js/platform/storage-adapter.js',
    'js/platform/lifecycle-adapter.js',
    'js/platform/audio-adapter.js',
    'js/platform/share-adapter.js',
    'js/platform/platform.js',
    'js/ads/ad-service.js',
    'js/ads/web-mock-ad.js',
    'js/ads/douyin-ad.js',
    'js/ads/wechat-ad.js',
    'js/ads/game-ad-coordinator.js'
];

function copyTo(srcRel) {
    const src = path.join(ROOT, srcRel);
    const dst = path.join(OUT, srcRel);
    if (!fs.existsSync(src)) {
        throw new Error('[build:h5] 必需文件缺失: ' + srcRel);
    }
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    const stat = fs.statSync(src);
    if (stat.isDirectory()) {
        copyDir(src, dst);
    } else {
        fs.copyFileSync(src, dst);
    }
}

function copyDir(src, dst) {
    fs.mkdirSync(dst, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
        const s = path.join(src, entry);
        const rel = path.relative(path.join(ROOT, 'assets'), s);
        if (s.startsWith(path.join(ROOT, 'assets') + path.sep) && !includeAsset(ROOT, rel, 'h5')) continue;
        const d = path.join(dst, entry);
        if (fs.statSync(s).isDirectory()) copyDir(s, d);
        else fs.copyFileSync(s, d);
    }
}

function main() {
    console.log('[build:h5] 清理旧产物...');
    fs.rmSync(OUT, { recursive: true, force: true });
    fs.mkdirSync(OUT, { recursive: true });

    console.log('[build:h5] 复制资源...');
    for (const rel of COPY_LIST) copyTo(rel);

    // 产物说明
    fs.writeFileSync(path.join(OUT, 'BUILD_INFO.txt'),
        '膨胀小队 H5 构建\n' +
        '构建时间: ' + new Date().toISOString() + '\n' +
        '说明: 纯静态部署, Three.js已本地化(js/vendor/), 无CDN依赖\n' +
        '部署: 任意静态服务器指向本目录, 入口 index.html\n');

    // 校验: index.html 不应再引用外部CDN
    const html = fs.readFileSync(path.join(OUT, 'index.html'), 'utf8');
    for (const match of html.matchAll(/<script[^>]*\bsrc=["']([^"']+)/g)) {
        const script = match[1].split('?')[0];
        if (/^https?:/.test(script) || !fs.existsSync(path.join(OUT, script))) {
            throw new Error('[build:h5] 入口脚本未打包: ' + script);
        }
    }
    // V10 QA修复: 同步校验 <link rel="stylesheet"> (style-v60.css 漏打包正是从这条缝隙漏掉的)
    for (const match of html.matchAll(/<link[^>]*\bhref=["']([^"']+)["'][^>]*>/g)) {
        const tag = match[0];
        if (!/rel=["']stylesheet["']/i.test(tag)) continue;
        const href = match[1].split('?')[0];
        if (/^https?:/.test(href) || !fs.existsSync(path.join(OUT, href))) {
            throw new Error('[build:h5] 样式表未打包: ' + href);
        }
    }
    const cdnRefs = html.match(/https?:\/\/[^"']+\.js/g) || [];
    if (cdnRefs.length > 0) {
        console.warn('[build:h5] 警告: index.html 仍引用外部JS: ' + cdnRefs.join(', '));
    }

    // 大小统计
    let total = 0;
    (function walk(dir) {
        for (const e of fs.readdirSync(dir)) {
            const p = path.join(dir, e);
            const st = fs.statSync(p);
            if (st.isDirectory()) walk(p);
            else total += st.size;
        }
    })(OUT);
    console.log('[build:h5] 完成 → dist/h5/ (' + (total / 1024).toFixed(0) + ' KB)');
}

main();
