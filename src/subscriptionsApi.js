import axios from 'axios'

// The current Group's side of subscription-service: what it can purchase,
// what it has purchased, and how much it may use. Every call acts on the
// Group in the caller's use token. Purchasing and deactivating are for Group
// admins only, which the service checks itself.

const base = '/service/subscriptions/v0'

export async function fetchPurchasableBundles() {
  const response = await axios.get(`${base}/bundles`)
  return response.data ?? []
}

export async function fetchBundleInstances() {
  const response = await axios.get(`${base}/bundle-instances`)
  return response.data ?? []
}

export async function fetchAllowances() {
  const response = await axios.get(`${base}/allowances`)
  return response.data ?? []
}

// purchaseBundle starts a Bundle Instance on startDate (YYYY-MM-DD, UTC),
// which may be in the past or the future. With autoRenew, it is renewed
// automatically a few days before it ends.
export async function purchaseBundle(bundleId, startDate, autoRenew) {
  const response = await axios.post(`${base}/bundle-instances`, { bundleId, startDate, termsAccepted: true, autoRenew })
  return response.data
}

// renewBundleInstance adds one period of its Bundle to a Bundle Instance's
// end date. Only while it is active or in its grace period.
export async function renewBundleInstance(instanceId) {
  const response = await axios.post(`${base}/bundle-instances/${instanceId}/renew`)
  return response.data
}

export async function setAutoRenew(instanceId, autoRenew) {
  const response = await axios.put(`${base}/bundle-instances/${instanceId}/auto-renew`, { autoRenew })
  return response.data
}

// fetchHistory lists every action on a Bundle Instance, oldest first.
export async function fetchHistory(instanceId) {
  const response = await axios.get(`${base}/bundle-instances/${instanceId}/history`)
  return response.data ?? []
}

// deactivateBundleInstance ends a Bundle Instance yesterday, followed by
// graceDays days of grace counted from today. Before it has started, it
// expires right away.
export async function deactivateBundleInstance(instanceId, graceDays) {
  const response = await axios.post(`${base}/bundle-instances/${instanceId}/deactivate`, { graceDays })
  return response.data
}

// Dates in subscription-service are UTC days as YYYY-MM-DD strings.

export function todayUTC() {
  return new Date().toISOString().slice(0, 10)
}

export function addDays(date, days) {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

export function daysBetween(from, to) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000)
}

export function formatDay(date) {
  return date
    ? new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, { timeZone: 'UTC', year: 'numeric', month: 'short', day: 'numeric' })
    : '—'
}

export function days(count) {
  return `${count} ${count === 1 ? 'day' : 'days'}`
}

export const statusLabels = {
  future: 'Upcoming',
  active: 'Active',
  gracePeriod: 'Grace period',
  expired: 'Expired',
}

export const statusBadges = {
  future: 'badge-pending',
  active: 'badge-green',
  gracePeriod: 'badge-warm',
  expired: 'badge-neutral',
}

// fetchMemberNames maps the user ids of the current Group's members to their
// usernames, to show who did what in a history.
export async function fetchMemberNames() {
  const response = await axios.get('/service/cloud-user-registry/v0/groups/current/members')
  return new Map((response.data ?? []).map(m => [m.userId, m.username]))
}

// describeEvent turns a history entry into a sentence. byUserId is left out
// for the daily job; names maps user ids to usernames (see fetchMemberNames).
export function describeEvent(e, names = new Map()) {
  const who = e.byUserId ? (names.get(e.byUserId) ?? 'someone outside this group') : 'automatically'
  switch (e.type) {
    case 'purchased':
      return `Purchased by ${who}${e.endDate ? `, active until ${formatDay(e.endDate)}` : ''}${e.autoRenew ? ', renewing automatically' : ''}.`
    case 'autoRenewEnabled':
      return `Automatic renewal switched on by ${who}.`
    case 'autoRenewDisabled':
      return `Automatic renewal switched off by ${who}.`
    case 'renewed':
      return `Renewed ${e.byUserId ? `by ${who}` : 'automatically'}: ${formatDay(e.previousEndDate)} → ${formatDay(e.endDate)}.`
    case 'renewalSkipped':
      return `Couldn't renew automatically before ${formatDay(e.endDate)}: ${e.reason}.`
    case 'deactivated':
      return `Deactivated by ${who}${e.endDate ? `, grace period until ${formatDay(addDays(e.endDate, e.graceDays ?? 0))}` : ''}.`
    case 'gracePeriodCancelled':
      return `Grace period of ${e.feature} ended early, as it wasn't needed.`
    default:
      return e.type
  }
}

export function errorMessage(err) {
  return err.response?.data?.detail ?? err.message
}
