import axios from 'axios'

// Platform admin endpoints. Users and their Groups live in
// cloud-user-registry, Appliances in appliance-registry, which knows a
// Group only by its id. Both check on every call that the caller is a
// platform admin.

export async function fetchAdminUsers() {
  const response = await axios.get('/cloud-user-registry/v0/admin/users')
  return response.data ?? []
}

// deleteAdminUser deletes a user and every Group in which they were the only
// member. It is refused (409) if they own a Group with other members.
export async function deleteAdminUser(userId) {
  const response = await axios.delete(`/cloud-user-registry/v0/admin/users/${userId}`)
  return response.data?.deletedGroupIds ?? []
}

export async function fetchAdminAppliances({ includeRevoked = false } = {}) {
  const response = await axios.get('/appliance-registry/v0/admin/appliances', {
    params: includeRevoked ? { includeRevoked: true } : {},
  })
  return response.data ?? []
}

// deleteAdminAppliance revokes an Appliance (taking down its tunnel) and then
// removes it entirely.
export async function deleteAdminAppliance(applianceId) {
  await axios.delete(`/appliance-registry/v0/admin/appliances/${applianceId}`)
}

// groupNames maps every Group id that has at least one member to its name,
// from the admin user list. Appliances of a Group missing from it belong to a
// Group that no longer exists.
export function groupNames(users) {
  const names = new Map()
  for (const user of users) {
    for (const group of user.groups) names.set(group.id, group.name)
  }
  return names
}

export function errorMessage(err) {
  return err.response?.data?.detail ?? err.message
}

export function formatDate(value) {
  return value ? new Date(value).toLocaleString() : '—'
}
