// Purge legacy values before boot, even when Firebase or the network is unavailable.
for (const name of ['ai_api_key', 'ai_model', 'ga_measurement_id']) {
  try { localStorage.removeItem(name); } catch { /* Storage is disabled. */ }
}
