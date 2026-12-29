// Intentionally off on Spark. Set only a PUBLIC reCAPTCHA Enterprise site key
// here after the App Check-protected callable has been deployed.
const siteKey = '';
export const aiEnabled = Boolean(siteKey);
let client;

async function connect() {
  const [{ app }, check, functions] = await Promise.all([
    import('./firebase.js'),
    import('https://www.gstatic.com/firebasejs/10.12.2/firebase-app-check.js'),
    import('https://www.gstatic.com/firebasejs/10.12.2/firebase-functions.js'),
  ]);
  check.initializeAppCheck(app, {
    provider: new check.ReCaptchaEnterpriseProvider(siteKey),
    isTokenAutoRefreshEnabled: true,
  });
  return functions.httpsCallable(functions.getFunctions(app, 'us-central1'), 'dictionaryContext');
}

export async function requestContext(word) {
  if (!aiEnabled) throw new Error('AI is disabled.');
  client ??= connect();
  const result = await (await client)({ word });
  return result.data.text;
}
