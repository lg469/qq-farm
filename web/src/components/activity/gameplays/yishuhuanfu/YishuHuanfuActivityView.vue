<script setup lang="ts">
import type {
  YshfActivity,
  YshfBlockedShop,
  YshfCatalogEntry,
  YshfFriendShop,
  YshfRecord,
} from '@/stores/yishuhuanfu'
import { computed, ref } from 'vue'
import ConfirmModal from '@/components/ConfirmModal.vue'

const props = withDefaults(defineProps<{
  activity: YshfActivity | null
  catalog: YshfCatalogEntry[]
  records: YshfRecord[]
  shops: YshfFriendShop[]
  blockedShops?: YshfBlockedShop[]
  notes: { catalog: string, records: string, friends: string }
  pending?: string
  loadingCatalog?: boolean
  loadingRecords?: boolean
  loadingFriends?: boolean
}>(), {
  blockedShops: () => [],
  pending: '',
  loadingCatalog: false,
  loadingRecords: false,
  loadingFriends: false,
})

const emit = defineEmits<{
  'claim-seed': []
  share: []
  'refresh-quote': []
  'claim-commission': []
  scan: [force: boolean]
  'query-shop': [gid: string]
  sell: [payload: { gid: string, count: string }]
  exchange: [payload: { index: number, count: number }]
  'refresh-records': []
  'import-key': [payload: { gid: string, text: string }]
  'remove-key': [gid: string]
}>()

const selectedGid = ref('')
const manualGid = ref('')
const sellCount = ref('')
const exchangeCounts = ref<Record<number, string>>({})
const showRules = ref(false)

/** 正在补分享标识的铺子 GID；空串表示没打开输入框。 */
const shareKeyGid = ref('')
const shareKeyText = ref('')
/** 待移出比价的铺子（走二次确认）。 */
const removeTarget = ref<YshfFriendShop | null>(null)

const shop = computed(() => props.activity?.shop || null)
const actions = computed(() => props.activity?.actions || null)
const canScan = computed(() => !!props.activity?.active && !props.loadingFriends)
const selectedShop = computed(() => props.shops.find(entry => entry.gid === selectedGid.value) || null)

function amount(value: unknown): string {
  const raw = String(value ?? '').trim()
  if (!raw || !/^-?\d+$/.test(raw))
    return raw || '--'
  try {
    return BigInt(raw).toLocaleString('zh-CN')
  }
  catch {
    return raw
  }
}

function percent(used: string | null, cap: string | null): number {
  const max = Number(cap || '0')
  const current = Number(used || '0')
  if (!Number.isFinite(max) || max <= 0 || !Number.isFinite(current) || current < 0)
    return 0
  return Math.min(100, Math.max(0, Math.round((current / max) * 100)))
}

function shopLabel(entry: YshfFriendShop): string {
  if (entry.own)
    return '我的铺子'
  if (entry.name)
    return entry.name
  return `铺子 ${entry.gid}`
}

function sourceLabel(entry: YshfFriendShop): string {
  if (entry.own)
    return '本人'
  if (entry.via === 'friend')
    return '好友'
  if (entry.via === 'manual' || entry.shareKeySource === 'manual')
    return '手填标识'
  if (entry.via === 'panel')
    return '面板账号'
  return '知道 GID'
}

