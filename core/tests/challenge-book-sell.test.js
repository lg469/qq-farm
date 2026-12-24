const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const protobuf = require('protobufjs');

const root = new protobuf.Root().loadSync([
    path.join(__dirname, '../src/proto/corepb.proto'),
    path.join(__dirname, '../src/proto/itempb.proto'),
], { keepCase: true });
const types = Object.fromEntries(
    ['BagRequest', 'BagReply', 'SellRequest', 'SellReply']
        .map(name => [name, root.lookupType(`gamepb.itempb.${name}`)])
);

const { getEffectiveSellInfo, getItemById } = require('../dist/config/gameConfig');

function mockModule(relPath, exports) {
    const id = require.resolve(`../dist/${relPath}`);
    require.cache[id] = { id, filename: id, loaded: true, exports };
}

function createWarehouseHarness(bagItems) {
    // 让每个用例重新加载 warehouse，绑定本次 mock 的 sendMsgAsync
    delete require.cache[require.resolve('../dist/services/warehouse')];
    const calls = [];
    const encodedBag = types.BagReply.encode(types.BagReply.create({
        item_bag: { items: bagItems },
    })).finish();

    mockModule('utils/proto', { types });
    mockModule('utils/utils', {
        toNum: value => {
            const n = Number(value && typeof value === 'object' && typeof value.toString === 'function' ? value.toString() : value);
            return Number.isFinite(n) ? n : 0;
        },
        toLong: value => String(value),
        toTimeSec: value => {
            const n = Number(value && typeof value === 'object' && typeof value.toString === 'function' ? value.toString() : value);
            return Number.isFinite(n) ? n : 0;
        },
        getServerTimeSec: () => 1798000000,
        log: () => {},
        logWarn: () => {},
        sleep: async () => {},
        getSystemDateKey: () => '2026-12-24',
    });
    mockModule('models/store', { isAutomationOn: () => false });
    mockModule('utils/network', {
        sendMsgAsync: async (service, method, body) => {
            calls.push({ service, method, body });
            if (method === 'Bag') return { body: encodedBag };
            if (method === 'Sell') {
                return { body: types.SellReply.encode(types.SellReply.create({
                    get_items: [{ id: '1001', count: '80000' }],
                })).finish() };
            }
            throw new Error(`unexpected rpc ${method}`);
        },
        networkEvents: { on: () => {}, off: () => {} },
        getUserState: () => ({}),
    });
    mockModule('services/activity-windows', { getSellConditionContext: async () => ({ nowSec: 1798000000, activityWindowsLoaded: false }) });
    mockModule('services/status', { updateStatusGold: () => {} });

    return { calls, sellItems: require('../dist/services/warehouse').sellItems };
}

test('初/中/高级挑战书在游戏内已开放出售，背包出售信息可用且定价正确', () => {
    const basic = getEffectiveSellInfo(80101);
    assert.equal(basic.sellable, true);
    assert.equal(basic.status, 'available');
    assert.deepEqual(basic.sells, [{ currencyId: 1001, price: 20000 }]);
    assert.equal(getItemById(80101).name, '初级挑战书');

    const intermediate = getEffectiveSellInfo(80102);
    assert.equal(intermediate.sellable, true);
    assert.equal(intermediate.status, 'available');
    assert.deepEqual(intermediate.sells, [{ currencyId: 1001, price: 60000 }]);
    assert.equal(getItemById(80102).name, '中级挑战书');

    const advanced = getEffectiveSellInfo(80103);
    assert.equal(advanced.sellable, true);
    assert.equal(advanced.status, 'available');
    assert.deepEqual(advanced.sells, [{ currencyId: 1002, price: 6 }]);
    assert.equal(getItemById(80103).name, '高级挑战书');
});

test('其它「拥有物品:」条件道具（头像框、铭牌）仍保持不可出售', () => {
    for (const id of [2140, 2166, 401009, 401012]) {
        const info = getEffectiveSellInfo(id);
        assert.equal(info.sellable, false, `${id} 不应被误开放出售`);
        assert.equal(info.status, 'conditional');
        assert.deepEqual(info.sells, []);
    }
});

test('出售初/中/高级挑战书时发送 ItemService.Sell 请求并携带 id/count/uid', async () => {
    const { calls, sellItems } = createWarehouseHarness([
        { id: '80101', uid: '11', count: '2' },
        { id: '80102', uid: '22', count: '3' },
        { id: '80103', uid: '33', count: '1' },
    ]);
    const reply = await sellItems([
        { id: 80101, count: 2, uid: 11 },
        { id: 80102, count: 3, uid: 22 },
        { id: 80103, count: 1, uid: 33 },
    ]);
    assert.equal(reply.get_items[0].count.toString(), '80000');
    const sellCall = calls.find(c => c.method === 'Sell');
    assert.ok(sellCall, '应当发出 Sell 请求');
    assert.equal(sellCall.service, 'gamepb.itempb.ItemService');
    const sent = types.SellRequest.decode(sellCall.body);
    assert.deepEqual(sent.items.map(it => [it.id.toString(), it.count.toString(), it.uid.toString()]), [
        ['80101', '2', '11'],
        ['80102', '3', '22'],
        ['80103', '1', '33'],
    ]);
});

test('出售头像框等其它条件道具仍被拒绝，不向服务端发 Sell 请求', async () => {
    const { calls, sellItems } = createWarehouseHarness([{ id: '2140', uid: '44', count: '1' }]);
    await assert.rejects(
        () => sellItems([{ id: 2140, count: 1, uid: 44 }]),
        /当前不可出售/
    );
    assert.equal(calls.some(c => c.method === 'Sell'), false);
});
