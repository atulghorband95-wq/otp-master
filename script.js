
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
let activePollTimer = null;

// Brand Color & Short Icon Helper for Top Services Overview
function getBrandStyle(serviceName) {
  const s = String(serviceName || "").toLowerCase();
  if (s.includes("bigbasket")) return { label: "bb", bg: "#84c225" };
  if (s.includes("zomato")) return { label: "Z", bg: "#e23744" };
  if (s.includes("swiggy")) return { label: "S", bg: "#fc8019" };
  if (s.includes("blinkit")) return { label: "b", bg: "#f8cb46" };
  if (s.includes("flipkart")) return { label: "F", bg: "#2874f0" };
  if (s.includes("whatsapp")) return { label: "WA", bg: "#25d366" };
  if (s.includes("telegram")) return { label: "TG", bg: "#229ed9" };
  if (s.includes("instagram")) return { label: "IG", bg: "#e1306c" };
  if (s.includes("google") || s.includes("gmail")) return { label: "G", bg: "#ea4335" };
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

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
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

// THEME TOGGLE (Dark / Light)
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

// SIDEBAR CONTROLS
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

// AUTH FLOWS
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
  authToken = "";
  currentUser = null;
  localStorage.removeItem("otp_master_token");
  if (activePollTimer) clearInterval(activePollTimer);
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
  if (avatarEl) {
    avatarEl.textContent = rawName.slice(0, 2).toUpperCase();
  }

  const profEmail = document.getElementById("profileEmailInput");
  const profName = document.getElementById("profileNameInput");
  if (profEmail) profEmail.value = email;
  if (profName) profName.value = profile.full_name || "";

  const adminBtn = document.getElementById("adminNavBtn");
  if (adminBtn) {
    adminBtn.classList.toggle("hidden", profile.role !== "admin");
  }
}

// NAVIGATION
function navigateTo(pageId) {
  closeSidebar();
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
  if (pageId === "orders") loadOrdersHistory();
  if (pageId === "transactions") loadWalletData();
  if (pageId === "updates") loadUpdatesPage();
  if (pageId === "admin") loadAdminPanel();
}

async function enterAppShell() {
  document.getElementById("authScreen")?.classList.add("hidden");
  document.getElementById("appShell")?.classList.remove("hidden");
  if (currentUser) syncUserIdentityUI(currentUser);
  await Promise.all([loadDashboardData(), loadServicesCatalog()]);
  startActiveOrdersPolling();
}

// DASHBOARD DATA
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
    if (notifBadge) {
      notifBadge.textContent = String(updatesCount || 1);
    }
  } catch (err) {
    console.error("Dashboard load error:", err.message);
  }
}