function recordTime(timestamp: string): string {
  const seconds = Number(timestamp)
  if (!Number.isFinite(seconds) || seconds <= 0)
    return '--'
  const date = new Date(seconds * 1000)
  if (Number.isNaN(date.getTime()))
    return '--'
  return new Intl.DateTimeFormat('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date)
}

function submitQueryShop() {
  const gid = manualGid.value.trim()
  if (/^\d+$/.test(gid)) {
    selectedGid.value = gid
    emit('query-shop', gid)
  }
}

function submitSell() {
  const gid = selectedGid.value.trim()
  if (!gid)
    return
  emit('sell', { gid, count: sellCount.value.trim() })
}

function submitExchange(index: number) {
  const count = Number.parseInt(exchangeCounts.value[index] || '1', 10)
  if (!Number.isFinite(count) || count < 1)
    return
  emit('exchange', { index, count })
}

/** 今天分享过、但标识没落盘：还能再分享一次「补标识」（当天不再有暴击和种子奖励）。 */
const shareKeyPending = computed(() => !!props.activity?.daily.shared && props.activity?.daily.shareKeySaved === false)
const shareButtonLabel = computed(() => {
  if (shareKeyPending.value)
    return '补分享标识'
  return props.activity?.daily.sharedToday ? '今日已分享' : '分享铺子'
})
const selectedShopKeyKnown = computed(() => selectedShop.value?.shareKeyKnown !== false)
const removing = computed(() => props.pending === 'share-key/remove')
const importing = computed(() => props.pending === 'share-key')

function shortKey(key: string): string {
  if (!key)
    return ''
  return key.length > 18 ? `${key.slice(0, 8)}…${key.slice(-4)}` : key
}

function startImportKey(entry: YshfFriendShop) {
  shareKeyGid.value = entry.gid
  shareKeyText.value = ''
}

function cancelImportKey() {
  shareKeyGid.value = ''
  shareKeyText.value = ''
}

function submitImportKey() {
  const gid = shareKeyGid.value.trim()
  const value = shareKeyText.value.trim()
  if (!gid || !value)
    return
  emit('import-key', { gid, text: value })
  cancelImportKey()
}

function askRemove(entry: YshfFriendShop) {
  if (entry.own)
    return
  removeTarget.value = entry
}

function confirmRemove() {
  const target = removeTarget.value
  removeTarget.value = null
  if (target)
    emit('remove-key', target.gid)
}
</script>

<template>
  <div class="yishu-view">
    <section class="yishu-hero farm-card">
      <div class="yishu-hero__head">
        <div>
          <span class="yishu-kicker">今日小铺</span>
          <h2>{{ activity?.name || '以薯换福' }}</h2>
        </div>
        <span class="yishu-status" :class="{ 'yishu-status--off': !activity?.active }">
          {{ activity?.active ? '活动进行中' : '暂未开放' }}
        </span>
      </div>

      <div class="yishu-wallet">
        <div class="yishu-stat">
          <span>红薯种子</span>
          <strong>{{ activity?.seed.balanceKnown ? amount(activity.seed.balance) : '--' }}</strong>
          <small>每日领取 · 种出蜜薯</small>
        </div>
        <div class="yishu-stat">
          <span>蜜薯</span>
          <strong>{{ activity?.sweetPotato.balanceKnown ? amount(activity.sweetPotato.balance) : '--' }}</strong>
          <small>{{ activity?.balanceStale ? '余额为最近缓存值' : '可卖出换福气币' }}</small>
        </div>
        <div class="yishu-stat yishu-stat--coin">
          <span>福气币</span>
          <strong>{{ activity?.luckCoin.balanceKnown ? amount(activity.luckCoin.balance) : '--' }}</strong>
          <small>用于兑换奖励</small>
        </div>
      </div>

      <div class="yishu-price">
        <div>
          <span>今日收购价</span>
          <strong>{{ shop?.priceKnown ? amount(shop.estimatedPrice || shop.price) : '--' }}</strong>
          <em v-if="shop?.priceKnown">基础 {{ amount(shop.price) }} + 暴击 {{ amount(shop.bonus) }}</em>
        </div>
        <div class="yishu-price__quota">
          <span>我的铺子接收额度</span>
          <b>{{ shop?.quota !== null && shop?.quota !== undefined ? amount(shop.quota) : '--' }}</b>
          <div class="yishu-progress">
            <i :style="{ width: `${percent(shop?.quotaUsed ?? null, shop?.quotaCap ?? null)}%` }" />
          </div>
          <small>上限 {{ amount(shop?.quotaCap) }}</small>
        </div>
      </div>

      <div class="yishu-actions">
        <button type="button" :disabled="!actions?.claimSeed.enabled || !!pending" @click="emit('claim-seed')">
          <span class="i-carbon-gift" />{{ activity?.daily.seedClaimed ? '今日已领取' : '领取红薯种子' }}
        </button>
        <button type="button" :disabled="!actions?.share.enabled || !!pending" @click="emit('share')">
          <span class="i-carbon-share" />{{ shareButtonLabel }}
        </button>
        <button type="button" :disabled="!!pending" @click="emit('refresh-quote')">
          <span class="i-carbon-renew" />刷新行情
        </button>
        <button
          type="button"
          class="yishu-action--highlight"
          :disabled="!activity?.commission.claimable || !!pending"
          @click="emit('claim-commission')"
        >
          <span class="i-carbon-coin" />领收购提成 {{ activity?.commission.claimable ? amount(activity.commission.pending) : '' }}
        </button>
      </div>
      <p v-if="activity?.balanceError" class="yishu-hint yishu-hint--warn">{{ activity.balanceError }}</p>
      <p v-if="shareKeyPending" class="yishu-hint">
        今天已经分享过，但服务端没下发分享标识。再点一次「补分享标识」即可：当天标识固定不变，
        只是不会再有暴击加成和种子奖励，补一次就够。
      </p>
    </section>

    <section class="yishu-block farm-card">
      <div class="yishu-block__head">
        <div>
          <h3>好友铺子比价</h3>
          <p>成交价 = 基础价 + 分享暴击，卖给报价最高的铺子最划算</p>
        </div>
        <div class="yishu-block__tools">
          <button type="button" :disabled="!canScan" @click="emit('scan', false)">
            <span class="i-carbon-search" />{{ loadingFriends ? '扫描中…' : '扫描好友铺子' }}
          </button>
          <button type="button" :disabled="!canScan" @click="emit('scan', true)">强制刷新</button>
        </div>
      </div>
      <p v-if="notes.friends" class="yishu-hint">{{ notes.friends }}</p>
      <!-- 1034184 不是对方链接坏了：当天标识一整天有效，是本账号查价被限，换账号即可。 -->
      <p v-if="blockedShops.length" class="yishu-hint yishu-hint--warn">
        本账号查价被服务端限了（回「分享链接已失效」≠ 对方链接坏了，当天链接不会失效），
        以下 {{ blockedShops.length }} 家没查到：{{ blockedShops.map(entry => entry.name || entry.gid).join('、') }}。
        换面板里别的账号再扫一次，标识都还在。
      </p>

      <div v-if="shops.length" class="yishu-shops">
        <div v-for="shopEntry in shops" :key="shopEntry.gid" class="yishu-shop-wrap">
          <button
            type="button"
            class="yishu-shop"
            :class="{ 'yishu-shop--active': selectedGid === shopEntry.gid, 'yishu-shop--closed': shopEntry.canSell === false }"
            @click="selectedGid = shopEntry.gid"
          >
            <span class="yishu-shop__avatar">
              <img v-if="shopEntry.avatar" :src="shopEntry.avatar" alt="">
              <span v-else>{{ shopEntry.own ? '我' : '铺' }}</span>
            </span>
            <span class="yishu-shop__name">
              <b>{{ shopLabel(shopEntry) }}</b>
              <small>{{ sourceLabel(shopEntry) }}</small>
              <small v-if="shopEntry.shareKey" class="yishu-shop__key" :title="shopEntry.shareKey">
                标识 {{ shortKey(shopEntry.shareKey) }}<template v-if="shopEntry.shareKeySource === 'manual'"> · 手填</template>
              </small>
              <small v-else-if="shopEntry.own" class="yishu-shop__key">今日还没分享铺子</small>
              <small v-else-if="!shopEntry.shareKeyKnown" class="yishu-shop__key yishu-shop__key--warn">
                未分享 · 只能看价
              </small>
            </span>
            <span class="yishu-shop__price">
              <b>{{ amount(shopEntry.totalPrice) }}</b>
              <small>基础 {{ amount(shopEntry.price) }} + {{ amount(shopEntry.bonus) }}</small>
            </span>
            <span class="yishu-shop__quota">
              <b>{{ shopEntry.unlimited ? '不限' : amount(shopEntry.quota) }}</b>
              <small>{{ shopEntry.canSell === false ? '暂不收薯' : '剩余额度' }}</small>
            </span>
          </button>
          <span v-if="!shopEntry.own" class="yishu-shop-actions">
            <button
              v-if="!shopEntry.shareKeyKnown"
              type="button"
              title="粘贴对方分享的链接或 share_key，补上今天标识后才能卖"
              @click="startImportKey(shopEntry)"
            >
              补标识
            </button>
            <button type="button" class="yishu-shop__remove" :disabled="removing" title="把这家的分享标识删掉，移出比价池" @click="askRemove(shopEntry)">
              移出
            </button>
          </span>
        </div>
      </div>

      <div v-if="shareKeyGid" class="yishu-sharekey">
        <div class="yishu-sharekey__head">
          <b>给铺子 {{ shareKeyGid }} 补分享标识</b>
          <button type="button" class="yishu-sharekey__close" @click="cancelImportKey">取消</button>
        </div>
        <p>粘贴对方分享的链接 / 卡片文本，或直接填 UUID。标识只在当天有效，对方重新分享后要重贴。</p>
        <div class="yishu-sharekey__row">
          <input v-model="shareKeyText" placeholder="粘贴分享链接或 share_key" @keyup.enter="submitImportKey">
          <button type="button" :disabled="importing || !shareKeyText.trim()" @click="submitImportKey">
            {{ importing ? '保存中…' : '保存' }}
          </button>
        </div>
      </div>
      <div v-else class="yishu-empty">
        <span class="i-carbon-store" />
        <p>还没有铺子行情，点「扫描好友铺子」开始比价</p>
      </div>

      <div class="yishu-trade">
        <div class="yishu-trade__field">
          <label for="yishu-gid">指定铺子 GID</label>
          <input id="yishu-gid" v-model="manualGid" inputmode="numeric" placeholder="知道对方 GID 也能查价" @keyup.enter="submitQueryShop">
          <button type="button" :disabled="!!pending" @click="submitQueryShop">查询</button>
        </div>
        <div class="yishu-trade__field">
          <label for="yishu-count">卖出数量（留空 = 全部）</label>
          <input id="yishu-count" v-model="sellCount" inputmode="numeric" placeholder="全部蜜薯">
          <button
            type="button"
            class="yishu-action--primary"
            :disabled="!selectedShop || selectedShop.canSell === false || !selectedShopKeyKnown || !!pending"
            @click="submitSell"
          >
            卖给{{ selectedShop ? shopLabel(selectedShop) : '选中铺子' }}
          </button>
          <small v-if="selectedShop && !selectedShopKeyKnown" class="yishu-trade__warn">
            这家今天还没分享，没有标识就卖不进去；先点「补标识」或等它分享一次。
          </small>
        </div>
      </div>
    </section>

    <section class="yishu-block farm-card">
      <div class="yishu-block__head">
        <div>
          <h3>福气兑换</h3>
          <p>{{ notes.catalog || '用卖薯得到的福气币兑换奖励' }}</p>
        </div>
        <span class="yishu-tip">目录加载{{ loadingCatalog ? '中…' : '完成' }}</span>
      </div>
      <div v-if="catalog.length" class="yishu-catalog">
        <div v-for="entry in catalog" :key="entry.index" class="yishu-goods">
          <div class="yishu-goods__icon">
            <img v-if="entry.image" :src="entry.image" alt="">
            <span v-else class="i-carbon-gift" />
          </div>
          <div class="yishu-goods__body">
            <b>{{ entry.name || `第 ${entry.index} 档` }}</b>
            <span class="yishu-goods__price">{{ amount(entry.price) }} 福气币</span>
            <small v-if="entry.limit !== '0'">限兑 {{ amount(entry.remaining || entry.limit) }}/{{ amount(entry.limit) }} 次</small>
          </div>
          <div class="yishu-goods__buy">
            <input v-model="exchangeCounts[entry.index]" inputmode="numeric" placeholder="1" aria-label="兑换数量">
            <button type="button" :disabled="!!pending || !entry.exchangeable" @click="submitExchange(entry.index)">兑换</button>
          </div>
        </div>
      </div>
      <div v-else class="yishu-empty">
        <span class="i-carbon-catalog" />
        <p>暂无兑换档位</p>
      </div>
    </section>

    <section class="yishu-block farm-card">
      <div class="yishu-block__head">
        <div>
          <h3>收购记录</h3>
          <p>{{ notes.records || '好友卖薯到你铺子时产生的提成记录' }}</p>
        </div>
        <button type="button" :disabled="loadingRecords" @click="emit('refresh-records')">
          <span class="i-carbon-renew" />刷新记录
        </button>
      </div>
      <div v-if="records.length" class="yishu-records">
        <div v-for="(entry, index) in records" :key="`${entry.gid}-${entry.timestamp}-${index}`" class="yishu-record">
          <span class="i-carbon-user-avatar" />
          <div>
            <b>{{ entry.name || `GID ${entry.gid}` }}</b>
            <small>{{ recordTime(entry.timestamp) }} · 蜜薯 {{ amount(entry.count) }} · 总额 {{ amount(entry.total) }}</small>
          </div>
          <strong>+{{ amount(entry.commission) }}</strong>
        </div>
      </div>
      <div v-else class="yishu-empty">
        <span class="i-carbon-document" />
        <p>还没有收购记录</p>
      </div>
    </section>

    <section class="yishu-rules farm-card">
      <button type="button" class="yishu-rules__toggle" @click="showRules = !showRules">
        <span class="i-carbon-information" />活动规则
        <span class="i-carbon-chevron-down" :class="{ 'yishu-chevron--open': showRules }" />
      </button>
      <div v-if="showRules" class="yishu-rules__body">
        <p v-for="(line, index) in activity?.rules || []" :key="index">{{ line }}</p>
        <p v-if="!activity?.rules?.length">每天领红薯种子，种出蜜薯后分享铺子抬高收购价，再卖给报价高的铺子换福气币兑换奖励。</p>
      </div>
    </section>

    <ConfirmModal
      :show="!!removeTarget"
      title="移出比价列表"
      :message="removeTarget
        ? `确定把「${shopLabel(removeTarget)}」移出比价列表吗？删掉的是本地保存的分享标识；对方下次分享仍会重新出现。`
        : ''"
      confirm-text="移出"
      type="danger"
      :loading="removing"
      @confirm="confirmRemove"
      @cancel="removeTarget = null"
    />
  </div>
</template>

<style scoped>
.yishu-view {
  display: grid;
  gap: 14px;
  padding: 16px 20px 28px;
  color: var(--ui-ink);
}

.farm-card {
  border: 1px solid var(--ui-border);
  border-radius: var(--ui-radius-card);
  background: rgba(255, 255, 255, 0.76);
  box-shadow: var(--ui-shadow-sm);
}

.yishu-hero {
  padding: 18px;
}

.yishu-hero__head,
.yishu-block__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.yishu-kicker {
  color: var(--ui-primary);
  font-size: 11px;
  font-weight: var(--fw-700);
  letter-spacing: 0.08em;
}

.yishu-hero h2,
.yishu-block h3 {
  margin: 2px 0 0;
  color: var(--ui-ink);
  font-size: 17px;
  font-weight: var(--fw-700);
}

.yishu-block p {
  margin: 4px 0 0;
  color: var(--ui-muted);
  font-size: 11px;
}

.yishu-status {
  flex: none;
  padding: 4px 10px;
  border-radius: 999px;
  color: #2f7a52;
  background: #e4f1e7;
  font-size: 11px;
  font-weight: var(--fw-700);
}

.yishu-status--off {
  color: var(--ui-muted);
  background: var(--ui-bg-soft);
}

.yishu-wallet {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
  margin-top: 16px;
}

.yishu-stat {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 12px 14px;
  border: 1px solid var(--ui-border);
  border-radius: 12px;
  background: var(--ui-primary-soft);
}

.yishu-stat--coin {
  background: var(--ui-warning-soft);
}

.yishu-stat span {
  color: var(--ui-muted);
  font-size: 11px;
}

.yishu-stat strong {
  color: var(--ui-ink);
  font-size: 22px;
  font-variant-numeric: tabular-nums;
  line-height: 1.3;
}

.yishu-stat--coin strong {
  color: var(--ui-warning);
}

.yishu-stat small {
  color: var(--ui-muted);
  font-size: 10px;
}

.yishu-price {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 14px;
  margin-top: 12px;
  padding: 14px 16px;
  border: 1px solid rgba(67, 141, 99, 0.14);
  border-radius: 12px;
  background: rgba(246, 251, 246, 0.9);
}

.yishu-price > div {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.yishu-price span {
  color: var(--ui-muted);
  font-size: 11px;
}

.yishu-price strong {
  color: #2f7a52;
  font-size: 26px;
  font-variant-numeric: tabular-nums;
}

.yishu-price em {
  color: var(--ui-muted);
  font-size: 10px;
  font-style: normal;
}

.yishu-price__quota b {
  color: var(--ui-ink);
  font-size: 16px;
  font-variant-numeric: tabular-nums;
}

.yishu-progress {
  height: 6px;
  overflow: hidden;
  border-radius: 999px;
  background: rgba(67, 141, 99, 0.12);
}

.yishu-progress i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--ui-primary);
}

