"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const gameResourceSync = require('../../services/game-resource-sync');
const { loadConfigs } = require('../../config/gameConfig');
const { createAuthRequired, handleApiError } = require('./middleware');
function sendSyncError(res, err) {
    if (Number.isInteger(err?.statusCode)) {
        res.status(err.statusCode).json({
            ok: false,
            error: err?.message || '操作失败',
            code: err?.code,
        });
        return;
    }
    handleApiError(res, err);
}
async function reloadAll(ctx) {
    if (typeof ctx.provider?.reloadAllGameConfigs === 'function') {
        return await ctx.provider.reloadAllGameConfigs();
    }
    loadConfigs();
    return { reloadedWorkers: 0, totalWorkers: 0 };
}
function mountGameResourceSyncRoutes(app, ctx) {
    const authRequired = createAuthRequired(ctx);
    app.get('/api/system/game-resources/status', authRequired, async (_req, res) => {
        try {
            res.json({ ok: true, data: gameResourceSync.getGameResourceSyncStatus() });
        }
        catch (err) {
            sendSyncError(res, err);
        }
    });
    app.post('/api/system/game-resources/scan', authRequired, async (_req, res) => {
        try {
            res.json({ ok: true, data: gameResourceSync.scanLocalGameResourceSources() });
        }
        catch (err) {
            sendSyncError(res, err);
        }
    });
    app.post('/api/system/game-resources/sync', authRequired, async (req, res) => {
        try {
            const { status, done } = gameResourceSync.startGameResourceSync({
                sourceMode: req.body?.sourceMode,
                settingsJson: req.body?.settingsJson,
                forceAllImages: req.body?.forceAllImages === true,
            }, {
                reloadAllGameConfigs: () => reloadAll(ctx),
            });
            done?.catch?.(() => { });
            res.json({ ok: true, data: status });
        }
        catch (err) {
            sendSyncError(res, err);
        }
    });
    app.post('/api/system/game-resources/reset', authRequired, async (_req, res) => {
        try {
            const data = await gameResourceSync.resetGameResourceOverlay({
                reloadAllGameConfigs: () => reloadAll(ctx),
            });
            res.json({ ok: true, data });
        }
        catch (err) {
            sendSyncError(res, err);
        }
    });
}
module.exports = { mountGameResourceSyncRoutes };
//# sourceMappingURL=game-resource-sync-routes.js.map