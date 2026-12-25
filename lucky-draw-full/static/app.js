/* New Year Lucky Draw System - Frontend Logic */

let appState = {
  settings: {},
  participants: [],
  prizes: [],
  winners: [],
  importPreview: null,
  currentPrize: null,
  eligiblePool: [],
  isDrawing: false,
  drawInterval: null,
  drawAutoTimer: null,
  previewIdx: 0,
  fxRunning: false,
};

const DEFAULT_AVATAR = "/static/default-avatar.svg";
const DEFAULT_PRIZE_IMG = "data:image/svg+xml;utf8," + encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240"><rect width="240" height="240" fill="#181826"/><circle cx="120" cy="120" r="110" fill="none" stroke="#d4af37" stroke-width="4" opacity="0.5"/><rect x="58" y="98" width="124" height="86" rx="10" fill="#d4af37"/><rect x="50" y="76" width="140" height="28" rx="8" fill="#ffd700"/><rect x="110" y="76" width="20" height="108" fill="#b21828"/><path d="M120 76 C95 45 70 55 82 76 Z" fill="#ffd700"/><path d="M120 76 C145 45 170 55 158 76 Z" fill="#ffd700"/></svg>'
    );

/* -------------------- PHONE-REMOTE PIN -------------------- */
function isPhoneRemoteClient() {
  const params = new URLSearchParams(window.location.search);
  if (params.get("mode") === "remote") return true;
  const el = document.getElementById("remoteControlMode");
  return !!(el && !el.classList.contains("hidden"));
}

// Phone remote requests carry X-Remote-Client: phone; 401 {need_pin:true} opens the PIN box only on the phone.
(function installPinInterceptor() {
  const origFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const opts = init ? { ...init } : {};
    if (isPhoneRemoteClient() && typeof input === "string" && input.startsWith("/api/")) {
      const headers = new Headers(opts.headers || {});
      if (!headers.has("X-Remote-Client")) {
        headers.set("X-Remote-Client", "phone");
      }
      opts.headers = headers;
    }
    const res = await origFetch(input, opts);
    if (res.status === 401 && isPhoneRemoteClient()) {
      try {
        const d = await res.clone().json();
        if (d && d.need_pin) openPinModal();
      } catch (_) {}
    }
    return res;
  };
})();

function showPinGate() {
  const gate = document.getElementById("remotePinInline");
  if (!gate) return;
  gate.classList.remove("hidden");
  document.body.style.overflow = "hidden";
  setTimeout(() => document.getElementById("remotePinInlineInput")?.focus(), 50);
}
function hidePinGate() {
  document.getElementById("remotePinInline")?.classList.add("hidden");
  document.body.style.overflow = "";
}

function openPinModal() {
  if (remoteSync.isRemote) {
    showPinGate();
    return;
  }
  const modal = document.getElementById("pinModal");
  if (!modal || !modal.classList.contains("hidden")) return;
  const inp = document.getElementById("pinInput");
  const err = document.getElementById("pinError");
  if (inp) inp.value = "";
  if (err) err.classList.add("hidden");
  openModal("pinModal");
  setTimeout(() => inp && inp.focus(), 50);
}

async function submitPin() {
  const inp = document.getElementById("pinInput");
  const err = document.getElementById("pinError");
  try {
    const res = await fetch("/api/remote-auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pin: inp.value }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "PIN ไม่ถูกต้อง");
    closeModal("pinModal");
    showToast("✅ ยืนยัน PIN แล้ว กดสุ่มได้เลย");
  } catch (e) {
    if (err) {
      err.textContent = e.message;
      err.classList.remove("hidden");
    }
    if (inp) {
      inp.value = "";
      inp.focus();
    }
  }
}

async function checkRemotePinOnOpen() {
  try {
    const st = await fetch("/api/remote-auth/status").then((r) => r.json());
    if (st.required && !st.authenticated) showPinGate();
    else hidePinGate();
  } catch (_) {}
}

async function submitPinInline() {
  const inp = document.getElementById("remotePinInlineInput");
  const err = document.getElementById("remotePinInlineError");
  try {
    const res = await fetch("/api/remote-auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pin: inp.value }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "PIN ไม่ถูกต้อง");
    hidePinGate();
    inp.value = "";
    err?.classList.add("hidden");
    showToast("✅ ยืนยันรหัสแล้ว เริ่มใช้งานได้เลย");
  } catch (e) {
    if (err) {
      err.textContent = e.message;
      err.classList.remove("hidden");
    }
    inp.value = "";
    inp.focus();
  }
}

// ----- back office: choose the PIN -----
async function loadRemotePin() {
  const inp = document.getElementById("remotePinSetting");
  if (!inp) return;
  try {
    const res = await apiFetch("/api/remote-pin");
    inp.value = res.pin || "";
    updateRemotePinState(res.pin || "");
  } catch (_) {}
}

function updateRemotePinState(pin) {
  const el = document.getElementById("remotePinState");
  if (!el) return;
  el.textContent = pin ? "🔒 เปิดใช้งาน: ต้องกรอก PIN ก่อนสั่งสุ่มจากมือถือ" : "🔓 ปิดอยู่: ใครมีลิงก์รีโมทก็กดสุ่มได้";
  el.style.color = pin ? "#16a34a" : "#dc2626";
}

async function saveRemotePin() {
  const inp = document.getElementById("remotePinSetting");
  const pin = (inp.value || "").trim();
  try {
    const res = await apiFetch("/api/remote-pin", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pin }),
    });
    updateRemotePinState(res.pin || "");
    showToast(res.pin ? `บันทึก PIN แล้ว: ${res.pin} (มือถือที่เชื่อมไว้ต้องกรอกใหม่)` : "ปิดการใช้ PIN แล้ว");
  } catch (err) {
    showToast(err.message, true);
  }
}

function generateRemotePin() {
  const inp = document.getElementById("remotePinSetting");
  inp.value = String(Math.floor(1000 + Math.random() * 9000));
}

async function clearRemotePin() {
  document.getElementById("remotePinSetting").value = "";
  await saveRemotePin();
}

/* -------------------- BACK-OFFICE LOGIN -------------------- */
appState.auth = { required: false, authenticated: false };

async function loadAuthStatus() {
  try {
    const st = await fetch("/api/auth/status").then((r) => r.json());
    appState.auth = { required: !!st.required, authenticated: !!st.authenticated };
  } catch (_) {
    appState.auth = { required: false, authenticated: false };
  }
  updateAuthUI();
}

function canUseAdmin() {
  return !appState.auth.required || appState.auth.authenticated;
}

function updateAuthUI() {
  document.getElementById("btnLogout")?.classList.toggle("hidden", !(appState.auth.required && appState.auth.authenticated));
  updateWelcomeLoginCard();
  if (typeof renderWelcomeChecklist === "function") renderWelcomeChecklist();
}

function updateWelcomeLoginCard() {
  const need = appState.auth.required && !appState.auth.authenticated;
  const open = appState.auth.required && appState.auth.authenticated;
  const none = !appState.auth.required;
  document.getElementById("wlcNeedPassword")?.classList.toggle("hidden", !need);
  document.getElementById("wlcOpen")?.classList.toggle("hidden", !open);
  document.getElementById("wlcNoPassword")?.classList.toggle("hidden", !none);
}

// Pressing an admin-only button before logging in: the login card flashes red and a message appears
let loginAlertTimer = null;
function requireLoginFromWelcome() {
  const card = document.querySelector(".welcome-login-card");
  const inp = document.getElementById("welcomeLoginPassword");
  if (card) {
    card.classList.remove("wlc-alert");
    void card.offsetWidth;          // restart the flash
    card.classList.add("wlc-alert");
    clearTimeout(loginAlertTimer);
    loginAlertTimer = setTimeout(() => card.classList.remove("wlc-alert"), 2200);
    card.scrollIntoView?.({ behavior: "smooth", block: "center" });
  }
  if (inp && !document.getElementById("wlcNeedPassword")?.classList.contains("hidden")) inp.focus();
  showToast("⚠️ กรุณาเข้าสู่ระบบก่อน", true);
}

async function submitLoginInline() {
  const inp = document.getElementById("welcomeLoginPassword");
  const err = document.getElementById("welcomeLoginError");
  try {
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: inp.value }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "เข้าสู่ระบบไม่สำเร็จ");
    appState.auth.authenticated = true;
    inp.value = "";
    err?.classList.add("hidden");
    updateAuthUI();
    showSaveFx("เข้าสู่ระบบผู้ดูแลแล้ว");
    switchMode("admin");
  } catch (e) {
    if (err) {
      err.textContent = e.message;
      err.classList.remove("hidden");
    }
    inp?.select();
  }
}

function openLoginModal() {
  const inp = document.getElementById("loginPassword");
  const err = document.getElementById("loginError");
  if (inp) inp.value = "";
  if (err) err.classList.add("hidden");
  openModal("loginModal");
  setTimeout(() => inp && inp.focus(), 50);
}

let pendingWelcomeAdminTab = null;

async function submitLogin() {
  const inp = document.getElementById("loginPassword");
  const err = document.getElementById("loginError");
  try {
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: inp.value }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "เข้าสู่ระบบไม่สำเร็จ");
    appState.auth.authenticated = true;
    updateAuthUI();
    closeModal("loginModal");
    showSaveFx("เข้าสู่ระบบผู้ดูแลแล้ว");
    await Promise.all([loadParticipants(), loadGsSyncStatus()]).catch(() => {});
    updateWelcomeSummary();
    switchMode("admin");
    if (pendingWelcomeAdminTab) {
      const nextTab = pendingWelcomeAdminTab;
      pendingWelcomeAdminTab = null;
      switchTab(nextTab);
    }
  } catch (e) {
    if (err) {
      err.textContent = e.message;
      err.classList.remove("hidden");
    }
  }
}

async function logoutAdmin() {
  try {
    await fetch("/api/auth/logout", { method: "POST" });
  } catch (_) {}
  appState.auth.authenticated = false;
  appState.participants = [];
  updateAuthUI();
  clearView();
  switchMode("welcome");
  showSaveFx("ออกจากระบบผู้ดูแลแล้ว");
}

/* -------------------- REMEMBER CURRENT SCREEN (refresh keeps the same page) -------------------- */
const VIEW_KEY = "luckydraw_view_v1";
function saveView(patch) {
  try {
    const cur = JSON.parse(sessionStorage.getItem(VIEW_KEY) || "{}");
    sessionStorage.setItem(VIEW_KEY, JSON.stringify({ ...cur, ...patch }));
  } catch (_) {}
}
function loadView() {
  try {
    return JSON.parse(sessionStorage.getItem(VIEW_KEY) || "null");
  } catch (_) {
    return null;
  }
}
function clearView() {
  try {
    sessionStorage.removeItem(VIEW_KEY);
  } catch (_) {}
}

async function restoreView() {
  const v = loadView();
  if (!v || !v.mode || v.mode === "welcome") return;
  if (v.mode === "admin") {
    switchMode("admin");
    if (v.tab) switchTab(v.tab);
    return;
  }
  if (v.mode === "public-winners") {
    switchMode("public-winners", { restore: true });
    return;
  }
  if (v.mode === "presentation") {
    switchMode("presentation", { restore: true });
    const prizeId = Number(v.prizeId) || null;
    if (!prizeId || !appState.prizes.some((p) => p.id === prizeId)) {
      saveView({ prizeId: null });
      return;
    }
    let st = null;
    try {
      st = await fetch("/api/remote/state").then((r) => (r.ok ? r.json() : null));
    } catch (_) {}
    const midRound = st && (st.status === "spinning" || st.status === "announced") && st.prize_id === prizeId;
    await selectPrizeForDraw(prizeId, Boolean(midRound));
    if (midRound && st.status === "announced" && Array.isArray(st.winners) && st.winners.length) {
      showWinnerAnnouncement(st.winners, st.prize_status || { remaining_count: st.prize ? st.prize.remaining_count : 0 });
    }
  }
}

/* -------------------- UTILITIES & AUTO-SAVE STATUS -------------------- */
function setSaveStatus(state, text) {
  const badge = document.getElementById("saveStatusBadge");
  if (!badge) return;
  badge.className = "save-badge";
  if (state === "saving") {
    badge.classList.add("saving");
    badge.textContent = text || "กำลังบันทึก...";
  } else if (state === "error") {
    badge.classList.add("error");
    badge.textContent = text || "บันทึกไม่สำเร็จ ✕";
  } else {
    badge.textContent = text || "บันทึกสำเร็จ ✓";
  }
}

function showToast(msg, isError = false) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.style.borderColor = isError ? "#f87171" : "var(--gold)";
  el.classList.remove("hidden");
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => el.classList.add("hidden"), 3800);
}

let saveFxTimer = null;
function showSaveFx(msg = "บันทึกเรียบร้อย") {
  let el = document.getElementById("saveFx");
  if (!el) {
    el = document.createElement("div");
    el.id = "saveFx";
    el.className = "save-fx hidden";
    el.innerHTML = `<div class="save-fx-card">
      <svg viewBox="0 0 64 64" class="save-fx-check" aria-hidden="true">
        <circle cx="32" cy="32" r="29"/><path d="M19 33 l9 9 l18 -20"/>
      </svg>
      <div class="save-fx-text"></div></div>`;
    el.addEventListener("click", hideSaveFx);
    document.body.appendChild(el);
  }
  el.querySelector(".save-fx-text").textContent = msg;
  el.classList.remove("hidden", "show");
  void el.offsetWidth;            // restart the animation
  el.classList.add("show");
  clearTimeout(saveFxTimer);
  saveFxTimer = setTimeout(hideSaveFx, 1400);
}
function hideSaveFx() {
  document.getElementById("saveFx")?.classList.add("hidden");
}
// live actions (spinning, heartbeat, login checks) must not pop up a save card
const SAVE_FX_SKIP = /\/api\/(remote\/|draw\/|remote-auth\/|auth\/)|heartbeat|reveal/;

async function apiFetch(url, options = {}) {
  const isMutation = options.method && options.method !== "GET";
  if (isMutation) setSaveStatus("saving", "กำลังบันทึก...");
  try {
    const res = await fetch(url, options);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (isMutation) setSaveStatus("error", "บันทึกไม่สำเร็จ ✕");
      if (res.status === 401 && data.need_login) {
        appState.auth.authenticated = false;
        updateAuthUI();
        const inPres = !document.getElementById("presentationMode")?.classList.contains("hidden");
        if (!inPres) openLoginModal();
      }
      throw new Error(data.error || `HTTP ${res.status}`);
    }
    if (isMutation) setSaveStatus("saved", "บันทึกสำเร็จ ✓");
    if (isMutation && !SAVE_FX_SKIP.test(url)) showSaveFx("บันทึกเรียบร้อย");
    return data;
  } catch (err) {
    if (isMutation) setSaveStatus("error", "บันทึกไม่สำเร็จ ✕");
    throw err;
  }
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function normalizeImgUrl(url) {
  const u = (url || "").trim();
  if (!u) return "";
  if (u.includes("drive.google.com")) {
    const m = u.match(/\/file\/d\/([a-zA-Z0-9_-]+)/) || u.match(/[?&]id=([a-zA-Z0-9_-]+)/);
    if (m) return `https://drive.google.com/thumbnail?id=${m[1]}&sz=w1000`;
  }
  return u;
}

function avatarUrl(path) {
  if (!appState.settings.show_photos && appState.settings.show_photos !== undefined) {
    return DEFAULT_AVATAR;
  }
  const clean = normalizeImgUrl(path);
  return clean ? clean : DEFAULT_AVATAR;
}

/* -------------------- INITIALIZATION & MODE SWITCHING -------------------- */
async function initApp() {
  const urlParams = new URLSearchParams(window.location.search);
  const isRemote = urlParams.get("mode") === "remote" || window.location.pathname === "/remote";
  if (isRemote) {
    await initRemoteMode();
    return;
  }
  const isPublicWinners = urlParams.get("mode") === "winners" || window.location.pathname === "/winners";
  try {
    await loadAuthStatus();
    const loaders = [loadSettings(), loadPrizes(), loadWinners()];
    if (canUseAdmin()) loaders.push(loadParticipants(), loadGsSyncStatus());
    await Promise.all(loaders);
    setSaveStatus("saved", "บันทึกอัตโนมัติพร้อมใช้งาน ✓");
    updateWelcomeSummary();
    try {
      if (isPublicWinners) {
        switchMode("public-winners");
      } else {
        await restoreView();
      }
    } catch (restoreErr) {
      // Only when something really breaks do we fall back to the first page
      clearView();
      switchMode("welcome");
    }
  } catch (err) {
    clearView();
    switchMode("welcome");
    showToast("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้: " + err.message, true);
  }
}

function enterSystemFromWelcome(targetMode) {
  switchMode(targetMode || "admin");
}

// Open the standalone reward-tracking page from the public landing screen.
// Keep the existing admin password protection; return to this page after login.
function openUnclaimedFromWelcome() {
  pendingWelcomeAdminTab = "unclaimed";
  if (!canUseAdmin()) {
    requireLoginFromWelcome();
    return;
  }
  pendingWelcomeAdminTab = null;
  switchMode("admin");
  switchTab("unclaimed");
}

function updateWelcomeSummary() {
  const s = appState.settings || {};
  if (typeof renderWelcomeChecklist === "function") renderWelcomeChecklist();
  const evEl = document.getElementById("welcomeEventName");
  const orgEl = document.getElementById("welcomeOrgName");
  const logoEl = document.getElementById("welcomeLogo");
  if (evEl && s.event_name) evEl.textContent = s.event_name;
  if (orgEl && s.org_name) orgEl.textContent = s.org_name;
  if (logoEl) {
    if (s.org_logo) {
      logoEl.src = normalizeImgUrl(s.org_logo);
      logoEl.classList.remove("hidden");
    } else {
      logoEl.classList.add("hidden");
    }
  }
  const pEl = document.getElementById("welcomeStatPart");
  const prEl = document.getElementById("welcomeStatPrize");
  const wEl = document.getElementById("welcomeStatWon");
  if (pEl) pEl.textContent = String((appState.participants || []).length);
  if (prEl) prEl.textContent = String((appState.prizes || []).length);
  if (wEl) wEl.textContent = String((appState.winners || []).filter((w) => (w.status || "won") === "won").length);
  const pendingCnt = (appState.winners || []).filter((w) => w.status !== "absent" && (w.claim_status || "pending") !== "received").length;
  const unclaimedEl = document.getElementById("welcomeUnclaimedCount");
  if (unclaimedEl) unclaimedEl.textContent = `${pendingCnt} คนรอรับ`;
  const pubWinEl = document.getElementById("welcomePublicWinnersCount");
  if (pubWinEl) pubWinEl.textContent = `${pendingCnt} คนรอรับ`;
}

function switchMode(mode, opts = {}) {
  if (mode === "admin" && !canUseAdmin()) {
    requireLoginFromWelcome();
    return;
  }
  if (!opts.restore) saveView({ mode, prizeId: null });
  const welcome = document.getElementById("welcomeMode");
  const admin = document.getElementById("adminMode");
  const pres = document.getElementById("presentationMode");
  const pubWin = document.getElementById("publicWinnersMode");
  if (mode === "welcome") {
    stopUnclaimedLiveRefresh();
    stopPublicWinnersLiveRefresh();
    admin?.classList.add("hidden");
    pres?.classList.add("hidden");
    pubWin?.classList.add("hidden");
    welcome?.classList.remove("hidden");
    presSparkleRunning = false;
    stopDrawTimers();
    stopRemoteSubscription();
    updateWelcomeSummary();
  } else if (mode === "public-winners") {
    stopUnclaimedLiveRefresh();
    welcome?.classList.add("hidden");
    admin?.classList.add("hidden");
    pres?.classList.add("hidden");
    pubWin?.classList.remove("hidden");
    presSparkleRunning = false;
    stopDrawTimers();
    stopRemoteSubscription();
    syncPublicWinnersHeader();
    refreshPublicWinners(false);
    startPublicWinnersLiveRefresh();
  } else if (mode === "presentation") {
    stopPublicWinnersLiveRefresh();
    welcome?.classList.add("hidden");
    admin?.classList.add("hidden");
    pubWin?.classList.add("hidden");
    pres?.classList.remove("hidden");
    renderPresentationPrizes();
    if (opts.restore) {
      document.getElementById("presDrawView")?.classList.add("hidden");
      document.getElementById("presPrizeSelectView")?.classList.remove("hidden");
    } else {
      backToPrizeSelect();
    }
    startPresSparkles();
    startRemoteSubscription(handlePresentationRemoteSnapshot);
  } else {
    stopPublicWinnersLiveRefresh();
    welcome?.classList.add("hidden");
    pres?.classList.add("hidden");
    pubWin?.classList.add("hidden");
    admin?.classList.remove("hidden");
    presSparkleRunning = false;
    stopDrawTimers();
    stopRemoteSubscription();
    loadPrizes();
    loadWinners();
  }
}

let unclaimedLiveTimer = null;
function startUnclaimedLiveRefresh() {
  if (unclaimedLiveTimer) clearInterval(unclaimedLiveTimer);
  unclaimedLiveTimer = setInterval(async () => {
    if (!document.getElementById("tab-unclaimed")?.classList.contains("hidden") && canUseAdmin()) {
      try { await loadWinners(); } catch (_) {}
    }
  }, 2500);
}
function stopUnclaimedLiveRefresh() {
  if (unclaimedLiveTimer) clearInterval(unclaimedLiveTimer);
  unclaimedLiveTimer = null;
}

