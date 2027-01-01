import { initializeApp, getApps } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore,
  collection,
  getDocs,
  doc,
  getDoc,
  setDoc,
  deleteDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const ADMIN_EMAIL = "khadidja1886@gmail.com";
const STORAGE_KEY = window.TIKRAR_STORAGE_KEY || "tikrar_fresh_start_v1_gmt";

const app = getApps().length ? getApps()[0] : initializeApp(window.TIKRAR_FIREBASE_CONFIG);
const auth = getAuth(app);
const db = getFirestore(app);

const modalEl = document.getElementById("adminModal");
const closeBtn = document.getElementById("closeAdminModalBtn");
const refreshBtn = document.getElementById("refreshUsersBtn");
const statusEl = document.getElementById("adminStatus");
const listEl = document.getElementById("adminUsersList");
const archiveBoxEl = document.getElementById("adminArchiveBox");
const frameEl = document.getElementById("tikrarFrame");

let isAdminUser = false;

function isAdminAccount(user) {
  if (!user) return false;
  const emailMatch = (user.email || "").trim().toLowerCase() === ADMIN_EMAIL.toLowerCase();
  if (!emailMatch) return false;
  return user.emailVerified !== false;
}

function setAdminStatus(text) {
  if (statusEl) statusEl.textContent = text;
}

function createFreshPayload(fullName = "") {
  const now = Date.now();
  const dt = new Date(now);
  const dateKey =
    dt.getUTCFullYear() +
    "-" +
    String(dt.getUTCMonth() + 1).padStart(2, "0") +
    "-" +
    String(dt.getUTCDate()).padStart(2, "0");

  return JSON.stringify({
    fullName,
    darkMode: false,
    startedAt: now,
    globalDay: 1,
    month: 1,
    dayInMonth: 1,
    activeDateKey: dateKey,
    completedToday: false,
    completed604AtDay: null,
    tapCount: 0,
    totalPages: 0,
    initialRepeats: 0,
    repeatCount: 0,
    totalExcusesAll: 0,
    totalMissedAll: 0,
    lastHifzStart: 0,
    lastHifzEnd: 0,
    lastHifzAmount: 0,
    lastHifzDateKey: "",
    hasYesterdayHifz: false,
    pendingHifzAmount: 1,
    isExcuseToday: false,
    excuseReasonToday: "",
    missedThisMonth: 0,
    excusesThisMonth: 0,
    rabtStart: 1,
    rabtEnd: 0,
    reviewPoolStart: 1,
    reviewPoolEnd: 0,
    reviewCycleDay: 0,
    reviewCycleSlices: [],
    hifzLog: [],
    monthCalendar: {},
    archiveEntries: []
  });
}

