<script setup>
import { ref, computed, onMounted } from 'vue'
import axios from 'axios'
import {
  fetchPurchasableBundles, fetchBundleInstances, fetchAllowances, purchaseBundle, deactivateBundleInstance,
  renewBundleInstance, setAutoRenew, fetchHistory, fetchMemberNames, describeEvent,
  todayUTC, addDays, daysBetween, formatDay, days, statusLabels, statusBadges, errorMessage,
} from './subscriptionsApi.js'

const bundles = ref([])
const instances = ref([])
const allowances = ref([])
const loading = ref(true)
const error = ref(null)
const notice = ref(null)
const isAdmin = ref(false)
const showExpired = ref(false)

// The Bundle being purchased, or null while the dialog is closed.
const purchasing = ref(null)
const purchaseStart = ref('')
const purchaseTerms = ref(false)
const purchaseAutoRenew = ref(false)
const purchaseBusy = ref(false)
const purchaseError = ref(null)

// The Bundle Instance being renewed by hand, or null while the dialog is
// closed.
const renewing = ref(null)
const renewBusy = ref(false)
const renewError = ref(null)

// The id of the Bundle Instance whose automatic renewal is being switched.
const togglingId = ref(null)

// The Bundle Instance whose history is shown, or null while the dialog is
// closed.
const historyFor = ref(null)
const historyEntries = ref([])
const historyNames = ref(new Map())
const historyLoading = ref(false)
const historyError = ref(null)

// The Bundle Instance being deactivated, or null while the dialog is closed.
const deactivating = ref(null)
const deactivateGrace = ref(0)
const deactivateBusy = ref(false)
const deactivateError = ref(null)

onMounted(async () => {
  await Promise.all([load(), fetchIsAdmin()])
})

async function fetchIsAdmin() {
  try {
    const response = await axios.get('/service/cloud-user-registry/v0/groups/current')
    isAdmin.value = !!response.data.admin
  } catch {
    isAdmin.value = false
  }
}

async function load() {
  loading.value = true
  try {
    const [b, i, a] = await Promise.all([fetchPurchasableBundles(), fetchBundleInstances(), fetchAllowances()])
    bundles.value = b
    // Newest start first.
    instances.value = [...i].sort((x, y) => y.startDate.localeCompare(x.startDate) || y.id - x.id)
    allowances.value = a
    error.value = null
  } catch (err) {
    error.value = errorMessage(err)
  } finally {
    loading.value = false
  }
}

const shownInstances = computed(() =>
  showExpired.value ? instances.value : instances.value.filter(i => i.status !== 'expired'))
const expiredCount = computed(() => instances.value.filter(i => i.status === 'expired').length)

// Every Subscription of a Bundle Instance runs over the same days, so the
// first one describes the whole instance.
function period(instance) {
  const s = instance.subscriptions[0]
  return s ? { start: s.startDate, end: s.endDate, graceDays: s.graceDays, graceEnd: addDays(s.endDate, s.graceDays) } : null
}

function usagePercent(a) {
  if (a.allowance === 0) return a.consumed > 0 ? 100 : 0
  return Math.min(100, Math.round((a.consumed / a.allowance) * 100))
}

function openPurchase(bundle) {
  notice.value = null
  purchaseError.value = null
  purchaseStart.value = todayUTC()
  purchaseTerms.value = false
  purchaseAutoRenew.value = false
  purchasing.value = bundle
}

function closePurchase() {
  if (purchaseBusy.value) return
  purchasing.value = null
}

const purchaseEnd = computed(() =>
  purchasing.value && purchaseStart.value ? addDays(purchaseStart.value, purchasing.value.durationDays - 1) : null)

async function confirmPurchase() {
  const bundle = purchasing.value
  if (!bundle || !purchaseTerms.value || !purchaseStart.value) return
  purchaseBusy.value = true
  purchaseError.value = null
  try {
    await purchaseBundle(bundle.id, purchaseStart.value, bundle.renewable && purchaseAutoRenew.value)
    notice.value = `Subscribed to ${bundle.name}.`
    purchasing.value = null
    await load()
  } catch (err) {
    purchaseError.value = errorMessage(err)
  } finally {
    purchaseBusy.value = false
  }
}