function switchTab(tabName) {
  saveView({ tab: tabName });
  if (tabName === "unclaimed") {
    openUnclaimedPage();
    startUnclaimedLiveRefresh();
  } else {
    stopUnclaimedLiveRefresh();
  }
  if (tabName === "settings") loadRemotePin();
  if (tabName === "history") loadWinners().catch(() => {});
  if (tabName === "prizes") loadPrizes().catch(() => {});
  if (tabName === "participants" && canUseAdmin()) loadParticipants().catch(() => {});
  document.querySelectorAll(".tab-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.tab === tabName);
  });
  document.querySelectorAll("main > section").forEach((sec) => {
    sec.classList.toggle("hidden", sec.id !== `tab-${tabName}`);
  });
}

function openModal(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.classList.remove("hidden");
  el.querySelector(".modal-box")?.scrollTo?.(0, 0);
}
function closeModal(id) {
  document.getElementById(id)?.classList.add("hidden");
}

// Modals live at the top level of the page so no header or panel can paint over them.
function liftModalsToBody() {
  document.querySelectorAll(".modal-backdrop").forEach((m) => {
    if (m.parentElement !== document.body) document.body.appendChild(m);
  });
}
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", liftModalsToBody);
} else {
  liftModalsToBody();
}
// Escape closes the top-most open modal; clicking the dark area outside the box also closes it.
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  const open = [...document.querySelectorAll(".modal-backdrop:not(.hidden)")].pop();
  if (open) open.classList.add("hidden");
});
document.addEventListener("click", (e) => {
  const t = e.target;
  if (t && t.classList && t.classList.contains("modal-backdrop") && !t.hasAttribute("data-static")) {
    t.classList.add("hidden");
  }
});

document.addEventListener("fullscreenchange", () => {
  document.body.classList.toggle("pres-fs", !!document.fullscreenElement);
});

function toggleFullscreen() {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen?.().catch(() => {});
  } else {
    document.exitFullscreen?.().catch(() => {});
  }
}

/* -------------------- SETTINGS & BRANDING -------------------- */
async function loadSettings() {
  const data = await apiFetch("/api/settings");
  appState.settings = data.settings;
  applySettingsToUI();
  renderDisplayColumnsSelector();
}

const DEFAULT_FAVICON = "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>🎁</text></svg>";
const DEFAULT_PAGE_TITLE = "ระบบสุ่มจับรางวัลปีใหม่ | New Year Lucky Draw";
function applyBrowserTabIdentity(s) {
  document.title = (s && s.page_title) || DEFAULT_PAGE_TITLE;
  let link = document.querySelector("link[rel='icon']");
  if (!link) {
    link = document.createElement("link");
    link.rel = "icon";
    document.head.appendChild(link);
  }
  link.href = (s && s.favicon_url) || DEFAULT_FAVICON;
}

function applySettingsToUI() {
  const s = appState.settings;
  document.body.className = `theme-${s.theme_color || "gold-black"}`;
  if (s.bg_image) {
    document.body.style.backgroundImage = `linear-gradient(rgba(8,8,14,0.72), rgba(8,8,14,0.84)), url('${s.bg_image}')`;
  } else {
    document.body.style.backgroundImage = "";
  }

  document.getElementById("adminEventName").textContent = s.event_name || "";
  document.getElementById("adminOrgName").textContent = s.org_name || "";
  document.getElementById("presEventName").textContent = s.event_name || "";
  document.getElementById("presOrgName").textContent = s.org_name || "";

  const adminLogo = document.getElementById("adminLogo");
  const presLogo = document.getElementById("presLogo");
  if (s.org_logo) {
    adminLogo.src = s.org_logo;
    presLogo.src = s.org_logo;
    adminLogo.classList.remove("hidden");
    presLogo.classList.remove("hidden");
  } else {
    adminLogo.classList.add("hidden");
    presLogo.classList.add("hidden");
  }

  // Settings Form
  document.getElementById("setEventName").value = s.event_name || "";
  document.getElementById("setOrgName").value = s.org_name || "";
  document.getElementById("setThemeColor").value = s.theme_color || "gold-black";
  document.getElementById("setAnimSpeed").value = s.animation_speed || "normal";
  const autoBk = document.getElementById("setAutoBackup");
  if (autoBk) autoBk.checked = !!s.auto_backup;
  const histAuto = document.getElementById("histAutoBackup");
  if (histAuto) histAuto.checked = !!s.auto_backup;
  const spinSel = document.getElementById("setSpinSeconds");
  if (spinSel) spinSel.value = String(s.spin_seconds || 5);
  const drawSpin = document.getElementById("drawSpinSelect");
  if (drawSpin) drawSpin.value = String(s.spin_seconds || 5);
  document.getElementById("setOrgLogo").value = s.org_logo || "";
  document.getElementById("setBgImage").value = s.bg_image || "";
  document.getElementById("setPageTitle").value = s.page_title || "";
  document.getElementById("setFavicon").value = s.favicon_url || "";
  applyBrowserTabIdentity(s);
  document.getElementById("setSoundEnabled").checked = !!s.sound_enabled;
  if (String(s.spin_sound || "").startsWith("/uploads/")) addSoundOption("setSpinSound", s.spin_sound, "🎵 เสียงที่อัปโหลด");
  if (String(s.win_sound || "").startsWith("/uploads/")) addSoundOption("setWinSound", s.win_sound, "🎵 เสียงที่อัปโหลด");
  document.getElementById("setSpinSound").value = s.spin_sound || "tick";
  document.getElementById("setWinSound").value = s.win_sound || "fanfare";
  document.getElementById("setFireworksEnabled").checked = !!s.fireworks_enabled;
  document.getElementById("setConfettiEnabled").checked = !!s.confetti_enabled;
  document.getElementById("setShowPhotos").checked = s.show_photos !== false;

  document.getElementById("presSoundBtn").textContent = s.sound_enabled ? "🔊 เสียง: เปิด" : "🔇 เสียง: ปิด";
}

async function saveSettings() {
  const payload = {
    event_name: document.getElementById("setEventName").value.trim(),
    org_name: document.getElementById("setOrgName").value.trim(),
    theme_color: document.getElementById("setThemeColor").value,
    animation_speed: document.getElementById("setAnimSpeed").value,
    spin_seconds: Number(document.getElementById("setSpinSeconds")?.value) || 5,
    auto_backup: !!document.getElementById("setAutoBackup")?.checked,
    org_logo: document.getElementById("setOrgLogo").value.trim(),
    bg_image: document.getElementById("setBgImage").value.trim(),
    page_title: document.getElementById("setPageTitle").value.trim(),
    favicon_url: document.getElementById("setFavicon").value.trim(),
    sound_enabled: document.getElementById("setSoundEnabled").checked,
    spin_sound: document.getElementById("setSpinSound").value,
    win_sound: document.getElementById("setWinSound").value,
    fireworks_enabled: document.getElementById("setFireworksEnabled").checked,
    confetti_enabled: document.getElementById("setConfettiEnabled").checked,
    show_photos: document.getElementById("setShowPhotos").checked,
    display_columns: Array.from(document.querySelectorAll("#displayColumnsList input:checked")).map((el) => el.value),
  };
  try {
    const res = await apiFetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    appState.settings = res.settings;
    applySettingsToUI();
    showToast("บันทึกการตั้งค่าระบบสำเร็จ");
  } catch (err) {
    showToast(err.message, true);
  }
}

async function toggleSoundQuick() {
  appState.settings.sound_enabled = !appState.settings.sound_enabled;
  try {
    await apiFetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sound_enabled: appState.settings.sound_enabled }),
    });
    applySettingsToUI();
  } catch (err) {
    showToast(err.message, true);
  }
}

async function uploadImageFile(file, category) {
  const fd = new FormData();
  fd.append("file", file);
  fd.append("category", category);
  const res = await apiFetch("/api/upload-image", { method: "POST", body: fd });
  return res.url;
}

async function uploadSoundFile(event, kind) {
  const file = event.target.files?.[0];
  if (!file) return;
  const fd = new FormData();
  fd.append("file", file);
  try {
    const res = await apiFetch("/api/upload-sound", { method: "POST", body: fd });
    const selId = kind === "spin" ? "setSpinSound" : "setWinSound";
    addSoundOption(selId, res.url, `🎵 ${file.name}`);
    document.getElementById(selId).value = res.url;
    showToast("อัปโหลดเสียงสำเร็จ กดบันทึกการตั้งค่าเพื่อใช้งาน");
  } catch (err) {
    showToast(err.message, true);
  } finally {
    event.target.value = "";
  }
}

function addSoundOption(selId, value, label) {
  const sel = document.getElementById(selId);
  if (!sel || [...sel.options].some((o) => o.value === value)) return;
  const opt = document.createElement("option");
  opt.value = value;
  opt.textContent = label;
  sel.appendChild(opt);
}

// uploaded sounds are played from their file; the built-in sounds stay as they are
const customAudio = { spin: null, win: null };
function playCustomSound(kind, url) {
  try {
    const abs = new URL(url, location.href).href;
    if (!customAudio[kind] || customAudio[kind].src !== abs) {
      customAudio[kind] = new Audio(url);
      customAudio[kind].volume = 0.7;
    }
    const a = customAudio[kind];
    a.currentTime = 0;
    a.play().catch(() => {});
  } catch (_) {}
}

async function uploadBrandingImage(event, targetInputId) {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    const url = await uploadImageFile(file, "branding");
    document.getElementById(targetInputId).value = url;
    showToast("อัปโหลดรูปภาพสำเร็จ กดบันทึกการตั้งค่าเพื่อใช้งาน");
  } catch (err) {
    showToast(err.message, true);
  }
}

/* -------------------- PARTICIPANTS CRUD & DYNAMIC COLUMNS -------------------- */
async function loadParticipants() {
  const q = encodeURIComponent(document.getElementById("participantSearch")?.value || "");
  const data = await apiFetch(`/api/participants?q=${q}`);
  appState.participants = data.participants;
  document.getElementById("tabParticipantCount").textContent = data.total;
  renderParticipantsTable();
  renderDisplayColumnsSelector();
}

function renderParticipantsTable() {
  const list = appState.participants;
  const tableWrap = document.getElementById("participantsTableWrap");
  const emptyState = document.getElementById("participantsEmptyState");
  const searchVal = (document.getElementById("participantSearch")?.value || "").trim();

  if (!list.length && !searchVal) {
    tableWrap.classList.add("hidden");
    emptyState.classList.remove("hidden");
    return;
  }
  tableWrap.classList.remove("hidden");
  emptyState.classList.add("hidden");

  const thead = document.getElementById("participantsThead");
  const tbody = document.getElementById("participantsTbody");

  const fileCols = [];
  const seenKeys = new Set();
  for (const p of list) {
    if (p.extra_data && typeof p.extra_data === "object") {
      for (const k of Object.keys(p.extra_data)) {
        if (!seenKeys.has(k)) {
          seenKeys.add(k);
          const isEmptyPhantom = /^Column_\d+$/.test(k) && list.every((row) => !String((row.extra_data || {})[k] ?? "").trim());
          if (!isEmptyPhantom) fileCols.push(k);
        }
      }
    }
  }

  if (fileCols.length > 0) {
    thead.innerHTML = `<tr><th>#</th><th>รูปภาพ</th>${fileCols.map((k) => `<th>${escapeHtml(k)}</th>`).join("")}<th>จัดการ</th></tr>`;
    tbody.innerHTML = list
      .map(
        (p, idx) => `
        <tr>
          <td>${idx + 1}</td>
          <td><img class="avatar-sm" src="${escapeHtml(avatarUrl(p.photo_path))}" onerror="this.src='${DEFAULT_AVATAR}'" alt="" /></td>
          ${fileCols.map((k) => `<td>${escapeHtml((p.extra_data && p.extra_data[k] !== undefined) ? p.extra_data[k] : "")}</td>`).join("")}
          <td style="white-space:nowrap;">
            <button class="btn btn-outline btn-sm" onclick="openParticipantModal(${p.id})">แก้ไข</button>
            <button class="btn btn-red btn-sm" onclick="deleteParticipant(${p.id})">ลบ</button>
          </td>
        </tr>
      `
      )
      .join("");
  } else {
    thead.innerHTML = `<tr><th>#</th><th>รูปภาพ</th><th>รหัสพนักงาน</th><th>ชื่อ-นามสกุล</th><th>ตำแหน่ง</th><th>แผนก</th><th>จัดการ</th></tr>`;
    if (!list.length) {
      tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;color:var(--text-muted);padding:30px;">ไม่พบรายชื่อที่ค้นหา</td></tr>`;
      return;
    }
    tbody.innerHTML = list
      .map(
        (p, idx) => `
        <tr>
          <td>${idx + 1}</td>
          <td><img class="avatar-sm" src="${escapeHtml(avatarUrl(p.photo_path))}" onerror="this.src='${DEFAULT_AVATAR}'" alt="" /></td>
          <td>${escapeHtml(p.employee_id || "-")}</td>
          <td style="font-weight:600;">${escapeHtml(p.full_name)}</td>
          <td>${escapeHtml(p.position || "-")}</td>
          <td>${escapeHtml(p.department || "-")}</td>
          <td style="white-space:nowrap;">
            <button class="btn btn-outline btn-sm" onclick="openParticipantModal(${p.id})">แก้ไข</button>
            <button class="btn btn-red btn-sm" onclick="deleteParticipant(${p.id})">ลบ</button>
          </td>
        </tr>
      `
      )
      .join("");
  }
}

function openClearParticipantsModal() {
  openModal("clearParticipantsModal");
}

async function confirmClearParticipants() {
  try {
    const res = await apiFetch("/api/participants/clear", { method: "POST" });
    closeModal("clearParticipantsModal");
    await Promise.all([loadParticipants(), loadPrizes(), loadWinners()]);
    showToast(`ลบรายชื่อผู้เข้าร่วมทั้งหมดแล้ว (${res.deleted_participants} รายการ)`);
  } catch (err) {
    showToast(err.message, true);
  }
}

function openParticipantModal(id = null) {
  document.getElementById("editParticipantId").value = id || "";
  if (id) {
    const p = appState.participants.find((x) => x.id === id);
    if (!p) return;
    document.getElementById("participantModalTitle").textContent = "แก้ไขข้อมูลผู้เข้าร่วม";
    document.getElementById("pFullName").value = p.full_name;
    document.getElementById("pEmpId").value = p.employee_id;
    document.getElementById("pPosition").value = p.position;
    document.getElementById("pDepartment").value = p.department;
    document.getElementById("pPhotoPath").value = p.photo_path;
  } else {
    document.getElementById("participantModalTitle").textContent = "เพิ่มผู้เข้าร่วมใหม่";
    document.getElementById("pFullName").value = "";
    document.getElementById("pEmpId").value = "";
    document.getElementById("pPosition").value = "";
    document.getElementById("pDepartment").value = "";
    document.getElementById("pPhotoPath").value = "";
  }
  openModal("participantModal");
}

async function uploadParticipantPhoto(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    const url = await uploadImageFile(file, "avatars");
    document.getElementById("pPhotoPath").value = url;
    showToast("อัปโหลดและปรับขนาดรูปภาพสำเร็จ");
  } catch (err) {
    showToast(err.message, true);
  }
}

