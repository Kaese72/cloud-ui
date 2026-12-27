<script setup>
import { ref, computed, onMounted } from 'vue'
import {
  fetchAdminBundles, createAdminBundle, updateAdminBundle, deleteAdminBundle, setAdminBundlePurchasable,
  setAdminBundleRenewable, fetchFeatures, errorMessage, formatDate,
} from './adminApi.js'

const bundles = ref([])
const loading = ref(true)
const error = ref(null)
const notice = ref(null)

// The form, or null while the dialog is closed. id is null for a new Bundle.
// allowances maps every known Feature to its allowance; one left empty is not
// part of the Bundle.
const form = ref(null)
const features = ref([])
const featuresLoading = ref(false)
const saveBusy = ref(false)
const saveError = ref(null)

const deleting = ref(null)
const deleteBusy = ref(false)
const deleteError = ref(null)

// The id of the Bundle whose purchasable or renewable is being changed.
const togglingId = ref(null)
const toggleError = ref(null)

onMounted(loadBundles)

async function loadBundles() {
  loading.value = true
  try {
    bundles.value = await fetchAdminBundles()
    error.value = null
  } catch (err) {
    error.value = errorMessage(err)
  } finally {
    loading.value = false
  }
}

function clearMessages() {
  notice.value = null
  toggleError.value = null
}

function openCreate() {
  // Not purchasable by default, so a Bundle isn't offered by accident.
  openForm({ id: null, name: '', durationDays: 30, graceDays: 0, maxActive: '', purchasable: false, renewable: true, allowances: {} })
}

function openEdit(bundle) {
  openForm({
    id: bundle.id,
    name: bundle.name,
    durationDays: bundle.durationDays,
    graceDays: bundle.graceDays,
    maxActive: bundle.maxActiveInstancesPerGroup ?? '',
    purchasable: bundle.purchasable,
    renewable: bundle.renewable,
    allowances: Object.fromEntries(bundle.features.map(f => [f.feature, f.allowance])),
  })
}

async function openForm(values) {
  clearMessages()
  saveError.value = null
  form.value = values
  featuresLoading.value = true
  try {
    features.value = await fetchFeatures()
  } catch (err) {
    saveError.value = `Couldn't load features: ${errorMessage(err)}`
  } finally {
    featuresLoading.value = false
  }
}

function closeForm() {
  if (saveBusy.value) return
  form.value = null
}

// v-model.number leaves an empty number input as ''.
const chosenFeatures = computed(() =>
  features.value
    .map(f => ({ feature: f.name, allowance: form.value?.allowances[f.name] ?? '' }))
    .filter(f => f.allowance !== ''))

const canSave = computed(() =>
  !saveBusy.value && !featuresLoading.value && !!form.value?.name.trim() && chosenFeatures.value.length > 0)

async function submitForm() {
  if (!canSave.value) return
  saveBusy.value = true
  saveError.value = null
  const { id, name, durationDays, graceDays, maxActive, purchasable, renewable } = form.value
  try {
    const bundle = {
      name: name.trim(),
      durationDays,
      graceDays,
      // Left out means unlimited.
      ...(maxActive === '' ? {} : { maxActiveInstancesPerGroup: maxActive }),
      purchasable,
      renewable,
      features: chosenFeatures.value,
    }
    const saved = id === null ? await createAdminBundle(bundle) : await updateAdminBundle(id, bundle)
    notice.value = `${id === null ? 'Created' : 'Saved'} ${saved.name}.`
    form.value = null
    await loadBundles()
  } catch (err) {
    saveError.value = errorMessage(err)
    // It may have been purchased or deleted meanwhile; show its current state.
    if (id !== null) await loadBundles()
  } finally {
    saveBusy.value = false
  }
}

async function togglePurchasable(bundle) {
  clearMessages()
  togglingId.value = bundle.id
  try {
    const saved = await setAdminBundlePurchasable(bundle.id, !bundle.purchasable)
    notice.value = `${saved.name} is ${saved.purchasable ? 'now' : 'no longer'} purchasable.`
  } catch (err) {
    toggleError.value = `Couldn't update ${bundle.name}: ${errorMessage(err)}`
  }
  await loadBundles()
  togglingId.value = null
}

