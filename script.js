const API_BASE_URL =
  new URLSearchParams(window.location.search).get("api") ||
  localStorage.getItem("otp_master_api") ||
  "https://otp-master-backend-1.onrender.com";

let authToken = localStorage.getItem("otp_master_token") || "";
let currentUser = null;
let walletBalance = 0;
let buyMode = "number";
let catalogData = { numbers: [], emails: [] };
let selectedServiceId = null;

// Part 2 State
let favoriteServiceIds = new Set(JSON.parse(localStorage.getItem("otp_master_favs") || "[]"));
let showFavoritesOnly = false;
let soundAlertEnabled = localStorage.getItem("otp_master_sound") !== "false";
let activeOrdersList = [];
let knownReceivedOtpIds = new Set();
let hasLoadedInitialOrders = false;
let pendingCancelOrder = null;
let orderServiceMap = JSON.parse(localStorage.getItem("otp_master_order_svc_map") || "{}");

// Auto Clicker State
let autoClickerActive = false;
let autoClickerTargetCount = 1;
let autoClickerBoughtCount = 0;
let autoClickerAttempts = 0;
let autoClickerTimeout = null;

// Part 3 State: History & Auto-Detect QR
let allHistoryOrders = [];
let currentHistoryTab = "numbers";
let qrCountdownTimer = null;
let qrAutoPollTimer = null;
let qrActiveSession = null;

// Timers
let activePollTimer = null;
let countdownTicker = null;

const HOT_KEYWORDS = [
  "whatsapp", "telegram", "zomato", "swiggy", "blinkit", "bigbasket",
  "flipkart", "gmail", "google", "instagram", "amazon", "yahoo", "meesho", "zepto"
];

function isHotService(serviceName) {
  const s = String(serviceName || "").toLowerCase();
  return HOT_KEYWORDS.some((kw) => s.includes(kw));
}

function getBrandStyle(serviceName) {
  const s = String(serviceName || "").toLowerCase();
  if (s.includes("bigbasket")) return { label: "bb", bg: "#84c225" };
  if (s.includes("zomato")) return { label: "Z", bg: "#e23744" };
  if (s.includes("swiggy")) return { label: "S", bg: "#fc8019" };
  if (s.includes("blinkit")) return { label: "b", bg: "#e6b800" };
  if (s.includes("zepto")) return { label: "Zp", bg: "#7c3aed" };
  if (s.includes("flipkart")) return { label: "F", bg: "#2874f0" };
  if (s.includes("whatsapp")) return { label: "WA", bg: "#25d366" };
  if (s.includes("telegram")) return { label: "TG", bg: "#229ed9" };
  if (s.includes("instagram")) return { label: "IG", bg: "#e1306c" };
  if (s.includes("google") || s.includes("gmail")) return { label: "G", bg: "#ea4335" };
  if (s.includes("yahoo")) return { label: "Y!", bg: "#6001d2" };
  if (s.includes("uber")) return { label: "U", bg: "#111827" };
  if (s.includes("amazon")) return { label: "a", bg: "#ff9900" };
  if (s.includes("meesho")) return { label: "M", bg: "#9f2089" };
  const initials = String(serviceName || "OT").replace(/[^a-zA-Z0-9]/g, "").slice(0, 2).toUpperCase() || "OT";
  return { label: initials, bg: "#0bb864" };
}

function getCountryFlag(code) {
  const c = String(code || "IN").toUpperCase();
  if (c === "IN") return "🇮🇳 In";
  if (c === "US") return "🇺🇸 Us";
  if (c === "UK" || c === "GB") return "🇬🇧 Uk";
  if (c === "ZA") return "🇿🇦 Za";
  if (c === "ID") return "🇮🇩 Id";
  if (c === "PH") return "🇵🇭 Ph";
  if (c === "RU") return "🇷🇺 Ru";
  return `🌐 ${c}`;
}

function parseServerTag(serviceName) {
  const match = String(serviceName || "").match(/\[(S\d+)\]/i);
  const tag = match ? match[1].toUpperCase() : "S1";
  const cleanName = String(serviceName || "").replace(/\s*\[S\d+\]/i, "").trim();
  return { cleanName, tag };
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function showToast(message, type = "success") {
  const container = document.getElementById("toastContainer");
  if (!container) return;
  const el = document.createElement("div");
  el.className = `toast-item ${type === "error" ? "error" : type === "info" ? "info" : ""}`;
  const icon = type === "error" ? "✕" : type === "info" ? "⏳" : "✓";
  el.innerHTML = `<span>${icon}</span><span>${escapeHtml(message)}</span>`;
  container.appendChild(el);
  setTimeout(() => {
    el.style.opacity = "0";
    el.style.transform = "translateY(-8px)";
    setTimeout(() => el.remove(), 220);
  }, 3200);
}

function showComingSoon(featureName) {
  closeSidebar();
  showToast(`${featureName} — Coming Soon!`, "info");
}

// SOUND ALERT
function playOtpSound() {
  if (!soundAlertEnabled) return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    [880, 1174.66].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + i * 0.14);
      gain.gain.setValueAtTime(0.18, now + i * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.14 + 0.25);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.14);
      osc.stop(now + i * 0.14 + 0.26);
    });
  } catch {
    // Ignore autoplay restriction
  }
}

function initSoundToggleUI() {
  const toggle = document.getElementById("soundAlertToggle");
  const label = document.getElementById("soundToggleLabel");
  if (toggle) toggle.checked = soundAlertEnabled;
  if (label) label.textContent = soundAlertEnabled ? "🔊 SOUND ON" : "🔇 SOUND OFF";
}

function toggleSoundAlert(isOn) {
  soundAlertEnabled = Boolean(isOn);
  localStorage.setItem("otp_master_sound", String(soundAlertEnabled));
  initSoundToggleUI();
  if (soundAlertEnabled) {
    playOtpSound();
    showToast("OTP Sound Alert ON");
  } else {
    showToast("OTP Sound Alert OFF", "info");
  }
}

// THEME TOGGLE
function initTheme() {
  const saved = localStorage.getItem("otp_master_theme") || "dark";
  applyTheme(saved);
}

function applyTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  localStorage.setItem("otp_master_theme", theme);
  const moon = document.getElementById("themeIconMoon");
  const sun = document.getElementById("themeIconSun");
  if (moon && sun) {
    moon.classList.toggle("hidden", theme === "light");
    sun.classList.toggle("hidden", theme !== "light");
  }
}

function toggleTheme() {
  const current = document.documentElement.getAttribute("data-theme") || "dark";
  applyTheme(current === "dark" ? "light" : "dark");
}

// SIDEBAR
function openSidebar() {
  document.getElementById("sidebarDrawer")?.classList.add("open");
  document.getElementById("sidebarBackdrop")?.classList.remove("hidden");
}

function closeSidebar() {
  document.getElementById("sidebarDrawer")?.classList.remove("open");
  document.getElementById("sidebarBackdrop")?.classList.add("hidden");
}

