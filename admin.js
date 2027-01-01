import { initializeApp, getApps } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

const app = getApps().length ? getApps()[0] : initializeApp(window.TIKRAR_FIREBASE_CONFIG);
const auth = getAuth(app);

const modalEl = document.getElementById("adminModal");
const frameEl = document.getElementById("tikrarFrame");

function closeAdminModal() {
  if (!modalEl) return;
  modalEl.classList.remove("show");
  modalEl.setAttribute("aria-hidden", "true");
}

function sendDisabledAuthState() {
  if (!frameEl?.contentWindow) return;
  frameEl.contentWindow.postMessage(
    {
      type: "TIKRAR_AUTH_STATE",
      isAdmin: false
    },
    window.location.origin
  );
}

window.addEventListener("message", (event) => {
  if (event.origin !== window.location.origin) return;
  if (frameEl?.contentWindow && event.source !== frameEl.contentWindow) return;
  if (event.data?.type === "TIKRAR_OPEN_ADMIN_MODAL") {
    closeAdminModal();
    sendDisabledAuthState();
  }
});

onAuthStateChanged(auth, () => {
  closeAdminModal();
  sendDisabledAuthState();
});

closeAdminModal();