async function toggleRenewable(bundle) {
  clearMessages()
  togglingId.value = bundle.id
  try {
    const saved = await setAdminBundleRenewable(bundle.id, !bundle.renewable)
    notice.value = `${saved.name} can ${saved.renewable ? 'now' : 'no longer'} be renewed.`
  } catch (err) {
    toggleError.value = `Couldn't update ${bundle.name}: ${errorMessage(err)}`
  }
  await loadBundles()
  togglingId.value = null
}

function openDelete(bundle) {
  clearMessages()
  deleteError.value = null
  deleting.value = bundle
}

function closeDelete() {
  if (deleteBusy.value) return
  deleting.value = null
}

async function confirmDelete() {
  const bundle = deleting.value
  if (!bundle) return
  deleteBusy.value = true
  deleteError.value = null
  try {
    await deleteAdminBundle(bundle.id)
    notice.value = `Deleted ${bundle.name}.`
    deleting.value = null
  } catch (err) {
    deleteError.value = errorMessage(err)
  }
  await loadBundles()
  deleteBusy.value = false
}

function days(count) {
  return `${count} ${count === 1 ? 'day' : 'days'}`
}
</script>

<template>
  <div>
    <div v-if="error" class="alert alert-error">Couldn't load bundles: {{ error }}</div>
    <div v-if="toggleError" class="alert alert-error" role="alert">{{ toggleError }}</div>
    <div v-if="notice" class="alert alert-success" role="status">{{ notice }}</div>

    <section class="panel">
      <div class="panel-header">
        <h2 class="panel-title">Bundles <span v-if="!loading && !error" class="count">{{ bundles.length }}</span></h2>
        <button class="btn btn-primary btn-sm" @click="openCreate">New bundle</button>
      </div>

      <p v-if="loading && bundles.length === 0" class="empty">Loading…</p>
      <p v-else-if="bundles.length === 0 && !error" class="empty">No bundles yet.</p>
      <div v-else-if="bundles.length > 0" class="table-scroll">
        <table class="table">
          <thead>
            <tr>
              <th>Bundle</th>
              <th>Features</th>
              <th>Duration</th>
              <th>Grace period</th>
              <th>Max active per group</th>
              <th>Status</th>
              <th><span class="visually-hidden">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="b in bundles" :key="b.id">
              <td>
                <p class="cell-title">{{ b.name }}</p>
                <p class="cell-meta">#{{ b.id }} · {{ formatDate(b.createdAt) }}</p>
              </td>
              <td>
                <p v-for="f in b.features" :key="f.feature" class="feature">{{ f.allowance }} × <code>{{ f.feature }}</code></p>
              </td>
              <td class="nowrap">{{ days(b.durationDays) }}</td>
              <td class="nowrap">{{ b.graceDays ? days(b.graceDays) : 'None' }}</td>
              <td>{{ b.maxActiveInstancesPerGroup ?? 'Unlimited' }}</td>
              <td>
                <span class="badge" :class="b.purchasable ? 'badge-green' : 'badge-neutral'">
                  {{ b.purchasable ? 'Purchasable' : 'Not purchasable' }}
                </span>
                <p class="cell-meta">{{ b.renewable ? 'Renewable' : 'Not renewable' }}</p>
                <p v-if="b.inUse" class="cell-meta" title="Purchased by a group, so it can't be edited or deleted">In use</p>
              </td>
              <td>
                <div class="row-actions">
                  <button class="btn btn-ghost btn-sm" :disabled="togglingId !== null" @click="togglePurchasable(b)">
                    {{ b.purchasable ? 'Stop purchases' : 'Allow purchases' }}
                  </button>
                  <button class="btn btn-ghost btn-sm" :disabled="togglingId !== null" @click="toggleRenewable(b)">
                    {{ b.renewable ? 'Stop renewals' : 'Allow renewals' }}
                  </button>
                  <template v-if="!b.inUse">
                    <button class="btn btn-ghost btn-sm" @click="openEdit(b)">Edit</button>
                    <button class="btn btn-danger btn-sm" @click="openDelete(b)">Delete</button>
                  </template>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <!-- Outside .page: its .enter animation makes it the containing block of
         position: fixed, which would squeeze this tall dialog into the page. -->
    <Teleport to="body">
      <div v-if="form" class="dialog-backdrop" @click.self="closeForm">
        <form
          class="dialog bundle-dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby="bundle-form-title"
          @submit.prevent="submitForm"
          @keydown.esc="closeForm"
        >
          <h3 id="bundle-form-title" class="dialog-title">{{ form.id === null ? 'New bundle' : 'Edit bundle' }}</h3>

          <div class="field">
            <label for="bundle-name">Name</label>
            <input id="bundle-name" v-model="form.name" class="input" maxlength="255" required autofocus />
          </div>
          <div class="field-row">
            <div class="field">
              <label for="bundle-duration">Duration (days)</label>
              <input id="bundle-duration" v-model.number="form.durationDays" class="input" type="number" min="1" step="1" required />
            </div>
            <div class="field">
              <label for="bundle-grace">Grace period (days)</label>
              <input id="bundle-grace" v-model.number="form.graceDays" class="input" type="number" min="0" step="1" required />
            </div>
          </div>
          <div class="field">
            <label for="bundle-max">Max active per group</label>
            <input id="bundle-max" v-model.number="form.maxActive" class="input" type="number" min="1" step="1" placeholder="Unlimited" />
          </div>

          <h4 class="panel-subtitle">Allowances</h4>
          <p class="hint">How many of each feature the bundle provides. Leave a feature empty to exclude it.</p>
          <p v-if="featuresLoading" class="empty">Loading…</p>
          <div v-for="f in features" v-else :key="f.name" class="allowance">
            <label :for="`allowance-${f.name}`"><code>{{ f.name }}</code></label>
            <input
              :id="`allowance-${f.name}`"
              v-model.number="form.allowances[f.name]"
              class="input"
              type="number"
              min="1"
              step="1"
            />
          </div>

          <label class="check purchasable">
            <input v-model="form.purchasable" type="checkbox" />
            Groups can purchase this bundle
          </label>
          <label class="check renewable">
            <input v-model="form.renewable" type="checkbox" />
            Groups can renew it, by hand or automatically
          </label>
          <p class="hint">Turn this off for e.g. a free trial, which would otherwise never end.</p>

          <div v-if="saveError" class="alert alert-error" role="alert">{{ saveError }}</div>
          <div class="dialog-actions">
            <button type="button" class="btn btn-ghost" :disabled="saveBusy" @click="closeForm">Cancel</button>
            <button type="submit" class="btn btn-primary" :disabled="!canSave">
              {{ saveBusy ? 'Saving…' : form.id === null ? 'Create bundle' : 'Save changes' }}
            </button>
          </div>
        </form>
      </div>

      <div v-if="deleting" class="dialog-backdrop" @click.self="closeDelete">
        <div class="dialog" role="dialog" aria-modal="true" aria-labelledby="delete-bundle-title">
          <h3 id="delete-bundle-title" class="dialog-title">Delete {{ deleting.name }}?</h3>
          <p class="hint">No group has purchased this bundle, so nobody loses anything. This can't be undone.</p>
          <div v-if="deleteError" class="alert alert-error" role="alert">{{ deleteError }}</div>
          <div class="dialog-actions">
            <button class="btn btn-ghost" :disabled="deleteBusy" @click="closeDelete">Cancel</button>
            <button class="btn btn-danger" :disabled="deleteBusy" @click="confirmDelete">
              {{ deleteBusy ? 'Deleting…' : 'Delete bundle' }}
            </button>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.panel-header {
  align-items: center;
}
.count {
  margin-left: 6px;
  color: var(--faint);
  font-weight: 500;
}
.cell-title {
  margin: 0;
  font-weight: 600;
}
.cell-meta {
  margin: 3px 0 0;
  font-size: 0.85rem;
  color: var(--muted);
}
.nowrap {
  white-space: nowrap;
}
.feature {
  margin: 0;
}
.feature + .feature {
  margin-top: 4px;
}
.bundle-dialog {
  box-sizing: border-box;
  width: 480px;
  max-height: 100%;
  overflow-y: auto;
}
.field-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 14px;
  margin: 14px 0;
}
.field-row .field {
  margin-top: 0;
}
.allowance {
  display: grid;
  grid-template-columns: 1fr 110px;
  align-items: center;
  gap: 14px;
  margin-top: 10px;
}
.purchasable {
  margin-top: 20px;
}
.renewable {
  margin-top: 10px;
}
.row-actions {
  flex-wrap: nowrap;
}
.visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}
</style>