// API HELPER
async function apiRequest(path, options = {}) {
  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {}),
  };
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }
  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== "/api/auth/login" && path !== "/api/auth/admin-magic") {
    handleLogout(true);
    throw new Error("Session expired. Please login again.");
  }
  if (!res.ok || data.success === false) {
    throw new Error(data.message || "Request failed");
  }
  return data;
}

// AUTH
function switchAuthTab(tab) {
  document.getElementById("tabLoginBtn")?.classList.toggle("active", tab === "login");
  document.getElementById("tabSignupBtn")?.classList.toggle("active", tab === "signup");
  document.getElementById("loginForm")?.classList.toggle("hidden", tab !== "login");
  document.getElementById("signupForm")?.classList.toggle("hidden", tab !== "signup");
}

async function handleLogin(e) {
  e.preventDefault();
  const email = document.getElementById("loginEmail").value.trim();
  const password = document.getElementById("loginPassword").value;
  const btn = document.getElementById("loginSubmitBtn");
  btn.disabled = true;
  try {
    const res = await apiRequest("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    authToken = res.access_token;
    localStorage.setItem("otp_master_token", authToken);
    currentUser = res.user;
    updateBalanceUI(res.wallet?.balance ?? 0);
    enterAppShell();
    showToast("Welcome back to OTP MASTER!");
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    btn.disabled = false;
  }
}

async function handleSignup(e) {
  e.preventDefault();
  const full_name = document.getElementById("signupName").value.trim();
  const email = document.getElementById("signupEmail").value.trim();
  const password = document.getElementById("signupPassword").value;
  const btn = document.getElementById("signupSubmitBtn");
  btn.disabled = true;
  try {
    await apiRequest("/api/auth/signup", {
      method: "POST",
      body: JSON.stringify({ full_name, email, password }),
    });
    const loginRes = await apiRequest("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    authToken = loginRes.access_token;
    localStorage.setItem("otp_master_token", authToken);
    currentUser = loginRes.user;
    updateBalanceUI(loginRes.wallet?.balance ?? 0);
    enterAppShell();
    showToast("Account created successfully!");
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    btn.disabled = false;
  }
}

async function tryAdminMagicLink() {
  const params = new URLSearchParams(window.location.search);
  const adminKey = params.get("admin");
  if (!adminKey) return false;
  try {
    const res = await apiRequest("/api/auth/admin-magic", {
      method: "POST",
      body: JSON.stringify({ admin_key: adminKey }),
    });
    authToken = res.access_token;
    localStorage.setItem("otp_master_token", authToken);
    currentUser = res.user;
    updateBalanceUI(res.wallet?.balance ?? 0);
    window.history.replaceState({}, document.title, window.location.pathname);
    enterAppShell();
    showToast("Admin session activated!");
    return true;
  } catch (err) {
    showToast(err.message, "error");
    return false;
  }
}

function handleLogout(silent = false) {
  stopAutoClicker();
  stopQrMonitoring();
  authToken = "";
  currentUser = null;
  localStorage.removeItem("otp_master_token");
  if (activePollTimer) clearInterval(activePollTimer);
  if (countdownTicker) clearInterval(countdownTicker);
  closeSidebar();
  document.getElementById("appShell")?.classList.add("hidden");
  document.getElementById("authScreen")?.classList.remove("hidden");
  if (!silent) showToast("Logged out successfully");
}

function updateBalanceUI(balance) {
  walletBalance = Number(balance || 0);
  const formatted = walletBalance.toFixed(2);
  const headerBal = document.getElementById("headerBalanceText");
  const statBal = document.getElementById("statAvailableBalance");
  if (headerBal) headerBal.textContent = formatted;
  if (statBal) statBal.textContent = `₹${formatted}`;
}

function syncUserIdentityUI(profile) {
  if (!profile) return;
  currentUser = profile;
  const email = profile.email || "user@otpmaster.in";
  const rawName = (profile.full_name || email.split("@")[0] || "USER").trim();
  const firstName = rawName.split(/\s+/)[0].toUpperCase();

  const badge = document.getElementById("welcomeUserBadge");
  if (badge) badge.textContent = `HEY ${firstName}`;

  const emailEl = document.getElementById("sidebarUserEmail");
  if (emailEl) emailEl.textContent = email;

  const avatarEl = document.getElementById("sidebarAvatar");
  if (avatarEl) avatarEl.textContent = rawName.slice(0, 2).toUpperCase();

  const profEmail = document.getElementById("profileEmailInput");
  const profName = document.getElementById("profileNameInput");
  if (profEmail) profEmail.value = email;
  if (profName) profName.value = profile.full_name || "";

  const adminBtn = document.getElementById("adminNavBtn");
  if (adminBtn) adminBtn.classList.toggle("hidden", profile.role !== "admin");
}

// NAVIGATION
function navigateTo(pageId) {
  closeSidebar();
  if (pageId !== "buy" && autoClickerActive) {
    stopAutoClicker();
  }
  document.querySelectorAll(".page-view").forEach((sec) => sec.classList.add("hidden"));
  const target = document.getElementById(`page-${pageId}`);
  if (target) target.classList.remove("hidden");

  document.querySelectorAll(".sidebar-nav .nav-item").forEach((btn) => {
    btn.classList.toggle("active", btn.getAttribute("data-page") === pageId);
  });

  if (pageId === "dashboard") loadDashboardData();
  if (pageId === "buy") {
    loadServicesCatalog();
    refreshActiveOrders(false);
  }
  if (pageId === "recharge") closeUpiForm();
  if (pageId === "orders") loadOrdersHistory();
  if (pageId === "transactions") loadWalletData();
  if (pageId === "updates") loadUpdatesPage();
  if (pageId === "admin") loadAdminPanel();
}

async function enterAppShell() {
  document.getElementById("authScreen")?.classList.add("hidden");
  document.getElementById("appShell")?.classList.remove("hidden");
  initSoundToggleUI();
  if (currentUser) syncUserIdentityUI(currentUser);
  await Promise.all([loadDashboardData(), loadServicesCatalog()]);
  startActiveOrdersPolling();
  startCountdownTicker();
}

// DASHBOARD
async function loadDashboardData() {
  try {
    const [dashRes, walletRes, ordersRes] = await Promise.all([
      apiRequest("/api/dashboard"),
      apiRequest("/api/wallet").catch(() => ({ transactions: [] })),
      apiRequest("/api/orders").catch(() => ({ orders: [] })),
    ]);

    if (dashRes.profile) syncUserIdentityUI(dashRes.profile);
    if (dashRes.wallet) updateBalanceUI(dashRes.wallet.balance);

    const txs = walletRes.transactions || [];
    const totalRecharge = txs
      .filter((t) => t.type === "credit" || t.type === "deposit" || t.type === "recharge")
      .reduce((sum, t) => sum + Number(t.amount || 0), 0);

    const allOrders = ordersRes.orders || dashRes.recent_orders || [];
    const totalOtpBought = allOrders.filter((o) => o.status !== "cancelled").length;

    const statRec = document.getElementById("statTotalRecharge");
    const statOtp = document.getElementById("statTotalOtpBought");
    if (statRec) statRec.textContent = `₹${totalRecharge.toFixed(2)}`;
    if (statOtp) statOtp.textContent = String(totalOtpBought);

    const updatesCount = (dashRes.updates || []).length;
    const notifBadge = document.getElementById("notifBadge");
    if (notifBadge) notifBadge.textContent = String(updatesCount || 1);
  } catch (err) {
    console.error("Dashboard load error:", err.message);
  }
}

// SERVICES & BUY FLOW
async function loadServicesCatalog() {
  try {
    const res = await apiRequest("/api/services");
    catalogData.numbers = res.numbers || [];
    catalogData.emails = res.emails || [];

    const searchInput = document.getElementById("serviceSearchInput");
    if (searchInput) {
      const count = buyMode === "number" ? catalogData.numbers.length : catalogData.emails.length;
      searchInput.placeholder = `Search ${count} services...`;
    }

    renderTopServicesOverview();
    renderServiceCatalog();
  } catch (err) {
    console.error("Services load error:", err.message);
  }
}

function renderTopServicesOverview() {
  const container = document.getElementById("topServicesList");
  if (!container) return;

  const hotFirst = [
    ...catalogData.numbers.filter((i) => isHotService(i.service)),
    ...catalogData.numbers.filter((i) => !isHotService(i.service)),
  ];
  const items = hotFirst.slice(0, 8);

  if (items.length === 0) {
    container.innerHTML = `<div class="empty-sub">No services available right now.</div>`;
    return;
  }

  container.innerHTML = items
    .map((item) => {
      const brand = getBrandStyle(item.service);
      const { cleanName, tag } = parseServerTag(item.service);
      return `
        <div class="top-service-row" onclick="quickSelectService('${escapeHtml(item.id)}')">
          <div class="svc-brand-badge" style="background:${brand.bg}">${escapeHtml(brand.label)}</div>
          <div class="svc-row-info">
            <div class="svc-row-top">
              <span class="svc-row-name">${escapeHtml(cleanName)}</span>
              <span class="svc-row-price">₹${Number(item.price).toFixed(2)}</span>
            </div>
            <div class="svc-row-meta">
              <span>${getCountryFlag(item.country)}</span>
              <span>🖥️ ${escapeHtml(tag)}</span>
            </div>
          </div>
          <span class="svc-chevron">›</span>
        </div>
      `;
    })
    .join("");
}

function quickSelectService(serviceId) {
  buyMode = "number";
  selectedServiceId = serviceId;
  document.getElementById("buyModeNumbersBtn")?.classList.add("active");
  document.getElementById("buyModeEmailsBtn")?.classList.remove("active");
  navigateTo("buy");
}

function setBuyMode(mode) {
  stopAutoClicker();
  buyMode = mode;
  selectedServiceId = null;
  document.getElementById("buyModeNumbersBtn")?.classList.toggle("active", mode === "number");
  document.getElementById("buyModeEmailsBtn")?.classList.toggle("active", mode === "email");
  const searchInput = document.getElementById("serviceSearchInput");
  if (searchInput) {
    const count = mode === "number" ? catalogData.numbers.length : catalogData.emails.length;
    searchInput.placeholder = `Search ${count} services...`;
  }
  renderServiceCatalog();
}

function clearServiceSearch() {
  const input = document.getElementById("serviceSearchInput");
  if (input) input.value = "";
  renderServiceCatalog();
}

function toggleFavFilter() {
  showFavoritesOnly = !showFavoritesOnly;
  document.getElementById("favFilterBtn")?.classList.toggle("active", showFavoritesOnly);
  renderServiceCatalog();
}

function toggleFavoriteService(event, serviceId) {
  event.stopPropagation();
  const idStr = String(serviceId);
  if (favoriteServiceIds.has(idStr)) {
    favoriteServiceIds.delete(idStr);
  } else {
    favoriteServiceIds.add(idStr);
  }
  localStorage.setItem("otp_master_favs", JSON.stringify(Array.from(favoriteServiceIds)));
  renderServiceCatalog();
}

function renderServiceCatalog() {
  const container = document.getElementById("serviceCatalogList");
  const buyBtn = document.getElementById("mainBuyBtn");
  const searchInput = document.getElementById("serviceSearchInput");
  const clearBtn = document.getElementById("clearSearchBtn");
  if (!container) return;

  const query = (searchInput?.value || "").trim().toLowerCase();
  if (clearBtn) clearBtn.classList.toggle("hidden", !query);

  const sourceList = buyMode === "number" ? catalogData.numbers : catalogData.emails;
  let filtered = sourceList;

  if (showFavoritesOnly) {
    filtered = filtered.filter((s) => favoriteServiceIds.has(String(s.id)));
  }

  if (query) {
    filtered = filtered.filter((s) => String(s.service || "").toLowerCase().includes(query));
  }

  const sorted = [...filtered].sort((a, b) => {
    const aFav = favoriteServiceIds.has(String(a.id)) ? 1 : 0;
    const bFav = favoriteServiceIds.has(String(b.id)) ? 1 : 0;
    if (bFav !== aFav) return bFav - aFav;
    if (!query) {
      const aHot = isHotService(a.service) ? 1 : 0;
      const bHot = isHotService(b.service) ? 1 : 0;
      if (bHot !== aHot) return bHot - aHot;
    }
    return 0;
  });

  const displayList = sorted.slice(0, 80);

  const selectedItem = sourceList.find((s) => String(s.id) === String(selectedServiceId));
  if (buyBtn) {
    buyBtn.disabled = !selectedItem;
    buyBtn.textContent = selectedItem
      ? `BUY — ₹${Number(selectedItem.price).toFixed(2)}`
      : "BUY";
  }

  if (displayList.length === 0) {
    container.innerHTML = `<div class="empty-box-state"><div class="empty-sub">${
      showFavoritesOnly ? "No favorite services yet. Tap ☆ on any service." : "No matching services found."
    }</div></div>`;
    return;
  }

  container.innerHTML = displayList
    .map((item) => {
      const brand = getBrandStyle(item.service);
      const { cleanName, tag } = parseServerTag(item.service);
      const isSelected = String(item.id) === String(selectedServiceId);
      const isStarred = favoriteServiceIds.has(String(item.id));
      const isHot = isHotService(cleanName);
      const stockLabel = item.stock !== undefined ? `${item.stock} left` : "Instant";

      return `
        <div class="catalog-item-row ${isSelected ? "selected" : ""}" onclick="selectServiceItem('${escapeHtml(item.id)}')">
          <button type="button" class="star-btn ${isStarred ? "starred" : ""}" onclick="toggleFavoriteService(event, '${escapeHtml(item.id)}')" aria-label="Favorite">
            ${isStarred ? "★" : "☆"}
          </button>
          <div class="svc-brand-badge" style="background:${brand.bg}">${escapeHtml(brand.label)}</div>
          <div class="svc-row-info">
            <div class="svc-row-name">${escapeHtml(cleanName)}</div>
            <div class="catalog-meta-line">
              <span class="price-chip-green">₹${Number(item.price).toFixed(2)}</span>
              ${buyMode === "number" ? `<span class="server-chip">${getCountryFlag(item.country)} • 🖥️ ${escapeHtml(tag)}</span>` : ""}
              <span class="stock-chip">${escapeHtml(stockLabel)}</span>
            </div>
          </div>
          <div class="catalog-right-col">
            ${isHot ? `<span class="hot-badge">🔥 HOT</span>` : ""}
            <div class="select-check-circle">✓</div>
          </div>
        </div>
      `;
    })
    .join("");
}

function selectServiceItem(id) {
  selectedServiceId = id;
  renderServiceCatalog();
}

function saveOrderServiceMapping(orderId, serviceId, orderType) {
  if (!orderId || !serviceId) return;
  orderServiceMap[String(orderId)] = { service_id: String(serviceId), order_type: orderType };
  const keys = Object.keys(orderServiceMap);
  if (keys.length > 100) delete orderServiceMap[keys[0]];
  localStorage.setItem("otp_master_order_svc_map", JSON.stringify(orderServiceMap));
}

async function buyByServiceId(orderType, serviceId) {
  const res = await apiRequest("/api/orders/buy", {
    method: "POST",
    body: JSON.stringify({
      order_type: orderType,
      service_id: serviceId,
    }),
  });
  if (res.balance !== undefined) updateBalanceUI(res.balance);
  if (res.order?.id) {
    saveOrderServiceMapping(res.order.id, serviceId, orderType);
  }
  showToast("Number Purchased");
  await refreshActiveOrders(false);
  return res;
}

async function executeSelectedPurchase() {
  if (!selectedServiceId) return;
  const btn = document.getElementById("mainBuyBtn");
  const prevText = btn.textContent;
  btn.disabled = true;
  btn.textContent = "PURCHASING...";
  try {
    await buyByServiceId(buyMode, selectedServiceId);
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    btn.disabled = !selectedServiceId;
    btn.textContent = prevText;
    renderServiceCatalog();
  }
}

// AUTO CLICKER
function updateAutoClickerTarget() {
  const select = document.getElementById("autoClickerTarget");
  autoClickerTargetCount = Math.max(1, Number(select?.value || 1));
}

function toggleAutoClicker(checked) {
  if (checked) {
    if (!selectedServiceId) {
      document.getElementById("autoClickerToggle").checked = false;
      showToast("Pehle koi service select karein", "error");
      return;
    }
    updateAutoClickerTarget();
    autoClickerActive = true;
    autoClickerBoughtCount = 0;
    autoClickerAttempts = 0;
    document.getElementById("autoClickerCard")?.classList.add("active-running");
    updateAutoClickerStatusUI("Starting auto-buy...");
    runAutoClickerCycle();
  } else {
    stopAutoClicker();
    showToast("Auto Clicker stopped", "info");
  }
}

function stopAutoClicker() {
  autoClickerActive = false;
  if (autoClickerTimeout) {
    clearTimeout(autoClickerTimeout);
    autoClickerTimeout = null;
  }
  const toggle = document.getElementById("autoClickerToggle");
  if (toggle) toggle.checked = false;
  document.getElementById("autoClickerCard")?.classList.remove("active-running");
  updateAutoClickerStatusUI("Tap to activate");
}

function updateAutoClickerStatusUI(text) {
  const el = document.getElementById("autoClickerStatus");
  if (el) el.textContent = text;
}

async function runAutoClickerCycle() {
  if (!autoClickerActive || !selectedServiceId) {
    stopAutoClicker();
    return;
  }

  autoClickerAttempts += 1;
  updateAutoClickerStatusUI(
    `Buying (${autoClickerBoughtCount}/${autoClickerTargetCount}) • Try #${autoClickerAttempts}`
  );

  try {
    await buyByServiceId(buyMode, selectedServiceId);
    autoClickerBoughtCount += 1;

    if (autoClickerBoughtCount >= autoClickerTargetCount) {
      showToast(`Auto Clicker done! (${autoClickerBoughtCount} purchased)`);
      stopAutoClicker();
      return;
    }
  } catch (err) {
    const msg = String(err.message || "");
    if (/insufficient|balance|session expired/i.test(msg)) {
      showToast(msg, "error");
      stopAutoClicker();
      return;
    }
    updateAutoClickerStatusUI(`Retrying #${autoClickerAttempts} (${autoClickerBoughtCount}/${autoClickerTargetCount})...`);
  }

  if (autoClickerActive) {
    autoClickerTimeout = setTimeout(runAutoClickerCycle, 2300);
  }
}

// ACTIVE ORDERS
async function refreshActiveOrders(manual = false) {
  try {
    const res = await apiRequest("/api/orders?status=active");
    const activeOrders = res.orders || [];

    for (const ord of activeOrders) {
      await apiRequest(`/api/orders/${ord.id}/check`).catch(() => null);
    }

    const latestRes = await apiRequest("/api/orders");
    const allOrders = latestRes.orders || [];
    const currentActive = allOrders.filter(
      (o) =>
        o.status === "active" ||
        (o.status === "received" && Date.now() - new Date(o.created_at).getTime() < 20 * 60 * 1000)
    );

    let newlyReceivedOtp = false;
    for (const ord of currentActive) {
      if (ord.otp_code) {
        if (hasLoadedInitialOrders && !knownReceivedOtpIds.has(String(ord.id))) {
          newlyReceivedOtp = true;
        }
        knownReceivedOtpIds.add(String(ord.id));
      }
    }
    hasLoadedInitialOrders = true;

    if (newlyReceivedOtp) {
      playOtpSound();
      showToast("New OTP Received!");
    }

    activeOrdersList = currentActive;
    renderActiveOrders(currentActive);
    if (manual) showToast("SMS status checked");
  } catch (err) {
    if (manual) showToast(err.message, "error");
  }
}

function formatRemainingCountdown(order) {
  if (order.status === "received" || order.otp_code) return "RECEIVED";
  const createdMs = new Date(order.created_at).getTime();
  const expiresMs = order.expires_at ? new Date(order.expires_at).getTime() : createdMs + 20 * 60 * 1000;
  const diffSec = Math.max(0, Math.floor((expiresMs - Date.now()) / 1000));
  const mins = String(Math.floor(diffSec / 60)).padStart(2, "0");
  const secs = String(diffSec % 60).padStart(2, "0");
  return `${mins}:${secs}`;
}

function renderActiveOrders(orders) {
  const container = document.getElementById("activeOrdersContainer");
  const countBadge = document.getElementById("activeCountBadge");
  if (countBadge) countBadge.textContent = `(${orders ? orders.length : 0})`;
  if (!container) return;

  if (!orders || orders.length === 0) {
    container.innerHTML = `
      <div class="empty-box-state">
        <div class="empty-inbox-icon">📥</div>
        <div class="empty-title">No active numbers</div>
        <div class="empty-sub">Buy a number to get started</div>
      </div>
    `;
    return;
  }

  container.innerHTML = orders
    .map((o) => {
      const hasOtp = Boolean(o.otp_code);
      const brand = getBrandStyle(o.service_name);
      const { cleanName, tag } = parseServerTag(o.service_name);
      const expiresMs = o.expires_at
        ? new Date(o.expires_at).getTime()
        : new Date(o.created_at).getTime() + 20 * 60 * 1000;

      return `
        <div class="active-order-card">
          <div class="active-card-top">
            <div class="active-svc-left">
              <div class="svc-brand-badge" style="width:30px;height:30px;font-size:0.72rem;background:${brand.bg}">${escapeHtml(brand.label)}</div>
              <div style="min-width:0;">
                <div class="active-svc-name">${escapeHtml(cleanName)}</div>
                <div style="font-size:0.7rem;color:var(--text-secondary);">₹${Number(o.price).toFixed(2)} • 🖥️ ${escapeHtml(tag)}</div>
              </div>
            </div>
            <span class="timer-badge ${hasOtp ? "done" : ""}" data-countdown-exp="${hasOtp ? "done" : expiresMs}">
              ${hasOtp ? "✓ RECEIVED" : `⏱ ${formatRemainingCountdown(o)}`}
            </span>
          </div>

          <div class="active-num-big">
            <span>${escapeHtml(o.assigned_value)}</span>
            <button type="button" class="copy-icon-pill" onclick="copyText('${escapeHtml(o.assigned_value)}')">📋 COPY</button>
          </div>

          ${
            hasOtp
              ? `<div class="otp-received-box" onclick="copyText('${escapeHtml(o.otp_code)}')">
                  <div class="otp-code-line">
                    <span>OTP: ${escapeHtml(o.otp_code)}</span>
                    <span style="font-size:0.72rem;">📋 TAP TO COPY</span>
                  </div>
                  ${o.sms_text ? `<div class="otp-sms-preview">${escapeHtml(o.sms_text)}</div>` : ""}
                </div>`
              : `<div class="otp-waiting-box">
                  <span>Waiting for SMS</span>
                  <span class="waiting-dots">••••••</span>
                </div>`
          }

          <div class="active-btn-grid-3">
            <button type="button" class="btn-rebuy-green" onclick="rebuyOrder('${escapeHtml(o.id)}')">↻ REBUY</button>
            <button type="button" class="btn-sms-blue" onclick="checkSingleOrderSms('${escapeHtml(o.id)}')">💬 SMS</button>
            ${
              !hasOtp && o.status === "active"
                ? `<button type="button" class="btn-cancel-red" onclick="openCancelModal('${escapeHtml(o.id)}')">✕ CANCEL</button>`
                : `<button type="button" class="btn-done-muted" onclick="navigateTo('orders')">✓ HISTORY</button>`
            }
          </div>
        </div>
      `;
    })
    .join("");
}

function startCountdownTicker() {
  if (countdownTicker) clearInterval(countdownTicker);
  countdownTicker = setInterval(() => {
    document.querySelectorAll("[data-countdown-exp]").forEach((el) => {
      const expAttr = el.getAttribute("data-countdown-exp");
      if (!expAttr || expAttr === "done") return;
      const diffSec = Math.max(0, Math.floor((Number(expAttr) - Date.now()) / 1000));
      const mins = String(Math.floor(diffSec / 60)).padStart(2, "0");
      const secs = String(diffSec % 60).padStart(2, "0");
      el.textContent = `⏱ ${mins}:${secs}`;
    });
  }, 1000);
}

async function checkSingleOrderSms(orderId) {
  try {
    const res = await apiRequest(`/api/orders/${orderId}/check`);
    if (res.order?.otp_code) {
      if (!knownReceivedOtpIds.has(String(orderId))) {
        knownReceivedOtpIds.add(String(orderId));
        playOtpSound();
      }
      showToast(`OTP Received: ${res.order.otp_code}`);
    } else {
      showToast("Waiting for SMS... Please try again shortly", "info");
    }
    await refreshActiveOrders(false);
  } catch (err) {
    showToast(err.message, "error");
  }
}

async function rebuyOrder(orderId) {
  const ord = activeOrdersList.find((o) => String(o.id) === String(orderId)) ||
              allHistoryOrders.find((o) => String(o.id) === String(orderId));
  if (!ord) return;

  const mapped = orderServiceMap[String(orderId)];
  let targetType = mapped?.order_type || ord.order_type || "number";
  let targetServiceId = mapped?.service_id || null;

  if (!targetServiceId) {
    const pool = targetType === "email" ? catalogData.emails : catalogData.numbers;
    const exactMatch = pool.find((s) => String(s.service).toLowerCase() === String(ord.service_name).toLowerCase());
    if (exactMatch) targetServiceId = exactMatch.id;
  }

  if (!targetServiceId) {
    showToast("Service dubara Buy page se select karein", "error");
    navigateTo("buy");
    return;
  }

  try {
    await buyByServiceId(targetType, targetServiceId);
    navigateTo("buy");
  } catch (err) {
    showToast(err.message, "error");
  }
}

function copyAllActiveNumbers() {
  if (!activeOrdersList || activeOrdersList.length === 0) {
    showToast("No active numbers to copy", "info");
    return;
  }
  const allNums = activeOrdersList.map((o) => o.assigned_value).join("\n");
  navigator.clipboard?.writeText(allNums);
  showToast(`Copied ${activeOrdersList.length} number(s)`);
}

// CANCEL MODAL & 2-MIN LOCK
function openCancelModal(orderId) {
  const ord = activeOrdersList.find((o) => String(o.id) === String(orderId));
  if (!ord) return;
  pendingCancelOrder = ord;
  const sub = document.getElementById("cancelModalSubtitle");
  if (sub) {
    sub.textContent = `Are you sure you want to cancel ${ord.assigned_value}? Amount (₹${Number(ord.price).toFixed(2)}) will be refunded to wallet.`;
  }
  document.getElementById("cancelConfirmModal")?.classList.remove("hidden");
}

function closeCancelModal() {
  pendingCancelOrder = null;
  document.getElementById("cancelConfirmModal")?.classList.add("hidden");
}

async function confirmCancelOrder() {
  if (!pendingCancelOrder) return;
  const ord = pendingCancelOrder;

  const createdMs = new Date(ord.created_at).getTime();
  const elapsedSec = Math.floor((Date.now() - createdMs) / 1000);
  const remainingSec = 120 - elapsedSec;

  if (remainingSec > 0) {
    closeCancelModal();
    showToast(`You can cancel this number after ${remainingSec} second(s)`, "error");
    return;
  }

  const yesBtn = document.getElementById("cancelConfirmYesBtn");
  if (yesBtn) {
    yesBtn.disabled = true;
    yesBtn.textContent = "Cancelling...";
  }

  try {
    const res = await apiRequest(`/api/orders/${ord.id}/cancel`, { method: "POST" });
    if (res.balance !== undefined) updateBalanceUI(res.balance);
    closeCancelModal();
    showToast("Number cancelled & refunded to wallet");
    await refreshActiveOrders(false);
    loadDashboardData();
  } catch (err) {
    closeCancelModal();
    showToast(err.message, "error");
  } finally {
    if (yesBtn) {
      yesBtn.disabled = false;
      yesBtn.textContent = "Yes";
    }
  }
}

function startActiveOrdersPolling() {
  if (activePollTimer) clearInterval(activePollTimer);
  activePollTimer = setInterval(() => {
    const buyPage = document.getElementById("page-buy");
    if (authToken && buyPage && !buyPage.classList.contains("hidden")) {
      refreshActiveOrders(false);
    }
  }, 5000);
}

function copyText(text) {
  navigator.clipboard?.writeText(String(text));
  showToast(`Copied: ${text}`);
}

// ==========================================
// PART 3: RECHARGE, TERMS MODAL & AUTO-DETECT QR
// ==========================================
function openUpiForm() {
  document.getElementById("rechargeMethodView")?.classList.add("hidden");
  document.getElementById("upiRechargeFormWrap")?.classList.remove("hidden");
}

function closeUpiForm() {
  document.getElementById("upiRechargeFormWrap")?.classList.add("hidden");
  document.getElementById("rechargeMethodView")?.classList.remove("hidden");
}

function setRechargeAmount(amt) {
  const input = document.getElementById("rechargeAmountInput");
  if (input) input.value = amt;
}

function openTermsModal() {
  const amount = Number(document.getElementById("rechargeAmountInput")?.value || 0);
  if (!Number.isFinite(amount) || amount < 20) {
    showToast("Minimum recharge amount is ₹20", "error");
    return;
  }
  document.getElementById("termsModal")?.classList.remove("hidden");
}

function closeTermsModal() {
  document.getElementById("termsModal")?.classList.add("hidden");
}

async function agreeTermsAndGenerateQr() {
  const amount = Number(document.getElementById("rechargeAmountInput")?.value || 0);
  if (!Number.isFinite(amount) || amount < 20) {
    closeTermsModal();
    showToast("Minimum recharge amount is ₹20", "error");
    return;
  }

  const agreeBtn = document.getElementById("agreeTermsBtn");
  if (agreeBtn) {
    agreeBtn.disabled = true;
    agreeBtn.textContent = "Generating QR...";
  }

  try {
    const baselineBalance = walletBalance;
    const res = await apiRequest("/api/recharge/create", {
      method: "POST",
      body: JSON.stringify({ amount }),
    });

    closeTermsModal();
    openQrFullscreen(res, amount, baselineBalance);
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    if (agreeBtn) {
      agreeBtn.disabled = false;
      agreeBtn.textContent = "✓ Agree & Continue";
    }
  }
}

function openQrFullscreen(res, amount, baselineBalance) {
  stopQrMonitoring();

  const orderId = res.reference_id || res.recharge?.reference_id || res.recharge?.id || `PAY${Date.now()}`;
  const upiUrl = res.upi_url || res.upiLink || res.payment_url || "";
  const qrImg =
    res.qr_url ||
    res.qrCode ||
    (upiUrl
      ? `https://api.qrserver.com/v1/create-qr-code/?size=240x240&data=${encodeURIComponent(upiUrl)}`
      : "");

  document.getElementById("qrOrderIdText").textContent = String(orderId).toUpperCase();
  document.getElementById("qrAmountBadge").textContent = `₹${Number(amount).toFixed(2)}`;
  document.getElementById("qrAutoStatusText").textContent = "Waiting for payment... Auto-detecting";

  const qrWrap = document.getElementById("qrImageWrap");
  if (qrWrap) {
    qrWrap.innerHTML = qrImg
      ? `<img src="${qrImg}" alt="Scan UPI QR to Pay" />`
      : `<div class="qr-loading-placeholder">UPI QR unavailable. Check UPI ID settings on backend.</div>`;
  }

  const upiBtn = document.getElementById("qrOpenUpiAppBtn");
  if (upiBtn) {
    if (upiUrl) {
      upiBtn.href = upiUrl;
      upiBtn.classList.remove("hidden");
    } else {
      upiBtn.classList.add("hidden");
    }
  }

  document.getElementById("qrFullscreenModal")?.classList.remove("hidden");

  qrActiveSession = {
    rechargeId: res.recharge?.id || res.id || null,
    orderId,
    amount: Number(amount),
    baselineBalance: Number(baselineBalance),
    expiresAt: Date.now() + 5 * 60 * 1000,
  };

  // 5-Minute Countdown
  updateQrCountdownUI();
  qrCountdownTimer = setInterval(() => {
    if (!qrActiveSession) return;
    const leftSec = Math.max(0, Math.floor((qrActiveSession.expiresAt - Date.now()) / 1000));
    updateQrCountdownUI();
    if (leftSec <= 0) {
      stopQrMonitoring();
      document.getElementById("qrFullscreenModal")?.classList.add("hidden");
      showToast("QR expired. Please generate a new QR.", "error");
    }
  }, 1000);

  // Auto-Detect Payment Polling (Every 4 Seconds — No UTR needed)
  qrAutoPollTimer = setInterval(pollQrPaymentStatus, 4000);
}

function updateQrCountdownUI() {
  if (!qrActiveSession) return;
  const leftSec = Math.max(0, Math.floor((qrActiveSession.expiresAt - Date.now()) / 1000));
  const m = String(Math.floor(leftSec / 60)).padStart(2, "0");
  const s = String(leftSec % 60).padStart(2, "0");
  const el = document.getElementById("qrTimerText");
  if (el) el.textContent = `${m}:${s}`;
}

async function pollQrPaymentStatus() {
  if (!qrActiveSession) return;
  try {
    // 1. Check recharge-specific status if endpoint exists
    if (qrActiveSession.rechargeId) {
      const statusRes = await fetch(
        `${API_BASE_URL}/api/recharge/status/${encodeURIComponent(qrActiveSession.rechargeId)}`,
        { headers: { Authorization: `Bearer ${authToken}` } }
      )
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null);

      const st = String(statusRes?.status || statusRes?.recharge?.status || "").toLowerCase();
      if (st === "approved" || st === "completed" || st === "paid" || st === "success") {
        await completeAutoDetectedPayment();
        return;
      }
      if (st === "rejected" || st === "failed") {
        stopQrMonitoring();
        document.getElementById("qrFullscreenModal")?.classList.add("hidden");
        showToast("Payment was declined/cancelled.", "error");
        return;
      }
    }

    // 2. Live Wallet Balance Auto-Detect Check
    const walletRes = await apiRequest("/api/wallet");
    const latestBalance = Number(walletRes.wallet?.balance ?? walletBalance);
    if (latestBalance >= qrActiveSession.baselineBalance + qrActiveSession.amount - 0.01) {
      updateBalanceUI(latestBalance);
      await completeAutoDetectedPayment();
    }
  } catch {
    // Keep polling silently until paid or expired
  }
}

async function completeAutoDetectedPayment() {
  const paidAmt = qrActiveSession?.amount || 0;
  stopQrMonitoring();
  const statusText = document.getElementById("qrAutoStatusText");
  if (statusText) statusText.textContent = `✓ Payment Confirmed! ₹${paidAmt.toFixed(2)} Added`;
  playOtpSound();
  showToast(`Payment Received! ₹${paidAmt.toFixed(2)} added to wallet`);
  await loadDashboardData();

  setTimeout(() => {
    document.getElementById("qrFullscreenModal")?.classList.add("hidden");
    closeUpiForm();
    navigateTo("dashboard");
  }, 1500);
}

function stopQrMonitoring() {
  if (qrCountdownTimer) {
    clearInterval(qrCountdownTimer);
    qrCountdownTimer = null;
  }
  if (qrAutoPollTimer) {
    clearInterval(qrAutoPollTimer);
    qrAutoPollTimer = null;
  }
  qrActiveSession = null;
}

function cancelQrPayment() {
  stopQrMonitoring();
  document.getElementById("qrFullscreenModal")?.classList.add("hidden");
  showToast("Payment cancelled", "info");
}

// ==========================================
// PART 3: NUMBERS HISTORY, DATE FILTER, CSV & TODAY STATS
// ==========================================
function setHistoryTab(tab) {
  currentHistoryTab = tab;
  ["numbers", "today", "mail"].forEach((t) => {
    document.getElementById(`subtab-${t}`)?.classList.toggle("active", t === tab);
  });
  document.getElementById("historyTabNumbers")?.classList.toggle("hidden", tab !== "numbers");
  document.getElementById("historyTabToday")?.classList.toggle("hidden", tab !== "today");
  document.getElementById("historyTabMail")?.classList.toggle("hidden", tab !== "mail");
}

async function loadOrdersHistory() {
  try {
    const res = await apiRequest("/api/orders");
    allHistoryOrders = res.orders || [];
    renderHistoryRegistry();
    renderTodayStats();
    renderMailHistory();
  } catch (err) {
    const body = document.getElementById("numbersRegistryBody");
    if (body) body.innerHTML = `<tr><td colspan="7" class="table-empty-cell">${escapeHtml(err.message)}</td></tr>`;
  }
}

function getFilteredNumberOrders() {
  const fromVal = document.getElementById("histFromDate")?.value || "";
  const toVal = document.getElementById("histToDate")?.value || "";
  const q = (document.getElementById("histSearchInput")?.value || "").trim().toLowerCase();

  return allHistoryOrders.filter((o) => {
    if (o.order_type === "email") return false;

    const createdDate = new Date(o.created_at);
    if (fromVal) {
      const fromStart = new Date(`${fromVal}T00:00:00`);
      if (createdDate < fromStart) return false;
    }
    if (toVal) {
      const toEnd = new Date(`${toVal}T23:59:59`);
      if (createdDate > toEnd) return false;
    }

    if (q) {
      const hay = `${o.assigned_value || ""} ${o.service_name || ""} ${o.otp_code || ""} ${o.sms_text || ""} ${o.status || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }

    return true;
  });
}

function applyHistoryFilter() {
  renderHistoryRegistry();
  showToast("Filter applied");
}

function renderHistoryRegistry() {
  const tbody = document.getElementById("numbersRegistryBody");
  if (!tbody) return;

  const limit = Number(document.getElementById("histPageSize")?.value || 50);
  const rows = getFilteredNumberOrders().slice(0, limit);

  if (rows.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" class="table-empty-cell">No matching records found.</td></tr>`;
    return;
  }

  tbody.innerHTML = rows
    .map((o) => {
      const { cleanName, tag } = parseServerTag(o.service_name);
      const dt = new Date(o.created_at);
      const dateStr = `${dt.toLocaleDateString("en-IN", { day: "2-digit", month: "short" })} ${dt.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}`;
      const smsContent = o.sms_text
        ? o.sms_text
        : o.otp_code
          ? `OTP: ${o.otp_code}`
          : `<span class="status-pill-mini ${escapeHtml(o.status)}">${escapeHtml(o.status)}</span>`;

      return `
        <tr>
          <td>
            <button type="button" class="table-rebuy-btn" onclick="rebuyOrder('${escapeHtml(o.id)}')">↻ REBUY</button>
          </td>
          <td style="font-weight:800;white-space:nowrap;cursor:pointer;" onclick="copyText('${escapeHtml(o.assigned_value)}')">
            ${escapeHtml(o.assigned_value)}
          </td>
          <td><span class="server-chip">🖥️ ${escapeHtml(tag)}</span></td>
          <td style="font-weight:700;">${escapeHtml(cleanName)}</td>
          <td style="color:var(--emerald);font-weight:800;">₹${Number(o.price).toFixed(2)}</td>
          <td style="white-space:nowrap;color:var(--text-secondary);">${escapeHtml(dateStr)}</td>
          <td style="max-width:210px;word-break:break-word;">${o.sms_text || o.otp_code ? escapeHtml(smsContent) : smsContent}</td>
        </tr>
      `;
    })
    .join("");
}

function exportHistoryCsv() {
  const rows = getFilteredNumberOrders();
  if (rows.length === 0) {
    showToast("No records available to export", "info");
    return;
  }

  const headers = ["Number", "Server", "Service", "Amount (INR)", "Status", "OTP Code", "SMS Text", "Date"];
  const csvLines = [headers.join(",")];

  for (const o of rows) {
    const { cleanName, tag } = parseServerTag(o.service_name);
    const cols = [
      o.assigned_value || "",
      tag,
      cleanName,
      Number(o.price || 0).toFixed(2),
      o.status || "",
      o.otp_code || "",
      o.sms_text || "",
      new Date(o.created_at).toISOString(),
    ].map((val) => `"${String(val).replace(/"/g, '""')}"`);
    csvLines.push(cols.join(","));
  }

  const blob = new Blob([csvLines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `otp-master-history-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  showToast(`Exported ${rows.length} record(s) to CSV`);
}

function renderTodayStats() {
  const container = document.getElementById("todayStatsContainer");
  if (!container) return;

  const todayKey = new Date().toDateString();
  const todayOrders = allHistoryOrders.filter(
    (o) => new Date(o.created_at).toDateString() === todayKey
  );

  const total = todayOrders.length;
  const received = todayOrders.filter((o) => o.status === "received" || o.otp_code).length;
  const cancelled = todayOrders.filter((o) => o.status === "cancelled").length;
  const spent = todayOrders
    .filter((o) => o.status !== "cancelled")
    .reduce((sum, o) => sum + Number(o.price || 0), 0);

  container.innerHTML = `
    <div class="today-stat-box">
      <div class="ts-lbl">Total Bought Today</div>
      <div class="ts-val">${total}</div>
    </div>
    <div class="today-stat-box">
      <div class="ts-lbl">OTPs Received</div>
      <div class="ts-val" style="color:var(--emerald);">${received}</div>
    </div>
    <div class="today-stat-box">
      <div class="ts-lbl">Cancelled / Refunded</div>
      <div class="ts-val" style="color:#ef4444;">${cancelled}</div>
    </div>
    <div class="today-stat-box">
      <div class="ts-lbl">Net Spent Today</div>
      <div class="ts-val">₹${spent.toFixed(2)}</div>
    </div>
  `;
}

function renderMailHistory() {
  const container = document.getElementById("mailHistoryList");
  if (!container) return;

  const mailOrders = allHistoryOrders.filter((o) => o.order_type === "email");
  if (mailOrders.length === 0) {
    container.innerHTML = `<div class="empty-box-state"><div class="empty-sub">No virtual email orders yet.</div></div>`;
    return;
  }

  container.innerHTML = mailOrders
    .map(
      (o) => `
      <div class="history-card-item">
        <div style="display:flex;justify-content:space-between;font-weight:700;">
          <span>${escapeHtml(o.service_name)}</span>
          <span style="color:var(--emerald);">₹${Number(o.price).toFixed(2)}</span>
        </div>
        <div style="margin-top:4px;font-weight:800;">${escapeHtml(o.assigned_value)}</div>
        <div style="margin-top:4px;font-size:0.75rem;color:var(--text-secondary);">
          ${new Date(o.created_at).toLocaleString()} • ${escapeHtml(o.status)}
        </div>
      </div>
    `
    )
    .join("");
}

// TRANSACTIONS, UPDATES, PROFILE & ADMIN
async function loadWalletData() {
  const container = document.getElementById("transactionsHistoryList");
  if (!container) return;
  try {
    const res = await apiRequest("/api/wallet");
    if (res.wallet) updateBalanceUI(res.wallet.balance);
    const txs = res.transactions || [];
    if (txs.length === 0) {
      container.innerHTML = `<div class="empty-sub">No transactions found.</div>`;
      return;
    }
    container.innerHTML = txs
      .map(
        (t) => `
        <div class="history-card-item">
          <div style="display:flex;justify-content:space-between;font-weight:700;">
            <span>${escapeHtml(t.description || t.type)}</span>
            <span style="color:${t.type === "debit" ? "#ef4444" : "#0bb864"};">
              ${t.type === "debit" ? "-" : "+"}₹${Number(t.amount).toFixed(2)}
            </span>
          </div>
          <div style="font-size:0.74rem;color:var(--text-muted);margin-top:4px;">
            ${new Date(t.created_at).toLocaleString()} • ${escapeHtml(t.status || "completed")}
          </div>
        </div>
      `
      )
      .join("");
  } catch (err) {
    container.innerHTML = `<div class="empty-sub">${escapeHtml(err.message)}</div>`;
  }
}

async function loadUpdatesPage() {
  const container = document.getElementById("updatesListContainer");
  if (!container) return;
  try {
    const res = await apiRequest("/api/updates");
    const list = res.updates || [];
    container.innerHTML =
      list.length === 0
        ? `<div class="empty-sub">No announcements yet.</div>`
        : list
            .map(
              (u) => `
              <div class="history-card-item">
                <div style="font-weight:800;color:var(--emerald);margin-bottom:4px;">${escapeHtml(u.title)}</div>
                <div>${escapeHtml(u.content)}</div>
              </div>
            `
            )
            .join("");
  } catch (err) {
    container.innerHTML = `<div class="empty-sub">${escapeHtml(err.message)}</div>`;
  }
}

async function saveProfileName() {
  const full_name = document.getElementById("profileNameInput")?.value.trim();
  if (!full_name) return;
  try {
    const res = await apiRequest("/api/profile", {
      method: "PATCH",
      body: JSON.stringify({ full_name }),
    });
    syncUserIdentityUI(res.profile);
    showToast("Profile updated!");
  } catch (err) {
    showToast(err.message, "error");
  }
}

async function loadAdminPanel() {
  const balEl = document.getElementById("adminProviderBalances");
  const recEl = document.getElementById("adminPendingRecharges");
  const ordEl = document.getElementById("adminRecentOrders");
  if (!balEl || !ordEl) return;
  try {
    const [balRes, ovRes, recRes] = await Promise.all([
      apiRequest("/api/admin/provider-balance").catch(() => ({ providers: [] })),
      apiRequest("/api/admin/overview"),
      apiRequest("/api/admin/recharges").catch(() => ({ recharges: [] })),
    ]);

    balEl.innerHTML =
      `<h3 style="margin-bottom:8px;">Connected Supplier Balances</h3>` +
      (balRes.providers || [])
        .map((p) => `<div class="history-card-item"><strong>[${escapeHtml(p.tag)}] ${escapeHtml(p.name)}</strong>: ${escapeHtml(JSON.stringify(p.balance ?? p.raw ?? p.error))}</div>`)
        .join("");

    if (recEl) {
      const pending = (recRes.recharges || []).filter((r) => r.status === "pending");
      recEl.innerHTML =
        `<h3 style="margin-bottom:8px;">Pending QR Recharges (${pending.length})</h3>` +
        (pending.length === 0
          ? `<div class="empty-sub">No pending QR recharges.</div>`
          : pending
              .map(
                (r) => `
                <div class="history-card-item">
                  <div><strong>₹${Number(r.amount).toFixed(2)}</strong> • Ref: ${escapeHtml(r.reference_id || r.id)}</div>
                  <div class="admin-action-row">
                    <button type="button" class="btn-rebuy-green" onclick="adminHandleRecharge('${escapeHtml(r.id)}', 'approve')">✓ Approve</button>
                    <button type="button" class="btn-cancel-red" onclick="adminHandleRecharge('${escapeHtml(r.id)}', 'reject')">✕ Reject</button>
                  </div>
                </div>
              `
              )
              .join(""));
    }

    ordEl.innerHTML =
      `<h3 style="margin-bottom:8px;">Recent Platform Orders (${(ovRes.recent_orders || []).length})</h3>` +
      (ovRes.recent_orders || [])
        .slice(0, 15)
        .map((o) => `<div class="history-card-item"><strong>${escapeHtml(o.service_name)}</strong> • ${escapeHtml(o.assigned_value)} • ${escapeHtml(o.status)} ${o.otp_code ? `(${escapeHtml(o.otp_code)})` : ""}</div>`)
        .join("");
  } catch (err) {
    showToast(err.message, "error");
  }
}

async function adminHandleRecharge(rechargeId, action) {
  try {
    await apiRequest(`/api/admin/recharges/${rechargeId}/${action}`, { method: "POST" });
    showToast(`Recharge ${action}d!`);
    loadAdminPanel();
  } catch (err) {
    showToast(err.message, "error");
  }
}

// BOOTSTRAP
window.addEventListener("DOMContentLoaded", async () => {
  initTheme();
  initSoundToggleUI();
  const didAdminLogin = await tryAdminMagicLink();
  if (didAdminLogin) return;

  if (authToken) {
    enterAppShell();
  }
});
