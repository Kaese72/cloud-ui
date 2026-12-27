<script setup>
// The admin section: for platform admins, who operate Humi Cloud itself, as
// opposed to admins of one Group. Each tab is a child route.
const tabs = [
  { to: { name: 'AdminUsers' }, label: 'Users' },
  { to: { name: 'AdminAppliances' }, label: 'Appliances' },
  { to: { name: 'AdminBundles' }, label: 'Bundles' },
]
</script>

<template>
  <div class="page page-wide enter">
    <p class="kicker">Humi Cloud</p>
    <h1 class="page-title">Admin</h1>
    <p class="page-lede">Every user and Appliance in Humi Cloud, across all groups, and the bundles they can purchase.</p>

    <nav class="tabs" aria-label="Admin">
      <router-link v-for="tab in tabs" :key="tab.label" :to="tab.to" class="tab">{{ tab.label }}</router-link>
    </nav>

    <router-view />
  </div>
</template>

<style scoped>
.tabs {
  display: flex;
  gap: 4px;
  margin: -8px 0 20px;
}
.tab {
  padding: 8px 16px;
  border-radius: 999px;
  color: var(--muted);
  text-decoration: none;
  font-size: 0.95rem;
  font-weight: 500;
  transition: color 0.2s, background 0.2s;
}
.tab:hover {
  color: var(--text);
}
.tab.router-link-active {
  color: var(--text);
  background: color-mix(in srgb, var(--ink) 7%, transparent);
}
.tab:focus-visible {
  outline: 2px solid var(--green);
  outline-offset: 2px;
}
</style>
