import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  GoogleAuthProvider,
  sendSignInLinkToEmail,
  isSignInWithEmailLink,
  signInWithEmailLink,
  signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const ADMIN_EMAIL = "khadidja1886@gmail.com";
const STORAGE_KEY = window.TIKRAR_STORAGE_KEY || "tikrar_fresh_start_v1_gmt";
const EMAIL_LINK_KEY = "tikrar_email_for_signin";

const app = initializeApp(window.TIKRAR_FIREBASE_CONFIG);
const auth = getAuth(app);
const db = getFirestore(app);
const googleProvider = new GoogleAuthProvider();

const frameEl = document.getElementById("tikrarFrame");
const authModal = document.getElementById("authModal");
const closeAuthModalBtn = document.getElementById("closeAuthModalBtn");
const statusEl = document.getElementById("syncStatus");
const userBadgeEl = document.getElementById("userBadge");
const emailInput = document.getElementById("emailInput");
const sendLinkBtn = document.getElementById("sendLinkBtn");
const googleBtn = document.getElementById("googleBtn");
const syncNowBtn = document.getElementById("syncNowBtn");
const logoutBtn = document.getElementById("logoutBtn");

let currentUser = null;
let lastSyncedSnapshot = "";

function isAdminAccount(user) {
  return Boolean(
    user &&
    user.emailVerified &&
    (user.email || "").toLowerCase() === ADMIN_EMAIL.toLowerCase()
  );
}

function broadcastAuthState(user, statusText) {
  const win = frameEl?.contentWindow;
  if (!win) return;
  win.postMessage(
    {
      type: "TIKRAR_AUTH_STATE",
      signedIn: Boolean(user),
      email: user?.email || "",
      isAdmin: isAdminAccount(user),
      status: statusText ?? statusEl?.textContent ?? ""
    },
    window.location.origin
  );
}

function setStatus(text) {
  if (statusEl) statusEl.textContent = text;
  broadcastAuthState(currentUser, text);
}

function setAuthModalOpen(open) {
  if (!authModal) return;
  authModal.classList.toggle("show", open);
  authModal.setAttribute("aria-hidden", open ? "false" : "true");
  if (open) {
    broadcastAuthState(currentUser);
  }
}

function readLocalStateRaw() {
  try {
    return window.localStorage.getItem(STORAGE_KEY) || "";
  } catch (e) {
    return "";
  }
}

function writeLocalStateRaw(raw) {
  try {
    window.localStorage.setItem(STORAGE_KEY, raw);
  } catch (e) {}
}

function reloadFrame() {
  if (!frameEl) return;
  const baseSrc = frameEl.dataset.src || "tikrar.html";
  frameEl.src = baseSrc + (baseSrc.includes("?") ? "&" : "?") + "t=" + Date.now();
}

async function completeEmailLinkIfNeeded() {
  if (!isSignInWithEmailLink(auth, window.location.href)) return;
  let email = window.localStorage.getItem(EMAIL_LINK_KEY) || "";
  if (!email) {
    email = window.prompt("أدخلي بريدكِ الإلكتروني لتأكيد الدخول:") || "";
  }
  if (!email) return;

  setStatus("جاري تأكيد رابط الدخول...");
  await signInWithEmailLink(auth, email.trim(), window.location.href);
  window.localStorage.removeItem(EMAIL_LINK_KEY);
  window.history.replaceState({}, document.title, window.location.pathname);
}

async function pullFromCloud(user) {
  const ref = doc(db, "users", user.uid, "progress", "state");
  const snap = await getDoc(ref);
  if (!snap.exists()) return false;

  const data = snap.data();
  if (!data || typeof data.payload !== "string") return false;

  writeLocalStateRaw(data.payload);
  lastSyncedSnapshot = data.payload;
  return true;
}

async function pushToCloud(user, force = false) {
  const raw = readLocalStateRaw();
  if (!raw) return;
  if (!force && raw === lastSyncedSnapshot) return;

  let parsed = null;
  try {
    parsed = JSON.parse(raw);
  } catch (e) {
    return;
  }

  await setDoc(
    doc(db, "users", user.uid),
    {
      email: user.email || "",
      updatedAt: serverTimestamp()
    },
    { merge: true }
  );

  const ref = doc(db, "users", user.uid, "progress", "state");
  await setDoc(
    ref,
    {
      email: user.email || "",
      payload: raw,
      summary: {
        dayInMonth: parsed.dayInMonth ?? null,
        totalPages: parsed.totalPages ?? null,
        missedThisMonth: parsed.missedThisMonth ?? null
      },
      updatedAt: serverTimestamp()
    },
    { merge: true }
  );

  lastSyncedSnapshot = raw;
  setStatus("تمت المزامنة مع السحابة ✅");
}

