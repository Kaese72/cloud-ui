import axios from 'axios'

// Platform admin endpoints. Users and their Groups live in
// cloud-user-registry, Appliances in appliance-registry, which knows a
// Group only by its id, and Bundles in subscription-service. All of them check
// on every call that the caller is a platform admin.

export async function fetchAdminUsers() {
  const response = await axios.get('/service/cloud-user-registry/v0/admin/users')
  return response.data ?? []
}

// deleteAdminUser deletes a user and every Group in which they were the only
// member. It is refused (409) if they own a Group with other members.
export async function deleteAdminUser(userId) {
  const response = await axios.delete(`/service/cloud-user-registry/v0/admin/users/${userId}`)
  return response.data?.deletedGroupIds ?? []
}

export async function fetchAdminAppliances({ includeRevoked = false } = {}) {
  const response = await axios.get('/service/appliance-registry/v0/admin/appliances', {
    params: includeRevoked ? { includeRevoked: true } : {},
  })
  return response.data ?? []
}

// deleteAdminAppliance revokes an Appliance (taking down its tunnel) and then
// removes it entirely.
export async function deleteAdminAppliance(applianceId) {
  await axios.delete(`/service/appliance-registry/v0/admin/appliances/${applianceId}`)
}

export async function fetchAdminBundles() {
  const response = await axios.get('/service/subscriptions/v0/admin/bundles')
  return response.data ?? []
}

export async function createAdminBundle(bundle) {
  const response = await axios.post('/service/subscriptions/v0/admin/bundles', bundle)
  return response.data
}

// updateAdminBundle replaces a Bundle. Like deleting, it is refused (409) once
// a Group has purchased the Bundle.
export async function updateAdminBundle(bundleId, bundle) {
  const response = await axios.put(`/service/subscriptions/v0/admin/bundles/${bundleId}`, bundle)
  return response.data
}

export async function deleteAdminBundle(bundleId) {
  await axios.delete(`/service/subscriptions/v0/admin/bundles/${bundleId}`)
}

// setAdminBundlePurchasable is allowed at any time, also once purchased.
export async function setAdminBundlePurchasable(bundleId, purchasable) {
  const response = await axios.put(`/service/subscriptions/v0/admin/bundles/${bundleId}/purchasable`, { purchasable })
  return response.data
}

// setAdminBundleRenewable is allowed at any time, also once purchased.
export async function setAdminBundleRenewable(bundleId, renewable) {
  const response = await axios.put(`/service/subscriptions/v0/admin/bundles/${bundleId}/renewable`, { renewable })
  return response.data
}

// fetchFeatures lists every Feature a Bundle can include. Not an admin
// endpoint: any signed-in user may read it.
export async function fetchFeatures() {
  const response = await axios.get('/service/subscriptions/v0/features')
  return response.data ?? []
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
