const assert = require('node:assert/strict');
const test = require('node:test');
const EventEmitter = require('node:events');

const { createWorkerManager } = require('../dist/runtime/worker-manager');
const runtimeState = require('../dist/services/account-runtime-state');

/**
 * 微信扫码账号掉线后要能免扫码自动重登。链路是：
 *   worker 发 account_kicked / account_disconnected
 *   → worker-manager 调 onAccountOffline
 *   → runtime-engine 转给 wx-keepalive.notifyAccountOffline（换 Code + 重启）。
 *
 * 历史回归：本地同步时把 worker-manager 的 notifyOffline 通知整段删掉了，
 * 只剩 runtime-engine 里注册回调，但没人调用 —— 账号被踢 / 断线后永远停在
 * 「已掉线」，面板上只能手动重新扫码。本测试锁住这两个调用点。
 */
function setup() {
    const workers = {};
    const children = [];
    const offlineCalls = [];
    const manager = createWorkerManager({
        fork: () => {
            const child = new EventEmitter();
            child.sent = [];
            child.exitCode = null;
            child.signalCode = null;
            child.send = (msg) => child.sent.push(msg);
            child.kill = () => { child.exitCode = 0; child.emit('exit', 0, null); return true; };
            children.push(child);
            return child;
        },
        WorkerThread: function FakeThread() {},
        runtimeMode: 'fork',
        processRef: { env: {}, execPath: process.execPath },
        mainEntryPath: 'main.js',
        workerScriptPath: 'dist/core/worker.js',
        workers,
        globalLogs: [],
        log: () => {},
        addAccountLog: () => {},
        normalizeStatusForPanel: (data) => data || {},
        buildConfigSnapshotForAccount: () => ({}),
        getOfflineAutoDeleteMs: () => 3600000,
        triggerOfflineReminder: () => {},
        addOrUpdateAccount: () => ({}),
        deleteAccount: () => {},
        onAccountOffline: (accountId, accountName, reason) => {
            offlineCalls.push([String(accountId), accountName, reason]);
        },
    });
    return { manager, workers, children, offlineCalls };
}

function online(ctx, id) {
    ctx.manager.startWorker({ id, name: `账号${id}`, code: 'C', platform: 'wx' });
    ctx.children[0].emit('message', { type: 'status_sync', data: { connection: { connected: true } } });
}

test('账号被踢下线会通知在线保障安排自动重登', () => {
    runtimeState.resetAccountRuntimeStates();
    const ctx = setup();
    online(ctx, 'K');
    ctx.children[0].emit('message', { type: 'account_kicked', reason: 'other_login' });
    assert.equal(ctx.offlineCalls.length, 1, '被踢必须触发 onAccountOffline');
    assert.equal(ctx.offlineCalls[0][0], 'K');
    assert.match(ctx.offlineCalls[0][2], /^kickout:/);
});

test('账号连接断开会通知在线保障安排自动重登', () => {
    runtimeState.resetAccountRuntimeStates();
    const ctx = setup();
    online(ctx, 'D');
    ctx.children[0].emit('message', {
        type: 'account_disconnected',
        source: 'ws_close',
        code: 1006,
        phase: 'online',
        reason: '连接已断开',
    });
    assert.equal(ctx.offlineCalls.length, 1, '断线必须触发 onAccountOffline');
    assert.equal(ctx.offlineCalls[0][0], 'D');
    assert.equal(ctx.offlineCalls[0][2], 'disconnect:ws_close:online:1006');
});

test('重复掉线只通知一次，不重复排队重登', () => {
    runtimeState.resetAccountRuntimeStates();
    const ctx = setup();
    online(ctx, 'X');
    ctx.children[0].emit('message', { type: 'account_disconnected', source: 'ws_close', code: 1006, phase: 'online' });
    ctx.children[0].emit('message', { type: 'account_disconnected', source: 'ws_close', code: 1006, phase: 'online' });
    assert.equal(ctx.offlineCalls.length, 1, 'terminalHandled 应挡住第二次通知');
});

test('未配置 onAccountOffline 时掉线不抛异常（测试/轻量场景兼容）', () => {
    runtimeState.resetAccountRuntimeStates();
    const workers = {};
    const children = [];
    const manager = createWorkerManager({
        fork: () => {
            const child = new EventEmitter();
            child.sent = [];
            child.send = (msg) => child.sent.push(msg);
            child.kill = () => { child.emit('exit', 0, null); return true; };
            children.push(child);
            return child;
        },
        WorkerThread: function FakeThread() {},
        runtimeMode: 'fork',
        processRef: { env: {}, execPath: process.execPath },
        mainEntryPath: 'main.js',
        workerScriptPath: 'dist/core/worker.js',
        workers,
        globalLogs: [],
        log: () => {},
        addAccountLog: () => {},
        normalizeStatusForPanel: (data) => data || {},
        buildConfigSnapshotForAccount: () => ({}),
        getOfflineAutoDeleteMs: () => 3600000,
        triggerOfflineReminder: () => {},
        addOrUpdateAccount: () => ({}),
        deleteAccount: () => {},
    });
    manager.startWorker({ id: 'N', name: '无回调', code: 'C', platform: 'wx' });
    children[0].emit('message', { type: 'status_sync', data: { connection: { connected: true } } });
    assert.doesNotThrow(() => {
        children[0].emit('message', { type: 'account_kicked', reason: 'x' });
    });
});
