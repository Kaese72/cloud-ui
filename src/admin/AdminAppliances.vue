<script setup>
import { ref, computed, watch, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  fetchAdminUsers, fetchAdminAppliances, deleteAdminAppliance, groupNames, errorMessage, formatDate,
} from './adminApi.js'

const route = useRoute()
const router = useRouter()

const appliances = ref([])
const names = ref(new Map())
const showRevoked = ref(false)
const loading = ref(true)
const error = ref(null)
const notice = ref(null)

const deleting = ref(null)
const deleteBusy = ref(false)
const deleteError = ref(null)

// ?group=<id> narrows the list to one Group, e.g. when sent here to clear a
// user's Appliances before deleting them. It always includes revoked ones,
// since those would be left behind too.
const groupFilter = computed(() => {
  const id = Number(route.query.group)
  return Number.isInteger(id) && id > 0 ? id : null
})

onMounted(async () => {
  await Promise.all([loadAppliances(), loadGroupNames()])
})

watch([showRevoked, groupFilter], loadAppliances)

async function loadAppliances() {
  loading.value = true
  try {
    appliances.value = await fetchAdminAppliances({ includeRevoked: showRevoked.value || groupFilter.value !== null })
    error.value = null
  } catch (err) {
    error.value = errorMessage(err)
  } finally {
    loading.value = false
  }
}

// Group names come from cloud-user-registry; without them the list still
// works, showing Group ids only.
async function loadGroupNames() {
  try {
    names.value = groupNames(await fetchAdminUsers())
  } catch {
    names.value = new Map()
  }
}

const shown = computed(() =>
  groupFilter.value === null ? appliances.value : appliances.value.filter(a => a.groupId === groupFilter.value))

function groupLabel(groupId) {
  return names.value.get(groupId) ?? `Group #${groupId}`
}

// A Group with no members left is not in the user list. Only claim that it
// is gone once the names have loaded.
function groupMissing(groupId) {
  return names.value.size > 0 && !names.value.has(groupId)
}

function clearGroupFilter() {
  router.replace({ query: {} })
}

function openDelete(appliance) {
  deleting.value = appliance
  deleteError.value = null
  notice.value = null
}

function closeDelete() {
  if (deleteBusy.value) return
  deleting.value = null
}

async function confirmDelete() {
  const appliance = deleting.value
  if (!appliance) return
  deleteBusy.value = true
  deleteError.value = null
  try {
    await deleteAdminAppliance(appliance.id)
    notice.value = `Deleted ${appliance.name}.`
    deleting.value = null
    await loadAppliances()
  } catch (err) {
    deleteError.value = errorMessage(err)
    // A failed delete may have revoked it already; show its current state.
    await loadAppliances()
  } finally {
    deleteBusy.value = false
  }
}
</script>

<template>
  <div>
    <div v-if="error" class="alert alert-error">Couldn't load Appliances: {{ error }}</div>
    <div v-if="notice" class="alert alert-success">{{ notice }}</div>

    <section class="panel">
      <div class="panel-header">
        <h2 class="panel-title">Appliances <span v-if="!loading" class="count">{{ shown.length }}</span></h2>
        <label v-if="groupFilter === null" class="check">
          <input v-model="showRevoked" type="checkbox" />
          Show revoked
        </label>
      </div>

      <p v-if="groupFilter !== null" class="filter">
        Showing {{ groupLabel(groupFilter) }} only, including revoked.
        <button class="btn btn-ghost btn-sm" @click="clearGroupFilter">Show all</button>
      </p>

      <p v-if="loading" class="empty">Loading…</p>
      <p v-else-if="shown.length === 0" class="empty">
        {{ groupFilter !== null ? 'This group has no Appliances.' : showRevoked ? 'No Appliances registered yet.' : 'No active or pending Appliances.' }}
      </p>
      <div v-else class="table-scroll">
        <table class="table">
          <thead>
            <tr>
              <th>Appliance</th>
              <th>Status</th>
              <th>Group</th>
              <th>Registered</th>
              <th>Claimed</th>
              <th><span class="visually-hidden">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="a in shown" :key="a.id">
              <td>
                <div class="appliance">
                  <span class="device-icon" :class="`device-icon-${a.status}`" aria-hidden="true"><span class="led" /></span>
                  <div>
                    <p class="cell-title">{{ a.name }}</p>
                    <p class="cell-meta">{{ a.hostname }} · #{{ a.id }}</p>
                  </div>
                </div>
              </td>
              <td><span class="badge" :class="`badge-${a.status}`">{{ a.status }}</span></td>
              <td>
                {{ groupLabel(a.groupId) }}
                <span v-if="groupMissing(a.groupId)" class="badge badge-danger">gone</span>
              </td>
              <td class="cell-meta nowrap">{{ formatDate(a.createdAt) }}</td>
              <td class="cell-meta nowrap">{{ formatDate(a.claimedAt) }}</td>
              <td class="actions">
                <button class="btn btn-danger btn-sm" @click="openDelete(a)">Delete</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <div v-if="deleting" class="dialog-backdrop" @click.self="closeDelete">
      <div class="dialog" role="dialog" aria-modal="true" aria-labelledby="delete-appliance-title">
        <h3 id="delete-appliance-title" class="dialog-title">Delete {{ deleting.name }}?</h3>
        <p v-if="deleting.status !== 'revoked'" class="hint">
          It is revoked first: its tunnel and Humi Cloud login stop working, and its cloud-side
          cloud-connect-server is removed. The Appliance itself keeps working locally.
        </p>
        <p class="hint">
          The record is then removed for good, along with any pending claim or login codes.
          To connect this Appliance again it has to be enrolled from scratch.
        </p>
        <div v-if="deleteError" class="alert alert-error">{{ deleteError }}</div>
        <div class="dialog-actions">
          <button class="btn btn-ghost" :disabled="deleteBusy" @click="closeDelete">Cancel</button>
          <button class="btn btn-danger" :disabled="deleteBusy" @click="confirmDelete">
            {{ deleteBusy ? 'Deleting…' : 'Delete Appliance' }}
          </button>
        </div>
      </div>
    </div>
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
.filter {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  margin: 0 0 16px;
  color: var(--muted);
  font-size: 0.92rem;
}
.appliance {
  display: flex;
  align-items: center;
  gap: 12px;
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
.actions {
  text-align: right;
}
.dialog .alert,
.dialog .hint {
  margin: 0 0 12px;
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