function parseStatePayload(payloadStr) {
  if (typeof payloadStr !== "string" || !payloadStr) return null;
  try {
    return JSON.parse(payloadStr);
  } catch (e) {
    return null;
  }
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderArchive(email, uid, stateObj) {
  if (!archiveBoxEl) return;
  const entries = Array.isArray(stateObj?.archiveEntries) ? stateObj.archiveEntries : [];
  if (!entries.length) {
    archiveBoxEl.innerHTML = `<div class="admin-empty">لا يوجد أرشيف مسجّل للمشتركة: <strong>${escapeHtml(email || uid)}</strong></div>`;
    return;
  }

  const rowsHtml = entries
    .slice(0, 50)
    .map((e) => {
      const typeLabel =
        e.type === "excuse"
          ? `عذر (${escapeHtml(e.reason || "محدد")})`
          : e.type === "missed"
            ? "تفريط"
            : "مكتمل";
      return `
        <div class="admin-archive-item">
          <div class="row">
            <strong>اليوم ${escapeHtml(String(e.day ?? "-"))} — ${escapeHtml(typeLabel)}</strong>
            <span class="meta">${escapeHtml(String(e.dateKey || ""))} ${escapeHtml(String(e.time || ""))} GMT</span>
          </div>
          <div class="meta">صفحة: ${escapeHtml(String(e.pageText || "-"))} · تكرارات: ${escapeHtml(String(e.repeats ?? 0))} · ربط: ${escapeHtml(String(e.rabtText || "-"))} · مراجعة: ${escapeHtml(String(e.reviewText || "-"))}</div>
        </div>
      `;
    })
    .join("");

  archiveBoxEl.innerHTML = `
    <div class="admin-archive-head">
      <strong>أرشيف: ${escapeHtml(email || uid)}</strong>
      <span class="meta">${entries.length} سجل</span>
    </div>
    <div class="admin-archive-list">${rowsHtml}</div>
  `;
}

async function loadUsersList() {
  if (!isAdminUser) {
    setAdminStatus("هذه اللوحة متاحة لحساب المديرة فقط.");
    return;
  }
  setAdminStatus("جاري تحميل حسابات المشتركات...");
  if (listEl) listEl.innerHTML = "";
  if (archiveBoxEl) archiveBoxEl.innerHTML = "";

  try {
    if (auth.currentUser) {
      await auth.currentUser.getIdToken(true);
    }

    const usersSnap = await getDocs(collection(db, "users"));
    const users = [];

    for (const userDoc of usersSnap.docs) {
      const uid = userDoc.id;
      const meta = userDoc.data() || {};
      const stateRef = doc(db, "users", uid, "progress", "state");
      const stateSnap = await getDoc(stateRef);
      const stateData = stateSnap.exists() ? stateSnap.data() || {} : {};
      const parsed = parseStatePayload(stateData.payload);
      const summary = stateData.summary || {};

      users.push({
        uid,
        email: meta.email || stateData.email || uid,
        fullName: parsed?.fullName || "",
        dayInMonth: parsed?.dayInMonth ?? summary.dayInMonth ?? 1,
        totalPages: parsed?.totalPages ?? summary.totalPages ?? 0,
        missedThisMonth: parsed?.missedThisMonth ?? summary.missedThisMonth ?? 0,
        stateObj: parsed
      });
    }

    if (!users.length) {
      listEl.innerHTML = `<div class="admin-empty">لا توجد حسابات مشتركات مسجلة بعد.</div>`;
      setAdminStatus("0 مشتركة");
      return;
    }

    setAdminStatus(`عدد المشتركات: ${users.length}`);

    users.forEach((u) => {
      const card = document.createElement("div");
      card.className = "admin-user-card";
      card.innerHTML = `
        <div class="admin-user-top">
          <div>
            <div class="admin-user-email">${escapeHtml(u.email)}</div>
            <div class="meta">${u.fullName ? `الاسم: ${escapeHtml(u.fullName)} · ` : ""}اليوم: ${u.dayInMonth} · المحفوظ: ${u.totalPages}/604 ص · تفريط: ${u.missedThisMonth}/5</div>
          </div>
        </div>
        <div class="admin-user-actions">
          <button type="button" class="secondary" data-action="archive">عرض الأرشيف</button>
          <button type="button" class="warn-btn" data-action="reset">تصفير من الصفر</button>
          <button type="button" class="danger-btn" data-action="delete">حذف</button>
        </div>
      `;

      card.querySelector('[data-action="archive"]').addEventListener("click", () => {
        renderArchive(u.email, u.uid, u.stateObj);
      });

      card.querySelector('[data-action="reset"]').addEventListener("click", async () => {
        const ok = window.confirm(`هل تريدين تصفير حساب المشتركة (${u.email}) ليرجع يبدأ من الصفر؟`);
        if (!ok) return;
        try {
          setAdminStatus(`جاري تصفير ${u.email}...`);
          const freshPayload = createFreshPayload(u.fullName);
          await setDoc(
            doc(db, "users", u.uid, "progress", "state"),
            {
              email: u.email,
              payload: freshPayload,
              summary: {
                dayInMonth: 1,
                totalPages: 0,
                missedThisMonth: 0
              },
              updatedAt: serverTimestamp()
            },
            { merge: true }
          );
          if (auth.currentUser && auth.currentUser.uid === u.uid) {
            window.localStorage.setItem(STORAGE_KEY, freshPayload);
            if (frameEl) frameEl.src = (frameEl.dataset.src || "tikrar.html") + "?t=" + Date.now();
          }
          setAdminStatus(`تم تصفير حساب ${u.email} ✅`);
          await loadUsersList();
        } catch (err) {
          setAdminStatus("تعذّر التصفير: " + (err?.message || "خطأ"));
        }
      });

      card.querySelector('[data-action="delete"]').addEventListener("click", async () => {
        const ok = window.confirm(`هل تريدين حذف بيانات المشتركة (${u.email}) من Firestore؟`);
        if (!ok) return;
        try {
          setAdminStatus(`جاري حذف بيانات ${u.email}...`);
          await deleteDoc(doc(db, "users", u.uid, "progress", "state"));
          await deleteDoc(doc(db, "users", u.uid));
          setAdminStatus(`تم حذف بيانات ${u.email} ✅`);
          await loadUsersList();
        } catch (err) {
          setAdminStatus("تعذّر الحذف: " + (err?.message || "خطأ"));
        }
      });

      listEl.appendChild(card);
    });
  } catch (err) {
    setAdminStatus(
      "تعذّر تحميل المشتركات (" +
      (auth.currentUser?.email || "غير مسجلة") +
      " | uid=" +
      String(auth.currentUser?.uid || "") +
      " | verified=" +
      String(auth.currentUser?.emailVerified) +
      " | project=" +
      String(app.options.projectId || "") +
      " | code=" +
      String(err?.code || "") +
      "): " +
      (err?.message || "خطأ")
    );
  }
}

function openAdminModal() {
  if (!isAdminUser) {
    setAdminStatus("هذه اللوحة متاحة لحساب المديرة فقط.");
    return;
  }
  modalEl?.classList.add("show");
  modalEl?.setAttribute("aria-hidden", "false");
  loadUsersList();
}

function closeAdminModal() {
  modalEl?.classList.remove("show");
  modalEl?.setAttribute("aria-hidden", "true");
}

closeBtn?.addEventListener("click", closeAdminModal);
modalEl?.addEventListener("click", (e) => {
  if (e.target === modalEl) closeAdminModal();
});
refreshBtn?.addEventListener("click", loadUsersList);

window.addEventListener("message", (event) => {
  if (event.origin !== window.location.origin) return;
  if (frameEl?.contentWindow && event.source !== frameEl.contentWindow) return;
  if (event.data?.type === "TIKRAR_OPEN_ADMIN_MODAL") {
    openAdminModal();
  }
});

onAuthStateChanged(auth, (user) => {
  isAdminUser = isAdminAccount(user);
  if (!isAdminUser) {
    closeAdminModal();
  }
});