// Renewing is for active instances and ones in their grace period, while the
// Bundle can still be renewed. Deactivated ones never can be.
function canRenew(instance) {
  return isAdmin.value && !instance.deactivatedAt && instance.bundleRenewable &&
    (instance.status === 'active' || instance.status === 'gracePeriod')
}

// Automatic renewal can be switched until the instance has expired or been
// deactivated; on only while the Bundle can be renewed.
function canToggleAutoRenew(instance) {
  return isAdmin.value && !instance.deactivatedAt && instance.status !== 'expired' &&
    (instance.autoRenew || instance.bundleRenewable)
}

function openRenew(instance) {
  notice.value = null
  renewError.value = null
  renewing.value = instance
}

function closeRenew() {
  if (renewBusy.value) return
  renewing.value = null
}

async function confirmRenew() {
  const instance = renewing.value
  if (!instance) return
  renewBusy.value = true
  renewError.value = null
  try {
    const renewed = await renewBundleInstance(instance.id)
    notice.value = `Renewed ${instance.bundleName} until ${formatDay(period(renewed)?.end)}.`
    renewing.value = null
    await load()
  } catch (err) {
    renewError.value = errorMessage(err)
  } finally {
    renewBusy.value = false
  }
}

async function toggleAutoRenew(instance) {
  notice.value = null
  togglingId.value = instance.id
  try {
    const saved = await setAutoRenew(instance.id, !instance.autoRenew)
    notice.value = `${instance.bundleName} ${saved.autoRenew ? 'now renews' : 'no longer renews'} automatically.`
  } catch (err) {
    error.value = errorMessage(err)
  }
  await load()
  togglingId.value = null
}

async function openHistory(instance) {
  historyFor.value = instance
  historyEntries.value = []
  historyError.value = null
  historyLoading.value = true
  try {
    const [entries, names] = await Promise.all([
      fetchHistory(instance.id),
      // Without names the history still shows, just without who.
      fetchMemberNames().catch(() => new Map()),
    ])
    historyEntries.value = [...entries].reverse() // newest first
    historyNames.value = names
  } catch (err) {
    historyError.value = errorMessage(err)
  } finally {
    historyLoading.value = false
  }
}

function closeHistory() {
  historyFor.value = null
}

// Before or on its start date, a Bundle Instance expires right away with no
// grace period. Otherwise its grace period counts from today and may not run
// past its original end date plus grace period.
const deactivatePlan = computed(() => {
  const instance = deactivating.value
  const p = instance && period(instance)
  if (!p) return null
  const today = todayUTC()
  if (today <= p.start) return { immediate: true }
  return { immediate: false, maxGrace: Math.max(0, daysBetween(addDays(today, -1), p.graceEnd)) }
})

function openDeactivate(instance) {
  notice.value = null
  deactivateError.value = null
  deactivateGrace.value = 0
  deactivating.value = instance
}

function closeDeactivate() {
  if (deactivateBusy.value) return
  deactivating.value = null
}

const canDeactivate = computed(() => {
  const plan = deactivatePlan.value
  if (!plan || deactivateBusy.value) return false
  if (plan.immediate) return true
  const grace = deactivateGrace.value
  return Number.isInteger(grace) && grace >= 0 && grace <= plan.maxGrace
})

async function confirmDeactivate() {
  const instance = deactivating.value
  if (!instance || !canDeactivate.value) return
  deactivateBusy.value = true
  deactivateError.value = null
  try {
    await deactivateBundleInstance(instance.id, deactivatePlan.value.immediate ? 0 : deactivateGrace.value)
    notice.value = `Deactivated ${instance.bundleName}.`
    deactivating.value = null
    await load()
  } catch (err) {
    deactivateError.value = errorMessage(err)
  } finally {
    deactivateBusy.value = false
  }
}
</script>