async function saveParticipant() {
  const id = document.getElementById("editParticipantId").value;
  const payload = {
    full_name: document.getElementById("pFullName").value.trim(),
    employee_id: document.getElementById("pEmpId").value.trim(),
    position: document.getElementById("pPosition").value.trim(),
    department: document.getElementById("pDepartment").value.trim(),
    photo_path: document.getElementById("pPhotoPath").value.trim(),
  };
  try {
    if (id) {
      await apiFetch(`/api/participants/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
    } else {
      await apiFetch("/api/participants", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
    }
    closeModal("participantModal");
    await loadParticipants();
    showToast("บันทึกข้อมูลผู้เข้าร่วมสำเร็จ");
  } catch (err) {
    showToast(err.message, true);
  }
}

async function deleteParticipant(id) {
  if (!confirm("ต้องการลบรายชื่อผู้เข้าร่วมนี้หรือไม่?")) return;
  try {
    await apiFetch(`/api/participants/${id}`, { method: "DELETE" });
    await loadParticipants();
    showToast("ลบรายชื่อผู้เข้าร่วมแล้ว");
  } catch (err) {
    showToast(err.message, true);
  }
}

/* -------------------- IMPORT EXCEL / CSV / GOOGLE SHEETS -------------------- */
async function previewFileImport() {
  const file = document.getElementById("importFileInput").files?.[0];
  if (!file) return showToast("กรุณาเลือกไฟล์ .xlsx หรือ .csv", true);
  const fd = new FormData();
  fd.append("file", file);
  try {
    const data = await apiFetch("/api/import/preview", { method: "POST", body: fd });
    showImportPreview(data);
  } catch (err) {
    showToast(err.message, true);
  }
}

function showSavingModal(title, desc) {
  const t = document.getElementById("savingProgressTitle");
  const d = document.getElementById("savingProgressDesc");
  if (t) t.textContent = title || "กำลังบันทึกข้อมูล...";
  if (d) d.textContent = desc || "กรุณารอสักครู่ อย่าเพิ่งปิดหน้าต่างนี้";
  openModal("savingProgressModal");
}

function hideSavingModal() {
  closeModal("savingProgressModal");
}

async function previewSheetsImport() {
  const url = document.getElementById("googleSheetsUrl").value.trim();
  if (!url) return showToast("กรุณาวางลิงก์ Google Sheets", true);
  showSavingModal("📥 กำลังดึงข้อมูลจาก Google Sheets...", "ระบบกำลังเชื่อมต่อและอ่านรายชื่อจากชีต กรุณารอสักครู่");
  try {
    const data = await apiFetch("/api/import/preview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ google_sheets_url: url }),
    });
    showImportPreview(data);
  } catch (err) {
    showToast(err.message, true);
  } finally {
    hideSavingModal();
  }
}

function showImportPreview(data) {
  appState.importPreview = data;
  document.getElementById("importMappingSection").classList.remove("hidden");
  document.getElementById("importTotalCount").textContent = data.total_rows;

  const opts = [`<option value="">-- ไม่ระบุ --</option>`]
    .concat(data.headers.map((h) => `<option value="${escapeHtml(h)}">${escapeHtml(h)}</option>`))
    .join("");

  const fields = [
    ["mapFullName", "full_name"],
    ["mapEmpId", "employee_id"],
    ["mapPosition", "position"],
    ["mapDepartment", "department"],
    ["mapPhotoUrl", "photo_url"],
  ];
  for (const [elId, key] of fields) {
    const sel = document.getElementById(elId);
    sel.innerHTML = opts;
    sel.value = data.suggested_mapping?.[key] || "";
  }

  document.getElementById("importPreviewThead").innerHTML = `<tr>${data.headers
    .map((h) => `<th>${escapeHtml(h)}</th>`)
    .join("")}</tr>`;
  document.getElementById("importPreviewTbody").innerHTML = data.preview_rows
    .map((r) => `<tr>${data.headers.map((h) => `<td>${escapeHtml(r[h] || "")}</td>`).join("")}</tr>`)
    .join("");
}

async function commitImport() {
  if (!appState.importPreview) return;
  const mapping = {
    full_name: document.getElementById("mapFullName").value,
    employee_id: document.getElementById("mapEmpId").value,
    position: document.getElementById("mapPosition").value,
    department: document.getElementById("mapDepartment").value,
    photo_url: document.getElementById("mapPhotoUrl").value,
  };
  if (!mapping.full_name) {
    return showToast("กรุณาเลือกคอลัมน์สำหรับ ชื่อ-นามสกุล", true);
  }
  const totalCount = (appState.importPreview.records || []).length;
  const fastPhoto = document.getElementById("importFastPhotoUrls")?.checked !== false;
  showSavingModal(
    `💾 กำลังบันทึกรายชื่อ ${totalCount} รายการ...`,
    fastPhoto
      ? "กำลังบันทึกข้อมูลลงฐานข้อมูล (โหมดนำเข้าด่วน) กรุณารอสักครู่..."
      : "กำลังดาวน์โหลดรูปภาพและบันทึกลงฐานข้อมูล อย่าเพิ่งปิดหน้าต่างนี้..."
  );
  try {
    const res = await apiFetch("/api/import/commit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        records: appState.importPreview.records,
        mapping,
        duplicate_mode: document.getElementById("duplicateMode").value,
        replace_all: !!document.getElementById("importReplaceAll")?.checked,
        fast_photo_urls: fastPhoto,
      }),
    });
    await loadParticipants();
    await loadPrizes();
    showToast(
      `นำเข้าสำเร็จ: เพิ่มใหม่ ${res.inserted} | อัปเดต ${res.updated} | ข้ามซ้ำ ${res.skipped_duplicates}`
    );
    switchTab("participants");
  } catch (err) {
    showToast(err.message, true);
  } finally {
    hideSavingModal();
  }
}

/* -------------------- PRIZE MANAGEMENT -------------------- */
async function loadPrizes() {
  const data = await apiFetch("/api/prizes");
  appState.prizes = data.prizes;
  // only prizes with an ANNOUNCED round are revealed (the spinning round does not count)
  (data.prizes || []).forEach((p) => { if ((p.revealed_count || 0) > 0) revealedPrizeIds.add(p.id); });
  document.getElementById("tabPrizeCount").textContent = data.prizes.length;
  renderAdminPrizes();
  if (!document.getElementById("presentationMode").classList.contains("hidden")) {
    renderPresentationPrizes();
  }
}

function renderAdminPrizes() {
  const wrap = document.getElementById("adminPrizeGrid");
  if (!wrap) return;
  if (!appState.prizes.length) {
    wrap.innerHTML = `<div class="empty-state" style="padding:36px 16px;"><div class="empty-icon">🎁</div><p>ยังไม่มีรายการรางวัล กด "+ เพิ่มรายการรางวัล" เพื่อเริ่มต้น</p></div>`;
    return;
  }
  const sorted = [...appState.prizes];  // already in display order from the server
  wrap.innerHTML = `
    <table>
      <thead>
        <tr>
          <th style="width:52px;text-align:center;">#</th>
          <th style="width:76px;text-align:center;">รูปภาพ</th>
          <th>ชื่อรางวัล</th>
          <th style="width:150px;text-align:center;">คงเหลือ / ทั้งหมด</th>
          <th style="width:130px;text-align:center;">ผู้มีสิทธิ์</th>
          <th style="width:170px;text-align:center;">จัดการ</th>
        </tr>
      </thead>
      <tbody>
        ${sorted
          .map((pr, idx) => {
            return `
            <tr>
              <td style="text-align:center;">${idx + 1}</td>
              <td style="text-align:center;">
                <img class="prize-table-thumb" src="${escapeHtml(pr.image_path || DEFAULT_PRIZE_IMG)}" onerror="this.src='${DEFAULT_PRIZE_IMG}'" alt="${escapeHtml(pr.name)}" />
              </td>
              <td style="font-weight:700;font-size:1rem;">${escapeHtml(pr.name)}</td>
              <td style="text-align:center;">
                <span class="badge ${pr.remaining_count > 0 ? "badge-green" : ""}">${pr.remaining_count} / ${pr.quantity}</span>
              </td>
              <td style="text-align:center;">${pr.eligible_count} คน</td>
              <td style="text-align:center;">
                <div style="display:inline-flex;gap:6px;">
                  <button class="btn btn-outline btn-sm" onclick="openPrizeModal(${pr.id})">✏️ แก้ไข</button>
                  <button class="btn btn-red btn-sm" onclick="deletePrize(${pr.id})">🗑️ ลบ</button>
                </div>
              </td>
            </tr>`;
          })
          .join("")}
      </tbody>
    </table>`;
}

let editingPrizeBaseQty = 1;
let editingPrizeInitialQty = 1;
let editingPrizeWonCount = 0;

function onPrizeTypeChange() {
  const isEditing = !!document.getElementById("editPrizeId").value;
  const t = document.getElementById("prType").value;
  const qtyInput = document.getElementById("prQuantity");
  if (isEditing) {
    qtyInput.disabled = true;
    qtyInput.readOnly = true;
  } else {
    qtyInput.disabled = false;
    qtyInput.readOnly = false;
  }
}

function stepPrizeQtyDelta(step) {
  const deltaInp = document.getElementById("prQtyDelta");
  if (!deltaInp) return;
  const cur = parseInt(deltaInp.value, 10) || 0;
  deltaInp.value = String(cur + step);
  recalcPrizeQuantity();
}

function recalcPrizeQuantity() {
  const deltaInp = document.getElementById("prQtyDelta");
  const qtyInput = document.getElementById("prQuantity");
  const addedInp = document.getElementById("prAddedQty");
  const hint = document.getElementById("prQtyCalcHint");
  if (!deltaInp || !qtyInput) return;
  const delta = parseInt(deltaInp.value, 10) || 0;
  const minAllowed = Math.max(1, editingPrizeWonCount);
  const nextQty = Math.max(minAllowed, editingPrizeBaseQty + delta);
  qtyInput.value = String(nextQty);
  const addedFromOrig = nextQty - editingPrizeInitialQty;
  if (addedInp) {
    addedInp.value = addedFromOrig > 0
      ? `+${addedFromOrig} รางวัล (จากเดิม ${editingPrizeInitialQty})`
      : (addedFromOrig < 0 ? `${addedFromOrig} รางวัล (จากเดิม ${editingPrizeInitialQty})` : `0 (เท่าเดิม ${editingPrizeInitialQty})`);
  }
  if (hint) {
    const signStr = delta >= 0 ? `+${delta}` : `${delta}`;
    const wonNote = editingPrizeWonCount > 0 ? ` (แจกไปแล้ว ${editingPrizeWonCount})` : "";
    hint.textContent = `ปัจจุบัน ${editingPrizeBaseQty} ${signStr} = ${nextQty} รางวัล${wonNote}`;
  }
}

// prizes whose name is hidden stay hidden until a round of that prize is announced
const revealedPrizeIds = new Set();
function isPrizeNameHidden(pr) {
  return !!(pr && pr.hide_name && !revealedPrizeIds.has(pr.id));
}
function displayPrizeName(pr) {
  if (!pr) return "";
  return isPrizeNameHidden(pr) ? "🎭 รางวัลลับ" : (pr.name || "");
}

function openPrizeModal(id = null) {
  document.getElementById("editPrizeId").value = id || "";
  const ordEl = document.getElementById("prOrder");
  if (ordEl) {
    const cur = id ? appState.prizes.find((x) => x.id === id) : null;
    ordEl.value = cur && cur.sort_order ? String(cur.sort_order) : "";
  }
  const hideEl = document.getElementById("prHideName");
  if (hideEl) {
    const cur2 = id ? appState.prizes.find((x) => x.id === id) : null;
    hideEl.checked = !!(cur2 && cur2.hide_name);
  }
  const adjGroup = document.getElementById("prQtyAdjustGroup");
  const addedGroup = document.getElementById("prAddedQtyGroup");
  const deltaInp = document.getElementById("prQtyDelta");
  if (id) {
    const pr = appState.prizes.find((x) => x.id === id);
    if (!pr) return;
    editingPrizeBaseQty = pr.quantity || 1;
    editingPrizeInitialQty = pr.initial_quantity || pr.quantity || 1;
    editingPrizeWonCount = pr.won_count || 0;
    document.getElementById("prizeModalTitle").textContent = "แก้ไขรายการรางวัล";
    document.getElementById("prName").value = pr.name;
    document.getElementById("prType").value = pr.prize_type;
    document.getElementById("prQuantity").value = String(editingPrizeBaseQty);
    document.getElementById("prImagePath").value = pr.image_path;
    if (adjGroup) adjGroup.classList.remove("hidden");
    if (addedGroup) addedGroup.classList.remove("hidden");
    if (deltaInp) deltaInp.value = "0";
    recalcPrizeQuantity();
  } else {
    editingPrizeBaseQty = 1;
    editingPrizeInitialQty = 1;
    editingPrizeWonCount = 0;
    document.getElementById("prizeModalTitle").textContent = "เพิ่มรายการรางวัลใหม่";
    document.getElementById("prName").value = "";
    document.getElementById("prType").value = "normal";
    document.getElementById("prQuantity").value = "1";
    document.getElementById("prImagePath").value = "";
    if (adjGroup) adjGroup.classList.add("hidden");
    if (addedGroup) addedGroup.classList.add("hidden");
  }
  onPrizeTypeChange();
  openModal("prizeModal");
}

async function uploadPrizePhoto(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    const url = await uploadImageFile(file, "prizes");
    document.getElementById("prImagePath").value = url;
    showToast("อัปโหลดรูปภาพรางวัลสำเร็จ");
  } catch (err) {
    showToast(err.message, true);
  }
}

async function savePrize() {
  const id = document.getElementById("editPrizeId").value;
  const payload = {
    name: document.getElementById("prName").value.trim(),
    prize_type: "normal",
    sort_order: document.getElementById("prOrder")?.value.trim() || "",
    hide_name: !!document.getElementById("prHideName")?.checked,
    quantity: Number(document.getElementById("prQuantity").value) || 1,
    image_path: document.getElementById("prImagePath").value.trim(),
  };
  try {
    if (id) {
      await apiFetch(`/api/prizes/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
    } else {
      await apiFetch("/api/prizes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
    }
    closeModal("prizeModal");
    await loadPrizes();
    showToast("บันทึกรายการรางวัลสำเร็จ");
  } catch (err) {
    showToast(err.message, true);
  }
}

async function deletePrize(id) {
  if (!confirm("ต้องการลบรายการรางวัลนี้หรือไม่?")) return;
  try {
    await apiFetch(`/api/prizes/${id}`, { method: "DELETE" });
    await loadPrizes();
    showToast("ลบรายการรางวัลแล้ว");
  } catch (err) {
    showToast(err.message, true);
  }
}

/* -------------------- PRESENTATION & DYNAMIC LUCKY DRAW -------------------- */
function renderPresentationPrizes() {
  const grid = document.getElementById("presPrizeGrid");
  if (!appState.prizes.length) {
    grid.innerHTML = `<p style="text-align:center;color:var(--text-muted);grid-column:1/-1;">ยังไม่มีรายการรางวัล กรุณาเพิ่มรางวัลในโหมดผู้ดูแล</p>`;
    return;
  }
  const sorted = [...appState.prizes].sort((a, b) => (a.prize_type === "grand" ? 0 : 1) - (b.prize_type === "grand" ? 0 : 1));
  grid.innerHTML = sorted
    .map((pr) => {
      const isGrand = pr.prize_type === "grand";
      return `
      <div class="prize-card ${isGrand ? "grand" : ""}">
        <h3 class="prize-card-name">${escapeHtml(displayPrizeName(pr))}</h3>
        <img class="prize-img" src="${escapeHtml(isPrizeNameHidden(pr) ? DEFAULT_PRIZE_IMG : (pr.image_path || DEFAULT_PRIZE_IMG))}" onerror="this.src=\x27${DEFAULT_PRIZE_IMG}\x27" alt="${escapeHtml(displayPrizeName(pr))}" />
        <p class="prize-card-eligible">ผู้มีสิทธิ์: ${pr.eligible_count} คน</p>
        <div class="prize-card-left">
          <span class="badge badge-green">เหลือ ${pr.remaining_count} / ${pr.quantity}</span>
        </div>
        ${pr.remaining_count > 0
          ? `<button class="btn btn-gold btn-lg" onclick="selectPrizeForDraw(${pr.id})">🎯 เลือกรางวัลนี้เพื่อสุ่ม</button>`
          : `<button class="btn btn-outline btn-lg" disabled>✅ สุ่มครบจำนวนแล้ว</button>`}
      </div>
    `;
    })
    .join("");
}

function goDrawPrize(prizeId) {
  switchMode("presentation");
  selectPrizeForDraw(prizeId);
}

async function selectPrizeForDraw(prizeId, skipRemoteSync = false) {
  try {
    const data = await apiFetch(`/api/draw/eligible/${prizeId}`);
    appState.currentPrize = data.prize;
    saveView({ mode: "presentation", prizeId: prizeId });
    appState.drawBaseQty = data.prize.initial_quantity || data.prize.quantity;
    appState.eligiblePool = data.eligible.filter((e) => !sessionAbsentIds.includes(e.id));

    document.getElementById("presPrizeSelectView").classList.add("hidden");
    document.getElementById("presDrawView").classList.remove("hidden");

    const isGrand = data.prize.prize_type === "grand";
    document.getElementById("drawPrizeBanner").textContent = `${isGrand ? "👑 GRAND PRIZE: " : "🎁 "}${displayPrizeName(data.prize)} (เหลือ ${data.prize.remaining_count} รางวัล)`;
    document.getElementById("drawPhaseLabel").textContent = `ผู้มีสิทธิ์ลุ้นรางวัลนี้ทั้งหมด ${data.eligible_count} คน — กด START เพื่อเริ่มสุ่ม`;
    document.getElementById("drawAvatar").src = (data.prize && data.prize.image_path && !isPrizeNameHidden(data.prize)) ? data.prize.image_path : DEFAULT_PRIZE_IMG;
    document.getElementById("drawMetaChips").innerHTML = "";
    document.getElementById("btnStartDraw").classList.remove("hidden"); document.getElementById("btnStartFromScreen").classList.remove("hidden");
    const noQuota = data.prize.remaining_count <= 0;
    applyDrawRemoteReadyUI(noQuota, data.eligible_count);
    const warnEl = document.getElementById("drawNoQuotaWarning");
    if (warnEl) warnEl.classList.toggle("hidden", !noQuota);
    const batchWrap = document.getElementById("drawBatchWrap");
    const batchInp = document.getElementById("drawBatchInput");
    const rem = data.prize.remaining_count;
    batchWrap.classList.toggle("hidden", rem <= 0);
    if (batchInp) {
      const maxN = Math.max(1, Math.min(rem, appState.eligiblePool.length));
      batchInp.value = String(maxN);
      batchInp.oninput = updateDrawBatchHint;
      updateDrawBatchHint();
    }
    document.getElementById("btnStopAndPick").classList.add("hidden");
    document.getElementById("btnBackToPrizes").disabled = false;
    if (!skipRemoteSync) {
      syncRemoteSelectPrize(prizeId, rem > 0 ? Math.max(1, Math.min(rem, appState.eligiblePool.length)) : 1);
    }
  } catch (err) {
    showToast(err.message, true);
  }
}

/* The draw page can NEVER add prizes. The cap is the prize quantity set in the back office. */
function getDrawMaxN() {
  const pr = appState.currentPrize;
  if (!pr) return 1;
  const rem = Math.max(0, (pr.quantity || 0) - (pr.won_count || 0));
  return Math.max(0, Math.min(rem, appState.eligiblePool.length));
}

function updateDrawBatchHint() {
  const inp = document.getElementById("drawBatchInput");
  const hint = document.getElementById("drawBatchMaxHint");
  const note = document.getElementById("drawBatchAutoExpandNote");
  if (!inp || !appState.currentPrize) return;
  const won = appState.currentPrize.won_count || 0;
  const qty = appState.currentPrize.quantity || 1;
  const rem = Math.max(0, qty - won);
  const elig = appState.eligiblePool.length;
  const maxN = Math.max(1, Math.min(rem, elig));
  inp.max = String(maxN);
  let n = Math.max(1, parseInt(inp.value, 10) || 1);
  let clamped = false;
  if (n > maxN) {
    n = maxN;
    inp.value = String(n);
    clamped = true;
  }
  if (hint) hint.textContent = `(สุ่มได้สูงสุด ${maxN} • คงเหลือ ${rem} / ทั้งหมด ${qty} รางวัล • ผู้มีสิทธิ์ ${elig} คน)`;
  if (note) {
    if (clamped) {
      note.textContent = rem < elig
        ? `🔒 สุ่มได้ไม่เกินจำนวนรางวัลคงเหลือ (${rem}) — ต้องการเพิ่มรางวัลให้ไปเพิ่มที่หลังบ้านเท่านั้น`
        : `⚠️ ผู้มีสิทธิ์เหลือ ${elig} คน — สุ่มได้สูงสุด ${elig} คน`;
      note.classList.remove("hidden");
    } else {
      note.classList.add("hidden");
    }
  }
}

function backToPrizeSelect(skipRemoteSync = false) {
  saveView({ prizeId: null });
  stopDrawTimers();
  hideDrawWheels();
  document.getElementById("presDrawView").classList.add("hidden");
  document.getElementById("presPrizeSelectView").classList.remove("hidden");
  loadPrizes();
  if (!skipRemoteSync) {
    syncRemoteSelectPrize(null, 1);
  }
}

function stopDrawTimers() {
  clearInterval(appState.drawInterval);
  clearTimeout(appState.drawAutoTimer);
  if (appState.drawRaf) cancelAnimationFrame(appState.drawRaf);
  appState.drawRaf = null;
  appState.drawInterval = null;
  appState.drawAutoTimer = null;
  appState.isDrawing = false;
}

function renderPreviewPerson(person) {
  if (!person) return;
  const wrap = document.getElementById("drawPersonWrap");
  const avatarEl = document.getElementById("drawAvatar");
  const fnEl = document.getElementById("drawFullName");
  const roleEl = document.getElementById("drawRole");
  const metaEl = document.getElementById("drawMetaChips");
  if (wrap) wrap.classList.remove("fade-swap");
  if (avatarEl) {
    const nextSrc = avatarUrl(person.photo_path);
    if (avatarEl.getAttribute("src") !== nextSrc) avatarEl.src = nextSrc;
  }
  if (fnEl) {
    fnEl.classList.remove("waiting-remote", "ready-remote");
    fnEl.textContent = person.full_name || "";
  }
  if (roleEl) roleEl.textContent = formatPersonSubtitle(person);
  if (metaEl) metaEl.innerHTML = "";
}

/*
 * PART 1: Animation Preview (does NOT determine winner, does NOT mutate DB)
 * Each eligible participant is displayed for the configured duration (2/4/6/8s, default 4s).
 */
async function cancelLuckyDrawMidway() {
  if (!appState.isDrawing) return;
  const btn = document.getElementById("btnStopAndPick");
  if (btn) btn.disabled = true;
  try {
    const snap = await apiFetch("/api/remote/cancel", { method: "POST" });
    remoteSync.lastCancelId = snap.cancel_id;
    await onSpinCancelledOnProjector();
  } catch (err) {
    if (btn) btn.disabled = false;
    showToast(err.message, true);
  }
}

async function onSpinCancelledOnProjector() {
  stopDrawTimers();
  hideDrawWheels();
  appState.isDrawing = false;
  const btn = document.getElementById("btnStopAndPick");
  if (btn) {
    btn.classList.add("hidden");
    btn.disabled = false;
  }
  showToast("🛑 หยุดการสุ่มรอบนี้แล้ว (ไม่บันทึกผล)");
  try {
    await Promise.all([loadWinners(), loadPrizes()]);
  } catch (_) {}
  if (appState.currentPrize) await selectPrizeForDraw(appState.currentPrize.id, true);
}

async function startLuckyDraw() {
  if (appState.isDrawing || !appState.currentPrize) return;
  if (!appState.eligiblePool.length) {
    return showToast("ไม่มีผู้มีสิทธิ์ลุ้นรางวัลนี้", true);
  }
  const maxN = getDrawMaxN();
  if (maxN <= 0) {
    return showToast("รางวัลนี้สุ่มครบจำนวนสูงสุดแล้ว — เพิ่มจำนวนรางวัลได้ที่หลังบ้านเท่านั้น", true);
  }
  const batchSize = Math.min(maxN, Math.max(1, parseInt(document.getElementById("drawBatchInput")?.value, 10) || 1));
  const btnStart = document.getElementById("btnStartDraw");
  const btnFs = document.getElementById("btnStartFromScreen");
  if (btnFs) btnFs.disabled = true;
  if (btnStart) btnStart.disabled = true;
  try {
    const snap = await apiFetch("/api/remote/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        prize_id: appState.currentPrize.id,
        batch_size: batchSize,
        absent_ids: sessionAbsentIds,
      }),
    });
    handlePresentationRemoteSnapshot(snap);
  } catch (err) {
    if (btnStart) btnStart.disabled = false;
    if (btnFs) btnFs.disabled = false;
    showToast(err.message, true);
  }
}

/*
 * PART 2: Final Winner Selection (Server-side SQLite Transaction + Lock)
 * Strictly independent of the last person shown in Animation!
 */
