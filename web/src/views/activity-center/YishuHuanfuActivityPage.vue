<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { computed, onMounted, watch } from 'vue'
import ActivityHeader from '@/components/activity/ActivityHeader.vue'
import ActivityShell from '@/components/activity/ActivityShell.vue'
import YishuHuanfuActivityView from '@/components/activity/gameplays/yishuhuanfu/YishuHuanfuActivityView.vue'
import { useAccountStore } from '@/stores/account'
import { useYishuHuanfuStore } from '@/stores/yishuhuanfu'
import { useActivityClock } from './useActivityClock'

const emit = defineEmits<{ back: [] }>()
const accountStore = useAccountStore()
const yishuStore = useYishuHuanfuStore()
const { currentAccountId } = storeToRefs(accountStore)
const {
  state,
  catalog,
  recordsList,
  friendShops,
  blockedShops,
  notes,
  loading,
  pending,
  error,
  loadingCatalog,
  loadingRecords,
  loadingFriends,
} = storeToRefs(yishuStore)
const { remaining } = useActivityClock()
const remainingText = remaining(computed(() => state.value?.endTime))

function accountId() {
  return String(currentAccountId.value || '')
}

function refreshActivity() {
  return yishuStore.load(accountId(), true)
}

function refreshRecords() {
  return yishuStore.loadRecords(accountId(), true)
}

async function scanShops(force: boolean) {
  await yishuStore.scanFriendShops(accountId(), force)
}

async function queryShop(gid: string) {
  const quote = await yishuStore.queryShopQuote(accountId(), gid)
  if (!quote)
    return
  const index = friendShops.value.findIndex(entry => entry.gid === quote.gid)
  if (index >= 0)
    friendShops.value.splice(index, 1, quote)
  else
    friendShops.value.unshift(quote)
}

watch(currentAccountId, (id) => {
  if (id)
    void yishuStore.load(String(id), true)
})

onMounted(() => {
  if (currentAccountId.value)
    void yishuStore.load(accountId())
})
</script>

<template>
  <ActivityShell theme="day">
    <div class="activity-center">
      <ActivityHeader
        :title="state?.name || '以薯换福'"
        icon="/activity-assets/yishuhuanfu/icon.svg"
        :remaining="remainingText"
        :balance="state?.luckCoin.balanceKnown && state.luckCoin.balance !== null ? state.luckCoin.balance : '--'"
        :currency-image="state?.luckCoin.image"
        :currency-name="state?.luckCoin.name || '福气币'"
        :loading="loading"
        show-refresh
        @back="emit('back')"
        @refresh="refreshActivity"
      />
      <div v-if="!currentAccountId" class="activity-state detail-state">
        <strong>请先选择账号</strong><span>活动数据按当前账号加载</span>
      </div>
      <div v-else-if="loading && !state" class="activity-state detail-state">
        <div class="activity-spinner" /><strong>正在加载以薯换福</strong>
      </div>
      <template v-else>
        <div v-if="error" class="activity-message" role="status">
          <span>{{ error }}</span>
          <button type="button" :disabled="loading" @click="refreshActivity">重试</button>
        </div>
        <main class="activity-content gameplay-content">
          <YishuHuanfuActivityView
            :activity="state"
            :catalog="catalog"
            :records="recordsList"
            :shops="friendShops"
            :blocked-shops="blockedShops"
            :notes="notes"
            :pending="pending"
            :loading-catalog="loadingCatalog"
            :loading-records="loadingRecords"
            :loading-friends="loadingFriends"
            @claim-seed="yishuStore.operate('seed/claim', {}, accountId())"
            @share="yishuStore.operate('share', {}, accountId())"
            @refresh-quote="yishuStore.operate('quote/refresh', {}, accountId())"
            @claim-commission="yishuStore.operate('commission/claim', {}, accountId())"
            @scan="scanShops"
            @query-shop="queryShop"
            @sell="yishuStore.operate('sell', $event, accountId())"
            @exchange="yishuStore.operate('exchange', $event, accountId())"
            @import-key="yishuStore.importShareKey(accountId(), $event.gid, $event.text)"
            @remove-key="yishuStore.removeShareKey(accountId(), $event)"
            @refresh-records="refreshRecords"
          />
        </main>
      </template>
    </div>
  </ActivityShell>
</template>