// SERVICES & TOP SERVICES OVERVIEW
async function loadServicesCatalog() {
  try {
    const res = await apiRequest("/api/services");
    catalogData.numbers = res.numbers || [];
    catalogData.emails = res.emails || [];

    const searchInput = document.getElementById("serviceSearchInput");
    if (searchInput) {
      searchInput.placeholder = `Search ${catalogData.numbers.length} services...`;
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

  const items = catalogData.numbers.slice(0, 8);
  if (items.length === 0) {
    container.innerHTML = `<div class="empty-sub">No services available right now.</div>`;
    return;
  }

  container.innerHTML = items
    .map((item) => {
      const brand = getBrandStyle(item.service);
      const serverMatch = item.service.match(/\[(S\d+)\]/i);
      const serverLabel = serverMatch ? serverMatch[1] : "S1";
      const cleanName = item.service.replace(/\s*\[S\d+\]/i, "");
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
              <span>🖥️ ${escapeHtml(serverLabel)}</span>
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
  navigateTo("buy");
}

function setBuyMode(mode) {
  buyMode = mode;
  selectedServiceId = null;
  document.getElementById("buyModeNumbersBtn")?.classList.toggle("active", mode === "number");
  document.getElementById("buyModeEmailsBtn")?.classList.toggle("active", mode === "email");
  renderServiceCatalog();
}

function renderServiceCatalog() {
  const container = document.getElementById("serviceCatalogList");
  const buyBtn = document.getElementById("mainBuyBtn");
  if (!container) return;

  const query = (document.getElementById("serviceSearchInput")?.value || "").trim().toLowerCase();
  const sourceList = buyMode === "number" ? catalogData.numbers : catalogData.emails;
  const filtered = query
    ? sourceList.filter((s) => String(s.service || "").toLowerCase().includes(query))
    : sourceList.slice(0, 60);

  if (buyBtn) {
    buyBtn.disabled = !selectedServiceId;
  }

  if (filtered.length === 0) {
    container.innerHTML = `<div class="empty-box-state"><div class="empty-sub">No matching services found.</div></div>`;
    return;
  }

  container.innerHTML = filtered
    .map((item) => {
      const brand = getBrandStyle(item.service);
      const isSelected = String(item.id) === String(selectedServiceId);
      return `
        <div class="catalog-item-row ${isSelected ? "selected" : ""}" onclick="selectServiceItem('${escapeHtml(item.id)}')">
          <div class="svc-brand-badge" style="background:${brand.bg}">${escapeHtml(brand.label)}</div>
          <div class="svc-row-info">
            <div class="svc-row-name">${escapeHtml(item.service)} ${buyMode === "number" ? getCountryFlag(item.country) : ""}</div>
            <span class="price-chip-green">₹${Number(item.price).toFixed(2)}</span>
          </div>
          <div class="select-check-circle">✓</div>
        </div>
      `;
    })
    .join("");
}

function selectServiceItem(id) {
  selectedServiceId = id;
  renderServiceCatalog();
}

async function executeSelectedPurchase() {
  if (!selectedServiceId) return;
  const btn = document.getElementById("mainBuyBtn");
  btn.disabled = true;
  btn.textContent = "PURCHASING...";
  try {
    const res = await apiRequest("/api/orders/buy", {
      method: "POST",
      body: JSON.stringify({
        order_type: buyMode,
        service_id: selectedServiceId,
      }),
    });
    updateBalanceUI(res.balance);
    showToast("Number Purchased");
    await refreshActiveOrders(false);
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    btn.disabled = !selectedServiceId;
    btn.textContent = "BUY";
  }
}

// ACTIVE ORDERS & POLLING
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
      (o) => o.status === "active" || (o.status === "received" && Date.now() - new Date(o.created_at).getTime() < 20 * 60 * 1000)
    );

    renderActiveOrders(currentActive);
    if (manual) showToast("Active numbers refreshed");
  } catch (err) {
    if (manual) showToast(err.message, "error");
  }
}

function renderActiveOrders(orders) {
  const container = document.getElementById("activeOrdersContainer");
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
      return `
        <div class="active-order-card">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong>${escapeHtml(o.service_name)}</strong>
            <span class="price-chip-green">₹${Number(o.price).toFixed(2)}</span>
          </div>
          <div class="active-num-big">
            <span>${escapeHtml(o.assigned_value)}</span>
            <button type="button" class="mini-pill-btn" onclick="copyText('${escapeHtml(o.assigned_value)}')">📋 Copy</button>
          </div>
          ${
            hasOtp
              ? `<div class="otp-received-box" onclick="copyText('${escapeHtml(o.otp_code)}')">OTP: ${escapeHtml(o.otp_code)} (Tap to copy)</div>`
              : `<div class="otp-waiting-box">Waiting for SMS ••••••</div>`
          }
          <div class="active-btn-row">
            <button type="button" class="btn-sms-blue" onclick="refreshActiveOrders(true)">💬 CHECK SMS</button>
            ${
              !hasOtp && o.status === "active"
                ? `<button type="button" class="btn-cancel-red" onclick="cancelActiveOrder('${escapeHtml(o.id)}')">✕ CANCEL</button>`
                : `<button type="button" class="mini-pill-btn" onclick="navigateTo('orders')">✓ DONE</button>`
            }
          </div>
        </div>
      `;
    })
    .join("");
}