async function finalizeLuckyDrawNow() {
  if (!appState.currentPrize) return;
  clearInterval(appState.drawInterval);
  clearTimeout(appState.drawAutoTimer);
  document.getElementById("btnStopAndPick").disabled = true;
  document.getElementById("drawPhaseLabel").textContent = "⏳ กำลังตรวจสอบสิทธิ์และคัดเลือกผู้โชคดีจากฐานข้อมูล...";

  try {
    const isBatch = appState.currentPrize.prize_type === "normal";
    const firstId = appState.landedPerson ? appState.landedPerson.id : null;
    appState.landedPerson = null;
    const res = await apiFetch(`/api/draw/execute/${appState.currentPrize.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ batch: true, batch_size: Math.max(1, parseInt(document.getElementById("drawBatchInput")?.value, 10) || 1), first_winner_id: firstId, absent_ids: sessionAbsentIds }),
    });
    appState.isDrawing = false;
    document.getElementById("btnStopAndPick").disabled = false;
    showWinnerAnnouncement(res.winners || [res.winner], res.prize_status);
    await Promise.all([loadPrizes(), loadWinners()]);
  } catch (err) {
    appState.isDrawing = false;
    document.getElementById("btnStopAndPick").disabled = false;
    document.getElementById("btnStopAndPick").classList.add("hidden");
    document.getElementById("btnStartDraw").classList.remove("hidden"); document.getElementById("btnStartFromScreen").classList.remove("hidden");
    document.getElementById("btnBackToPrizes").disabled = false;
    showToast(err.message, true);
  }
}

/* -------------------- WINNER ANNOUNCEMENT & FX -------------------- */
let announceCardTimers = [];
function showWinnerAnnouncement(winnersList, prizeStatus) {
  // Clear everything left over from the previous announcement (cards and their pending timers)
  announceCardTimers.forEach(clearTimeout);
  announceCardTimers = [];
  const grid = document.getElementById("winMultiRow");
  if (grid) {
    grid.innerHTML = "";
  }
  currentRoundWinners = [...winnersList];
  const displayList = currentRoundWinners;
  pendingRedrawSlots = [];

  const first = displayList[0];
  const isGrand = first.prize_type === "grand";
  document.getElementById("winPrizeName").textContent = `${isGrand ? "👑 GRAND PRIZE: " : "🎁 "}${first.prize_name} (${displayList.length} รางวัล)`;

  const overlay = document.getElementById("winnerOverlay");
  overlay.classList.add("grand-mode");
  document.getElementById("grandRays").classList.remove("hidden");

  const singleWrap = document.getElementById("winSingleWrap");
  const multiRow = document.getElementById("winMultiRow");
  const singleRedrawBtn = document.getElementById("btnSingleRedraw");

  if (displayList.length === 1) {
    singleWrap.classList.remove("hidden");
    multiRow.classList.add("hidden");
    multiRow.style.display = "none";
    multiRow.innerHTML = "";
    singleRedrawBtn.classList.remove("hidden");
    singleRedrawBtn.dataset.winnerId = String(first.winner_id || "");
    document.getElementById("winAvatar").src = avatarUrl(first.photo_path);
    document.getElementById("winFullName").textContent = first.full_name;
    document.getElementById("winRole").textContent = formatPersonSubtitle(first);
    document.getElementById("winMetaChips").innerHTML = first.employee_id
      ? `<span class="meta-chip">รหัสพนักงาน: ${escapeHtml(first.employee_id)}</span>`
      : "";
  } else {
    singleWrap.classList.add("hidden");
    singleRedrawBtn.classList.remove("hidden");
    multiRow.classList.remove("hidden", "winners-tier-sm", "winners-tier-md", "winners-tier-lg", "winners-tier-xl");
    multiRow.style.display = "";
    if (displayList.length <= 4) multiRow.classList.add("winners-tier-sm");
    else if (displayList.length <= 8) multiRow.classList.add("winners-tier-md");
    else if (displayList.length <= 12) multiRow.classList.add("winners-tier-lg");
    else multiRow.classList.add("winners-tier-xl");
    multiRow.innerHTML = "";
    displayList.forEach((w, idx) => {
      announceCardTimers.push(setTimeout(() => {
        const card = document.createElement("div");
        card.className = "winner-mini-card";
        card.id = `win-card-${w.winner_id}`;
        card.innerHTML = buildMiniCardHtml(w, idx + 1);
        multiRow.appendChild(card);
        playTickSound();
      }, idx * 280));
    });
  }

  const btnNext = document.getElementById("btnNextDraw");
  btnNext.disabled = false;
  if (prizeStatus.remaining_count > 0) {
    btnNext.textContent = `🎲 สุ่มรางวัลถัดไป (เหลือ ${prizeStatus.remaining_count})`;
  } else {
    btnNext.textContent = "✅ สุ่มครบจำนวนแล้ว";
    btnNext.disabled = true;
  }

  overlay.classList.remove("hidden");
  playFanfareSound();
  startCelebrationFX();
}

function stopCelebrationFX() {
  appState.fxRunning = false;
}

function nextDrawFromWinner() {
  currentRoundWinners = [];
  pendingRedrawSlots = [];
  stopCelebrationFX();
  document.getElementById("winnerOverlay").classList.add("hidden");
  syncRemoteCloseWinner("ready");
  if (appState.currentPrize) {
    selectPrizeForDraw(appState.currentPrize.id);
  }
}

function closeWinnerToPrizes() {
  currentRoundWinners = [];
  pendingRedrawSlots = [];
  stopCelebrationFX();
  document.getElementById("winnerOverlay").classList.add("hidden");
  syncRemoteCloseWinner("idle");
  backToPrizeSelect();
}

function closeWinnerToHistory() {
  currentRoundWinners = [];
  pendingRedrawSlots = [];
  stopCelebrationFX();
  document.getElementById("winnerOverlay").classList.add("hidden");
  syncRemoteCloseWinner("idle");
  switchMode("admin");
  switchTab("history");
}

function closeWinnerToWelcome() {
  currentRoundWinners = [];
  pendingRedrawSlots = [];
  stopCelebrationFX();
  document.getElementById("winnerOverlay").classList.add("hidden");
  syncRemoteCloseWinner("idle");
  switchMode("welcome");
}

/* -------------------- CANVAS FIREWORKS & CONFETTI -------------------- */
function startCelebrationFX() {
  const canvas = document.getElementById("fxCanvas");
  const ctx = canvas.getContext("2d");
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  appState.fxRunning = true;

  const useConfetti = appState.settings.confetti_enabled !== false;
  const useFireworks = appState.settings.fireworks_enabled !== false;
  if (!useConfetti && !useFireworks) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    return;
  }

  const colors = ["#FFD700", "#FFF3B0", "#FF2A4B", "#FFA500", "#FFFFFF"];
  const confetti = useConfetti
    ? Array.from({ length: 180 }, () => ({
        x: Math.random() * canvas.width,
        y: Math.random() * -canvas.height,
        w: 7 + Math.random() * 6,
        h: 10 + Math.random() * 8,
        vy: 2.5 + Math.random() * 3.5,
        vx: (Math.random() - 0.5) * 2,
        rot: Math.random() * Math.PI * 2,
        color: colors[Math.floor(Math.random() * colors.length)],
      }))
    : [];

  const sparks = [];
  function spawnFirework() {
    if (!useFireworks) return;
    const cx = canvas.width * (0.15 + Math.random() * 0.7);
    const cy = canvas.height * (0.15 + Math.random() * 0.45);
    const col = colors[Math.floor(Math.random() * colors.length)];
    for (let i = 0; i < 42; i++) {
      const ang = (Math.PI * 2 * i) / 42;
      const spd = 2 + Math.random() * 5;
      sparks.push({ x: cx, y: cy, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, life: 1, color: col });
    }
  }

  let frame = 0;
  function loop() {
    if (!appState.fxRunning) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (useFireworks && frame % 16 === 0) { spawnFirework(); spawnFirework(); }
    frame++;

    for (const c of confetti) {
      c.x += c.vx;
      c.y += c.vy;
      c.rot += 0.06;
      if (c.y > canvas.height) {
        c.y = -20;
        c.x = Math.random() * canvas.width;
      }
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.rot);
      ctx.fillStyle = c.color;
      ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
      ctx.restore();
    }

    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i];
      s.x += s.vx;
      s.y += s.vy;
      s.vy += 0.06;
      s.life -= 0.018;
      if (s.life <= 0) {
        sparks.splice(i, 1);
        continue;
      }
      ctx.globalAlpha = s.life;
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(s.x, s.y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    requestAnimationFrame(loop);
  }
  loop();
}

/* -------------------- WEB AUDIO API SOUND EFFECTS -------------------- */
let tickAudioCtx = null;
function playTickSound() {
  if (!appState.settings || !appState.settings.sound_enabled) return;
  if (appState.settings.spin_sound === "off") return;
  if (String(appState.settings.spin_sound || "").startsWith("/uploads/")) {
    playCustomSound("spin", appState.settings.spin_sound);
    return;
  }
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!tickAudioCtx) tickAudioCtx = new AudioCtx();
    if (tickAudioCtx.state === "suspended") tickAudioCtx.resume().catch(() => {});
    const ctx = tickAudioCtx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.12);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.13);
  } catch (_) {}
}

function playFanfareSound() {
  if (!appState.settings.sound_enabled) return;
  if (appState.settings.win_sound === "off") return;
  if (String(appState.settings.win_sound || "").startsWith("/uploads/")) {
    playCustomSound("win", appState.settings.win_sound);
    return;
  }
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5, 1318.5, 1567.98];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, ctx.currentTime + i * 0.12);
      gain.gain.setValueAtTime(0.14, ctx.currentTime + i * 0.12);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.12 + 0.5);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + i * 0.12);
      osc.stop(ctx.currentTime + i * 0.12 + 0.52);
    });
  } catch {}
}

/* -------------------- WINNER HISTORY & CLEAR HISTORY -------------------- */
async function loadWinners() {
  // Always load the full list: the projector side lists must not depend on the history search filters
  const data = await apiFetch("/api/winners");
  const list = Array.isArray(data && data.winners) ? data.winners : [];
  appState.winners = list;
  const countEl = document.getElementById("tabWinnerCount");
  if (countEl) countEl.textContent = String(typeof data?.total === "number" ? data.total : list.length);
  renderWinnersTable();
  renderPresentationWinners();
  renderUnclaimedTable();
  const unclaimedCount = document.getElementById("tabUnclaimedCount");
  const openCount = list.filter((w) => w.status !== "absent" && (w.claim_status || "pending") !== "received").length;
  if (unclaimedCount) unclaimedCount.textContent = String(openCount);
  const pubWinBadge = document.getElementById("welcomePublicWinnersCount");
  if (pubWinBadge) pubWinBadge.textContent = `${openCount} คนรอรับ`;
  renderPublicWinnersBoard();
  const welcomeCount = document.getElementById("welcomeUnclaimedCount");
  if (welcomeCount) welcomeCount.textContent = `${openCount} คนรอรับ`;
}

function getFilteredHistoryWinners() {
  const q = (document.getElementById("historySearch")?.value || "").trim().toLowerCase();
  const t = document.getElementById("historyFilterType")?.value || "";
  return (appState.winners || []).filter((w) => {
    const isAbsent = w.status === "absent";
    const claim = w.claim_status || "pending";
    if (t === "absent") {
      if (!isAbsent) return false;
    } else if (t === "received" || t === "not_received" || t === "pending") {
      if (isAbsent || claim !== t) return false;
    } else if (t && w.prize_type !== t) {
      return false;
    }
    if (q) {
      const hay = `${w.prize_name} ${w.employee_id} ${w.full_name} ${w.position} ${w.department}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}


function renderPresentationWinners() {
  const grandEl = document.getElementById("presGrandWinnersList");
  const normalEl = document.getElementById("presNormalWinnersList");
  const grandCnt = document.getElementById("presGrandWinCount");
  const normalCnt = document.getElementById("presNormalWinCount");
  if (!grandEl || !normalEl) return;

  // Winners who already collected their prize ("received") or were deleted disappear from both side lists immediately
  const active = (appState.winners || []).filter((w) => w.status !== "absent" && (w.claim_status || "pending") !== "received");
  const grands = active.filter((w) => w.prize_type === "grand");
  const normals = active.filter((w) => w.prize_type !== "grand");

  if (grandCnt) grandCnt.textContent = String(grands.length);
  if (normalCnt) normalCnt.textContent = String(normals.length);
  const unclaimedBadge = document.getElementById("presUnclaimedBadge");
  if (unclaimedBadge) unclaimedBadge.textContent = String(active.length);

  const renderItems = (list, emptyText) => {
    if (!list.length) {
      return `<div style="text-align:center;color:var(--text-muted);font-size:0.95rem;padding:22px 10px;">${emptyText}</div>`;
    }
    return list
      .map((w) => {
        const sub = formatPersonSubtitle(w);
        const emp = w.employee_id ? `รหัส: ${w.employee_id}` : "";
        const details = [emp, sub].filter(Boolean).join(" • ");
        const notRecTag = (w.claim_status || "pending") === "not_received"
          ? ` <span class="pres-not-received-tag">ยังไม่ได้มารับ</span>`
          : "";
        return `
        <div class="pres-side-item">
          <img src="${escapeHtml(avatarUrl(w.photo_path))}" onerror="this.src='${DEFAULT_AVATAR}'" alt="" />
          <div style="min-width:0;flex:1;">
            <div class="pres-side-name">${escapeHtml(w.full_name)}${notRecTag}</div>
            <div class="pres-side-prize">🎁 ${escapeHtml(w.prize_name)}</div>
            ${details ? `<div class="pres-side-sub">${escapeHtml(details)}</div>` : ""}
          </div>
        </div>`;
      })
      .join("");
  };

  grandEl.innerHTML = renderItems(grands, "ยังไม่มีผู้โชคดีรางวัลใหญ่");
  normalEl.innerHTML = renderItems(normals, "ยังไม่มีรายชื่อผู้โชคดี");
}

function renderHistoryClaimSummary() {
  const box = document.getElementById("historyClaimSummary");
  if (!box) return;
  const active = (appState.winners || []).filter((w) => w.status !== "absent");
  if (!active.length) {
    box.classList.add("hidden");
    box.innerHTML = "";
    return;
  }
  const byPrize = new Map();
  for (const w of active) {
    const key = w.prize_name || "รางวัล";
    if (!byPrize.has(key)) {
      byPrize.set(key, { name: key, type: w.prize_type, received: 0, not_received: 0, pending: 0 });
    }
    const item = byPrize.get(key);
    const c = w.claim_status || "pending";
    if (c === "received") item.received++;
    else if (c === "not_received") item.not_received++;
    else item.pending++;
  }
  box.classList.remove("hidden");
  box.innerHTML = Array.from(byPrize.values())
    .map((p) => `
      <div class="claim-summary-card" onclick="filterHistoryByPrize('${escapeHtml(p.name).replace(/'/g, "\'")}')" title="คลิกเพื่อกรองดูเฉพาะรางวัลนี้">
        <div class="claim-summary-title">${p.type === "grand" ? "👑 " : "🎁 "}${escapeHtml(p.name)}</div>
        <div class="claim-summary-counts">
          <span style="color:#16a34a;">รับแล้ว ${p.received}</span> /
          <span style="color:#dc2626;">ยังไม่มารับ ${p.not_received}</span> /
          <span style="color:#d97706;">รอ ${p.pending}</span>
        </div>
      </div>
    `)
    .join("");
}

function filterHistoryByPrize(prizeName) {
  const inp = document.getElementById("historySearch");
  if (inp) {
    inp.value = inp.value === prizeName ? "" : prizeName;
    renderWinnersTable();
  }
}

function renderWinnersTable() {
  const tbody = document.getElementById("historyTbody");
  renderPresentationWinners();
  renderHistoryClaimSummary();
  const list = getFilteredHistoryWinners();
  if (!list.length) {
    tbody.innerHTML = `<tr><td colspan="11" style="text-align:center;color:var(--text-muted);padding:30px;">${
      appState.winners.length ? "ไม่พบรายการที่ตรงกับตัวกรอง" : "ยังไม่มีประวัติผู้ได้รับรางวัล"
    }</td></tr>`;
    return;
  }
  tbody.innerHTML = list
    .map((w, idx) => {
      const isAbsent = w.status === "absent";
      const claim = w.claim_status || "pending";
      let statusBadge;
      if (isAbsent) statusBadge = `<span class="badge badge-red">ไม่อยู่ / สละสิทธิ์</span>`;
      else if (claim === "received") statusBadge = `<span class="badge badge-green">✅ รับแล้ว</span>`;
      else if (claim === "not_received") statusBadge = `<span class="badge badge-red">❌ ยังไม่ได้รับ</span>`;
      else statusBadge = `<span class="badge badge-gold">🎉 ถูกรางวัล (รอรับ)</span>`;

      const rowBg = isAbsent
        ? "opacity:0.78;background:rgba(220,38,38,0.06);"
        : claim === "received"
        ? "background:rgba(34,197,94,0.07);"
        : claim === "not_received"
        ? "background:rgba(220,38,38,0.06);"
        : "";

      const actions = isAbsent
        ? `<button class="btn btn-sm btn-gold" onclick="deleteWinnerRecord(${w.id})" title="ลบออกเพื่อคืนสิทธิ์เข้ากองสุ่มใหม่">↩️ คืนสิทธิ์สุ่มใหม่</button>`
        : `<div class="claim-actions">
            <button class="btn btn-sm btn-claim ok ${claim === "received" ? "active" : ""}" onclick="setClaimStatus(${w.id}, 'received')" title="กดอีกครั้งเพื่อยกเลิกสถานะ">✅ รับแล้ว</button>
            <button class="btn btn-sm btn-claim no ${claim === "not_received" ? "active" : ""}" onclick="setClaimStatus(${w.id}, 'not_received')" title="กดอีกครั้งเพื่อยกเลิกสถานะ">❌ ยังไม่ได้รับ</button>
            <button class="btn btn-sm btn-outline" onclick="deleteWinnerRecord(${w.id})" title="ลบออกเพื่อคืนสิทธิ์เข้ากองสุ่มใหม่">🗑️ ลบ</button>
          </div>`;
      return `
      <tr style="${rowBg}">
        <td>${idx + 1}</td>
        <td><img class="avatar-sm" src="${escapeHtml(avatarUrl(w.photo_path))}" onerror="this.src='${DEFAULT_AVATAR}'" alt="" /></td>
        <td style="font-weight:700;color:var(--gold-bright);">${escapeHtml(w.prize_name)}</td>
        <td>${statusBadge}</td>
        <td>${escapeHtml(w.employee_id || "-")}</td>
        <td style="font-weight:600;">${escapeHtml(w.full_name)}</td>
        <td>${escapeHtml(w.position || "-")}</td>
        <td>${escapeHtml(w.department || "-")}</td>
        <td>${escapeHtml(w.won_at)}</td>
        <td>${actions}</td>
      </tr>
    `;
    })
    .join("");
}

async function setClaimStatus(winnerId, status) {
  const w = (appState.winners || []).find((x) => x.id === winnerId);
  const next = w && (w.claim_status || "pending") === status ? "pending" : status;
  try {
    await apiFetch(`/api/winners/${winnerId}/claim`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ claim_status: next }),
    });
    await Promise.all([loadWinners(), loadPrizes()]);
    const name = w ? w.full_name : "ผู้ได้รับรางวัล";
    if (next === "received") showToast(`✅ ${name} รับของรางวัลแล้ว (นำรายชื่อออกจากจอโปรเจกเตอร์และคืนสิทธิ์เข้ากองสุ่มแล้ว)`);
    else if (next === "not_received") showToast(`❌ ${name} ยังไม่ได้รับของรางวัล`);
    else showToast(`ยกเลิกสถานะการรับของรางวัลของ ${name} แล้ว`);
  } catch (err) {
    showToast(err.message, true);
  }
}

async function deleteWinnerRecord(winnerId) {
  try {
    const res = await apiFetch(`/api/winners/${winnerId}`, { method: "DELETE" });
    if (res.participant_id) {
      const at = sessionAbsentIds.indexOf(res.participant_id);
      if (at >= 0) sessionAbsentIds.splice(at, 1);
    }
    await Promise.all([loadWinners(), loadPrizes()]);
    showToast(`ลบรายการของ ${res.full_name || "ผู้เข้าร่วม"} และคืนสิทธิ์เข้ากองสุ่มเรียบร้อยแล้ว`);
  } catch (err) {
    showToast(err.message, true);
  }
}

function openClearHistoryModal() {
  const inp = document.getElementById("clearConfirmText");
  if (inp) inp.value = "";
  checkClearConfirmText();
  openModal("clearHistoryModal");
}

// two steps: the words must be typed exactly before the delete button is enabled
function checkClearConfirmText() {
  const ok = (document.getElementById("clearConfirmText")?.value || "").trim() === "ลบทั้งหมด";
  const btn = document.getElementById("btnConfirmClearHistory");
  if (btn) btn.disabled = !ok;
}

// the switch in the history bar and the setting share one value
async function setAutoBackupQuick(checked) {
  appState.settings = { ...(appState.settings || {}), auto_backup: checked };
  const same = document.getElementById("setAutoBackup");
  if (same) same.checked = checked;
  try {
    await apiFetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ auto_backup: checked }),
    });
    showToast(checked ? "💾 เปิดการสำรองอัตโนมัติทุกรอบแล้ว" : "ปิดการสำรองอัตโนมัติแล้ว");
  } catch (err) {
    showToast(err.message, true);
  }
}

async function confirmClearHistory() {
  if ((document.getElementById("clearConfirmText")?.value || "").trim() !== "ลบทั้งหมด") return;
  const scope = document.getElementById("clearScopeSelect").value;
  try {
    const res = await apiFetch("/api/history/clear", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ scope }),
    });
    closeModal("clearHistoryModal");
    await Promise.all([loadWinners(), loadPrizes()]);
    showToast(`ล้างประวัติสำเร็จ (${res.deleted_winners} รายการ) และคืนสิทธิ์การสุ่มเรียบร้อยแล้ว`);
  } catch (err) {
    showToast(err.message, true);
  }
}

/* -------------------- BACKUP & RESTORE -------------------- */
async function undoLastRound() {
  if (!confirm("ยกเลิกรอบล่าสุดทั้งหมด? ผู้โชคดีรอบนั้นจะถูกลบออกจากประวัติ และโควตาจะคืนกลับ")) return;
  try {
    const res = await apiFetch("/api/winners/undo-last", { method: "POST" });
    showToast(`ยกเลิกรอบล่าสุดแล้ว (${res.removed} รายการ)`);
    await Promise.allSettled([loadWinners(), loadPrizes()]);
  } catch (err) {
    showToast(err.message, true);
  }
}

function openReceipts() {
  window.open("/api/receipts", "_blank");
}

