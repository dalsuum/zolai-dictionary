# Security policy

## Supported releases

Security fixes target the current `main` branch. Deploy the matching website and
Firestore rules together. Older clients that read legacy configuration or rely
on an email list are unsupported.

## Report privately

Use [GitHub private vulnerability reporting](https://github.com/dalsuum/zolai-dictionary/security/advisories/new)
when available. Otherwise, [contact the maintainer](https://github.com/dalsuum)
through a private channel listed on the profile. If neither is available, open
an issue asking for a private contact channel without describing the problem.

Include the affected revision or page, expected behavior, actual behavior,
impact, and minimal steps using synthetic data in a local emulator. Redact
personal information. Never include credentials, session tokens, service
account JSON, private audit entries, or real search histories. Do not test
against other people's accounts or modify production data.

The maintainer will review reports privately, assess scope, coordinate a fix
and verify the release before discussing details publicly. Please allow time
for that process before disclosure.

## Security boundaries

- Only published dictionary text and revision metadata belong in
  `dictionaryEdits`. Everything typed into a dictionary field is public.
- A verified Google sign-in needs the Firebase `admin: true` custom claim
  to publish. A server timestamp and a private audit entry tied to the
  authenticated UID are required in the same atomic write.
- The legacy collections are closed to all clients. Never restore earlier
  rules to recover access. Restore the claim with trusted Admin SDK access.
- AI is disabled on Spark. Only the optional backend may use the OpenRouter
  credential. The Firebase web app identifiers are public configuration.
- The admin page has no analytics. The public site sends counts only to a
  sandboxed Google Analytics frame with analytics and ad storage denied.
  Network services can still receive connection metadata. Nonessential
  metrics are skipped for Global Privacy Control and Do Not Track signals.

## If a provider key was previously saved

Revoke it in [OpenRouter](https://openrouter.ai/settings/keys), review usage,
and investigate unexpected charges. Restricting Firestore and clearing local
storage cannot invalidate previously copied keys. Keep any replacement in
Secret Manager and bind it only to the function that uses it. If an admin
account is affected, remove the role, revoke refresh tokens and review the
private audit trail. Existing ID tokens may remain valid until expiration.
