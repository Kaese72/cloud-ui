<script setup>
import { ref, computed, onMounted } from 'vue'
import { useAuth } from '../composables/useAuth.js'
import { fetchAdminUsers, fetchAdminAppliances, deleteAdminUser, errorMessage, formatDate } from './adminApi.js'

const { currentUserId } = useAuth()

const users = ref([])
const appliances = ref([])
const loading = ref(true)
const error = ref(null)
const appliancesError = ref(null)
const search = ref('')
const notice = ref(null)

// The user in the delete dialog, or null when it is closed.
const deleting = ref(null)
const deleteBusy = ref(false)
const deleteError = ref(null)

onMounted(load)

async function load() {
  loading.value = true
  // The Appliance list is only needed to warn before deleting a user, so
  // the user list still shows if appliance-registry can't be reached.
  const [usersResult, appliancesResult] = await Promise.allSettled([
    fetchAdminUsers(),
    fetchAdminAppliances({ includeRevoked: true }),
  ])
  if (usersResult.status === 'fulfilled') {
    users.value = usersResult.value
    error.value = null
  } else {
    error.value = errorMessage(usersResult.reason)
  }
  if (appliancesResult.status === 'fulfilled') {
    appliances.value = appliancesResult.value
    appliancesError.value = null
  } else {
    appliancesError.value = errorMessage(appliancesResult.reason)
  }
  loading.value = false
}

const filteredUsers = computed(() => {
  const q = search.value.trim().toLowerCase()
  if (!q) return users.value
  return users.value.filter(u =>
    [u.username, u.name, u.surname, u.email, ...u.groups.map(g => g.name)]
      .some(v => v?.toLowerCase().includes(q)))
})

function fullName(user) {
  return [user.name, user.surname].filter(Boolean).join(' ')
}

function role(group) {
  if (group.owner) return 'owner'
  if (group.admin) return 'admin'
  return 'member'
}

// What deleting a user would do, mirroring the backend's rule: Groups where
// they are the only member go with them, and a Group they own that has other
// members blocks the deletion. Appliances of the Groups that would go block
// it too, so none are left pointing at a Group that no longer exists.
const plan = computed(() => {
  const user = deleting.value
  if (!user) return null
  const soloGroups = user.groups.filter(g => g.memberCount <= 1)
  const sharedOwned = user.groups.filter(g => g.owner && g.memberCount > 1)
  const soloIds = new Set(soloGroups.map(g => g.id))
  const orphanedAppliances = appliances.value.filter(a => soloIds.has(a.groupId))
  const isSelf = user.id === currentUserId.value
  return {
    soloGroups,
    sharedOwned,
    orphanedAppliances,
    isSelf,
    // Without the Appliance list we can't tell whether any would be orphaned.
    blocked: isSelf || sharedOwned.length > 0 || orphanedAppliances.length > 0 || !!appliancesError.value,
  }
})

function openDelete(user) {
  deleting.value = user
  deleteError.value = null
  notice.value = null
}

function closeDelete() {
  if (deleteBusy.value) return
  deleting.value = null
}

async function confirmDelete() {
  const user = deleting.value
  if (!user || plan.value.blocked) return
  deleteBusy.value = true
  deleteError.value = null
  try {
    const deletedGroupIds = await deleteAdminUser(user.id)
    const groups = deletedGroupIds.length === 1 ? '1 group' : `${deletedGroupIds.length} groups`
    notice.value = `Deleted ${user.username} and ${groups}.`
    deleting.value = null
    await load()
  } catch (err) {
    deleteError.value = errorMessage(err)
  } finally {
    deleteBusy.value = false
  }
}
</script>