// after a round is announced, save a backup file by itself (when the setting is on)
async function autoBackupAfterRound() {
  if (!appState.settings || !appState.settings.auto_backup) return;
  try {
    const res = await fetch("/api/backup/export");
    if (!res.ok) throw new Error("สำรองอัตโนมัติไม่สำเร็จ");
    const blob = await res.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `lucky-draw-backup-${Date.now()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    const stamp = new Date().toLocaleString("th-TH");
    apiFetch("/api/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ last_backup_at: stamp }) })
      .then(() => { appState.settings = { ...(appState.settings || {}), last_backup_at: stamp }; })
      .catch(() => {});
    showToast("💾 สำรองข้อมูลอัตโนมัติแล้ว");
  } catch (err) {
    showToast(err.message, true);
  }
}

function downloadBackup() {
  window.location.href = "/api/backup/export";
  // remember the moment of the backup so the reminder on the welcome page stays accurate
  const stamp = new Date().toLocaleString("th-TH");
  apiFetch("/api/settings", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ last_backup_at: stamp }),
  }).then(() => { appState.settings = { ...(appState.settings || {}), last_backup_at: stamp }; renderWelcomeChecklist(); })
    .catch(() => {});
}

const AUDIT_LABELS = [
  [/^POST \/api\/auth\/login$/, "เข้าสู่ระบบผู้ดูแล"],
  [/^POST \/api\/auth\/logout$/, "ออกจากระบบผู้ดูแล"],
  [/\/api\/participants\/deduplicate/, "ลบรายชื่อซ้ำ"],
  [/\/api\/participants\/clear|\/api\/clear/, "ล้างข้อมูล"],
  [/\/api\/participants\/\d+$/, "แก้ไข/ลบผู้เข้าร่วม"],
  [/\/api\/participants/, "เพิ่ม/นำเข้าผู้เข้าร่วม"],
  [/\/api\/prizes\/\d+$/, "แก้ไข/ลบรางวัล"],
  [/\/api\/prizes/, "เพิ่มรางวัล"],
  [/\/api\/winners\/\d+\/claim/, "บันทึกการรับของรางวัล"],
  [/\/api\/winners\/\d+$/, "ลบประวัติผู้ได้รับรางวัล"],
  [/\/api\/remote\/start/, "เริ่มสุ่มรางวัล"],
  [/\/api\/remote\/cancel/, "หยุดสุ่ม (ยกเลิกรอบ)"],
  [/\/api\/remote\/close-winner/, "ปิดหน้าประกาศผล"],
  [/\/api\/remote\/select-prize/, "เลือกรางวัลสำหรับการสุ่ม"],
  [/\/api\/remote-pin/, "ตั้งรหัส PIN รีโมท"],
  [/\/api\/settings/, "บันทึกการตั้งค่า"],
  [/\/api\/backup\/restore/, "กู้คืนข้อมูลจากไฟล์สำรอง"],
  [/\/api\/backup/, "สำรองข้อมูล"],
  [/\/api\/upload/, "อัปโหลดไฟล์"],
  [/\/api\/import/, "นำเข้าข้อมูล"],
  [/\/api\/photos\/repair/, "โหลดรูปใหม่"],
];
function auditLabel(method, path) {
  const key = `${method} ${path}`;
  for (const [re, label] of AUDIT_LABELS) {
    if (re.test(key)) return label;
  }
  return path;
}

async function loadAuditLog() {
  const box = document.getElementById("auditLogBox");
  if (!box) return;
  box.innerHTML = "<div class='audit-empty'>กำลังโหลด...</div>";
  try {
    const data = await apiFetch("/api/audit");
    const items = data.items || [];
    if (!items.length) {
      box.innerHTML = "<div class='audit-empty'>ยังไม่มีประวัติการทำงาน</div>";
      return;
    }
    box.innerHTML = `<table class="audit-table"><thead><tr><th>เวลา</th><th>การกระทำ</th><th>IP</th></tr></thead><tbody>` +
      items.map((it) => `<tr><td>${escapeHtml(it.at)}</td><td>${escapeHtml(auditLabel(it.method, it.path))}</td><td>${escapeHtml(it.ip || "-")}</td></tr>`).join("") +
      `</tbody></table>`;
  } catch (err) {
    box.innerHTML = `<div class='audit-empty'>${escapeHtml(err.message)}</div>`;
  }
}

async function renderWelcomeChecklist() {
  const box = document.getElementById("wlcChecklist");
  const backup = document.getElementById("wlcBackup");
  if (!box) return;
  const s = appState.settings || {};
  let pinSet = false;
  try {
    pinSet = !!(await fetch("/api/remote-auth/status").then((r) => r.json())).required;
  } catch (_) {}
  const people = Number(document.getElementById("welcomeStatPart")?.textContent || 0);
  const prizes = Number(document.getElementById("welcomeStatPrize")?.textContent || 0);
  const items = [
    { ok: people > 0, text: people > 0 ? `นำเข้ารายชื่อแล้ว (${people} คน)` : "ยังไม่ได้นำเข้ารายชื่อ" },
    { ok: prizes > 0, text: prizes > 0 ? `ตั้งรางวัลแล้ว (${prizes} รายการ)` : "ยังไม่ได้ตั้งรางวัล" },
    { ok: pinSet, text: pinSet ? "ตั้งรหัส PIN รีโมทแล้ว" : "ยังไม่ได้ตั้งรหัส PIN รีโมท" },
    { ok: !!(s.org_logo || (s.org_name && s.org_name !== "องค์กรของคุณ (Your Organization)")), text: "ใส่ชื่อองค์กรหรือโลโก้แล้ว" },
  ];
  box.innerHTML = `<div class="wlc-check-title">เช็กลิสต์ก่อนเริ่มงาน</div>` + items.map((it) =>
    `<div class="wlc-check ${it.ok ? "ok" : "todo"}"><span class="wlc-check-mark">${it.ok ? "✓" : "○"}</span>${escapeHtml(it.text)}</div>`
  ).join("");
  if (backup) {
    const last = s.last_backup_at;
    backup.className = "wlc-backup " + (last ? "ok" : "warn");
    backup.innerHTML = last
      ? `💾 สำรองข้อมูลล่าสุดเมื่อ ${escapeHtml(last)}`
      : `⚠️ ยังไม่เคยสำรองข้อมูล — ข้อมูลอาจหายเมื่อระบบ deploy ใหม่ กรุณากด "💾 สำรอง" ในแถบบน`;
  }
}

async function restoreBackup(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  if (!confirm("ต้องการกู้คืนข้อมูลจากไฟล์สำรองนี้หรือไม่? ข้อมูลปัจจุบันจะถูกแทนที่ด้วยไฟล์สำรอง")) return;
  try {
    const text = await file.text();
    const json = JSON.parse(text);
    // Default = keep the current look (theme, logo, event name). Restore them only if the user says so.
    json.restore_settings = confirm("ต้องการกู้คืน 'การตั้งค่าหน้าตา' (ธีม ชื่องาน โลโก้ พื้นหลัง) จากไฟล์สำรองด้วยหรือไม่?\n\nกด ยกเลิก = ใช้ธีมและการตกแต่งปัจจุบันต่อไป (แนะนำ)\nกด ตกลง = เปลี่ยนกลับเป็นค่าในไฟล์สำรอง");
    await apiFetch("/api/backup/restore", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(json),
    });
    await initApp();
    showToast("กู้คืนข้อมูลจากไฟล์สำรองสำเร็จ");
  } catch (err) {
    showToast("กู้คืนข้อมูลไม่สำเร็จ: " + err.message, true);
  }
}

document.addEventListener("DOMContentLoaded", initApp);

function openClearPrizesModal() {
  openModal("clearPrizesModal");
}

async function confirmClearPrizes() {
  try {
    const res = await apiFetch("/api/prizes/clear", { method: "POST" });
    closeModal("clearPrizesModal");
    await Promise.all([loadPrizes(), loadWinners()]);
    showToast(`ล้างรายการรางวัลทั้งหมดแล้ว (${res.deleted_prizes} รายการ)`);
  } catch (err) {
    showToast(err.message, true);
  }
}

let presSparkleRunning = false;
function startPresSparkles() {
  if (presSparkleRunning) return;
  const c = document.getElementById("presSparkleCanvas");
  if (!c) return;
  const ctx = c.getContext("2d");
  c.width = window.innerWidth;
  c.height = window.innerHeight;
  presSparkleRunning = true;
  const stars = Array.from({ length: 55 }, () => ({
    x: Math.random() * c.width,
    y: Math.random() * c.height,
    r: 1.5 + Math.random() * 3.5,
    phase: Math.random() * Math.PI * 2,
    speed: 0.02 + Math.random() * 0.04,
    vy: -0.25 - Math.random() * 0.4,
    col: Math.random() > 0.35 ? "#FFD700" : "#FFF3B0",
  }));
  function loop() {
    if (!presSparkleRunning) {
      ctx.clearRect(0, 0, c.width, c.height);
      return;
    }
    if (c.width !== window.innerWidth || c.height !== window.innerHeight) {
      c.width = window.innerWidth;
      c.height = window.innerHeight;
    }
    ctx.clearRect(0, 0, c.width, c.height);
    for (const s of stars) {
      s.phase += s.speed;
      s.y += s.vy;
      if (s.y < -10) {
        s.y = c.height + 10;
        s.x = Math.random() * c.width;
      }
      const alpha = 0.25 + 0.75 * Math.abs(Math.sin(s.phase));
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = s.col;
      ctx.shadowColor = "#FFD700";
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#FFFFFF";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(s.x - s.r * 2.2, s.y);
      ctx.lineTo(s.x + s.r * 2.2, s.y);
      ctx.moveTo(s.x, s.y - s.r * 2.2);
      ctx.lineTo(s.x, s.y + s.r * 2.2);
      ctx.stroke();
      ctx.restore();
    }
    requestAnimationFrame(loop);
  }
  loop();
}

const sessionAbsentIds = [];  // mutated in place only (splice/push)
let currentRoundWinners = [];
let pendingRedrawSlots = [];

function buildMiniCardHtml(w, num) {
  return `
    <img src="${escapeHtml(avatarUrl(w.photo_path))}" onerror="this.src='${DEFAULT_AVATAR}'" alt="" />
    <div class="badge badge-gold" style="margin-bottom:6px;">#${num}</div>
    <div class="winner-mini-name">${escapeHtml(w.full_name)}</div>
    <div class="winner-mini-role">${escapeHtml(formatPersonSubtitle(w))}</div>
    ${w.employee_id ? `<div style="font-size:0.75rem;color:var(--gold-bright);margin-top:4px;">${escapeHtml(w.employee_id)}</div>` : ""}
  `;
}

function openAbsentSelector() {
  if (!currentRoundWinners.length) return;
  if (currentRoundWinners.length === 1) {
    return executeBatchRedraw([currentRoundWinners[0].winner_id]);
  }
  const listEl = document.getElementById("absentSelectList");
  listEl.innerHTML = currentRoundWinners
    .map(
      (w, idx) => `
      <label style="display:flex;align-items:center;gap:12px;padding:10px 12px;border-radius:12px;border:1px solid var(--border);background:rgba(255,255,255,0.03);cursor:pointer;">
        <input type="checkbox" class="absent-chk" value="${w.winner_id}" style="width:19px;height:19px;accent-color:#ef4444;" />
        <img class="avatar-sm" src="${escapeHtml(avatarUrl(w.photo_path))}" onerror="this.src='${DEFAULT_AVATAR}'" alt="" />
        <div style="flex:1;text-align:left;">
          <div style="font-weight:700;">#${idx + 1} ${escapeHtml(w.full_name)}</div>
          <div style="font-size:0.82rem;color:var(--text-muted);">${escapeHtml([w.position, w.department, w.employee_id].filter(Boolean).join(" • ") || "-")}</div>
        </div>
      </label>
    `
    )
    .join("");
  const btn = document.getElementById("btnConfirmAbsentRedraw");
  btn.disabled = true;
  btn.textContent = "🎲 ยืนยันจับใหม่ (0 คน)";
  openModal("absentSelectModal");
}

function updateAbsentConfirmBtn() {
  const cnt = document.querySelectorAll("#absentSelectList .absent-chk:checked").length;
  const btn = document.getElementById("btnConfirmAbsentRedraw");
  btn.disabled = cnt === 0;
  btn.textContent = `🎲 ยืนยันจับใหม่ (${cnt} คน)`;
}

function confirmBatchAbsentRedraw() {
  const ids = Array.from(document.querySelectorAll("#absentSelectList .absent-chk:checked")).map((el) => Number(el.value));
  if (ids.length) executeBatchRedraw(ids);
}

async function executeBatchRedraw(winnerIds) {
  if (!winnerIds.length) return;
  try {
    let targetPrizeId = null;
    const absentNames = [];
    const slots = [];

    for (const wid of winnerIds) {
      const res = await apiFetch(`/api/draw/forfeit/${wid}`, { method: "POST" });
      if (res.absent_participant_id) sessionAbsentIds.push(res.absent_participant_id);
      if (res.absent_name) absentNames.push(res.absent_name);
      targetPrizeId = res.prize_id;
      const sIdx = currentRoundWinners.findIndex((w) => String(w.winner_id) === String(wid));
      if (sIdx >= 0) slots.push(sIdx);
    }

    slots.sort((a, b) => a - b);
    pendingRedrawSlots = slots;
    for (let i = slots.length - 1; i >= 0; i--) {
      currentRoundWinners.splice(slots[i], 1);
    }

    closeModal("absentSelectModal");
    stopCelebrationFX();
    document.getElementById("winnerOverlay").classList.add("hidden");
    await Promise.all([loadPrizes(), loadWinners()]);
    await selectPrizeForDraw(targetPrizeId);

    const redrawCount = Math.min(winnerIds.length, appState.eligiblePool.length);
    if (redrawCount <= 0) {
      currentRoundWinners = [];
      pendingRedrawSlots = [];
      backToPrizeSelect();
      return showToast("ไม่มีรายชื่อผู้มีสิทธิ์เหลือสำหรับจับใหม่แล้ว", true);
    }

    const batchInp = document.getElementById("drawBatchInput");
    if (batchInp) {
      batchInp.value = String(redrawCount);
      updateDrawBatchHint();
    }
    showToast(`ตัดสิทธิ์ ${absentNames.length} คนแล้ว — กำลังหมุนสุ่มจับใหม่ ${redrawCount} คน!`);
    setTimeout(() => startLuckyDraw(), 250);
  } catch (err) {
    showToast(err.message, true);
  }
}


/* -------------------- GOOGLE SHEETS REAL-TIME AUTO-SYNC -------------------- */
let gsSyncPollTimer = null;

async function loadGsSyncStatus() {
  try {
    const st = await apiFetch("/api/import/google-sheets/sync-status");
    const urlEl = document.getElementById("googleSheetsUrl");
    const chkEl = document.getElementById("gsAutoSyncToggle");
    const intEl = document.getElementById("gsSyncInterval");
    if (urlEl && st.url && !urlEl.value) urlEl.value = st.url;
    if (chkEl) chkEl.checked = !!st.enabled;
    if (intEl && st.interval_sec) intEl.value = String(st.interval_sec);
    updateGsStatusUi(st);
    ensureGsUiPolling(!!st.enabled);
  } catch {}
}

function updateGsStatusUi(st) {
  const txtEl = document.getElementById("gsSyncStatusText");
  if (!txtEl) return;
  if (st.last_error) {
    txtEl.innerHTML = `<span style="color:#f87171;">⚠️ ${escapeHtml(st.last_error)}</span>`;
    return;
  }
  if (st.enabled) {
    const timeStr = st.last_at ? new Date(st.last_at).toLocaleTimeString("th-TH") : "-";
    txtEl.innerHTML = `<span style="color:#4ade80;">🟢 กำลังซิงก์อัตโนมัติทุก ${st.interval_sec || 15} วินาที</span> • อัปเดตล่าสุด ${timeStr} (เพิ่มใหม่ล่าสุด ${st.last_inserted || 0} คน)`;
  } else {
    txtEl.textContent = "ปิดอยู่ — เปิดเพื่อดึงรายชื่อใหม่จาก Google Sheets เข้ากองสุ่มอัตโนมัติ";
  }
}

function ensureGsUiPolling(enabled) {
  clearInterval(gsSyncPollTimer);
  gsSyncPollTimer = null;
  if (enabled) {
    gsSyncPollTimer = setInterval(async () => {
      await Promise.all([loadParticipants(), loadGsSyncStatus()]);
    }, 8000);
  }
}

async function toggleGsAutoSync() {
  const enabled = document.getElementById("gsAutoSyncToggle").checked;
  const url = document.getElementById("googleSheetsUrl").value.trim();
  const interval_sec = Number(document.getElementById("gsSyncInterval").value) || 15;
  if (enabled && !url) {
    document.getElementById("gsAutoSyncToggle").checked = false;
    return showToast("กรุณาวางลิงก์ Google Sheets ก่อนเปิด Auto-Sync", true);
  }
  try {
    const res = await apiFetch("/api/import/google-sheets/sync-config", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled, url, interval_sec }),
    });
    if (enabled) {
      await loadParticipants();
      showToast(`เปิด Auto-Sync แล้ว! (เพิ่มข้อมูลใหม่ ${res.inserted || 0} คน)`);
    } else {
      showToast("ปิดการซิงก์อัตโนมัติแล้ว");
    }
    await loadGsSyncStatus();
  } catch (err) {
    document.getElementById("gsAutoSyncToggle").checked = false;
    showToast(err.message, true);
  }
}

async function syncSheetsNow() {
  const url = document.getElementById("googleSheetsUrl").value.trim();
  if (!url) return showToast("กรุณาวางลิงก์ Google Sheets ก่อนซิงก์", true);
  try {
    const res = await apiFetch("/api/import/google-sheets/sync-now", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
    });
    await Promise.all([loadParticipants(), loadGsSyncStatus()]);
    showToast(`ซิงก์ข้อมูลสำเร็จ! เพิ่มรายชื่อใหม่ ${res.inserted || 0} คน`);
  } catch (err) {
    showToast(err.message, true);
  }
}

async function deduplicateParticipants() {
  try {
    const res = await apiFetch("/api/participants/deduplicate", { method: "POST" });
    await loadParticipants();
    showToast(
      res.deleted_duplicates > 0
        ? `ลบรายชื่อซ้ำออกแล้ว ${res.deleted_duplicates} รายการ`
        : "ไม่มีรายชื่อซ้ำในระบบ"
    );
  } catch (err) {
    showToast(err.message, true);
  }
}

function formatPersonSubtitle(p) {
  const customCols = Array.isArray(appState.settings.display_columns) ? appState.settings.display_columns : [];
  if (customCols.length > 0) {
    return customCols
      .map((col) => {
        if (col === "ตำแหน่ง") return p.position || (p.extra_data && p.extra_data[col]) || "";
        if (col === "แผนก") return p.department || (p.extra_data && p.extra_data[col]) || "";
        if (col === "รหัสพนักงาน") return p.employee_id || (p.extra_data && p.extra_data[col]) || "";
        return p.extra_data && p.extra_data[col] ? String(p.extra_data[col]) : "";
      })
      .filter((v) => String(v).trim() !== "")
      .join(" • ");
  }
  return [p.position, p.department].filter(Boolean).join(" • ");
}

function renderDisplayColumnsSelector() {
  const box = document.getElementById("displayColumnsList");
  if (!box) return;
  const cols = new Set();
  appState.participants.forEach((p) => {
    if (p.position) cols.add("ตำแหน่ง");
    if (p.department) cols.add("แผนก");
    if (p.employee_id) cols.add("รหัสพนักงาน");
    if (p.extra_data && typeof p.extra_data === "object") {
      Object.keys(p.extra_data).forEach((k) => {
        if (k && !/^Column_\d+$/.test(k)) cols.add(k);
      });
    }
  });
  const selected = new Set(Array.isArray(appState.settings.display_columns) ? appState.settings.display_columns : []);
  if (!cols.size) {
    box.innerHTML = '<span style="color:var(--text-muted);font-size:0.84rem;">นำเข้ารายชื่อผู้เข้าร่วมก่อน เพื่อเลือกคอลัมน์ที่ต้องการแสดง</span>';
    return;
  }
  box.innerHTML = Array.from(cols)
    .map(
      (c) => `
      <label style="display:inline-flex;align-items:center;gap:6px;padding:6px 10px;border-radius:8px;border:1px solid var(--border);cursor:pointer;font-size:0.86rem;">
        <input type="checkbox" value="${escapeHtml(c)}" ${selected.has(c) ? "checked" : ""} onchange="saveSettings()" />
        <span>${escapeHtml(c)}</span>
      </label>
    `
    )
    .join("");
}


/* ==================== REAL-TIME REMOTE SYNC & MOBILE CONTROLLER ==================== */
const remoteSync = {
  isRemote: false,
  eventSource: null,
  pollTimer: null,
  heartbeatTimer: null,
  lastSpinId: 0,
  lastVersion: 0,
  lastDataRev: null,
  lastCancelId: null,
  remoteSpinTimer: null,
  remoteSpinActive: false,
  lastSnapshot: null,
};

function openRemoteQrModal() {
  const remoteUrl = `${window.location.origin}/?mode=remote`;
  const urlInp = document.getElementById("remoteShareUrl");
  const qrImg = document.getElementById("remoteQrImage");
  if (urlInp) urlInp.value = remoteUrl;
  if (qrImg) {
    qrImg.src = `https://api.qrserver.com/v1/create-qr-code/?size=240x240&data=${encodeURIComponent(remoteUrl)}`;
  }
  openModal("remoteQrModal");
}

function copyRemoteUrl() {
  const urlInp = document.getElementById("remoteShareUrl");
  if (!urlInp) return;
  navigator.clipboard?.writeText(urlInp.value).then(
    () => showToast("คัดลอกลิงก์รีโมทมือถือแล้ว"),
    () => {
      urlInp.select();
      document.execCommand("copy");
      showToast("คัดลอกลิงก์รีโมทมือถือแล้ว");
    }
  );
}

