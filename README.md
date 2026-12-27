# Cloud UI

This UI is the frontend for `cloud-user-registry`: account registration and
login, switching between the Groups a user belongs to, managing the
currently active Group's members, and handling invitations.

For the look and feel (dark mode colours, type, components and motion), see
[DESIGN.md](DESIGN.md).

## Development

> npm install
>
> npm run dev

Then open http://localhost:5174/ and log in with your Humi Cloud account.

The development server serves the UI from your working copy and forwards the
API paths (and `/docs`) to `https://cloud.humi.kaese.space`, so no local nginx
or services are needed. The paths are listed in `vite.config.js`; a new service
behind the cloud ingress has to be added there too.

**This is the real Humi Cloud**: everything you create, change or delete in the
local UI happens there.

To use another server, e.g. one you run locally, set `CLOUD_URL`:

```powershell
$env:CLOUD_URL = 'http://localhost:8080'; npm run dev
```

## Architecture

Same shape as [huemie-ui](../huemie-ui): Vue 3 + Vite SPA, `vue-router` for
routing, `axios` for API calls, built and served from an nginx container
(see `Dockerfile`). Auth follows the same use-token/refresh-token cookie
pattern (`src/composables/useAuth.js`) - the one difference is that
`cloud-user-registry`'s use token also carries a `groupId`, so `useAuth`
additionally exposes `currentGroupId` and a `selectGroup(groupId)` action
for switching which Group is active (see `src/Groups.vue`).
