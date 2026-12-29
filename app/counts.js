// Loaded only in the sandbox. Never spread event data into the analytics API.
if (window.parent !== window) {
  const measurement = 'G-8V1ZP81ZVT';
  window.dataLayer = [];
  function gtag() { window.dataLayer.push(arguments); }
  gtag('consent', 'default', {
    ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied',
    analytics_storage: 'denied',
  });
  gtag('js', new Date());
  gtag('config', measurement, {
    send_page_view: false,
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
    page_location: 'https://zolai-dictionary.web.app/',
    page_referrer: '',
    page_title: 'Zolai Dictionary',
  });
  window.addEventListener('message', event => {
    if (event.source !== window.parent || event.origin !== location.origin) return;
    const count = value => Number.isSafeInteger(value) && value >= 0 && value <= 10000;
    const { searches, views } = event.data ?? {};
    if (count(searches) && count(views) && (searches || views)) {
      gtag('event', 'dictionary_usage', { search_count: searches, view_count: views });
    }
  });
  const tag = document.createElement('script');
  tag.async = true;
  tag.src = 'https://www.googletagmanager.com/gtag/js?id=' + measurement;
  document.head.appendChild(tag);
}
