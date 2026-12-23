const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createRequire } = require('node:module');
const test = require('node:test');
const vm = require('node:vm');

const {
    DEFAULT_ACCOUNT_CONFIG,
    ALLOWED_AUTOMATION_KEYS,
    normalizeAccountConfig,
} = require('../dist/models/store/shared-state');

function load(relativePath, overrides) {
    const filepath = require.resolve(relativePath);
    const localRequire = createRequire(filepath);
    const module = { exports: {} };
    vm.runInNewContext(fs.readFileSync(filepath, 'utf8'), {
        exports: module.exports, module,
        require: name => Object.hasOwn(overrides, name) ? overrides[name] : localRequire(name),
    });
    return module.exports;
}

function buildScheduler(options = {}) {
    const calls = [];
    const status = options.status || {
        harvestable: [], needWeed: [], needBug: [], needWater: [], needInteractionCleanup: [],
        dead: [], empty: [], unlockable: [], upgradable: [], growing: [1],
    };
    const automation = {
        farm_auto_clean_interaction_items: options.enabled !== false,
        skip_auto_social_cleanup: false,
        ...options.automation,
    };
    const returnLands = options.lands || [{ id: 1, unlocked: true, plant: { phases: [{ phase: 1 }] } }];
    const { checkAutoCleanInteractionItemsOnce, isAutoCleanInteractionItemsEnabled } = load('../dist/services/farm/scheduler', {
        '../../models/store': {
            isAutomationOn: key => automation[key] === true,
            getAutomation: () => automation,
        },
        '../../utils/network': {
            getUserState: () => ({ gid: options.gid ?? 1001 }),
            networkEvents: { emit() {} },
        },
        '../../utils/utils': {
            toNum: Number, toTimeSec: Number, serverTimeToLocalMs: Number,
            log(...args) { calls.push({ log: [...args] }); },
            logWarn(...args) { calls.push({ warn: [...args] }); },
            randomDelay: async () => {},
        },
        '../friend/visit-strategy': { inFarmQuietHours: () => !!options.quiet },
        './api': {
            getAllLands: async () => {
                calls.push({ read: true });
                if (options.readError) throw new Error(options.readError);
                return options.landsReply ?? { lands: returnLands, social_events: options.socialEvents || [] };
            },
            farming: async (landIds, socialEventItemIds) => {
                calls.push({ farming: { landIds: [...landIds], socialEventItemIds: [...socialEventItemIds] } });
                if (options.farmingError) throw new Error(options.farmingError);
                return {};
            },
            harvest: async () => ({}),
            unlockLand: async () => ({}),
            upgradeLand: async () => ({}),
        },
        './land-analysis': {
            analyzeLands: () => status,
            getCleanableFarmSocialEventItemIds: () => options.socialItemIds || [],
            getNormalFertilizerTargetsFromLands: () => [],
            resolveRemovableHarvestedLands: async () => ({ growing: [] }),
            getLandTypeByLevel: () => 'normal',
            normalizeFertilizerLandTypes: () => [],
            filterLandIdsByTypes: () => [],
            ALL_FERTILIZER_LAND_TYPES: [],
        },
        '../scheduler': {
            createScheduler: () => ({
                clear() {}, setTimeoutTask() {}, setIntervalTask() {}, clearAll() {}, has() { return false; },
            }),
        },
        '../automation-lock': { runExclusiveAutomationTask: async (_name, fn) => fn() },
        '../stats': { recordOperation() {} },
    });
    return { calls, checkAutoCleanInteractionItemsOnce, isAutoCleanInteractionItemsEnabled };
}

