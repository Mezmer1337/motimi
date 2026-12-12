// У каждого сайта свой случайный идентификатор браузера. Данные корзины не используются.
(() => {
  if (!/^https?:$/.test(location.protocol) || navigator.globalPrivacyControl || navigator.doNotTrack === "1") return;
  const endpoint = document.currentScript.dataset.endpoint || "/api/visits";
  const key = "motimi_visits_v1";
  function record() {
    if (document.visibilityState !== "visible") return;
    document.removeEventListener("visibilitychange", record);
    let id = "";
    try {
      const saved = JSON.parse(localStorage.getItem(key) || "null");
      if (saved?.expires > Date.now() && /^[a-f0-9]{32}$/.test(saved.id)) {
        id = saved.id;
      } else {
        const value = crypto.randomUUID().replaceAll("-", "");
        localStorage.setItem(key, JSON.stringify({ id: value, expires: Date.now() + 30 * 86400000 }));
        id = value;
      }
    } catch {
      // Без локального хранилища учитываем только просмотр.
    }
    fetch(endpoint, {
      method: "POST",
      credentials: "omit",
      referrerPolicy: "strict-origin",
      keepalive: true,
      body: id || "view",
    }).catch(() => {});
  }
  document.addEventListener("visibilitychange", record);
  record();
})();