<template>
  <div>
    <div v-if="error" class="alert alert-error">Couldn't load users: {{ error }}</div>
    <div v-if="appliancesError" class="alert alert-warning">
      Couldn't load Appliances ({{ appliancesError }}), so users can't be deleted right now.
    </div>
    <div v-if="notice" class="alert alert-success">{{ notice }}</div>

    <section class="panel">
      <div class="panel-header">
        <h2 class="panel-title">Users <span v-if="!loading" class="count">{{ users.length }}</span></h2>
        <input
          v-model="search"
          class="input search"
          type="search"
          placeholder="Search name, email or group"
          aria-label="Search users"
        />
      </div>

      <p v-if="loading" class="empty">Loading…</p>
      <p v-else-if="filteredUsers.length === 0" class="empty">
        {{ users.length === 0 ? 'No users yet.' : 'No users match your search.' }}
      </p>
      <div v-else class="table-scroll">
        <table class="table">
          <thead>
            <tr>
              <th>User</th>
              <th>Email</th>
              <th>Groups</th>
              <th>Joined</th>
              <th><span class="visually-hidden">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="u in filteredUsers" :key="u.id">
              <td>
                <p class="cell-title">
                  {{ u.username }}
                  <span v-if="u.platformAdmin" class="badge badge-green">Platform admin</span>
                  <span v-if="u.id === currentUserId" class="badge badge-neutral">You</span>
                </p>
                <p class="cell-meta">{{ fullName(u) }} · #{{ u.id }}</p>
              </td>
              <td class="cell-meta">{{ u.email }}</td>
              <td>
                <ul v-if="u.groups.length" class="groups">
                  <li v-for="g in u.groups" :key="g.id">
                    {{ g.name }}
                    <span class="badge" :class="`badge-${role(g)}`">{{ role(g) }}</span>
                    <span class="faint">{{ g.memberCount === 1 ? 'only member' : `${g.memberCount} members` }}</span>
                  </li>
                </ul>
                <span v-else class="faint">No groups</span>
              </td>
              <td class="cell-meta nowrap">{{ formatDate(u.createdAt) }}</td>
              <td class="actions">
                <button
                  class="btn btn-danger btn-sm"
                  :disabled="u.id === currentUserId"
                  :title="u.id === currentUserId ? 'You can\u2019t delete yourself' : ''"
                  @click="openDelete(u)"
                >
                  Delete
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <div v-if="deleting" class="dialog-backdrop" @click.self="closeDelete">
      <div class="dialog wide" role="dialog" aria-modal="true" aria-labelledby="delete-user-title">
        <h3 id="delete-user-title" class="dialog-title">Delete {{ deleting.username }}?</h3>

        <template v-if="plan.isSelf">
          <p class="hint">You can't delete your own account here.</p>
        </template>
        <template v-else>
          <div v-if="plan.sharedOwned.length" class="alert alert-error">
            {{ deleting.username }} owns groups that have other members:
            <strong>{{ plan.sharedOwned.map(g => g.name).join(', ') }}</strong>.
            Those groups would be left without an owner, so this user can't be deleted.
          </div>

          <div v-if="plan.orphanedAppliances.length" class="alert alert-error">
            These Appliances belong to groups that would be deleted with this user. Delete them first:
            <ul class="plain">
              <li v-for="a in plan.orphanedAppliances" :key="a.id">
                <router-link :to="{ name: 'AdminAppliances', query: { group: a.groupId } }">{{ a.name }}</router-link>
                <span class="faint"> · {{ a.status }}</span>
              </li>
            </ul>
          </div>

          <template v-if="!plan.blocked">
            <p class="hint">This permanently deletes the account, its group memberships and pending invitations.</p>
            <p v-if="plan.soloGroups.length" class="hint">
              These groups have no other members and are deleted too:
              <strong>{{ plan.soloGroups.map(g => g.name).join(', ') }}</strong>.
            </p>
          </template>
        </template>

        <div v-if="deleteError" class="alert alert-error">{{ deleteError }}</div>

        <div class="dialog-actions">
          <button class="btn btn-ghost" :disabled="deleteBusy" @click="closeDelete">Cancel</button>
          <button class="btn btn-danger" :disabled="plan.blocked || deleteBusy" @click="confirmDelete">
            {{ deleteBusy ? 'Deleting…' : 'Delete user' }}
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
.search {
  max-width: 280px;
}
.cell-title {
  margin: 0;
  font-weight: 600;
}
.cell-title .badge {
  margin-left: 6px;
}
.cell-meta {
  margin: 3px 0 0;
  font-size: 0.85rem;
  color: var(--muted);
}
.faint {
  color: var(--faint);
  font-size: 0.8rem;
}
.nowrap {
  white-space: nowrap;
}
.groups {
  list-style: none;
  margin: 0;
  padding: 0;
  font-size: 0.9rem;
}
.groups li + li {
  margin-top: 4px;
}
.groups .badge {
  margin: 0 4px;
}
.actions {
  text-align: right;
}
.dialog.wide {
  width: 480px;
}
.dialog .alert,
.dialog .hint {
  margin: 0 0 12px;
}
.plain {
  margin: 8px 0 0;
  padding-left: 18px;
}
.plain a {
  color: inherit;
  font-weight: 600;
}
.visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}
@media (max-width: 640px) {
  .panel-header {
    flex-wrap: wrap;
  }
  .search {
    max-width: none;
  }
}
</style>