test('自动清理互动道具配置默认开启，兼容旧版反向开关迁移', () => {
    assert.equal(DEFAULT_ACCOUNT_CONFIG.automation.farm_auto_clean_interaction_items, true);
    assert.ok(ALLOWED_AUTOMATION_KEYS.has('farm_auto_clean_interaction_items'));
    assert.equal(normalizeAccountConfig({}).automation.farm_auto_clean_interaction_items, true);
    assert.equal(normalizeAccountConfig({ automation: { farm_auto_clean_interaction_items: false } }).automation.farm_auto_clean_interaction_items, false);
    const legacy = normalizeAccountConfig({ automation: { skip_auto_social_cleanup: true } }).automation;
    assert.equal(legacy.farm_auto_clean_interaction_items, false);
    assert.equal(legacy.skip_auto_social_cleanup, false);
    // 旧开关不再挡住用户重新打开新开关
    const reenabled = normalizeAccountConfig({ automation: { skip_auto_social_cleanup: true, farm_auto_clean_interaction_items: true } }).automation;
    assert.equal(reenabled.farm_auto_clean_interaction_items, true);
});

test('自动清理互动道具：关闭开关、静默时段、无可清理项时不发 Farming', async () => {
    const off = buildScheduler({ enabled: false, socialItemIds: [6001] });
    assert.equal(off.isAutoCleanInteractionItemsEnabled(), false);
    assert.equal(await off.checkAutoCleanInteractionItemsOnce(), false);
    assert.deepEqual(off.calls, []);

    const quiet = buildScheduler({ quiet: true, socialItemIds: [6001] });
    assert.equal(await quiet.checkAutoCleanInteractionItemsOnce(), false);
    assert.deepEqual(quiet.calls, []);

    const empty = buildScheduler({ socialItemIds: [] });
    assert.equal(await empty.checkAutoCleanInteractionItemsOnce(), false);
    assert.deepEqual(empty.calls.map(call => Object.keys(call)[0]), ['read']);

    const legacyOff = buildScheduler({ enabled: true, automation: { skip_auto_social_cleanup: true }, socialItemIds: [6001] });
    assert.equal(legacyOff.isAutoCleanInteractionItemsEnabled(), false);
    assert.equal(await legacyOff.checkAutoCleanInteractionItemsOnce(), false);
    assert.deepEqual(legacyOff.calls, []);
});

test('自动清理互动道具：清理农场级社交事件并携带一块有效作物地', async () => {
    const { calls, checkAutoCleanInteractionItemsOnce } = buildScheduler({
        socialItemIds: [6001, 6011],
        landsReply: {
            lands: [
                { id: 1, unlocked: true, plant: { phases: [{ phase: 1 }] } },
                { id: 2, unlocked: true, plant: { phases: [] } },
            ],
            social_events: [{ item_id: 6001 }, { item_id: 6011 }],
        },
    });
    assert.equal(await checkAutoCleanInteractionItemsOnce(), true);
    assert.deepEqual(calls.map(call => Object.keys(call)[0]), ['read', 'farming', 'log']);
    assert.deepEqual(calls[1].farming, { landIds: [1], socialEventItemIds: [6001, 6011] });
    assert.equal(calls[2].log[1], '自动清理互动道具：地块 0 处，农场级 2 种');
});

test('自动清理互动道具：清理地块级互动效果，读取或写入失败不中断', async () => {
    const lands = [
        { id: 3, unlocked: true, plant: { phases: [{ phase: 1 }] } },
        { id: 4, unlocked: true, plant: { phases: [{ phase: 1 }] } },
    ];
    const { calls, checkAutoCleanInteractionItemsOnce } = buildScheduler({
        lands,
        socialItemIds: [],
        status: {
            harvestable: [], needWeed: [], needBug: [], needWater: [],
            needInteractionCleanup: [3, 4], dead: [], empty: [], unlockable: [], upgradable: [], growing: [3, 4],
        },
    });
    assert.equal(await checkAutoCleanInteractionItemsOnce(), true);
    assert.deepEqual(calls[1].farming, { landIds: [3, 4], socialEventItemIds: [] });

    const readFail = buildScheduler({ readError: 'read failed' });
    assert.equal(await readFail.checkAutoCleanInteractionItemsOnce(), false);
    assert.equal(readFail.calls[1].warn[1], '自动清理互动道具读取土地失败: read failed');

    const writeFail = buildScheduler({ socialItemIds: [6001], farmingError: 'farming failed' });
    assert.equal(await writeFail.checkAutoCleanInteractionItemsOnce(), false);
    assert.equal(writeFail.calls[2].warn[1], '自动清理互动道具失败: farming failed');
});