async function syncRemoteSelectPrize(prizeId, drawCount) {
  try {
    await fetch("/api/remote/select-prize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prize_id: prizeId, draw_count: drawCount || 1 }),
    });
  } catch (_) {}
}

async function syncRemoteCloseWinner(status) {
  try {
    await fetch("/api/remote/close-winner", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: status || "ready" }),
    });
  } catch (_) {}
}

function startRemoteSubscription(onSnapshot) {
  stopRemoteSubscription();
  if (typeof EventSource !== "undefined") {
    try {
      const es = new EventSource("/api/remote/stream");
      es.onmessage = (ev) => {
        try {
          const snap = JSON.parse(ev.data);
          onSnapshot(snap);
        } catch (_) {}
      };
      remoteSync.eventSource = es;
    } catch (_) {}
  }
  fetch("/api/remote/state")
    .then((r) => (r.ok ? r.json() : null))
    .then((snap) => {
      if (snap) onSnapshot(snap);
    })
    .catch(() => {});
  remoteSync.pollTimer = setInterval(async () => {
    try {
      const res = await fetch("/api/remote/state");
      if (res.ok) {
        const snap = await res.json();
        onSnapshot(snap);
      }
    } catch (_) {}
  }, 1500);
}

function stopRemoteSubscription() {
  if (remoteSync.eventSource) {
    try {
      remoteSync.eventSource.close();
    } catch (_) {}
    remoteSync.eventSource = null;
  }
  if (remoteSync.pollTimer) {
    clearInterval(remoteSync.pollTimer);
    remoteSync.pollTimer = null;
  }
}

function applyDrawRemoteReadyUI(noQuotaOverride = null, eligOverride = null) {
  const fnEl = document.getElementById("drawFullName");
  const roleEl = document.getElementById("drawRole");
  const btn = document.getElementById("btnStartDraw");
  const pr = appState.currentPrize;
  const noQuota = noQuotaOverride !== null ? noQuotaOverride : (pr ? pr.remaining_count <= 0 : false);
  const eligCnt = eligOverride !== null ? eligOverride : appState.eligiblePool.length;
  const connected = Boolean(remoteSync.isConnected);

  if (!appState.isDrawing && fnEl) {
    if (connected) {
      fnEl.classList.remove("waiting-remote");
      fnEl.classList.add("ready-remote");
      fnEl.textContent = "พร้อมสำหรับการสุ่ม";
      if (roleEl) roleEl.textContent = "✅ มือถือเชื่อมต่อแล้ว — กด START เพื่อเริ่มสุ่ม";
    } else {
      fnEl.classList.remove("ready-remote");
      fnEl.classList.add("waiting-remote");
      fnEl.textContent = "⏳ กำลังรอผู้สุ่ม...";
      if (roleEl) roleEl.textContent = "";
    }
  }
  if (btn) {
    btn.disabled = noQuota || eligCnt <= 0;          // stays clickable; a popup explains when no phone is connected
    btn.classList.toggle("is-waiting", !connected);
  }
  const fs = document.getElementById("btnStartFromScreen");
  if (fs) fs.disabled = noQuota || eligCnt <= 0;
}

function updateRemoteStatusBadge(isConnected) {
  remoteSync.isConnected = Boolean(isConnected);
  const drawView = document.getElementById("presDrawView");
  if (drawView && !drawView.classList.contains("hidden") && !appState.isDrawing) {
    applyDrawRemoteReadyUI();
  }
}

async function refreshAfterBackOfficeChange() {
  try {
    await Promise.all([loadWinners(), loadPrizes(), loadSettings()]);
  } catch (_) {
    return;
  }
  // forget "absent" marks whose history row was deleted (rights were returned)
  const absentNow = new Set((appState.winners || []).filter((w) => w.status === "absent").map((w) => w.participant_id));
  for (let i = sessionAbsentIds.length - 1; i >= 0; i--) {
    if (!absentNow.has(sessionAbsentIds[i])) sessionAbsentIds.splice(i, 1);
  }
  const drawView = document.getElementById("presDrawView");
  const overlay = document.getElementById("winnerOverlay");
  const inDraw = drawView && !drawView.classList.contains("hidden");
  const overlayOpen = overlay && !overlay.classList.contains("hidden");
  if (inDraw && !appState.isDrawing && !overlayOpen && appState.currentPrize) {
    if (!appState.prizes.some((p) => p.id === appState.currentPrize.id)) {
      backToPrizeSelect(true);
    } else {
      selectPrizeForDraw(appState.currentPrize.id, true);
    }
  }
}

function handlePresentationRemoteSnapshot(snap) {
  if (!snap) return;
  updateRemoteStatusBadge(Boolean(snap.remote_connected));

  if (typeof snap.data_rev === "number" && snap.data_rev !== remoteSync.lastDataRev) {
    const isFirst = remoteSync.lastDataRev === null;
    remoteSync.lastDataRev = snap.data_rev;
    if (!isFirst) refreshAfterBackOfficeChange();
  }

  if (typeof snap.cancel_id === "number" && snap.cancel_id !== remoteSync.lastCancelId) {
    const firstCancelSeen = remoteSync.lastCancelId === null;
    remoteSync.lastCancelId = snap.cancel_id;
    if (!firstCancelSeen) {
      remoteSync.lastVersion = snap.version;
      remoteSync.lastSnapshot = snap;
      onSpinCancelledOnProjector();
      return;
    }
  }

  if (snap.status === "spinning" && snap.spin_id && snap.spin_id !== remoteSync.lastSpinId) {
    remoteSync.lastSpinId = snap.spin_id;
    remoteSync.lastVersion = snap.version;
    remoteSync.lastSnapshot = snap;
    runSyncedPresentationSpin(snap);
    return;
  }

  if (!appState.isDrawing && snap.version !== remoteSync.lastVersion) {
    const overlay = document.getElementById("winnerOverlay");
    const overlayOpen = overlay && !overlay.classList.contains("hidden");
    if (overlayOpen && (snap.status === "ready" || snap.status === "idle")) {
      currentRoundWinners = [];
      pendingRedrawSlots = [];
      stopCelebrationFX();
      overlay.classList.add("hidden");
      if (snap.status === "idle") {
        backToPrizeSelect(true);
      } else if (snap.prize_id) {
        selectPrizeForDraw(snap.prize_id, true);
      }
    } else if (snap.status === "ready" && snap.prize && (!appState.currentPrize || snap.prize.id !== appState.currentPrize.id)) {
      selectPrizeForDraw(snap.prize.id, true);
    } else if (snap.status === "ready" && snap.prize && appState.currentPrize && snap.prize.id === appState.currentPrize.id) {
      appState.currentPrize = snap.prize;
      const inp = document.getElementById("drawBatchInput");
      if (inp && document.activeElement !== inp && snap.draw_count) {
        inp.value = String(snap.draw_count);
      }
      updateDrawBatchHint();
      const isGrand = snap.prize.prize_type === "grand";
      document.getElementById("drawPrizeBanner").textContent = `${isGrand ? "👑 GRAND PRIZE: " : "🎁 "}${displayPrizeName(snap.prize)} (เหลือ ${snap.prize.remaining_count} รางวัล)`;
      const noQuota = snap.prize.remaining_count <= 0;
      applyDrawRemoteReadyUI(noQuota, snap.prize.eligible_count);
      const warnEl = document.getElementById("drawNoQuotaWarning");
      if (warnEl) warnEl.classList.toggle("hidden", !noQuota);
      document.getElementById("drawBatchWrap")?.classList.toggle("hidden", noQuota);
    }
  }

  remoteSync.lastVersion = snap.version;
  remoteSync.lastSnapshot = snap;
}

/* -------------------- MULTI-WHEEL SPIN: photo + name per wheel, wheels stop one after another -------------------- */
const WHEEL_MAX = 10;
let wheelRowPx = 84;
const WHEEL_SPIN_ROWS = 34;
const WHEEL_STOP_GAP_MS = 750;
const WHEEL_TOTAL_MS = 10000; // how long the whole spin lasts (last wheel stops here)

function wheelLayout(n) {
  const cols = n <= 1 ? 1 : n === 2 ? 2 : n <= 4 ? 2 : n <= 6 ? 3 : n <= 9 ? 4 : 5;
  const imgSize = n === 1 ? 110 : n <= 2 ? 96 : n <= 4 ? 80 : n <= 6 ? 68 : 56;
  return { cols, imgSize, winW: n === 1 ? 360 : n <= 2 ? 300 : n <= 4 ? 230 : n <= 6 ? 200 : 170 };
}

function buildWheelRow(person, imgSize0) {
  const imgSize = Math.max(28, Math.min(imgSize0, wheelRowPx - 8));
  const src = person ? avatarUrl(person.photo_path) : DEFAULT_AVATAR;
  const name = person ? person.full_name || "-" : "-";
  const dept = person ? formatPersonSubtitle(person) || "" : "";
  return `<div class="wheel-row" style="height:${wheelRowPx}px;">
    <img class="wheel-row-img" src="${escapeHtml(src)}" style="width:${imgSize}px;height:${imgSize}px;" onerror="this.src='${DEFAULT_AVATAR}'" alt="" />
    <div class="wheel-row-text"><div class="wheel-row-name">${escapeHtml(name)}</div><div class="wheel-row-dept">${escapeHtml(dept)}</div></div>
  </div>`;
}

// Decoy pool for the animation: unique people, never a winner of this round, shuffled.
function buildDecoyPool(winners, decoys) {
  const winnerIds = new Set(winners.map((w) => String(w.id)));
  const winnerNames = new Set(winners.map((w) => (w.full_name || "").trim()));
  const seenIds = new Set();
  const seenNames = new Set();
  const pool = [];
  for (const p of decoys || []) {
    const name = (p.full_name || "").trim();
    if (winnerIds.has(String(p.id)) || winnerNames.has(name)) continue;
    if (seenIds.has(String(p.id)) || seenNames.has(name)) continue;
    seenIds.add(String(p.id));
    seenNames.add(name);
    pool.push(p);
  }
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool;
}

const WHEEL_FAST_MS = 5000;         // default fast spin before the wheels start to slow down
function spinFastMs() {
  const n = Number(appState.settings && appState.settings.spin_seconds) || 5;
  return [3, 5, 10].includes(n) ? n * 1000 : WHEEL_FAST_MS;
}
function onPhoneStartClick() {
  if (!remoteSync.isConnected) {
    openModal("phoneNeedModal");
    return;
  }
  startLuckyDraw();
}

async function setSpinSecondsFromDraw(v) {
  const n = [3, 5, 10].includes(Number(v)) ? Number(v) : 5;
  appState.settings = { ...(appState.settings || {}), spin_seconds: n };
  const sel = document.getElementById("setSpinSeconds");
  if (sel) sel.value = String(n);
  try {
    await apiFetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ spin_seconds: n }),
    });
    showToast(`ตั้งเวลาหมุนเร็วเป็น ${n} วินาทีแล้ว`);
  } catch (err) {
    showToast(err.message, true);
  }
}
const WHEEL_SLOW_MIN_MS = 1800;     // shortest slow-down for one wheel
const WHEEL_SLOW_MAX_MS = 4000;     // longest slow-down for one wheel
const WHEEL_FAST_ROWS_PER_S = 24;   // spin speed in rows per second
const WHEEL_MAX_NAMES = 40;         // names per wheel loop (including the winner)