closeAuthModalBtn?.addEventListener("click", () => {
  setAuthModalOpen(false);
});

authModal?.addEventListener("click", (event) => {
  if (event.target === authModal) {
    setAuthModalOpen(false);
  }
});

window.addEventListener("message", (event) => {
  if (event.origin !== window.location.origin) return;
  if (frameEl?.contentWindow && event.source !== frameEl.contentWindow) return;
  const data = event.data || {};
  if (data.type === "TIKRAR_OPEN_AUTH_MODAL") {
    setAuthModalOpen(true);
  } else if (data.type === "TIKRAR_SYNC_NOW") {
    syncNowBtn?.click();
  } else if (data.type === "TIKRAR_LOGOUT") {
    logoutBtn?.click();
  } else if (data.type === "TIKRAR_REQUEST_AUTH_STATE") {
    broadcastAuthState(currentUser);
  }
});

frameEl?.addEventListener("load", () => {
  broadcastAuthState(currentUser);
});

sendLinkBtn?.addEventListener("click", async () => {
  const email = (emailInput?.value || "").trim();
  if (!email) {
    setStatus("اكتبي البريد الإلكتروني أولاً.");
    return;
  }
  try {
    const actionCodeSettings = {
      url: window.location.origin + window.location.pathname,
      handleCodeInApp: true
    };
    await sendSignInLinkToEmail(auth, email, actionCodeSettings);
    window.localStorage.setItem(EMAIL_LINK_KEY, email);
    setStatus("تم إرسال رابط الدخول إلى بريدكِ (تحققي من الرسائل غير المرغوب فيها).");
  } catch (err) {
    setStatus("تعذّر إرسال الرابط: " + (err?.message || "خطأ"));
  }
});

googleBtn?.addEventListener("click", async () => {
  try {
    setStatus("جاري الدخول عبر Google...");
    await signInWithPopup(auth, googleProvider);
  } catch (err) {
    setStatus("تعذّر الدخول: " + (err?.message || "خطأ"));
  }
});

syncNowBtn?.addEventListener("click", async () => {
  if (!currentUser) {
    setStatus("سجّلي الدخول أولاً للمزامنة.");
    return;
  }
  setStatus("جاري رفع التقدم...");
  try {
    await pushToCloud(currentUser, true);
  } catch (err) {
    setStatus("تعذّرت المزامنة: " + (err?.message || "خطأ"));
  }
});

logoutBtn?.addEventListener("click", async () => {
  await signOut(auth);
  lastSyncedSnapshot = "";
  setStatus("تم تسجيل الخروج.");
});

// مراقبة تغيّر localStorage عند إتمام خطة داخل tikrar.html
setInterval(() => {
  if (!currentUser) return;
  const raw = readLocalStateRaw();
  if (raw && raw !== lastSyncedSnapshot) {
    pushToCloud(currentUser, false).catch(() => {});
  }
}, 4000);

onAuthStateChanged(auth, async (user) => {
  currentUser = user;
  if (!user) {
    if (userBadgeEl) userBadgeEl.textContent = "غير مسجلة (حفظ محلي فقط)";
    if (logoutBtn) logoutBtn.hidden = true;
    if (syncNowBtn) syncNowBtn.disabled = true;
    broadcastAuthState(null);
    return;
  }

  if (userBadgeEl) userBadgeEl.textContent = user.email || "حساب مفعّل";
  if (logoutBtn) logoutBtn.hidden = false;
  if (syncNowBtn) syncNowBtn.disabled = false;
  broadcastAuthState(user);

  try {
    setStatus("جاري سحب التقدم من السحابة...");
    const hadCloudData = await pullFromCloud(user);
    if (hadCloudData) {
      reloadFrame();
      setStatus("تم تحميل تقدمكِ من السحابة ✅");
    } else {
      await pushToCloud(user, true);
    }
  } catch (err) {
    setStatus("تعذّرت المزامنة: " + (err?.message || "خطأ"));
  }
});

completeEmailLinkIfNeeded().catch((err) => {
  setStatus("خطأ في رابط الدخول: " + (err?.message || "خطأ"));
});
