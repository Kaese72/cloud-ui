import { createRouter, createWebHistory } from 'vue-router';
import { useAuth } from './composables/useAuth.js'
import { loadCurrentUser } from './composables/useCurrentUser.js'
import { savePendingEnroll } from './pendingEnroll.js'
import Landing from './Landing.vue';
import Home from './Home.vue';
import Groups from './Groups.vue';
import Appliances from './Appliances.vue';
import Invitations from './Invitations.vue';
import Subscriptions from './Subscriptions.vue';
import Account from './Account.vue';
import NotFound from './NotFound.vue';
import Login from './Login.vue';
import Register from './Register.vue';
import ForgotPassword from './ForgotPassword.vue';
import ResetPassword from './ResetPassword.vue';
import Enroll from './Enroll.vue';
import ApplianceLogin from './ApplianceLogin.vue';
import Admin from './admin/Admin.vue';
import AdminUsers from './admin/AdminUsers.vue';
import AdminAppliances from './admin/AdminAppliances.vue';
import AdminBundles from './admin/AdminBundles.vue';

const routes = [
  { path: '/login', name: 'Login', component: Login, meta: { public: true } },
  { path: '/register', name: 'Register', component: Register, meta: { public: true } },
  { path: '/forgot-password', name: 'ForgotPassword', component: ForgotPassword, meta: { public: true } },
  { path: '/reset-password', name: 'ResetPassword', component: ResetPassword, meta: { public: true } },
  { path: '/', name: 'Landing', component: Landing, meta: { public: true } },
  { path: '/home', name: 'Home', component: Home },
  { path: '/groups', name: 'Groups', component: Groups },
  { path: '/appliances', name: 'Appliances', component: Appliances },
  { path: '/invitations', name: 'Invitations', component: Invitations },
  { path: '/subscriptions', name: 'Subscriptions', component: Subscriptions },
  { path: '/enroll', name: 'Enroll', component: Enroll },
  { path: '/appliance-login', name: 'ApplianceLogin', component: ApplianceLogin },
  { path: '/account', name: 'Account', component: Account },
  {
    path: '/admin',
    component: Admin,
    meta: { platformAdmin: true },
    children: [
      { path: '', redirect: { name: 'AdminUsers' } },
      { path: 'users', name: 'AdminUsers', component: AdminUsers },
      { path: 'appliances', name: 'AdminAppliances', component: AdminAppliances },
      { path: 'bundles', name: 'AdminBundles', component: AdminBundles },
    ],
  },
  { path: '/:pathMatch(.*)*', name: 'NotFound', component: NotFound }
];

const router = createRouter({
  history: createWebHistory(),
  routes
});

router.beforeEach(async (to) => {
  const { isAuthenticated, isInitialized, init } = useAuth()

  // Attempt cookie-based token refresh on first navigation
  if (!isInitialized.value) {
    await init()
  }

  // Public routes are always accessible
  if (to.meta.public) return

  // Require authentication for all other routes
  if (!isAuthenticated.value) {
    if (to.name === 'Enroll' || to.name === 'ApplianceLogin') savePendingEnroll(to.name, to.query)
    return { name: 'Login' }
  }

  // The admin pages are only shown to platform admins. The admin endpoints
  // check this themselves; this just keeps everyone else off empty pages.
  if (to.meta.platformAdmin) {
    const user = await loadCurrentUser()
    if (!user?.platformAdmin) return { name: 'Home' }
  }
})

export default router;
