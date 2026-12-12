"use strict";
(() => {
  const pictures = readPictures();
  const catalog = {
    products: [
      {
        id: "kotik",
        name: "Большой котик",
        price: 3500,
        description: "Пушистый котик из плюшевой пряжи, ~10 см",
        accessories: true,
      },
      {
        id: "keychain",
        name: "Маленький брелок",
        price: 1500,
        description: "Вязаный котик на кольце с короткой цепочкой, ~5 см",
        accessories: false,
      },
    ],
    accessories: [
      {
        id: "hat",
        name: "Новогодняя шапочка",
        price: 1500,
        defaultColor: "hat-red",
        extraColors: [
          {
            id: "hat-red",
            name: "Красный",
            hex: "#b81f2c",
          },
        ],
      },
      {
        id: "bow",
        name: "Бантик",
        price: 1500,
        defaultColor: "dolce-pink",
        extraColors: [],
      },
      {
        id: "flower",
        name: "Цветочек",
        price: 1500,
        defaultColor: "dolce-gray",
        extraColors: [],
      },
    ],
    colors: [
      {
        id: "dolce-pink",
        name: "Розовый (Dolce)",
        hex: "#f3b2bd",
      },
      {
        id: "dolce-black",
        name: "Чёрный (Dolce)",
        hex: "#1c1b1f",
      },
      {
        id: "dolce-gray",
        name: "Серый (Dolce)",
        hex: "#767a82",
      },
      {
        id: "white",
        name: "Белый",
        hex: "#f4f1ea",
      },
    ],
  };
  const esc = (s) =>
    String(s ?? "").replace(
      /[&<>"']/g,
      (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
    );

  // Посадка аксессуаров на фото котика (координаты в пикселях kotik-pink.webp)
  // Шапочка — по центру макушки между ушами, бантик и цветок — у основания правого уха
  const ACCESSORY_LAYOUT = {
    hat: { cx: 510, bottom: 365, width: 168, rotate: 0 },
    bow: { cx: 640, cy: 356, width: 190, rotate: 8 },
    flower: { cx: 612, cy: 372, width: 165, rotate: 0 },
  };
  // Порядок отрисовки: шапочка под бантиком и цветком
  const ACCESSORY_ORDER = ["hat", "flower", "bow"];

  const imgCache = new Map();
  function loadImage(src) {
    if (!imgCache.has(src)) {
      imgCache.set(
        src,
        new Promise((resolve, reject) => {
          const img = new Image();
          img.onload = () => resolve(img);
          img.onerror = () => reject(new Error("Не удалось загрузить " + src));
          img.src = pictures[src];
        }),
      );
    }
    return imgCache.get(src);
  }

  function pixels(img) {
    const c = document.createElement("canvas");
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);
    return ctx.getImageData(0, 0, c.width, c.height);
  }

  function hexToRgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  // Светлая пряжа → мордочку вышиваем чёрными нитками
  function isLightColor(hex) {
    const [r, g, b] = hexToRgb(hex);
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.6;
  }

  // Накладывает цвет на фактуру: k < 1 — тени, k > 1 — блики (уходят к белому мягко)
  function shadeChannel(c, k) {
    if (k <= 1) return c * k;
    return c + (255 - c) * Math.min((k - 1) * 0.55, 1);
  }

  class Layer {
    constructor(base, masks) {
      this.base = pixels(base);
      this.w = this.base.width;
      this.h = this.base.height;
      this.masks = Object.fromEntries(Object.entries(masks).map(([k, img]) => [k, pixels(img).data]));
    }
  }

  // Аксессуар: PNG с прозрачностью + маска перекрашиваемой части
  class AccessoryRenderer {
    static async load(id) {
      const [base, mask, shade] = await Promise.all(
        ["", "_mask", "_shade"].map((s) => loadImage(`${id}${s}.png`)),
      );
      return new AccessoryRenderer(new Layer(base, { mask, shade }));
    }

    constructor(layer) {
      this.layer = layer;
      this.cache = new Map();
    }

    render(hex) {
      if (this.cache.has(hex)) return this.cache.get(hex);
      const { base, w, h, masks } = this.layer;
      const out = new ImageData(new Uint8ClampedArray(base.data), w, h);
      const d = out.data;
      const [cr, cg, cb] = hexToRgb(hex);
      for (let i = 0; i < d.length; i += 4) {
        const m = masks.mask[i] / 255;
        if (m === 0 || d[i + 3] === 0) continue;
        const k = 0.32 + 0.86 * (masks.shade[i] / 255);
        d[i] = d[i] * (1 - m) + shadeChannel(cr, k) * m;
        d[i + 1] = d[i + 1] * (1 - m) + shadeChannel(cg, k) * m;
        d[i + 2] = d[i + 2] * (1 - m) + shadeChannel(cb, k) * m;
      }
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      c.getContext("2d").putImageData(out, 0, 0);
      if (this.cache.size > 5) this.cache.clear();
      this.cache.set(hex, c);
      return c;
    }
  }

  // Рисует итоговую картинку: игрушка + выбранные аксессуары
  function compose(canvas, toyImage, accessories = []) {
    canvas.width = toyImage.width;
    canvas.height = toyImage.height;
    const ctx = canvas.getContext("2d");
    ctx.putImageData(toyImage, 0, 0);
    const sorted = [...accessories].sort(
      (a, b) => ACCESSORY_ORDER.indexOf(a.id) - ACCESSORY_ORDER.indexOf(b.id),
    );
    for (const { id, image } of sorted) {
      const L = ACCESSORY_LAYOUT[id];
      if (!L) continue;
      const scale = L.width / image.width;
      const h = image.height * scale;
      const cy = L.cy ?? L.bottom - h / 2;
      ctx.save();
      ctx.translate(L.cx, cy);
      ctx.rotate((L.rotate * Math.PI) / 180);
      ctx.shadowColor = "rgba(0,0,0,0.25)";
      ctx.shadowBlur = 12;
      ctx.shadowOffsetY = 4;
      ctx.drawImage(image, -L.width / 2, -h / 2, L.width, h);
      ctx.restore();
    }
  }

  // Уменьшенное превью для избранного
  function snapshot(canvas, maxSide = 420) {
    const s = Math.min(1, maxSide / Math.max(canvas.width, canvas.height));
    const c = document.createElement("canvas");
    c.width = Math.round(canvas.width * s);
    c.height = Math.round(canvas.height * s);
    c.getContext("2d").drawImage(canvas, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.82);
  }

  // Для основной коллекции используем готовые снимки, сохраняя фактуру пряжи.
  const photoColors = new Map([
    ["#f3b2bd", "pink"],
    ["#1c1b1f", "black"],
    ["#767a82", "gray"],
    ["#f4f1ea", "white"],
  ]);

  async function productFrame(id, hex) {
    const file = id + "-" + photoColors.get(hex.toLowerCase()) + ".webp";
    return pixels(await loadImage(file));
  }

  const $ = (id) => document.getElementById(id);
  const state = {
    catalog: catalog,
    productId: null,
    colorId: null,
    // id аксессуара -> id цвета (только выбранные)
    accessories: new Map(),
  };

  const accRenderers = {};

  // ---------- вспомогательное ----------
  const product = () => state.catalog.products.find((p) => p.id === state.productId);
  const color = (id) => state.catalog.colors.find((c) => c.id === id);
  const accessory = (id) => state.catalog.accessories.find((a) => a.id === id);
  const priceFormat = new Intl.NumberFormat("ru-RU");
  const money = (price) => priceFormat.format(price) + " ₸";
  function itemPrice(item) {
    const model = state.catalog.products.find((p) => p.id === item.productId);
    return item.accessories.reduce((sum, a) => sum + accessory(a.id).price, model.price);
  }
  // Цвета аксессуара: собственные (например, красный только для шапочки) + общая палитра
  const accColors = (accId) => [...(accessory(accId)?.extraColors || []), ...state.catalog.colors];
  const accColor = (accId, id) => accColors(accId).find((c) => c.id === id);

  function toast(text) {
    const t = $("toast");
    t.textContent = text;
    t.classList.add("show");
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => {
      t.classList.remove("show");
      t.replaceChildren();
    }, 2800);
  }

  function swatches(container, selectedId, onPick, name, list = state.catalog.colors) {
    container.innerHTML = "";
    for (const c of list) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "swatch" + (c.id === selectedId ? " active" : "");
      b.style.setProperty("--c", c.hex);
      b.style.setProperty("--mark", isLightColor(c.hex) ? "#463436" : "#fff");
      b.title = shortColor(c.name);
      b.setAttribute("aria-label", `${name}: ${c.name}`);
      b.setAttribute("aria-pressed", c.id === selectedId);
      b.addEventListener("click", () => {
        onPick(c.id);
        container
          .closest(".builder")
          ?.querySelectorAll(".swatch")
          .forEach((el) => {
            if (el.getAttribute("aria-label") === b.getAttribute("aria-label"))
              el.focus({ preventScroll: true });
          });
      });
      container.append(b);
    }
  }

  const shortColor = (s) => s.replace(/\s*\(Dolce\)$/i, "");
  const icon = (name) => `<svg class="ico" aria-hidden="true"><use href="#${name}"/></svg>`;
  const preferred = { kotik: "dolce-pink", keychain: "dolce-black" };
  const chosen = {};
  function renderTabs() {
    $("productTabs").innerHTML = state.catalog.products
      .map(
        (p) =>
          `<button class="tab${p.id === state.productId ? " active" : ""}" data-type="${p.id}" aria-pressed="${p.id === state.productId}">
    ${icon(p.id === "keychain" ? "chain" : "cat")}${p.id === "keychain" ? "Брелок" : "Котик"}</button>`,
      )
      .join("");
  }
  function renderControls() {
    const p = product(),
      c = color(state.colorId);
    $("productName").textContent = p.name;
    // В магазин переходит только описание выбранной модели.
    const choice = new URLSearchParams({ model: p.id, color: c.id });
    const [extra] = currentItem().accessories;
    if (extra) {
      choice.set("extra", extra.id);
      choice.set("shade", extra.colorId);
    }
    $("buy").hash = "buy&" + choice;
    $("shopCart").hash = "cart&" + choice;
    $("basePrice").textContent = money(p.price);
    $("totalPrice").textContent = money(itemPrice(currentItem()));
    $("productDesc").textContent = p.description.replace(/,\s*~\d+\s*см$/, "");
    $("toySize").textContent = p.id === "kotik" ? "≈ 10 см" : "≈ 5 см";
    $("preview").closest(".stage").dataset.model = p.id;
    $("yarnPicked").textContent = shortColor(c.name);
    swatches(
      $("yarnSwatches"),
      c.id,
      (id) => {
        chosen[p.id] = state.colorId = id;
        update();
      },
      "Цвет пряжи",
    );
    $("faceNote").textContent = isLightColor(c.hex)
      ? "Мордочку вышьем чёрными нитками."
      : "Мордочку вышьем белыми нитками.";
    const hasAcc = p.accessories && state.catalog.accessories.length;
    $("accessoryGroup").hidden = !hasAcc;
    if (hasAcc) renderAccessories();
  }
  function renderAccessories() {
    const list = $("accessoryList");
    const current = [...state.accessories.keys()][0];
    const selected = accessory(current);
    $("accessoryPicked").textContent = selected?.name || "На выбор";
    list.innerHTML = "";
    for (const a of [{ id: "none", name: "Без украшения" }, ...state.catalog.accessories]) {
      const none = a.id === "none";
      if (!none && !ACCESSORY_LAYOUT[a.id]) continue;
      const on = none ? !current : a.id === current;
      const b = document.createElement("button");
      b.type = "button";
      b.className = "acc" + (on ? " on" : "");
      b.setAttribute("aria-pressed", on);
      b.dataset.acc = a.id;
      b.innerHTML =
        (none
          ? '<svg class="ico" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M6 18 18 6"/></svg>'
          : `<canvas width="110" height="100"></canvas>`) +
        `<b>${none ? "Нет" : esc(a.name.replace(/^Новогодняя шапочка$/, "Шапочка"))}</b>` +
        `<small>${none ? money(0) : "+" + money(a.price)}</small>`;
      if (!none) {
        const clr = accColor(a.id, state.accessories.get(a.id) || a.defaultColor) || accColors(a.id)[0];
        getAccessory(a.id)
          .then((renderer) => {
            const canvas = b.querySelector("canvas"),
              image = renderer.render(clr.hex),
              scale = Math.min(110 / image.width, 100 / image.height);
            const w = scale * image.width,
              h = scale * image.height;
            canvas.getContext("2d").drawImage(image, (110 - w) / 2, (100 - h) / 2, w, h);
          })
          .catch(() => b.querySelector("canvas").remove());
      }
      b.onclick = () => {
        state.accessories.clear();
        if (!none && !on)
          state.accessories.set(a.id, (accColor(a.id, a.defaultColor) || accColors(a.id)[0]).id);
        update();
        list.querySelector(`[data-acc="${a.id}"]`).focus({ preventScroll: true });
      };
      list.append(b);
    }
    const panel = $("accessoryColors");
    panel.replaceChildren();
    if (selected) {
      const c = accColor(current, state.accessories.get(current));
      panel.innerHTML = `<b>Цвет украшения</b> <span class="picked">${esc(shortColor(c.name))}</span><div class="swatches small"></div>`;
      swatches(
        panel.querySelector(".swatches"),
        c.id,
        (id) => {
          state.accessories.set(current, id);
          update();
        },
        selected.name,
        accColors(current),
      );
    }
  }
  const getAccessory = (id) => (accRenderers[id] ||= AccessoryRenderer.load(id));
  function currentItem() {
    const p = product();
    return {
      productId: p.id,
      colorId: state.colorId,
      accessories: p.accessories ? Array.from(state.accessories, ([id, colorId]) => ({ id, colorId })) : [],
    };
  }
  let drawToken = 0;
  async function draw() {
    const token = ++drawToken;
    const p = product(),
      canvas = $("preview"),
      c = color(state.colorId),
      item = currentItem();
    $("like").disabled = $("zoom").disabled = $("downloadPhoto").disabled = true;
    $("stageLoading").hidden = canvas.dataset.photo === p.id;
    try {
      const frame = await productFrame(p.id, c.hex);
      const layers = await Promise.all(
        item.accessories.map(async ({ id, colorId }) => ({
          id,
          image: (await getAccessory(id)).render(accColor(id, colorId).hex),
        })),
      );
      if (token !== drawToken) return;
      compose(canvas, frame, layers);
      canvas.parentNode.classList.toggle(
        "with-hat",
        layers.some((a) => a.id === "hat"),
      );
      canvas.setAttribute(
        "aria-label",
        [p.name, shortColor(c.name), ...item.accessories.map((a) => accessory(a.id).name)].join(", "),
      );
      canvas.dataset.photo = p.id;
      $("stageLoading").hidden = true;
      $("like").disabled = $("zoom").disabled = $("downloadPhoto").disabled = false;
    } catch (e) {
      if (token !== drawToken) return;

      $("stageLoading").hidden = false;
      $("stageLoading").innerHTML = '<button class="btn" id="reloadPhoto">Загрузить фото ещё раз</button>';
      $("reloadPhoto").onclick = () => location.reload();
    }
  }
  function update() {
    renderControls();
    draw();
    document.dispatchEvent(new Event("modelchange"));
  }
  function selectProduct(id) {
    state.productId = id;
    state.colorId = chosen[id] || color(preferred[id])?.id || state.catalog.colors[0].id;
    renderTabs();
    update();
  }
  function bindShop() {
    $("productTabs").onclick = (e) => {
      const tab = e.target.closest("button[data-type]");
      if (tab) {
        selectProduct(tab.dataset.type);
        $("productTabs").querySelector(".active").focus({ preventScroll: true });
      }
    };
    const lightbox = $("lightbox");
    $("preview").onclick = $("zoom").onclick = () => {
      if ($("zoom").disabled) return;
      $("zoomImage").src = $("preview").toDataURL("image/jpeg", 0.96);
      $("zoomImage").alt = $("preview").getAttribute("aria-label");
      lightbox.showModal();
    };
    lightbox.onclick = () => lightbox.close();
    const menu = $("menu"),
      nav = $("nav");
    function setMenu(v) {
      nav.classList.toggle("open", v);
      menu.setAttribute("aria-expanded", v);
      menu.innerHTML = v
        ? icon("x")
        : '<svg class="ico" viewBox="0 0 24 24"><path d="M3 6h18M3 12h18M3 18h18"/></svg>';
    }
    menu.onclick = () => setMenu(!nav.classList.contains("open"));
    document.addEventListener("click", (e) => {
      if (!menu.contains(e.target) && !e.composedPath().includes(menu) && nav.classList.contains("open"))
        setMenu(false);
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && nav.classList.contains("open")) {
        setMenu(false);
        menu.focus();
      }
    });
  }
  // ---------- описание модели ----------
  function describe(item) {
    const c = color(item.colorId);
    const acc = (item.accessories || [])
      .map((a) => `${accessory(a.id)?.name || a.id} (${shortColor(accColor(a.id, a.colorId)?.name || "—")})`)
      .join(", ");
    return `Пряжа: ${esc(shortColor(c?.name || "—"))}${acc ? `<br>${esc(acc)}` : ""}`;
  }

  function validItem(i) {
    if (
      !i ||
      !color(i.colorId) ||
      !Array.isArray(i.accessories) ||
      typeof i.preview !== "string" ||
      !i.preview.startsWith("data:image/jpeg;base64,")
    )
      return false;
    const p = state.catalog.products.find((p) => p.id === i.productId);
    return (
      !!p &&
      i.accessories.length <= (p.accessories ? 1 : 0) &&
      i.accessories.every((a) => a && accessory(a.id) && accColor(a.id, a.colorId))
    );
  }
  function showVariant(i) {
    chosen[i.productId] = i.colorId;
    state.accessories = new Map(i.accessories.map((a) => [a.id, a.colorId]));
    selectProduct(i.productId);
    $("constructor").scrollIntoView({ block: "start" });
    $("productTabs").querySelector(".active").focus({ preventScroll: true });
  }
  function downloadImage() {
    if ($("zoom").disabled) return;
    const a = document.createElement("a");
    a.download =
      "motimi-" +
      state.productId +
      "-" +
      state.colorId +
      [...state.accessories].map(([id, clr]) => "-" + id + "-" + clr).join("") +
      ".jpg";
    a.href = $("preview").toDataURL("image/jpeg", 0.96);
    a.click();
  }
  function renderGallery() {
    $("galleryPrice").textContent = money(state.catalog.products.find((p) => p.id === "keychain").price);
    for (const c of state.catalog.colors) {
      const b = document.createElement("button");
      b.className = "variant";
      b.setAttribute("aria-label", "Открыть в конструкторе — брелок, " + shortColor(c.name));
      const img = new Image();
      img.alt = "Вязаный брелок на серебристом кольце с цепочкой";
      img.loading = "lazy";
      img.src = pictures["keychain-" + photoColors.get(c.hex) + ".webp"];
      const label = document.createElement("span");
      label.textContent = shortColor(c.name);
      b.append(img, label);
      b.onclick = () => showVariant({ productId: "keychain", colorId: c.id, accessories: [] });
      $("variants").append(b);
    }
  }
  bindShop();
  selectProduct(state.catalog.products[0].id);
  renderGallery();

  function bindCollection() {
    const key = "motimi_favorites_v1";
    const favorites = new Map();
    const signature = (item) =>
      JSON.stringify([item.productId, item.colorId, ...item.accessories.flatMap((a) => [a.id, a.colorId])]);
    try {
      const saved = JSON.parse(localStorage.getItem(key) || "[]");
      for (const i of saved) {
        if (validItem(i)) favorites.set(signature(i), i);
      }
    } catch {}
    function render() {
      $("savedCount").textContent = favorites.size || "";
      $("savedBtn").setAttribute("aria-label", "Избранное, моделей " + favorites.size);
      $("savedItems").replaceChildren();
      if (!favorites.size) {
        $("savedItems").innerHTML =
          '<div class="empty">' +
          icon("heart") +
          '<b>Здесь будут ваши котики</b><p>Нажмите на сердечко в конструкторе.</p><a class="btn primary" href="#constructor">В конструктор</a></div>';
        $("savedItems").querySelector("a").onclick = () => $("drawer").close();
      }
      for (const [id, i] of favorites) {
        const row = document.createElement("div");
        row.className = "cart-item saved-row";
        const label = state.catalog.products.find((p) => p.id === i.productId).name;
        row.innerHTML =
          '<img alt=""><div class="ci-body"><b>' +
          esc(label) +
          " · " +
          money(itemPrice(i)) +
          "</b><small>" +
          describe(i) +
          '</small><button class="text-btn">В конструктор</button></div><button class="round remove" aria-label="Убрать из избранного">' +
          icon("x") +
          "</button>";
        row.querySelector("img").src = i.preview;
        row.querySelector(".text-btn").onclick = () => {
          $("drawer").close();
          showVariant(i);
        };
        row.querySelector(".remove").onclick = () => {
          favorites.delete(id);
          save();
        };
        $("savedItems").append(row);
      }
      updateLike();
    }
    function save() {
      try {
        localStorage.setItem(key, JSON.stringify([...favorites.values()]));
      } catch {
        toast("Избранное доступно до закрытия страницы");
      }
      render();
    }
    function updateLike() {
      const on = favorites.has(signature(currentItem()));
      $("like").setAttribute("aria-pressed", on);
      $("like").title = on ? "Убрать из избранного" : "Добавить в избранное";
      $("like").setAttribute("aria-label", $("like").title);
    }
    $("like").onclick = () => {
      if ($("zoom").disabled) return;
      const item = currentItem(),
        id = signature(item);
      if (favorites.has(id)) {
        favorites.delete(id);
        toast("Убрано из избранного");
      } else {
        favorites.set(id, { ...item, preview: snapshot($("preview"), 185) });
        toast("Сохранено в избранном");
      }
      save();
    };
    $("savedBtn").onclick = () => $("drawer").showModal();
    $("closeDrawer").onclick = () => $("drawer").close();
    $("drawer").onclick = (e) => {
      if (e.target === $("drawer") && e.clientX < $("drawer").getBoundingClientRect().left)
        $("drawer").close();
    };
    $("downloadPhoto").onclick = (event) => {
      event.stopPropagation();
      downloadImage();
    };
    document.addEventListener("modelchange", updateLike);
    render();
  }
  bindCollection();

  // Ресурсы для отрисовки
  function readPictures() {
    return {
      "bow.png": "img/bow.png",
      "bow_mask.png": "img/bow_mask.png",
      "bow_shade.png": "img/bow_shade.png",
      "flower.png": "img/flower.png",
      "flower_mask.png": "img/flower_mask.png",
      "flower_shade.png": "img/flower_shade.png",
      "hat.png": "img/hat.png",
      "hat_mask.png": "img/hat_mask.png",
      "hat_shade.png": "img/hat_shade.png",
      "keychain-black.webp": "img/keychain-black.webp",
      "keychain-gray.webp": "img/keychain-gray.webp",
      "keychain-pink.webp": "img/keychain-pink.webp",
      "keychain-white.webp": "img/keychain-white.webp",
      "kotik-black.webp": "img/kotik-black.webp",
      "kotik-gray.webp": "img/kotik-gray.webp",
      "kotik-pink.webp": "img/kotik-pink.webp",
      "kotik-white.webp": "img/kotik-white.webp",
    };
  }
})();
