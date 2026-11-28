const assert = require('node:assert/strict');
const test = require('node:test');

const { DEFAULT_ACCOUNT_CONFIG, normalizeAccountConfig } = require('../dist/models/store/shared-state');

// 「只让好友铺子参与比价与卖薯」是唯一一个默认打开、需要能被显式关掉的以薯开关：
// 一旦解析出错（比如把字符串 "false" 折成 true），用户在设置页怎么点都关不掉。
test('yishuhuanfu friends-only switch defaults to on', () => {
    assert.equal(DEFAULT_ACCOUNT_CONFIG.automation.yishu_friends_only, true);
});

test('yishuhuanfu friends-only switch accepts boolean and string forms', () => {
    const normalize = value => normalizeAccountConfig({
        automation: { yishu_friends_only: value },
    }).automation.yishu_friends_only;

    assert.equal(normalize(true), true);
    assert.equal(normalize(false), false);
    // 手写/迁移来的存档可能是字符串，不能被 !!value 折成 true。
    assert.equal(normalize('false'), false);
    assert.equal(normalize('0'), false);
    assert.equal(normalize('off'), false);
    assert.equal(normalize('  False '), false);
    assert.equal(normalize('true'), true);
    assert.equal(normalize(0), false);
    assert.equal(normalize(1), true);
});

test('yishuhuanfu friends-only switch falls back to on when the value is unusable', () => {
    const normalize = value => normalizeAccountConfig({
        automation: { yishu_friends_only: value },
    }).automation.yishu_friends_only;

    // 缺省/空串/看不懂的值都按默认（开）处理：宁可少扫几家，也不要把陌生账号混进好友列表。
    assert.equal(normalize(undefined), true);
    assert.equal(normalize(''), true);
    assert.equal(normalize('maybe'), true);
    assert.equal(normalize(null), true);
});