.yishu-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 14px;
}

.yishu-actions button,
.yishu-block__tools button,
.yishu-block__head > button {
  min-height: 34px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  padding: 0 13px;
  border: 1px solid var(--ui-border);
  border-radius: 9px;
  color: var(--ui-primary);
  background: var(--ui-surface);
  font-size: 12px;
  font-weight: var(--fw-700);
  cursor: pointer;
  transition: box-shadow 0.2s ease, transform 0.2s ease;
}

.yishu-actions button:hover:not(:disabled),
.yishu-block__tools button:hover:not(:disabled),
.yishu-block__head > button:hover:not(:disabled) {
  box-shadow: var(--ui-shadow-md);
  transform: translateY(-1px);
}

.yishu-actions button:disabled,
.yishu-block__tools button:disabled,
.yishu-goods button:disabled,
.yishu-trade button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.yishu-action--primary,
.yishu-action--highlight {
  color: #fff !important;
  border-color: var(--ui-primary) !important;
  background: var(--ui-primary) !important;
}

.yishu-action--highlight {
  border-color: var(--ui-warning) !important;
  background: var(--ui-warning) !important;
}

.yishu-hint {
  margin: 10px 0 0;
  color: var(--ui-muted);
  font-size: 11px;
}

.yishu-hint--warn {
  color: #a35b28;
}

