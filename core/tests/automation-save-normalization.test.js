const assert = require('node:assert/strict');
const test = require('node:test');

const { applyConfigSnapshot, getAccountConfigSnapshot } = require('../dist/models/store/account-config');
const { normalizeAutomationValue } = require('../dist/models/store/shared-state');

/**
 * 设置页保存走的是 applyConfigSnapshot（内联写入路径），读回来走 normalizeAccountConfig。
 * 以前内联路径用 `!!v` 兜底，把多选 GID 数组、间隔数字、时段字符串折成 true，
 * 用户勾选好友点保存后再进来就空了（2026-12-08 用户反馈）。
 */
function savedAutomation(input, accountId) {
    applyConfigSnapshot({ automation: input }, { accountId, persist: false });
    return getAccountConfigSnapshot(accountId).automation;
}

test('设置页保存的多选好友 GID 能原样读回，不会被折成 true', () => {
    const accountId = 'save-normalization-gids';
    const gids = ['123456', '789012', '345678'];
    const automation = savedAutomation({ close_friend_auto_gids: gids }, accountId);
    assert.deepEqual(automation.close_friend_auto_gids, gids);
    assert.equal(typeof automation.close_friend_auto_gids[0], 'string');
});

test('好友 GID 保存时去重、过滤非法值，空数组也能清空', () => {
    const accountId = 'save-normalization-gids-filter';
    const automation = savedAutomation({
        close_friend_auto_gids: ['111', '222', '111', '', 'abc', 333],
    }, accountId);
    assert.deepEqual(automation.close_friend_auto_gids, ['111', '222', '333']);
    assert.deepEqual(savedAutomation({ close_friend_auto_gids: [] }, accountId).close_friend_auto_gids, []);
});

test('好友互动间隔与稀有商店错峰按数字保存，0 不折成 false', () => {
    const accountId = 'save-normalization-numbers';
    const automation = savedAutomation({
        close_friend_auto_interval_minutes: 45,
        rare_shop_stagger_minutes: 0,
    }, accountId);
    assert.equal(automation.close_friend_auto_interval_minutes, 45);
    assert.equal(automation.rare_shop_stagger_minutes, 0);
});

test('以薯换福的数值与时段项在保存路径保持类型', () => {
    const accountId = 'save-normalization-yishu';
    const automation = savedAutomation({
        yishu_scan_friend_limit: 80,
        yishu_scan_interval_minutes: 60,
        yishu_sell_min_count: 3,
        yishu_sell_after_time: '15:30',
    }, accountId);
    assert.equal(automation.yishu_scan_friend_limit, 80);
    assert.equal(automation.yishu_scan_interval_minutes, 60);
    assert.equal(automation.yishu_sell_min_count, 3);
    assert.equal(automation.yishu_sell_after_time, '15:30');
});

test('布尔开关仍按布尔保存，施肥/牧场等原有字段不受影响', () => {
    const accountId = 'save-normalization-plain';
    const automation = savedAutomation({
        close_friend_auto_enabled: true,
        farm: true,
        fertilizer: 'organic',
        ranch_activate_shed: true,
        fertilizer_smart_seconds: 600,
    }, accountId);
    assert.equal(automation.close_friend_auto_enabled, true);
    assert.equal(automation.farm, true);
    assert.equal(automation.fertilizer, 'organic');
    assert.equal(automation.ranch_activate_shed, true);
    assert.equal(automation.fertilizer_smart_seconds, 600);
});

test('normalizeAutomationValue 两条路径共用同一份归一规则', () => {
    assert.deepEqual(normalizeAutomationValue('close_friend_auto_gids', ['42', 'bad'], []), ['42']);
    assert.equal(normalizeAutomationValue('close_friend_auto_interval_minutes', 9999, 30), 1440);
    assert.equal(normalizeAutomationValue('yishu_sell_after_time', 'bad-time', '14:00'), '');
});
