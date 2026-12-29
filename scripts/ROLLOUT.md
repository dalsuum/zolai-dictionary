# Production rollout

The target is `zolai-dictionary`. Keep the existing Hosting service account
limited to Hosting. Run the one-time migration from a trusted operator session
using Application Default Credentials with Firebase Authentication and Firestore
administration permissions. Use Node 22 or newer. Never commit credentials.

1. Verify the existing owner's enabled Google account in Firebase Authentication.
   Supply that exact address privately as `ADMIN_EMAIL` in the operator shell.
   On a shared terminal, use `read -rs ADMIN_EMAIL && export ADMIN_EMAIL`.
2. Pause admin edits. Run the check before granting access or publishing rules.
   Review the deployed rules and confirm existing protected collections are
   covered. The script refuses to overwrite published corrections.
3. Apply and verify the migration. It preserves unrelated claims, copies only
   dictionary fields and writes one private import audit per change. It never
   fetches the legacy API key. Keep the originals for private recovery.
4. Publish the tested rules, check again for late edits, then release Hosting.
   Do not deploy functions on Spark.

```sh
npm ci --prefix functions --ignore-scripts
node functions/ops/rollout.mjs check
node functions/ops/rollout.mjs apply
node functions/ops/rollout.mjs verify
npx -y firebase-tools@latest deploy --project zolai-dictionary --only firestore:rules
node functions/ops/rollout.mjs verify
unset ADMIN_EMAIL
```

Pushing the release to main deploys Hosting. Alternatively run
`npx -y firebase-tools@latest deploy --project zolai-dictionary --only hosting`.
Sign out and back in for a new ID token. Confirm anonymous lookup and
admin access. If data differs, reconcile it privately before publishing.
Roll forward with corrected rules. Do not reopen the legacy collections.
Revoke any previously saved OpenRouter key separately.

## Optional future AI rollout

This is a separate release requiring a billed Firebase project. Configure
App Check with reCAPTCHA Enterprise for the web app. Store a new restricted
key using `npx -y firebase-tools@latest functions:secrets:set OPENROUTER_API_KEY --project zolai-dictionary`.
Deploy only `functions:dictionaryContext` after installing dependencies.
The callable requires valid App Check, accepts a dictionary headword only,
uses a fixed server-selected model, and caps upstream attempts at 50 per
UTC day across the project. Configure provider limits as well.

Before enabling the browser client, allow the deployed function and the
required reCAPTCHA Enterprise origins in the Hosting content security policy.
Set the public site key in `app/context.js`, replace the Spark-off test with
a check for that configuration and test on a preview domain. Do not paste an
OpenRouter credential into browser code or Firestore.