<template>
  <div class="page enter">
    <h1 class="page-title">Subscriptions</h1>
    <p class="page-lede">What your current group has subscribed to, and how much of it is in use.</p>
    <div v-if="error" class="alert alert-error">Couldn't load subscriptions: {{ error }}</div>
    <div v-if="notice" class="alert alert-success" role="status">{{ notice }}</div>

    <section class="panel">
      <h2 class="panel-title">Usage</h2>
      <p v-if="loading && allowances.length === 0" class="empty">Loading…</p>
      <ul v-else-if="allowances.length > 0" class="rows">
        <li v-for="a in allowances" :key="a.feature" class="row usage">
          <div class="row-main">
            <p class="row-title"><code>{{ a.feature }}</code></p>
            <div class="meter" :class="{ over: a.consumed > a.allowance }" aria-hidden="true">
              <span :style="{ width: `${usagePercent(a)}%` }" />
            </div>
            <p class="row-meta">
              {{ a.consumed }} of {{ a.allowance }} in use
              <template v-if="a.gracePeriodAllowance > 0"> · {{ a.gracePeriodAllowance }} only in a grace period</template>
            </p>
            <p v-if="a.consumed > a.allowance" class="row-meta warn">
              Over the allowance: nothing new can be added until you subscribe to more.
            </p>
          </div>
        </li>
      </ul>
    </section>

    <section class="panel">
      <h2 class="panel-title">Available bundles</h2>
      <p v-if="!isAdmin" class="hint">Only admins of this group can subscribe.</p>
      <p v-if="loading && bundles.length === 0" class="empty">Loading…</p>
      <p v-else-if="bundles.length === 0 && !error" class="empty">No bundles are available right now.</p>
      <ul v-else-if="bundles.length > 0" class="rows">
        <li v-for="b in bundles" :key="b.id" class="row">
          <div class="row-main">
            <p class="row-title">{{ b.name }}</p>
            <p class="row-meta">
              <template v-for="(f, index) in b.features" :key="f.feature">
                <template v-if="index > 0">, </template>{{ f.allowance }} × <code>{{ f.feature }}</code>
              </template>
            </p>
            <p class="row-meta faint">
              {{ days(b.durationDays) }}
              <template v-if="b.graceDays"> · then {{ days(b.graceDays) }} of grace</template>
              <template v-if="b.maxActiveInstancesPerGroup"> · at most {{ b.maxActiveInstancesPerGroup }} active at a time</template>
            </p>
          </div>
          <div v-if="isAdmin" class="row-actions">
            <button class="btn btn-primary btn-sm" @click="openPurchase(b)">Subscribe</button>
          </div>
        </li>
      </ul>
    </section>

    <section class="panel">
      <div class="panel-header">
        <h2 class="panel-title">Your subscriptions</h2>
        <label v-if="expiredCount > 0" class="check">
          <input v-model="showExpired" type="checkbox" />
          Show expired ({{ expiredCount }})
        </label>
      </div>
      <p v-if="loading && instances.length === 0" class="empty">Loading…</p>
      <p v-else-if="shownInstances.length === 0 && !error" class="empty">
        {{ instances.length === 0 ? 'Your group hasn’t subscribed to anything yet.' : 'No current subscriptions.' }}
      </p>
      <ul v-else-if="shownInstances.length > 0" class="rows">
        <li v-for="i in shownInstances" :key="i.id" class="row" :class="{ faded: i.status === 'expired' }">
          <div class="row-main">
            <p class="row-title">
              {{ i.bundleName }}
              <span class="badge" :class="statusBadges[i.status]">{{ statusLabels[i.status] ?? i.status }}</span>
            </p>
            <p class="row-meta">
              <template v-for="(s, index) in i.subscriptions" :key="s.id">
                <template v-if="index > 0">, </template>{{ s.allowance }} × <code>{{ s.feature }}</code>
              </template>
            </p>
            <p v-if="period(i)" class="row-meta faint">
              <template v-if="period(i).end < period(i).start">Never started (was to start {{ formatDay(period(i).start) }})</template>
              <template v-else>
                {{ formatDay(period(i).start) }} – {{ formatDay(period(i).end) }}
                <template v-if="period(i).graceDays"> · grace until {{ formatDay(period(i).graceEnd) }}</template>
              </template>
              <template v-if="i.deactivatedAt"> · Deactivated {{ new Date(i.deactivatedAt).toLocaleDateString() }}</template>
            </p>
            <p v-if="!i.deactivatedAt && i.status !== 'expired'" class="row-meta faint">
              <template v-if="!i.bundleRenewable">This bundle can no longer be renewed.</template>
              <template v-else-if="i.autoRenew">Renews automatically a few days before it ends.</template>
              <template v-else>Doesn’t renew automatically.</template>
            </p>
          </div>
          <div class="row-actions">
            <button class="btn btn-ghost btn-sm" @click="openHistory(i)">History</button>
            <button
              v-if="canToggleAutoRenew(i)"
              class="btn btn-ghost btn-sm"
              :disabled="togglingId !== null"
              @click="toggleAutoRenew(i)"
            >
              {{ i.autoRenew ? 'Stop auto-renew' : 'Auto-renew' }}
            </button>
            <button v-if="canRenew(i)" class="btn btn-ghost btn-sm" @click="openRenew(i)">Renew</button>
            <button v-if="isAdmin && !i.deactivatedAt && i.status !== 'expired'" class="btn btn-danger btn-sm" @click="openDeactivate(i)">
              Deactivate
            </button>
          </div>
        </li>
      </ul>
    </section>

    <Teleport to="body">
      <div v-if="purchasing" class="dialog-backdrop" @click.self="closePurchase">
        <form
          class="dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby="purchase-title"
          @submit.prevent="confirmPurchase"
          @keydown.esc="closePurchase"
        >
          <h3 id="purchase-title" class="dialog-title">Subscribe to {{ purchasing.name }}</h3>
          <div class="field">
            <label for="purchase-start">Start date (UTC)</label>
            <input id="purchase-start" v-model="purchaseStart" class="input" type="date" required />
          </div>
          <p v-if="purchaseEnd" class="hint">
            Active {{ formatDay(purchaseStart) }} – {{ formatDay(purchaseEnd) }}<template v-if="purchasing.graceDays">,
            then a grace period until {{ formatDay(addDays(purchaseEnd, purchasing.graceDays)) }}</template>.
          </p>
          <label v-if="purchasing.renewable" class="check renew-option">
            <input v-model="purchaseAutoRenew" type="checkbox" />
            Renew automatically
          </label>
          <p class="hint">
            <template v-if="purchasing.renewable && purchaseAutoRenew">
              It renews for another {{ days(purchasing.durationDays) }} a few days before it ends, until switched off.
            </template>
            <template v-else-if="purchasing.renewable">It doesn’t renew by itself, but it can be renewed by hand while active.</template>
            <template v-else>This bundle can’t be renewed.</template>
          </p>
          <label class="check terms">
            <input v-model="purchaseTerms" type="checkbox" />
            I accept the terms of this bundle
          </label>
          <div v-if="purchaseError" class="alert alert-error" role="alert">{{ purchaseError }}</div>
          <div class="dialog-actions">
            <button type="button" class="btn btn-ghost" :disabled="purchaseBusy" @click="closePurchase">Cancel</button>
            <button type="submit" class="btn btn-primary" :disabled="purchaseBusy || !purchaseTerms || !purchaseStart">
              {{ purchaseBusy ? 'Subscribing…' : 'Subscribe' }}
            </button>
          </div>
        </form>
      </div>

      <div v-if="renewing" class="dialog-backdrop" @click.self="closeRenew">
        <form
          class="dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby="renew-title"
          @submit.prevent="confirmRenew"
          @keydown.esc="closeRenew"
        >
          <h3 id="renew-title" class="dialog-title">Renew {{ renewing.bundleName }}?</h3>
          <p v-if="period(renewing)" class="hint">
            Adds {{ days(renewing.bundleDurationDays) }}: active until
            {{ formatDay(addDays(period(renewing).end, renewing.bundleDurationDays)) }} instead of
            {{ formatDay(period(renewing).end) }}<template v-if="period(renewing).graceDays">, then the grace period</template>.
          </p>
          <div v-if="renewError" class="alert alert-error" role="alert">{{ renewError }}</div>
          <div class="dialog-actions">
            <button type="button" class="btn btn-ghost" :disabled="renewBusy" @click="closeRenew">Cancel</button>
            <button type="submit" class="btn btn-primary" :disabled="renewBusy">
              {{ renewBusy ? 'Renewing…' : 'Renew' }}
            </button>
          </div>
        </form>
      </div>

      <div v-if="historyFor" class="dialog-backdrop" @click.self="closeHistory">
        <div
          class="dialog history-dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby="history-title"
          tabindex="-1"
          @keydown.esc="closeHistory"
        >
          <h3 id="history-title" class="dialog-title">History of {{ historyFor.bundleName }}</h3>
          <p v-if="historyLoading" class="empty">Loading…</p>
          <div v-else-if="historyError" class="alert alert-error" role="alert">{{ historyError }}</div>
          <p v-else-if="historyEntries.length === 0" class="empty">Nothing recorded yet.</p>
          <ol v-else class="history">
            <li v-for="e in historyEntries" :key="e.id">
              <p class="history-text">{{ describeEvent(e, historyNames) }}</p>
              <p class="row-meta faint">{{ new Date(e.occurredAt).toLocaleString() }}</p>
            </li>
          </ol>
          <div class="dialog-actions">
            <button type="button" class="btn btn-ghost" @click="closeHistory">Close</button>
          </div>
        </div>
      </div>

      <div v-if="deactivating" class="dialog-backdrop" @click.self="closeDeactivate">
        <form
          class="dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby="deactivate-title"
          @submit.prevent="confirmDeactivate"
          @keydown.esc="closeDeactivate"
        >
          <h3 id="deactivate-title" class="dialog-title">Deactivate {{ deactivating.bundleName }}?</h3>
          <template v-if="deactivatePlan?.immediate">
            <p class="hint">It hasn’t started yet, so it ends right away and never becomes active.</p>
          </template>
          <template v-else-if="deactivatePlan">
            <p class="hint">
              It stops being active today. A grace period keeps what’s already in use counting against it for a
              while longer; 0 ends it completely now.
            </p>
            <div class="field">
              <label for="deactivate-grace">Grace period (days, at most {{ deactivatePlan.maxGrace }})</label>
              <input
                id="deactivate-grace"
                v-model.number="deactivateGrace"
                class="input"
                type="number"
                min="0"
                :max="deactivatePlan.maxGrace"
                step="1"
                required
              />
            </div>
          </template>
          <p class="hint">
            <template v-if="deactivating.autoRenew">It also stops renewing automatically. </template>This can’t be
            undone, and it can’t be renewed afterwards.
          </p>
          <div v-if="deactivateError" class="alert alert-error" role="alert">{{ deactivateError }}</div>
          <div class="dialog-actions">
            <button type="button" class="btn btn-ghost" :disabled="deactivateBusy" @click="closeDeactivate">Cancel</button>
            <button type="submit" class="btn btn-danger" :disabled="!canDeactivate">
              {{ deactivateBusy ? 'Deactivating…' : 'Deactivate' }}
            </button>
          </div>
        </form>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.row-title .badge {
  margin-left: 8px;
}
.faint {
  color: var(--faint);
  font-size: 0.8rem;
}
.faded {
  opacity: 0.6;
}
.warn {
  color: var(--danger-ink);
}
.usage .row-main {
  width: 100%;
}
.meter {
  height: 6px;
  margin: 8px 0 6px;
  border-radius: 999px;
  background: var(--track);
  overflow: hidden;
}
.meter span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--warm);
}
.meter.over span {
  background: var(--danger);
}
.terms,
.renew-option {
  margin-top: 16px;
}
.history-dialog {
  box-sizing: border-box;
  width: 520px;
  max-height: 100%;
  overflow-y: auto;
}
.history {
  list-style: none;
  margin: 12px 0 0;
  padding: 0;
}
.history li + li {
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid var(--track);
}
.history-text {
  margin: 0;
}
</style>