function shuffleInPlace(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// One wheel = its own random loop of names (different order and subset per wheel),
// with the real winner placed once inside the loop. Names never repeat inside a loop.
const spinPlaceholder = (name = "กำลังสุ่ม...") => ({ id: null, full_name: name, photo_path: "", position: "", department: "" });

// The result is only released by the server after the spin time; retry until it is ready.
async function revealSpinWinners(stillActive) {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 40; i++) {
    if (!stillActive()) return null;
    let res, data = {};
    try {
      res = await fetch("/api/remote/reveal", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      data = await res.json().catch(() => ({}));
    } catch (_) {
      await wait(400);
      continue;
    }
    if (res.ok) return Array.isArray(data.winners) ? data.winners : null;
    if (res.status === 425) {
      await wait(Math.ceil((data.wait_seconds || 0.3) * 1000) + 80);
      continue;
    }
    return null;
  }
  return null;
}

function buildWheelLoop(winner, chunk, imgSize) {
  const names = shuffleInPlace(chunk.slice()).slice(0, WHEEL_MAX_NAMES - 1);
  const winIndex = Math.floor(Math.random() * (names.length + 1));
  names.splice(winIndex, 0, winner);
  const period = names.length;
  let rows = "";
  for (let c = 0; c < 3; c++) {
    for (let j = 0; j < period; j++) rows += buildWheelRow(names[j], imgSize);
  }
  return { html: rows, period, winIndex, names, imgSize };
}

// Fit the wheels into the space left on screen, so the stop button and the buttons below never fall off the page
function fitWheelRows(shown, cols) {
  const avail = Math.max(220, window.innerHeight - 400);   // space left under the header, prize name and buttons
  const wheelRows = Math.max(1, Math.ceil(shown / cols));
  const px = Math.floor((avail - wheelRows * 36 - (wheelRows - 1) * 16 - 28) / (wheelRows * 3));
  wheelRowPx = Math.max(40, Math.min(92, px));
}

function buildDrawWheels(winners, decoys) {
  const box = document.getElementById("drawWheels");
  const wrap = document.getElementById("drawPersonWrap");
  const note = document.getElementById("drawWheelsNote");
  const shown = Math.min(winners.length, WHEEL_MAX);
  const { cols, imgSize, winW } = wheelLayout(shown);
  fitWheelRows(shown, cols);
  box.style.setProperty("--cols", cols);
  box.style.setProperty("--wheel-w", winW + "px");
  const pool = shuffleInPlace(buildDecoyPool(winners, decoys));
  window._wheelLoops = [];
  // Give each wheel its own slice of people so no one is shown on two wheels at the same moment.
  // Only when there are too few people for that do the wheels share the pool.
  const perWheel = Math.floor(pool.length / shown);
  const disjoint = perWheel >= 4;
  let html = "";
  for (let i = 0; i < shown; i++) {
    const chunk = disjoint ? pool.slice(i * perWheel, (i + 1) * perWheel) : pool;
    const built = buildWheelLoop(winners[i], chunk, imgSize);
    window._wheelLoops.push(built);
    html += `<div class="wheel" data-i="${i}" data-period="${built.period}" data-win="${built.winIndex}">
      <div class="wheel-window">
        <div class="wheel-strip">${built.html}</div>
        <div class="wheel-frame"></div>
      </div>
      <div class="wheel-status">หมุนอยู่...</div>
    </div>`;
  }
  box.style.setProperty("--row-h", wheelRowPx + "px");
  box.dataset.dense = wheelRowPx < 62 ? "1" : "0";
  box.innerHTML = html;
  box.classList.remove("hidden");
  wrap.classList.add("wheels-on");
  if (note) {
    if (winners.length > shown) {
      note.textContent = `หมุนพร้อมกัน ${shown} วงจากทั้งหมด ${winners.length} รางวัล • ผู้โชคดีทุกคนจะประกาศพร้อมกันตอนจบ`;
      note.classList.remove("hidden");
    } else {
      note.classList.add("hidden");
    }
  }
  return shown;
}

function hideDrawWheels() {
  document.getElementById("drawWheels")?.classList.add("hidden");
  document.getElementById("drawWheelsNote")?.classList.add("hidden");
  document.getElementById("drawPersonWrap")?.classList.remove("wheels-on");
  if (appState.drawRaf) cancelAnimationFrame(appState.drawRaf);
  appState.drawRaf = null;
}

function applyRevealedWinners(ws, runs) {
  const loops = window._wheelLoops || [];
  runs.forEach((r, i) => {
    const w = ws[i];
    if (!w) return;
    r.winner = w;
    const loop = loops[i];
    if (!loop) return;
    loop.names[loop.winIndex] = w;
    let rows = "";
    for (let c = 0; c < 3; c++) {
      for (let j = 0; j < loop.period; j++) rows += buildWheelRow(loop.names[j], loop.imgSize);
    }
    r.strip.innerHTML = rows;   // same length and position: only the landing row changes
  });
}

function runSyncedPresentationSpin(snap) {
  // While the wheel spins the server hides the names: build placeholders, reveal the real ones later
  const resultHidden = !(Array.isArray(snap.winners) && snap.winners.length);
  const count = resultHidden ? Number(snap.winner_count) || 0 : snap.winners.length;
  if (!count) return;
  const winners = resultHidden
    ? Array.from({ length: count }, () => spinPlaceholder())
    : snap.winners;
  let finalWinners = winners;
  let revealStarted = false;
  let revealOk = !resultHidden;
  const decoys = Array.isArray(snap.spin_candidates) ? snap.spin_candidates : [];

  // preload photos so the wheels never flash empty while spinning
  const seen = new Set();
  for (const item of [...decoys.slice(0, 40), ...winners]) {
    const src = item && avatarUrl(item.photo_path);
    if (src && !seen.has(src)) {
      seen.add(src);
      const im = new Image();
      im.src = src;
    }
  }

  if (snap.prize) appState.currentPrize = snap.prize;
  document.getElementById("presPrizeSelectView")?.classList.add("hidden");
  document.getElementById("presDrawView")?.classList.remove("hidden");
  const overlay = document.getElementById("winnerOverlay");
  if (overlay && !overlay.classList.contains("hidden")) {
    stopCelebrationFX();
    overlay.classList.add("hidden");
  }
  if (snap.prize) {
    const isGrand = snap.prize.prize_type === "grand";
    document.getElementById("drawPrizeBanner").textContent = `${isGrand ? "👑 GRAND PRIZE: " : "🎁 "}${displayPrizeName(snap.prize)} (เหลือ ${snap.prize.remaining_count} รางวัล)`;
  }

  stopDrawTimers();
  appState.isDrawing = true;
  document.getElementById("btnStartDraw")?.classList.add("hidden"); document.getElementById("btnStartFromScreen")?.classList.add("hidden");
  document.getElementById("drawBatchWrap")?.classList.add("hidden");
  const stopBtn = document.getElementById("btnStopAndPick");
  if (stopBtn) {
    stopBtn.disabled = false;
    stopBtn.classList.remove("hidden");
  }
  const backBtn = document.getElementById("btnBackToPrizes");
  if (backBtn) backBtn.disabled = true;
  document.getElementById("drawPhaseLabel").textContent = "✨ กำลังสุ่มรายชื่อ...";

  const shown = buildDrawWheels(winners, decoys);
  const wheels = [...document.querySelectorAll("#drawWheels .wheel")];
  const t0 = performance.now();
  const mod = (x, m) => ((x % m) + m) % m;
  const runs = wheels.map((el, i) => {
    const period = Number(el.dataset.period) || 1;
    return {
      el,
      strip: el.querySelector(".wheel-strip"),
      status: el.querySelector(".wheel-status"),
      winner: winners[i],
      period,
      target: Number(el.dataset.win) || 0,
      p0: Math.random() * period,                       // every wheel starts somewhere different
      decelAt: t0 + spinFastMs() + i * WHEEL_STOP_GAP_MS,
      decel: null,
      done: false,
    };
  });
  const fastPos = (r, now) => r.p0 + (WHEEL_FAST_ROWS_PER_S * (now - t0)) / 1000;
  const posAt = (r, now) => {
    if (!r.decel) return fastPos(r, now);
    const d = r.decel;
    const tau = Math.min(1, Math.max(0, (now - d.startAt) / d.D));
    return d.pd + d.dist * (1 - Math.pow(1 - tau, 3));  // ease-out: starts at the fast speed, ends on the winner
  };
  let lastTickAt = 0;
  let doneCount = 0;
  document.getElementById("drawPhaseLabel").textContent = "🌀 หมุนเร็ว...";

  const finish = async () => {
    appState.isDrawing = false;
    document.getElementById("btnStopAndPick")?.classList.add("hidden");
    document.getElementById("drawPhaseLabel").textContent = `🎯 ผู้โชคดี ${finalWinners.length} คน — กำลังประกาศผล!`;
    await new Promise((r) => setTimeout(r, 1100));
    syncRemoteCloseWinner("announced");
    if (snap.prize) revealedPrizeIds.add(snap.prize.id);
    autoBackupAfterRound();
    showWinnerAnnouncement(finalWinners, snap.prize_status || { remaining_count: snap.prize ? snap.prize.remaining_count : 0 });
    hideDrawWheels();
    await Promise.allSettled([loadPrizes(), loadWinners()]);
  };

  const frame = (now) => {
    if (!appState.isDrawing) return; // stopped by the stop button or a refresh
    try {
      // fetch the real result shortly before the first wheel starts to slow down
      if (!revealStarted && now >= t0 + spinFastMs() - 300) {
        revealStarted = true;
        revealSpinWinners(() => appState.isDrawing).then((ws) => {
          if (ws && ws.length) {
            finalWinners = ws;
            applyRevealedWinners(ws, runs);
            revealOk = true;
          } else {
            showToast("เปิดผลไม่สำเร็จ กรุณากดหยุดแล้วสุ่มใหม่", true);
          }
        });
      }
      let allDone = true;
      for (const r of runs) {
        if (r.done) continue;
        allDone = false;
        if (!r.decel && now >= r.decelAt && revealOk) {
          const pd = fastPos(r, r.decelAt);
          let dist = mod(r.target - mod(pd, r.period), r.period);
          if (r.period > 3 && dist < 3) dist += r.period;   // always a visible slow-down
          const D = Math.min(WHEEL_SLOW_MAX_MS, Math.max(WHEEL_SLOW_MIN_MS, (3 * dist / WHEEL_FAST_ROWS_PER_S) * 1000));
          r.decel = { pd, dist, startAt: r.decelAt, D };
        }
        const p = posAt(r, now);
        // row k sits at top = (k - s) * ROW; the frame slot is one row down, so the landing row s must be shifted by -(s - 1) rows
        const s_ = r.period + mod(p, r.period);
        r.strip.style.transform = `translateY(${(-(s_ - 1) * wheelRowPx).toFixed(1)}px)`;
        if (r.decel && now - r.decel.startAt >= r.decel.D) {
          r.done = true;
          r.el.classList.add("stopped");
          r.status.textContent = `ได้: ${r.winner.full_name}`;
          doneCount++;
          document.getElementById("drawPhaseLabel").textContent = `🎯 หยุดแล้ว ${doneCount} จาก ${shown} วง`;
          playTickSound();
        } else if (r.decel && now - lastTickAt > 110) {
          lastTickAt = now;
          playTickSound();
        } else if (!r.decel && now - lastTickAt > 110) {
          lastTickAt = now;
          playTickSound();
        }
      }
      if (allDone) {
        finish();
        return;
      }
    } catch (err) {
      console.error("spin frame error", err);
    }
    appState.drawRaf = requestAnimationFrame(frame);
  };
  appState.drawRaf = requestAnimationFrame(frame);
}

/* -------------------- MOBILE REMOTE CONTROLLER FUNCTIONS -------------------- */
async function initRemoteMode() {
  remoteSync.isRemote = true;
  document.getElementById("welcomeMode")?.classList.add("hidden");
  document.getElementById("adminMode")?.classList.add("hidden");
  document.getElementById("presentationMode")?.classList.add("hidden");
  document.getElementById("remoteControlMode")?.classList.remove("hidden");

  try {
    const res = await apiFetch("/api/settings");
    const s = (res && res.settings) ? res.settings : (res || {});
    appState.settings = s;
    document.body.className = `theme-${s.theme_color || "gold-black"}`;
    const evEl = document.getElementById("remoteEventName");
    const orgEl = document.getElementById("remoteOrgName");
    if (evEl && s.event_name) evEl.textContent = `📱 ${s.event_name}`;
    if (orgEl && s.org_name) orgEl.textContent = s.org_name;
  } catch (_) {}

  checkRemotePinOnOpen();

  const sendHeartbeat = async () => {
    try {
      const res = await fetch("/api/remote/heartbeat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const pill = document.getElementById("remoteConnPill");
      if (pill) pill.textContent = res.ok ? "🟢 เชื่อมต่อจอหลักแล้ว" : "🔴 ขาดการเชื่อมต่อ";
    } catch (_) {
      const pill = document.getElementById("remoteConnPill");
      if (pill) pill.textContent = "🔴 กำลังเชื่อมต่อใหม่...";
    }
  };
  await sendHeartbeat();
  loadRemotePrizes();
  remoteSync.heartbeatTimer = setInterval(sendHeartbeat, 2500);
  startRemoteSubscription(handleMobileRemoteSnapshot);
}

async function remoteCancelSpin() {
  const btn = document.getElementById("remoteCancelBtn");
  if (btn) btn.disabled = true;
  try {
    const snap = await apiFetch("/api/remote/cancel", { method: "POST" });
    remoteSync.lastCancelId = snap.cancel_id;
    clearTimeout(remoteSync.remoteSpinTimer);
    remoteSync.remoteSpinActive = false;
    showToast("🛑 หยุดการสุ่มรอบนี้แล้ว (ไม่บันทึกผล)");
    handleMobileRemoteSnapshot(snap);
  } catch (err) {
    showToast(err.message, true);
  } finally {
    if (btn) btn.disabled = false;
  }
}

function handleMobileRemoteSnapshot(snap) {
  if (!snap) return;
  remoteSync.lastSnapshot = snap;

  if (typeof snap.cancel_id === "number" && snap.cancel_id !== remoteSync.lastCancelId) {
    const firstCancelSeen = remoteSync.lastCancelId === null;
    remoteSync.lastCancelId = snap.cancel_id;
    if (!firstCancelSeen) {
      clearTimeout(remoteSync.remoteSpinTimer);
      remoteSync.remoteSpinActive = false;
      showToast("🛑 หยุดการสุ่มรอบนี้แล้ว (ไม่บันทึกผล)");
    }
  }

  if (snap.status === "spinning" && snap.spin_id && snap.spin_id !== remoteSync.lastSpinId) {
    remoteSync.lastSpinId = snap.spin_id;
    runSyncedMobileSpin(snap);
    return;
  }

  if (remoteSync.remoteSpinActive) return;

  const idleWrap = document.getElementById("remoteIdleWrap");
  const readyWrap = document.getElementById("remoteReadyWrap");
  const spinWrap = document.getElementById("remoteSpinWrap");
  const winWrap = document.getElementById("remoteWinnerWrap");

  if (snap.status === "idle" || !snap.prize) {
    idleWrap?.classList.remove("hidden");
    readyWrap?.classList.add("hidden");
    spinWrap?.classList.add("hidden");
    winWrap?.classList.add("hidden");
    return;
  }

  if ((snap.status === "announced" || (snap.status === "spinning" && snap.spin_id === remoteSync.lastSpinId)) && Array.isArray(snap.winners) && snap.winners.length) {
    renderMobileWinners(snap);
    return;
  }

  idleWrap?.classList.add("hidden");
  spinWrap?.classList.add("hidden");
  winWrap?.classList.add("hidden");
  readyWrap?.classList.remove("hidden");

  const pr = snap.prize;
  const isGrand = pr.prize_type === "grand";
  document.getElementById("remotePrizePill").textContent = `${isGrand ? "👑 GRAND PRIZE: " : "🎁 "}${displayPrizeName(pr)}`;
  document.getElementById("remotePrizeQuota").textContent = `คงเหลือ ${pr.remaining_count} / ${pr.quantity} รางวัล • ผู้มีสิทธิ์ ${pr.eligible_count} คน`;

  const cntInp = document.getElementById("remoteDrawCount");
  const maxN = Math.max(1, Math.min(pr.remaining_count || 0, pr.eligible_count || 0));
  if (cntInp) {
    cntInp.max = String(maxN);
    if (document.activeElement !== cntInp) {
      cntInp.value = String(Math.min(snap.draw_count || 1, maxN));
    } else if ((parseInt(cntInp.value, 10) || 1) > maxN) {
      cntInp.value = String(maxN);
    }
  }

  const startBtn = document.getElementById("remoteStartBtn");
  const noQuota = pr.remaining_count <= 0 || pr.eligible_count <= 0;
  if (startBtn) startBtn.disabled = noQuota;
  document.getElementById("remoteNoQuotaMsg")?.classList.toggle("hidden", !noQuota);
  document.querySelector("#remoteReadyWrap .remote-qty-row")?.classList.toggle("hidden", noQuota);
  loadRemotePrizes(pr.id);
}

let _lastRemotePrizeLoad = 0;
async function loadRemotePrizes(selectedId = null) {
  const sel = document.getElementById("remotePrizeSelect");
  if (!sel) return;
  const now = Date.now();
  if (sel.options.length > 1 && now - _lastRemotePrizeLoad < 1500) {
    if (selectedId) sel.value = String(selectedId);
    return;
  }
  _lastRemotePrizeLoad = now;
  try {
    const data = await fetch("/api/prizes").then((r) => (r.ok ? r.json() : null));
    const prizes = Array.isArray(data && data.prizes) ? data.prizes : [];
    if (!prizes.length) return;
    const curVal = selectedId ? String(selectedId) : (sel.value || "");
    sel.innerHTML = `<option value="">-- เลือกรางวัล --</option>` + prizes.map((p) => {
      const tag = p.prize_type === "grand" ? "👑 " : "🎁 ";
      const rem = p.remaining_count ?? 0;
      const qty = p.quantity ?? 0;
      const label = `${tag}${p.name} (เหลือ ${rem}/${qty})`;
      return `<option value="${p.id}">${escapeHtml(label)}</option>`;
    }).join("");
    if (curVal) sel.value = curVal;
  } catch (_) {}
}

async function remotePickPrize(prizeId) {
  const pid = parseInt(prizeId, 10);
  if (!pid) return;
  try {
    const updated = await apiFetch("/api/remote/select-prize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prize_id: pid, draw_count: 1 }),
    });
    _lastRemotePrizeLoad = 0;
    handleMobileRemoteSnapshot(updated);
    showToast("เปลี่ยนรางวัลที่เลือกแล้ว");
  } catch (err) {
    showToast(err.message || "ไม่สามารถเปลี่ยนรางวัลได้", true);
  }
}

function runSyncedMobileSpin(snap) {
  clearTimeout(remoteSync.remoteSpinTimer);
  remoteSync.remoteSpinActive = true;

  document.getElementById("remoteIdleWrap")?.classList.add("hidden");
  document.getElementById("remoteReadyWrap")?.classList.add("hidden");
  document.getElementById("remoteWinnerWrap")?.classList.add("hidden");
  document.getElementById("remoteSpinWrap")?.classList.remove("hidden");

  ["remoteSpinAvatar", "remoteSpinName", "remoteSpinRole"].forEach((id) => document.getElementById(id)?.classList.add("hidden"));
  const pr = snap.prize || {};
  const isGrand = pr.prize_type === "grand";
  document.getElementById("remoteSpinPrize").textContent = `${isGrand ? "👑 " : "🎁 "}${isPrizeNameHidden(pr) ? "🎭 รางวัลลับ" : (pr.name || "กำลังสุ่มรางวัล")}`;
  document.getElementById("remoteSpinPhase").textContent = "✨ กำลังหมุนสุ่มพร้อมหน้าจอหลัก...";

  // the phone shows no names while spinning, so it only needs the result at the end
  const realWinners = Array.isArray(snap.winners) ? snap.winners : [];
  const winnerCount = realWinners.length || Number(snap.winner_count) || 0;
  if (!winnerCount) {
    remoteSync.remoteSpinActive = false;
    return;
  }
  const winners = realWinners.length ? realWinners : [spinPlaceholder()];
  const candidates = Array.isArray(snap.spin_candidates) && snap.spin_candidates.length ? snap.spin_candidates : [...winners];

  const warmUp = [340, 280, 220, 180];
  const turboFast = Array.from({ length: 50 }, () => 78);
  const slowDown = [120, 150, 190, 240, 310, 400, 520, 680, 880, 1150];
  const delays = [...warmUp, ...turboFast, ...slowDown];
  let step = 0;

  const runStep = () => {
    const isLast = step === delays.length - 1;
    const p = isLast
      ? winners[0]
      : candidates[step % Math.max(1, candidates.length - 1)] || winners[0];
    document.getElementById("remoteSpinAvatar").src = avatarUrl(p.photo_path);
    document.getElementById("remoteSpinName").textContent = p.full_name || "-";
    document.getElementById("remoteSpinRole").textContent = formatPersonSubtitle(p) || "";
    const delay = delays[step];
    step++;
    if (step < delays.length) {
      remoteSync.remoteSpinTimer = setTimeout(runStep, delay);
    } else {
      document.getElementById("remoteSpinPhase").textContent = "🎯 กำลังเปิดผล...";
      remoteSync.remoteSpinTimer = setTimeout(async () => {
        const ws = await revealSpinWinners(() => remoteSync.remoteSpinActive);
        remoteSync.remoteSpinActive = false;
        if (ws && ws.length) renderMobileWinners({ ...snap, winners: ws, status: "announced" });
      }, 1100);
    }
  };
  runStep();
}

function renderMobileWinners(snap) {
  document.getElementById("remoteIdleWrap")?.classList.add("hidden");
  document.getElementById("remoteReadyWrap")?.classList.add("hidden");
  document.getElementById("remoteSpinWrap")?.classList.add("hidden");
  document.getElementById("remoteWinnerWrap")?.classList.remove("hidden");

  const winners = snap.winners || [];
  const pr = snap.prize || {};
  if (snap.prize) revealedPrizeIds.add(snap.prize.id);   // announced: the name may show now
document.getElementById("remoteWinnerPrize").textContent = `${pr.prize_type === "grand" ? "👑 " : "🎁 "}${pr.name || ""} (${winners.length} รางวัล)`;
  const hintEl = document.getElementById("remoteWinnerHint");
  if (hintEl) hintEl.classList.toggle("hidden", winners.length <= 1);

  if (remoteSync.renderedWinSpinId === snap.spin_id) return;
  remoteSync.renderedWinSpinId = snap.spin_id;

  const listEl = document.getElementById("remoteWinnerList");
  if (listEl) {
    const showChk = winners.length > 1;
    listEl.innerHTML = winners
      .map(
        (w, i) => `
      <label style="display:flex;align-items:center;gap:10px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,215,0,0.35);border-radius:12px;padding:10px 12px;text-align:left;cursor:${showChk ? "pointer" : "default"};">
        ${showChk ? `<input type="checkbox" class="remote-absent-chk" value="${w.winner_id}" data-pid="${w.participant_id}" style="width:20px;height:20px;accent-color:#ef4444;flex-shrink:0;" />` : ""}
        <img src="${escapeHtml(avatarUrl(w.photo_path))}" onerror="this.src='${DEFAULT_AVATAR}'" style="width:44px;height:44px;border-radius:50%;object-fit:cover;border:2px solid #ffd700;flex-shrink:0;" />
        <div style="min-width:0;">
          <div style="font-weight:800;color:#ffffff;font-size:0.98rem;">${i + 1}. ${escapeHtml(w.full_name)}</div>
          <div style="font-size:0.8rem;color:#cbd5e1;">${escapeHtml(formatPersonSubtitle(w))}</div>
        </div>
      </label>`
      )
      .join("");
  }
}

async function remoteAbsentRedraw() {
  const snap = remoteSync.lastSnapshot;
  const winners = (snap && snap.winners) || [];
  if (!winners.length) return;

  let targetIds = [];
  let absentPids = [];
  if (winners.length === 1) {
    targetIds = [winners[0].winner_id];
    absentPids = [winners[0].participant_id];
  } else {
    const chks = Array.from(document.querySelectorAll("#remoteWinnerList .remote-absent-chk:checked"));
    if (!chks.length) {
      return showToast("กรุณาแตะเลือกชื่อผู้ที่ไม่อยู่ในงานก่อนกดจับใหม่", true);
    }
    targetIds = chks.map((c) => Number(c.value));
    absentPids = chks.map((c) => Number(c.dataset.pid)).filter(Boolean);
  }

  const btn = document.getElementById("remoteRedrawBtn");
  if (btn) btn.disabled = true;
  try {
    let prizeId = snap.prize_id;
    for (const wid of targetIds) {
      const res = await apiFetch(`/api/draw/forfeit/${wid}`, { method: "POST" });
      if (res.prize_id) prizeId = res.prize_id;
      if (res.absent_participant_id && !sessionAbsentIds.includes(res.absent_participant_id)) {
        sessionAbsentIds.push(res.absent_participant_id);
      }
    }
    for (const pid of absentPids) {
      if (pid && !sessionAbsentIds.includes(pid)) sessionAbsentIds.push(pid);
    }
    const started = await apiFetch("/api/remote/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        prize_id: prizeId,
        batch_size: targetIds.length,
        absent_ids: sessionAbsentIds,
      }),
    });
    if (btn) btn.disabled = false;
    handleMobileRemoteSnapshot(started);
  } catch (err) {
    if (btn) btn.disabled = false;
    showToast(err.message, true);
  }
}

async function confirmRemoteDrawCount() {
  // The phone can only choose HOW MANY to draw this round (never more than what is left).
  const snap = remoteSync.lastSnapshot;
  const pr = snap && snap.prize;
  if (!pr) return;
  const maxN = Math.max(1, Math.min(pr.remaining_count || 0, pr.eligible_count || 0));
  const typed = Math.max(1, parseInt(document.getElementById("remoteDrawCount")?.value, 10) || 1);
  const n = Math.min(typed, maxN);
  const cntInp = document.getElementById("remoteDrawCount");
  if (cntInp) cntInp.value = String(n);
  try {
    const updated = await apiFetch("/api/remote/select-prize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prize_id: pr.id, draw_count: n }),
    });
    handleMobileRemoteSnapshot(updated);
    showToast(typed > n
      ? `สุ่มได้สูงสุด ${n} รางวัลตามจำนวนคงเหลือ (เพิ่มรางวัลได้ที่หลังบ้านเท่านั้น)`
      : `ยืนยันจำนวนสุ่มรอบนี้ ${n} รางวัลแล้ว`);
  } catch (err) {
    showToast(err.message, true);
  }
}

async function startRemoteDraw() {
  const snap = remoteSync.lastSnapshot;
  if (!snap || !snap.prize_id) return showToast("ยังไม่ได้เลือกรางวัลบนจอหลัก", true);
  const btn = document.getElementById("remoteStartBtn");
  if (btn) btn.disabled = true;
  const prNow = snap.prize || {};
  const maxN = Math.max(0, Math.min(prNow.remaining_count || 0, prNow.eligible_count || 0));
  if (maxN <= 0) {
    if (btn) btn.disabled = false;
    return showToast("รางวัลนี้สุ่มครบจำนวนสูงสุดแล้ว — เพิ่มได้ที่หลังบ้านเท่านั้น", true);
  }
  const batchSize = Math.min(maxN, Math.max(1, parseInt(document.getElementById("remoteDrawCount")?.value, 10) || 1));
  try {
    const res = await apiFetch("/api/remote/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        prize_id: snap.prize_id,
        batch_size: batchSize,
      }),
    });
    handleMobileRemoteSnapshot(res);
  } catch (err) {
    if (btn) btn.disabled = false;
    showToast(err.message, true);
  }
}

async function closeRemoteWinner() {
  try {
    const res = await apiFetch("/api/remote/close-winner", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "ready" }),
    });
    handleMobileRemoteSnapshot(res);
  } catch (err) {
    showToast(err.message, true);
  }
}


/* ==================== IN-APP CAMERA QR SCANNER (LENS-STYLE) ==================== */
const qrScannerState = {
  stream: null,
  rafId: null,
  active: false,
  canvas: null,
  ctx: null,
  detector: null,
};

async function openQrScannerModal() {
  openModal("qrScannerModal");
  const statusEl = document.getElementById("qrScanStatus");
  const videoEl = document.getElementById("qrVideo");
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    if (statusEl) statusEl.textContent = "⚠️ เบราว์เซอร์นี้ไม่รองรับการเปิดกล้อง (ต้องเปิดผ่าน HTTPS)";
    return;
  }
  if (statusEl) statusEl.textContent = "⏳ กำลังเปิดกล้อง...";
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" } },
      audio: false,
    });
    qrScannerState.stream = stream;
    qrScannerState.active = true;
    videoEl.srcObject = stream;
    await videoEl.play();
    if ("BarcodeDetector" in window) {
      try {
        qrScannerState.detector = new window.BarcodeDetector({ formats: ["qr_code"] });
      } catch (_) {
        qrScannerState.detector = null;
      }
    }
    if (statusEl) statusEl.textContent = "📷 ส่องไปที่ QR Code เพื่อสแกนอัตโนมัติ...";
    scanQrFrameLoop();
  } catch (err) {
    if (statusEl) statusEl.textContent = "❌ ไม่สามารถเข้าถึงกล้องได้: " + (err.message || "กรุณาอนุญาตสิทธิ์กล้อง");
  }
}

function closeQrScannerModal() {
  qrScannerState.active = false;
  if (qrScannerState.rafId) {
    cancelAnimationFrame(qrScannerState.rafId);
    qrScannerState.rafId = null;
  }
  if (qrScannerState.stream) {
    qrScannerState.stream.getTracks().forEach((t) => t.stop());
    qrScannerState.stream = null;
  }
  const videoEl = document.getElementById("qrVideo");
  if (videoEl) videoEl.srcObject = null;
  closeModal("qrScannerModal");
}

async function scanQrFrameLoop() {
  if (!qrScannerState.active) return;
  const videoEl = document.getElementById("qrVideo");
  const statusEl = document.getElementById("qrScanStatus");
  if (videoEl && videoEl.readyState >= 2) {
    let rawValue = null;
    if (qrScannerState.detector) {
      try {
        const codes = await qrScannerState.detector.detect(videoEl);
        if (codes && codes.length && codes[0].rawValue) {
          rawValue = codes[0].rawValue;
        }
      } catch (_) {}
    }
    if (!rawValue && typeof window.jsQR === "function") {
      const w = videoEl.videoWidth;
      const h = videoEl.videoHeight;
      if (w > 0 && h > 0) {
        if (!qrScannerState.canvas) {
          qrScannerState.canvas = document.createElement("canvas");
          qrScannerState.ctx = qrScannerState.canvas.getContext("2d", { willReadFrequently: true });
        }
        qrScannerState.canvas.width = w;
        qrScannerState.canvas.height = h;
        qrScannerState.ctx.drawImage(videoEl, 0, 0, w, h);
        const imgData = qrScannerState.ctx.getImageData(0, 0, w, h);
        const code = window.jsQR(imgData.data, w, h, { inversionAttempts: "dontInvert" });
        if (code && code.data) {
          rawValue = code.data;
        }
      }
    }
    if (rawValue) {
      if (statusEl) statusEl.textContent = "✅ สแกนสำเร็จ! กำลังเปิดหน้าควบคุม...";
      closeQrScannerModal();
      if (/^https?:\/\//i.test(rawValue)) {
        window.location.href = rawValue;
      } else {
        showToast("พบ QR: " + rawValue);
      }
      return;
    }
  }
  qrScannerState.rafId = requestAnimationFrame(scanQrFrameLoop);
}