async function cancelActiveOrder(orderId) {
  try {
    const res = await apiRequest(`/api/orders/${orderId}/cancel`, { method: "POST" });
    if (res.balance !== undefined) updateBalanceUI(res.balance);
    showToast("Order cancelled & refunded to wallet");
    await refreshActiveOrders(false);
    loadDashboardData();
  } catch (err) {
    showToast(err.message, "error");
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

// RECHARGE FLOW
function openUpiForm() {
  document.getElementById("upiRechargeFormWrap")?.classList.remove("hidden");
}

function setRechargeAmount(amt) {
  const input = document.getElementById("rechargeAmountInput");
  if (input) input.value = amt;
}

async function createRechargeRequest() {
  const amount = Number(document.getElementById("rechargeAmountInput")?.value || 0);
  if (amount < 20) {
    showToast("Minimum recharge amount is ₹20", "error");
    return;
  }
  const btn = document.getElementById("generateQrBtn");
  btn.disabled = true;
  try {
    const res = await apiRequest("/api/recharge/create", {
      method: "POST",
      body: JSON.stringify({ amount }),
    });
    const qrBox = document.getElementById("qrResultBox");
    if (qrBox) {
      const upiUrl = res.upi_url || res.upiLink || "";
      const qrImg = res.qr_url || (upiUrl ? `https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(upiUrl)}` : "");
      qrBox.classList.remove("hidden");
      qrBox.innerHTML = `
        <div style="font-weight:800;margin-bottom:8px;">Pay ₹${amount.toFixed(2)} via UPI</div>
        ${qrImg ? `<img src="${qrImg}" alt="UPI QR" style="width:200px;height:200px;border-radius:10px;margin:0 auto 10px;display:block;" />` : ""}
        <div style="font-size:0.8rem;color:#475569;">Ref: ${escapeHtml(res.reference_id || res.recharge?.id || "Generated")}</div>
      `;
    }
    showToast("UPI QR Generated!");
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    btn.disabled = false;
  }
}

// HISTORY, UPDATES & PROFILE
async function loadOrdersHistory() {
  const container = document.getElementById("ordersHistoryList");
  if (!container) return;
  try {
    const res = await apiRequest("/api/orders");
    const orders = res.orders || [];
    if (orders.length === 0) {
      container.innerHTML = `<div class="empty-sub">No numbers purchased yet.</div>`;
      return;
    }
    container.innerHTML = orders
      .map(
        (o) => `
        <div class="history-card-item">
          <div style="display:flex;justify-content:space-between;font-weight:700;">
            <span>${escapeHtml(o.service_name)}</span>
            <span style="color:var(--emerald);">₹${Number(o.price).toFixed(2)}</span>
          </div>
          <div style="margin-top:4px;font-weight:800;">${escapeHtml(o.assigned_value)}</div>
          <div style="margin-top:4px;color:var(--text-secondary);">
            Status: <strong>${escapeHtml(o.status)}</strong> ${o.otp_code ? `| OTP: <strong style="color:var(--emerald);">${escapeHtml(o.otp_code)}</strong>` : ""}
          </div>
        </div>
      `
      )
      .join("");
  } catch (err) {
    container.innerHTML = `<div class="empty-sub">${escapeHtml(err.message)}</div>`;
  }
}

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
  const ordEl = document.getElementById("adminRecentOrders");
  if (!balEl || !ordEl) return;
  try {
    const [balRes, ovRes] = await Promise.all([
      apiRequest("/api/admin/provider-balance").catch(() => ({ providers: [] })),
      apiRequest("/api/admin/overview"),
    ]);
    balEl.innerHTML =
      `<h3 style="margin-bottom:8px;">Connected Supplier Balances</h3>` +
      (balRes.providers || [])
        .map((p) => `<div class="history-card-item"><strong>[${escapeHtml(p.tag)}] ${escapeHtml(p.name)}</strong>: ${escapeHtml(JSON.stringify(p.balance ?? p.raw ?? p.error))}</div>`)
        .join("");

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

// BOOTSTRAP
window.addEventListener("DOMContentLoaded", async () => {
  initTheme();
  const didAdminLogin = await tryAdminMagicLink();
  if (didAdminLogin) return;

  if (authToken) {
    enterAppShell();
  }
});