.yishu-block {
  padding: 16px 18px 18px;
}

.yishu-block__tools {
  display: flex;
  flex: none;
  gap: 6px;
}

.yishu-shops {
  display: grid;
  gap: 8px;
  margin-top: 12px;
}

/* 行尾的「补标识 / 移出」按钮要跟行等高，所以用 wrap 包一层。 */
.yishu-shop-wrap {
  display: flex;
  align-items: stretch;
  gap: 6px;
}

.yishu-shop-wrap .yishu-shop {
  flex: 1;
  min-width: 0;
}

.yishu-shop-actions {
  display: flex;
  flex: none;
  flex-direction: column;
  justify-content: center;
  gap: 4px;
}

.yishu-shop-actions button,
.yishu-shop__remove {
  padding: 4px 10px;
  border: 1px solid var(--ui-border);
  border-radius: 8px;
  color: var(--ui-muted);
  background: rgba(255, 255, 255, 0.7);
  font-size: 11px;
  white-space: nowrap;
  cursor: pointer;
}

.yishu-shop-actions button:hover:not(:disabled),
.yishu-shop__remove:hover:not(:disabled) {
  border-color: var(--ui-primary);
  color: var(--ui-primary);
}

.yishu-shop__remove:hover:not(:disabled) {
  border-color: var(--ui-danger, #c45656);
  color: var(--ui-danger, #c45656);
}

.yishu-shop-actions button:disabled,
.yishu-shop__remove:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}

.yishu-shop__key {
  overflow: hidden;
  color: var(--ui-muted);
  font-size: 10px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.yishu-shop__key--warn {
  color: var(--ui-warning);
}

/* 手动补分享标识：和交易区同款浅色卡片，不额外占视觉层级。 */
.yishu-sharekey {
  margin-top: 10px;
  padding: 10px 12px;
  border: 1px dashed rgba(67, 141, 99, 0.35);
  border-radius: 11px;
  background: rgba(246, 251, 246, 0.85);
}

.yishu-sharekey__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.yishu-sharekey__head b {
  color: var(--ui-ink);
  font-size: 12px;
}

.yishu-sharekey__close {
  border: 0;
  color: var(--ui-muted);
  background: transparent;
  font-size: 11px;
  cursor: pointer;
}

.yishu-sharekey p {
  margin: 4px 0 8px;
  color: var(--ui-muted);
  font-size: 10px;
}

.yishu-sharekey__row {
  display: flex;
  gap: 8px;
}

.yishu-sharekey__row input {
  flex: 1;
  min-width: 0;
  padding: 7px 10px;
  border: 1px solid var(--ui-border);
  border-radius: 8px;
  color: var(--ui-ink);
  background: #fff;
  font-size: 12px;
}

.yishu-sharekey__row button {
  flex: none;
  padding: 7px 14px;
  border: 0;
  border-radius: 8px;
  color: #fff;
  background: var(--ui-primary);
  font-size: 12px;
  cursor: pointer;
}

.yishu-sharekey__row button:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}

.yishu-trade__warn {
  margin-top: 4px;
  color: var(--ui-warning);
  font-size: 10px;
}

.yishu-shop {
  display: grid;
  grid-template-columns: 36px minmax(0, 1.5fr) minmax(0, 1fr) minmax(0, 0.8fr);
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 10px 12px;
  border: 1px solid var(--ui-border);
  border-radius: 11px;
  background: rgba(255, 255, 255, 0.72);
  text-align: left;
  cursor: pointer;
}

.yishu-shop--active {
  border-color: var(--ui-primary);
  background: var(--ui-primary-soft);
  box-shadow: inset 0 0 0 1px rgba(67, 141, 99, 0.12);
}

.yishu-shop--closed {
  opacity: 0.62;
}

.yishu-shop__avatar {
  width: 34px;
  height: 34px;
  display: grid;
  overflow: hidden;
  place-items: center;
  border-radius: 50%;
  color: #fff;
  background: var(--ui-primary);
  font-size: 12px;
  font-weight: var(--fw-700);
}

.yishu-shop__avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.yishu-shop__name,
.yishu-shop__price,
.yishu-shop__quota {
  display: flex;
  min-width: 0;
  flex-direction: column;
}

.yishu-shop__name b,
.yishu-shop__price b,
.yishu-shop__quota b {
  overflow: hidden;
  color: var(--ui-ink);
  font-size: 13px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.yishu-shop__price b {
  color: #2f7a52;
  font-size: 15px;
  font-variant-numeric: tabular-nums;
}

.yishu-shop small {
  color: var(--ui-muted);
  font-size: 10px;
}

.yishu-empty {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 78px;
  color: var(--ui-muted);
  font-size: 12px;
}

.yishu-empty p {
  margin: 0;
}

.yishu-trade {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px dashed var(--ui-border);
}

.yishu-trade__field {
  display: flex;
  align-items: center;
  gap: 6px;
}

.yishu-trade__field label {
  flex: none;
  color: var(--ui-muted);
  font-size: 11px;
}

.yishu-trade__field input,
.yishu-goods__buy input {
  min-width: 0;
  height: 32px;
  flex: 1;
  padding: 0 9px;
  border: 1px solid var(--ui-border);
  border-radius: 8px;
  color: var(--ui-ink);
  background: var(--ui-surface);
  font-size: 12px;
}

.yishu-trade__field button,
.yishu-goods__buy button {
  flex: none;
  min-height: 32px;
  padding: 0 11px;
  border: 1px solid var(--ui-border);
  border-radius: 8px;
  color: var(--ui-primary);
  background: var(--ui-surface);
  font-size: 12px;
  font-weight: var(--fw-700);
  cursor: pointer;
}

.yishu-tip {
  flex: none;
  color: var(--ui-muted);
  font-size: 11px;
}

.yishu-catalog {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 9px;
  margin-top: 12px;
}

.yishu-goods {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 10px;
  border: 1px solid var(--ui-border);
  border-radius: 11px;
  background: rgba(255, 255, 255, 0.72);
}

.yishu-goods__icon {
  width: 42px;
  height: 42px;
  display: grid;
  flex: none;
  overflow: hidden;
  place-items: center;
  border-radius: 9px;
  color: var(--ui-warning);
  background: var(--ui-warning-soft);
  font-size: 18px;
}

.yishu-goods__icon img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.yishu-goods__body {
  display: flex;
  min-width: 0;
  flex: 1;
  flex-direction: column;
}

.yishu-goods__body b {
  overflow: hidden;
  color: var(--ui-ink);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.yishu-goods__price {
  color: var(--ui-warning);
  font-size: 12px;
  font-weight: var(--fw-700);
}

.yishu-goods__body small {
  color: var(--ui-muted);
  font-size: 10px;
}

.yishu-goods__buy {
  display: flex;
  flex: none;
  align-items: center;
  gap: 5px;
}

.yishu-goods__buy input {
  width: 46px;
  flex: none;
  text-align: center;
}

.yishu-records {
  display: grid;
  gap: 6px;
  margin-top: 12px;
}

.yishu-record {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 9px 11px;
  border: 1px solid var(--ui-border);
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.7);
}

.yishu-record > span {
  color: var(--ui-primary);
  font-size: 16px;
}

.yishu-record > div {
  display: flex;
  min-width: 0;
  flex: 1;
  flex-direction: column;
}

.yishu-record b {
  color: var(--ui-ink);
  font-size: 12px;
}

.yishu-record small {
  color: var(--ui-muted);
  font-size: 10px;
}

.yishu-record strong {
  color: #2f7a52;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
}

.yishu-rules {
  padding: 4px 16px;
}

.yishu-rules__toggle {
  width: 100%;
  min-height: 42px;
  display: flex;
  align-items: center;
  gap: 8px;
  border: 0;
  color: var(--ui-primary);
  background: transparent;
  font-size: 12px;
  font-weight: var(--fw-700);
  cursor: pointer;
}

.yishu-rules__toggle .i-carbon-chevron-down {
  margin-left: auto;
  transition: transform 0.2s ease;
}

.yishu-chevron--open {
  transform: rotate(180deg);
}

.yishu-rules__body {
  padding: 0 6px 12px;
}

.yishu-rules__body p {
  margin: 5px 0;
  color: var(--ui-muted);
  font-size: 11px;
  line-height: 1.7;
}

@media (max-width: 900px) {
  .yishu-view {
    padding: 12px 12px 24px;
  }

  .yishu-wallet,
  .yishu-price,
  .yishu-catalog,
  .yishu-trade {
    grid-template-columns: 1fr;
  }

  .yishu-shop {
    grid-template-columns: 34px minmax(0, 1fr) auto;
  }

  .yishu-shop__quota {
    grid-column: 2 / -1;
  }
}
</style>