/* -------------------- UNCLAIMED WINNERS PAGE -------------------- */
let unclaimedFilterMode = "all";

async function openUnclaimedPage() {
  const searchInp = document.getElementById("unclaimedSearch");
  if (searchInp) searchInp.value = "";
  unclaimedFilterMode = "all";
  document.querySelectorAll("[data-ufilter]").forEach((btn) => {
    const active = btn.dataset.ufilter === "all";
    btn.classList.toggle("btn-gold", active);
    btn.classList.toggle("btn-outline", !active);
  });
  const tbl = document.getElementById("unclaimedTable");
  const emptyEl = document.getElementById("unclaimedEmptyState");
  if (tbl) tbl.classList.remove("hidden");
  if (emptyEl) emptyEl.classList.add("hidden");
  const tbody = document.getElementById("unclaimedTableBody");
  if (tbody) tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;padding:28px;color:var(--text-muted);">กำลังโหลดข้อมูล...</td></tr>`;
  try {
    await Promise.all([loadWinners(), loadPrizes()]);
  } catch (_) {}
  renderUnclaimedTable();
}

function setUnclaimedFilter(mode) {
  unclaimedFilterMode = mode || "all";
  document.querySelectorAll("[data-ufilter]").forEach((btn) => {
    const active = btn.dataset.ufilter === unclaimedFilterMode;
    btn.classList.toggle("btn-gold", active);
    btn.classList.toggle("btn-outline", !active);
  });
  renderUnclaimedTable();
}

function renderUnclaimedTable() {
  const tbody = document.getElementById("unclaimedTableBody");
  const emptyEl = document.getElementById("unclaimedEmptyState");
  if (!tbody) return;

  const q = (document.getElementById("unclaimedSearch")?.value || "").trim().toLowerCase();
  const prizeMap = new Map((appState.prizes || []).map((p) => [p.id, p]));

  const rows = (appState.winners || []).filter((w) => {
    if (w.status === "absent") return false;
    const cs = w.claim_status || "pending";
    if (cs === "received") return false;
    if (unclaimedFilterMode === "not_received" && cs !== "not_received") return false;
    if (unclaimedFilterMode === "pending" && cs !== "pending") return false;
    if (q) {
      const hay = `${w.full_name || ""} ${w.employee_id || ""} ${w.position || ""} ${w.department || ""} ${w.prize_name || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const countEl = document.getElementById("unclaimedModalCount");
  if (countEl) countEl.textContent = `${rows.length} คน`;
  const allCntEl = document.getElementById("unclaimedAllCount");
  if (allCntEl) allCntEl.textContent = String(rows.length);
  const allBtn = document.getElementById("unclaimedConfirmAllBtn");
  if (allBtn) allBtn.disabled = rows.length === 0;
  const selectAllChk = document.getElementById("unclaimedSelectAll");
  if (selectAllChk) selectAllChk.checked = false;

  const tbl = document.getElementById("unclaimedTable");

  if (!rows.length) {
    tbody.innerHTML = "";
    if (tbl) tbl.classList.add("hidden");
    if (emptyEl) emptyEl.classList.remove("hidden");
    updateUnclaimedSelectionUI();
    return;
  }
  if (tbl) tbl.classList.remove("hidden");
  if (emptyEl) emptyEl.classList.add("hidden");

  tbody.innerHTML = rows
    .map((w) => {
      const pObj = prizeMap.get(w.prize_id) || {};
      const prizeImg = w.prize_image || pObj.image_path || "";
      const prizeImgUrl = prizeImg ? prizeImg : DEFAULT_PRIZE_IMG;
      const prizeDesc = w.prize_description || pObj.description || "";
      const cs = w.claim_status || "pending";
      const statusHtml =
        cs === "not_received"
          ? `<span class="badge badge-red">📦 ยังไม่ได้มารับ</span>`
          : `<span class="badge" style="background:rgba(245,158,11,0.18);color:#fbbf24;border:1px solid rgba(245,158,11,0.45);">⏳ รอรับรางวัล</span>`;
      const personSub = [w.employee_id ? `รหัส: ${w.employee_id}` : "", formatPersonSubtitle(w)].filter(Boolean).join(" • ");
      const prizeTypeText = w.prize_type === "grand" ? "👑 รางวัลใหญ่" : "🎁 รางวัลธรรมดา";
      const wonTime = w.won_at ? String(w.won_at).replace("T", " ").slice(0, 19) : "";

      return `
      <tr>
        <td style="text-align:center;">
          <input type="checkbox" class="unclaimed-chk unclaimed-row-chk" value="${w.id}" onchange="updateUnclaimedSelectionUI()" />
        </td>
        <td>
          <div class="unclaimed-cell-flex" style="cursor:pointer;" onclick="toggleRowUnclaimedChk(${w.id})">
            <img class="unclaimed-avatar" src="${escapeHtml(avatarUrl(w.photo_path))}" onerror="this.src='${DEFAULT_AVATAR}'" alt="" />
            <div>
              <div class="unclaimed-title">${escapeHtml(w.full_name)}</div>
              ${personSub ? `<div class="unclaimed-meta">${escapeHtml(personSub)}</div>` : ""}
              ${wonTime ? `<div class="unclaimed-meta" style="opacity:0.75;">สุ่มเมื่อ: ${escapeHtml(wonTime)}</div>` : ""}
            </div>
          </div>
        </td>
        <td>
          <div class="unclaimed-cell-flex">
            <img class="unclaimed-prize-img" src="${escapeHtml(prizeImgUrl)}" onerror="this.src='${DEFAULT_PRIZE_IMG}'" alt="" />
            <div>
              <div class="unclaimed-title" style="color:var(--gold-bright);">${escapeHtml(w.prize_name)}</div>
              ${prizeDesc ? `<div class="unclaimed-meta">${escapeHtml(prizeDesc)}</div>` : ""}
            </div>
          </div>
        </td>
        <td style="text-align:center;">${statusHtml}</td>
        <td style="text-align:center;">
          <div class="unclaimed-row-actions">
            <button class="btn btn-claim no btn-sm ${cs === "not_received" ? "active" : ""}" onclick="markUnclaimedNotReceived(${w.id})">📦 ยังไม่ได้มารับ</button>
            <button class="btn btn-claim ok btn-sm" style="min-width:96px;font-weight:700;" onclick="confirmUnclaimedPickup(${w.id}, this)">✅ รับแล้ว</button>
          </div>
        </td>
      </tr>`;
    })
    .join("");
  updateUnclaimedSelectionUI();
}

async function markUnclaimedNotReceived(winnerId) {
  const w = (appState.winners || []).find((x) => x.id === winnerId);
  try {
    await apiFetch(`/api/winners/${winnerId}/claim`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ claim_status: "not_received" }),
    });
    await loadWinners();
    showToast(`📦 บันทึกว่า ${w?.full_name || "ผู้โชคดี"} ยังไม่ได้มารับรางวัล`);
  } catch (err) {
    showToast(err.message || "บันทึกไม่สำเร็จ", true);
  }
}

async function confirmUnclaimedPickup(winnerId, btnEl) {
  if (btnEl) {
    btnEl.disabled = true;
    btnEl.textContent = "กำลังบันทึก...";
  }
  try {
    await apiFetch(`/api/winners/${winnerId}/claim`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ claim_status: "received" }),
    });
    await Promise.all([loadWinners(), loadPrizes()]);
    renderPresentationWinners();
    renderPresentationPrizes();
    renderUnclaimedTable();
    showToast("✅ ยืนยันการรับรางวัลและบันทึกลงฐานข้อมูลแล้ว");
  } catch (err) {
    if (btnEl) {
      btnEl.disabled = false;
      btnEl.textContent = "✅ ยืนยัน";
    }
    showToast(err.message || "บันทึกไม่สำเร็จ", true);
  }
}


function toggleRowUnclaimedChk(winnerId) {
  const chk = document.querySelector(`.unclaimed-row-chk[value="${winnerId}"]`);
  if (chk) {
    chk.checked = !chk.checked;
    updateUnclaimedSelectionUI();
  }
}

function toggleAllUnclaimedCheckboxes(checked) {
  document.querySelectorAll(".unclaimed-row-chk").forEach((c) => {
    c.checked = !!checked;
  });
  updateUnclaimedSelectionUI();
}

function updateUnclaimedSelectionUI() {
  const chks = Array.from(document.querySelectorAll(".unclaimed-row-chk"));
  const checkedCount = chks.filter((c) => c.checked).length;
  const selCntEl = document.getElementById("unclaimedSelectedCount");
  const selBtn = document.getElementById("unclaimedConfirmSelectedBtn");
  const allChk = document.getElementById("unclaimedSelectAll");
  if (selCntEl) selCntEl.textContent = String(checkedCount);
  if (selBtn) {
    selBtn.disabled = checkedCount === 0;
    selBtn.classList.toggle("btn-gold", checkedCount > 0);
    selBtn.classList.toggle("btn-outline", checkedCount === 0);
  }
  if (allChk) {
    allChk.checked = chks.length > 0 && checkedCount === chks.length;
  }
}

async function confirmBatchUnclaimed(winnerIds, btnEl, defaultLabel) {
  if (!winnerIds.length) return;
  if (btnEl) {
    btnEl.disabled = true;
    btnEl.textContent = "กำลังบันทึก...";
  }
  try {
    await apiFetch("/api/winners/claim-batch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ winner_ids: winnerIds, claim_status: "received" }),
    });
    await Promise.all([loadWinners(), loadPrizes()]);
    renderPresentationWinners();
    renderPresentationPrizes();
    renderUnclaimedTable();
    showToast(`✅ ยืนยันการรับรางวัล ${winnerIds.length} รายการเรียบร้อยแล้ว`);
  } catch (err) {
    showToast(err.message || "บันทึกไม่สำเร็จ", true);
  } finally {
    if (btnEl) {
      btnEl.disabled = false;
      btnEl.innerHTML = defaultLabel;
      updateUnclaimedSelectionUI();
    }
  }
}

function confirmSelectedUnclaimed() {
  const ids = Array.from(document.querySelectorAll(".unclaimed-row-chk:checked"))
    .map((c) => Number(c.value))
    .filter(Boolean);
  if (!ids.length) return;
  const btn = document.getElementById("unclaimedConfirmSelectedBtn");
  confirmBatchUnclaimed(ids, btn, `☑️ ยืนยันที่เลือก (<span id="unclaimedSelectedCount">0</span>)`);
}

function confirmAllUnclaimed() {
  const ids = Array.from(document.querySelectorAll(".unclaimed-row-chk"))
    .map((c) => Number(c.value))
    .filter(Boolean);
  if (!ids.length) return;
  const btn = document.getElementById("unclaimedConfirmAllBtn");
  confirmBatchUnclaimed(ids, btn, `✅ ยืนยันทั้งหมด (<span id="unclaimedAllCount">${ids.length}</span>)`);
}

/* -------------------- AUTO-SCROLL WINNER SIDEBARS -------------------- */
(function initPresentationSideAutoScroll() {
  const state = new Map();
  let rafId = null;
  let lastTs = 0;

  function setupList(el) {
    if (!el || state.has(el)) return;
    const st = { acc: 0, pausedUntil: 0, hovering: false };
    el.addEventListener("mouseenter", () => { st.hovering = true; });
    el.addEventListener("mouseleave", () => { st.hovering = false; st.acc = el.scrollTop; });
    el.addEventListener("touchstart", () => { st.hovering = true; }, { passive: true });
    el.addEventListener("touchend", () => { st.hovering = false; st.acc = el.scrollTop; }, { passive: true });
    state.set(el, st);
  }

  function step(ts) {
    const presEl = document.getElementById("presentationMode");
    const isVisible = presEl && !presEl.classList.contains("hidden");
    const dt = lastTs ? Math.min(0.1, (ts - lastTs) / 1000) : 0.016;
    lastTs = ts;

    if (isVisible) {
      ["presGrandWinnersList", "presNormalWinnersList"].forEach((id) => {
        const el = document.getElementById(id);
        if (!el) return;
        setupList(el);
        const st = state.get(el);
        const maxScroll = el.scrollHeight - el.clientHeight;
        if (maxScroll <= 6) {
          st.acc = 0;
          return;
        }
        if (st.hovering || ts < st.pausedUntil) {
          st.acc = el.scrollTop;
          return;
        }
        // Smooth ~40 px/sec upward scroll
        st.acc += 40 * dt;
        if (st.acc >= maxScroll) {
          el.scrollTop = maxScroll;
          st.acc = 0;
          st.pausedUntil = ts + 1800; // pause at bottom before looping
          setTimeout(() => {
            if (!st.hovering) el.scrollTop = 0;
          }, 1400);
        } else {
          el.scrollTop = st.acc;
        }
      });
    }
    rafId = requestAnimationFrame(step);
  }

  if (!rafId) rafId = requestAnimationFrame(step);
})();


/* -------------------- NAVBAR DROPDOWN MENUS -------------------- */
function closeAllNavDropdowns() {
  document.querySelectorAll(".nav-dropdown-menu").forEach((m) => m.classList.add("hidden"));
}

function toggleNavDropdown(menuId, ev) {
  if (ev) ev.stopPropagation();
  const menu = document.getElementById(menuId);
  if (!menu) return;
  const wasHidden = menu.classList.contains("hidden");
  closeAllNavDropdowns();
  if (wasHidden) menu.classList.remove("hidden");
}

document.addEventListener("click", (e) => {
  if (!e.target.closest(".nav-dropdown")) {
    closeAllNavDropdowns();
  }
});


const THEMES = [
  { key: "christmas", label: "🎄 คริสต์มาส (เขียว-แดง-ทอง)" },
  { key: "gold-black", label: "🖤 ทอง-ดำ หรูหรา" },
  { key: "red-gold", label: "🍷 แดงไวน์-ทอง" },
  { key: "navy-gold", label: "💠 น้ำเงิน-ทอง" },
  { key: "midnight-champagne", label: "🌙 น้ำเงินเข้ม-แชมเปญ" },
  { key: "light-modern", label: "☀️ สว่างทันสมัย" },
];
function fillThemeSelects() {
  const opts = THEMES.map((t) => `<option value="${t.key}">${t.label}</option>`).join("");
  ["setThemeColor", "presThemeSelect"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = opts;
  });
}
fillThemeSelects();

async function quickChangeTheme(themeKey) {
  appState.settings = { ...(appState.settings || {}), theme_color: themeKey };
  document.body.className = `theme-${themeKey}`;
  const presSel = document.getElementById("presThemeSelect");
  if (presSel) presSel.value = themeKey;
  const themeSel = document.getElementById("setThemeColor");
  if (themeSel) themeSel.value = themeKey;
  if (typeof syncChristmasDecorations === "function") {
    syncChristmasDecorations();
  }
  try {
    await fetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ theme_color: themeKey }),
    });
  } catch (_) {}
  const t = THEMES.find((x) => x.key === themeKey);
  showToast(`เปลี่ยนธีมเป็น ${t ? t.label : themeKey} แล้ว`);
}


/* ==================== PUBLIC READ-ONLY WINNERS MODE ("ผู้ได้รับรางวัล (รอรับ)") ==================== */
let publicWinnersPollTimer = null;
let publicWinnersLastRev = null;
let publicWinnersLastVersion = null;

function openPublicWinnersMode() {
  switchMode("public-winners");
}

function syncPublicWinnersHeader() {
  const s = appState.settings || {};
  const evEl = document.getElementById("pwEventName");
  const orgEl = document.getElementById("pwOrgName");
  const logoEl = document.getElementById("pwLogo");
  if (evEl) evEl.textContent = s.event_name ? `🏆 ${s.event_name} — ผู้ได้รับรางวัล (รอรับ)` : "🏆 ผู้ได้รับรางวัล (รอรับ)";
  if (orgEl) orgEl.textContent = s.org_name ? `${s.org_name} • ดูรายชื่อผู้โชคดีที่รอรับรางวัล (ดูได้อย่างเดียว)` : "แสดงรายชื่อผู้โชคดีที่ยังไม่ได้รับของรางวัล (ดูได้อย่างเดียว)";
  if (logoEl) {
    if (s.org_logo) {
      logoEl.src = normalizeImgUrl(s.org_logo);
      logoEl.classList.remove("hidden");
    } else {
      logoEl.classList.add("hidden");
    }
  }
}

async function refreshPublicWinners(showFeedback = false) {
  try {
    await loadWinners();
    if (showFeedback) showToast("อัปเดตรายชื่อผู้ได้รับรางวัลล่าสุดแล้ว");
  } catch (err) {
    if (showFeedback) showToast("ไม่สามารถโหลดรายชื่อได้: " + (err.message || ""), true);
  }
}

function startPublicWinnersLiveRefresh() {
  stopPublicWinnersLiveRefresh();
  publicWinnersLastRev = null;
  publicWinnersLastVersion = null;
  // Live SSE updates when a round finishes or admin updates claim status
  startRemoteSubscription((snap) => {
    if (!snap) return;
    const revChanged = typeof snap.data_rev === "number" && snap.data_rev !== publicWinnersLastRev;
    const verChanged = typeof snap.version === "number" && snap.version !== publicWinnersLastVersion;
    const isFirst = publicWinnersLastRev === null;
    publicWinnersLastRev = snap.data_rev;
    publicWinnersLastVersion = snap.version;
    if (!isFirst && (revChanged || (verChanged && snap.status !== "spinning"))) {
      loadWinners().catch(() => {});
    }
  });
  publicWinnersPollTimer = setInterval(() => {
    const el = document.getElementById("publicWinnersMode");
    if (!el || el.classList.contains("hidden")) {
      stopPublicWinnersLiveRefresh();
      return;
    }
    loadWinners().catch(() => {});
  }, 4000);
}

function stopPublicWinnersLiveRefresh() {
  if (publicWinnersPollTimer) {
    clearInterval(publicWinnersPollTimer);
    publicWinnersPollTimer = null;
  }
}

function renderPublicWinnersBoard() {
  const modeEl = document.getElementById("publicWinnersMode");
  const grandEl = document.getElementById("pwGrandList");
  const normalEl = document.getElementById("pwNormalList");
  if (!modeEl || !grandEl || !normalEl) return;

  const q = (document.getElementById("pwSearch")?.value || "").trim().toLowerCase();
  const activeAll = (appState.winners || []).filter((w) => w.status !== "absent" && (w.claim_status || "pending") !== "received");
  const filtered = activeAll.filter((w) => {
    if (!q) return true;
    const hay = `${w.full_name || ""} ${w.employee_id || ""} ${w.prize_name || ""} ${w.position || ""} ${w.department || ""}`.toLowerCase();
    return hay.includes(q);
  });

  const grands = filtered.filter((w) => w.prize_type === "grand");
  const normals = filtered.filter((w) => w.prize_type !== "grand");

  const totEl = document.getElementById("pwTotalCount");
  const gCnt = document.getElementById("pwGrandCount");
  const nCnt = document.getElementById("pwNormalCount");
  if (totEl) totEl.textContent = String(activeAll.length);
  if (gCnt) gCnt.textContent = String(grands.length);
  if (nCnt) nCnt.textContent = String(normals.length);

  const renderCards = (list, emptyText) => {
    if (!list.length) {
      return `<div class="pw-empty">${escapeHtml(emptyText)}</div>`;
    }
    return list.map((w, idx) => {
      const sub = formatPersonSubtitle(w);
      const emp = w.employee_id ? `รหัส: ${w.employee_id}` : "";
      const details = [emp, sub].filter(Boolean).join(" • ");
      const isNotRec = (w.claim_status || "pending") === "not_received";
      const badgeHtml = isNotRec
        ? `<span class="pw-status-chip pw-chip-warn">ยังไม่ได้มารับ</span>`
        : `<span class="pw-status-chip pw-chip-wait">รอรับรางวัล</span>`;
      return `
      <div class="pw-card">
        <div class="pw-rank">#${idx + 1}</div>
        <img class="pw-avatar" src="${escapeHtml(avatarUrl(w.photo_path))}" onerror="this.src='${DEFAULT_AVATAR}'" alt="" />
        <div class="pw-info">
          <div class="pw-name">${escapeHtml(w.full_name)}</div>
          <div class="pw-prize">🎁 ${escapeHtml(w.prize_name)}</div>
          ${details ? `<div class="pw-sub">${escapeHtml(details)}</div>` : ""}
        </div>
        <div class="pw-status-wrap">${badgeHtml}</div>
      </div>`;
    }).join("");
  };

  grandEl.innerHTML = renderCards(grands, q ? "ไม่พบผู้โชคดีรางวัลใหญ่ที่ตรงกับคำค้นหา" : "ยังไม่มีผู้โชคดีรางวัลใหญ่รอรับ");
  normalEl.innerHTML = renderCards(normals, q ? "ไม่พบผู้โชคดีรางวัลธรรมดาที่ตรงกับคำค้นหา" : "ยังไม่มีผู้โชคดีรางวัลธรรมดารอรับ");
}
