import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
import {
  SUPABASE_URL,
  SUPABASE_ANON_KEY,
  GEMINI_EDGE_FUNCTION,
  CREATE_USER_EDGE_FUNCTION,
  DETECTION_CONFIG,
  APP_CONFIG,
  ROLES,
} from "./config.js";

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const state = {
  user: null,
  profile: null,
  model: null,
  stream: null,
  detectionFrame: null,
  lastCaptureTime: 0,
  isProcessing: false,
  lastPlate: null,
  lastPlateTime: 0,
  profilePromise: null,
  profilePromiseUserId: null,
  authPromise: null,
  authPromiseUserId: null,
};

const els = {
  loginSection: document.getElementById("login-section"),
  mainSection: document.getElementById("main-section"),
  authForm: document.getElementById("auth-form"),
  authEmail: document.getElementById("auth-email"),
  authPassword: document.getElementById("auth-password"),
  loginBtn: document.getElementById("login-btn"),
  signupBtn: document.getElementById("signup-btn"),
  authError: document.getElementById("auth-error"),
  userEmail: document.getElementById("user-email"),
  logoutBtn: document.getElementById("logout-btn"),
  adminPanelBtn: document.getElementById("admin-panel-btn"),
  adminPanel: document.getElementById("admin-panel"),
  companiesPanel: document.getElementById("companies-panel"),
  companiesPanelBtn: document.getElementById("companies-panel-btn"),
  companiesList: document.getElementById("companies-list"),
  createCompanyBtn: document.getElementById("create-company-btn"),
  cameraView: document.getElementById("camera-view"),
  pageTitle: document.getElementById("page-title"),
  video: document.getElementById("video"),
  videoPlaceholder: document.getElementById("video-placeholder"),
  canvas: document.getElementById("canvas"),
  cameraSelect: document.getElementById("camera-select"),
  startCamera: document.getElementById("start-camera"),
  stopCamera: document.getElementById("stop-camera"),
  captureBtn: document.getElementById("capture-btn"),
  statusText: document.getElementById("status-text"),
  recordsList: document.getElementById("records-list"),
  refreshRecords: document.getElementById("refresh-records"),
  usersList: document.getElementById("users-list"),
  createUserBtn: document.getElementById("create-user-btn"),
  modalContainer: document.getElementById("modal-container"),
  toastContainer: document.getElementById("toast-container"),
};

function escapeHtml(value) {
  const element = document.createElement("div");
  element.textContent = String(value ?? "");
  return element.innerHTML;
}

function showToast(message, type = "success") {
  const toast = document.createElement("div");
  toast.className = `toast ${type}`;
  toast.textContent = message;
  els.toastContainer.append(toast);
  setTimeout(() => toast.remove(), 4200);
}

function setAuthError(message = "") {
  els.authError.textContent = message;
}

function setStatus(message, type = "") {
  els.statusText.textContent = message;
  els.statusText.className = "status-text";
  if (type) els.statusText.classList.add(type);
}

els.authForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  await signIn();
});

async function signIn() {
  setAuthError();
  const email = els.authEmail.value.trim();
  const password = els.authPassword.value;
  if (!email || !password) return setAuthError("أدخل البريد الإلكتروني وكلمة المرور.");

  els.loginBtn.disabled = true;
  els.loginBtn.textContent = "جارٍ تسجيل الدخول...";
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  els.loginBtn.disabled = false;
  els.loginBtn.textContent = "تسجيل الدخول";
  if (error) setAuthError(arabicAuthError(error.message));
}

els.signupBtn.addEventListener("click", async () => {
  setAuthError();
  const email = els.authEmail.value.trim();
  const password = els.authPassword.value;
  if (!email || password.length < 6) {
    return setAuthError("أدخل بريدًا صحيحًا وكلمة مرور من 6 أحرف على الأقل.");
  }

  els.signupBtn.disabled = true;
  const { data, error } = await supabase.auth.signUp({ email, password });
  els.signupBtn.disabled = false;
  if (error) return setAuthError(arabicAuthError(error.message));

  if (data.user && !data.session) {
    setAuthError("تم إنشاء الحساب. افتح رابط تأكيد البريد ثم سجّل الدخول.");
  } else {
    showToast("تم إنشاء الحساب بنجاح.");
  }
});

function arabicAuthError(message) {
  if (/invalid login/i.test(message)) return "البريد الإلكتروني أو كلمة المرور غير صحيحة.";
  if (/email.*registered|already registered/i.test(message)) return "هذا البريد مسجل بالفعل.";
  if (/rate limit/i.test(message)) return "تم إرسال عدد كبير من المحاولات. حاول لاحقًا.";
  return message;
}

els.logoutBtn.addEventListener("click", async () => {
  stopCamera();
  await supabase.auth.signOut();
});

supabase.auth.onAuthStateChange((_event, session) => {
  queueMicrotask(() => handleAuthSession(session));
});

async function loadProfile() {
  const user = state.user;
  if (state.profile?.id === user.id) return state.profile;
  if (state.profilePromise && state.profilePromiseUserId === user.id) {
    return state.profilePromise;
  }

  state.profilePromiseUserId = user.id;
  state.profilePromise = (async () => {
    const { data, error } = await supabase
      .from("profiles")
      .select("id,email,role,company_id,company_name")
      .eq("id", user.id)
      .maybeSingle();
    if (error) throw new Error(`تعذر قراءة ملف الحساب: ${error.message}`);
    if (data) return data;

    const { data: created, error: createError } = await supabase
      .from("profiles")
      .insert({ id: user.id, email: user.email, role: ROLES.USER })
      .select("id,email,role,company_id,company_name")
      .single();
    if (createError) throw new Error(`تعذر إنشاء ملف الحساب: ${createError.message}`);
    return created;
  })();

  try {
    const profile = await state.profilePromise;
    if (state.user?.id === user.id) state.profile = profile;
    return profile;
  } finally {
    if (state.profilePromiseUserId === user.id) {
      state.profilePromise = null;
      state.profilePromiseUserId = null;
    }
  }
}

async function handleAuthSession(session) {
  if (!session?.user) {
    state.user = null;
    state.profile = null;
    state.authPromise = null;
    state.authPromiseUserId = null;
    stopCamera();
    showLoginUI();
    return;
  }
  const userId = session.user.id;
  if (state.user?.id === userId && state.profile) return;
  if (state.authPromise && state.authPromiseUserId === userId) return state.authPromise;

  state.user = session.user;
  state.authPromiseUserId = userId;
  const pending = (async () => {
    try {
      await loadProfile();
      if (state.user?.id === userId) showMainUI();
    } catch (error) {
      console.error("Profile initialization:", error);
      showToast(error.message, "error");
    }
  })();
  state.authPromise = pending;
  try {
    await pending;
  } finally {
    if (state.authPromise === pending) {
      state.authPromise = null;
      state.authPromiseUserId = null;
    }
  }
}

function showMainUI() {
  els.loginSection.hidden = true;
  els.mainSection.hidden = false;
  els.userEmail.textContent = state.user.email || "";
  const isAdmin = state.profile?.role === ROLES.ADMIN;
  els.adminPanelBtn.hidden = !isAdmin;
  els.companiesPanelBtn.hidden = !isAdmin;
  els.adminPanel.hidden = true;
  els.companiesPanel.hidden = true;
  els.cameraView.hidden = false;
  showCameraView();
  loadRecords();
  enumerateCameras();
  if (isAdmin) loadUsers();
}

function showLoginUI() {
  els.mainSection.hidden = true;
  els.loginSection.hidden = false;
  els.authPassword.value = "";
  setAuthError();
}

document.querySelectorAll(".nav-item").forEach((button) => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".nav-item").forEach((item) => item.classList.remove("active"));
    button.classList.add("active");
    if (button.dataset.view === "camera-view") showCameraView();
    if (button.dataset.view === "admin-panel") showAdminView();
    if (button.dataset.view === "companies-panel") showCompaniesView();
  });
});

function showCameraView() {
  els.cameraView.hidden = false;
  els.adminPanel.hidden = true;
  els.companiesPanel.hidden = true;
  els.pageTitle.textContent = "الكاميرا والسجلات";
}

function showAdminView() {
  els.cameraView.hidden = true;
  els.adminPanel.hidden = false;
  els.companiesPanel.hidden = true;
  els.pageTitle.textContent = "إدارة المستخدمين";
  loadUsers();
}

function showCompaniesView() {
  els.cameraView.hidden = true;
  els.adminPanel.hidden = true;
  els.companiesPanel.hidden = false;
  els.pageTitle.textContent = "إدارة الشركات";
  loadCompanies();
}

async function init() {
  if (!window.isSecureContext && location.hostname !== "localhost") {
    showToast("الكاميرا تتطلب اتصالًا آمنًا HTTPS أو localhost.", "error");
  }
  const { data: { session }, error } = await supabase.auth.getSession();
  if (error) throw error;
  await handleAuthSession(session);
}

async function enumerateCameras() {
  if (!navigator.mediaDevices?.enumerateDevices) {
    setStatus("متصفحك لا يدعم تشغيل الكاميرا.", "error");
    return;
  }
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const cameras = devices.filter((device) => device.kind === "videoinput");
    els.cameraSelect.innerHTML = '<option value="">الكاميرا الافتراضية</option>';
    cameras.forEach((camera, index) => {
      const option = document.createElement("option");
      option.value = camera.deviceId;
      option.textContent = camera.label || `كاميرا ${index + 1}`;
      els.cameraSelect.append(option);
    });
  } catch (error) {
    setStatus(`تعذر قراءة الكاميرات: ${error.message}`, "error");
  }
}

els.startCamera.addEventListener("click", () => startCamera(els.cameraSelect.value));
els.stopCamera.addEventListener("click", stopCamera);
els.captureBtn.addEventListener("click", () => captureAndProcess(null));

async function startCamera(deviceId = "") {
  if (!navigator.mediaDevices?.getUserMedia) {
    setStatus("تشغيل الكاميرا غير مدعوم في هذا المتصفح.", "error");
    return;
  }

  try {
    setStatus("جارٍ تشغيل الكاميرا...");
    stopCamera(false);
    state.stream = await navigator.mediaDevices.getUserMedia({
      video: {
        deviceId: deviceId ? { exact: deviceId } : undefined,
        width: { ideal: DETECTION_CONFIG.videoWidth },
        height: { ideal: DETECTION_CONFIG.videoHeight },
      },
      audio: false,
    });
    els.video.srcObject = state.stream;
    await els.video.play();
    els.videoPlaceholder.hidden = true;
    els.startCamera.hidden = true;
    els.stopCamera.hidden = false;
    els.captureBtn.hidden = false;

    if (!state.model) {
      if (!window.cocoSsd) throw new Error("فشل تحميل مكتبة كشف المركبات.");
      setStatus("جارٍ تحميل نموذج الكشف...");
      state.model = await cocoSsd.load();
    }
    setStatus("الكاميرا تعمل — جارٍ المراقبة", "active");
    enumerateCameras();
    startDetectionLoop();
  } catch (error) {
    setStatus(`فشل تشغيل الكاميرا: ${error.message}`, "error");
  }
}

function stopCamera(resetStatus = true) {
  if (state.detectionFrame) cancelAnimationFrame(state.detectionFrame);
  state.detectionFrame = null;
  if (state.stream) state.stream.getTracks().forEach((track) => track.stop());
  state.stream = null;
  els.video.srcObject = null;
  els.videoPlaceholder.hidden = false;
  els.startCamera.hidden = false;
  els.stopCamera.hidden = true;
  els.captureBtn.hidden = true;
  if (resetStatus) setStatus("الحالة: الكاميرا متوقفة");
}

function startDetectionLoop() {
  let lastDetect = 0;
  const loop = async (timestamp) => {
    state.detectionFrame = requestAnimationFrame(loop);
    if (timestamp - lastDetect < DETECTION_CONFIG.detectIntervalMs) return;
    lastDetect = timestamp;
    if (els.video.readyState !== 4 || !state.model || state.isProcessing) return;
    if (Date.now() - state.lastCaptureTime < DETECTION_CONFIG.cooldownMs) return;

    try {
      const predictions = await state.model.detect(els.video);
      const videoArea = els.video.videoWidth * els.video.videoHeight;
      const vehicle = predictions
        .filter(
        (prediction) =>
          ["car", "truck", "bus"].includes(prediction.class) &&
          prediction.score >= DETECTION_CONFIG.minConfidence &&
          (prediction.bbox[2] * prediction.bbox[3]) / videoArea >= DETECTION_CONFIG.minVehicleAreaRatio
        )
        .sort((a, b) => (b.score * b.bbox[2] * b.bbox[3]) - (a.score * a.bbox[2] * a.bbox[3]))[0];
      if (vehicle) {
        state.isProcessing = true;
        state.lastCaptureTime = Date.now();
        await captureAndProcess(vehicle);
      }
    } catch (error) {
      console.error("Detection error:", error);
    } finally {
      state.isProcessing = false;
    }
  };
  state.detectionFrame = requestAnimationFrame(loop);
}

async function captureAndProcess(vehicle) {
  if (!state.stream) return setStatus("شغّل الكاميرا أولًا.", "error");

  state.isProcessing = true;
  try {
    els.canvas.width = els.video.videoWidth;
    els.canvas.height = els.video.videoHeight;
    const context = els.canvas.getContext("2d");
    context.drawImage(els.video, 0, 0, els.canvas.width, els.canvas.height);

    if (vehicle?.bbox) {
      const [x, y, width, height] = vehicle.bbox;
      const padding = 28;
      const sx = Math.max(0, Math.floor(x - padding));
      const sy = Math.max(0, Math.floor(y - padding));
      const sw = Math.min(els.canvas.width - sx, Math.ceil(width + padding * 2));
      const sh = Math.min(els.canvas.height - sy, Math.ceil(height + padding * 2));
      const crop = document.createElement("canvas");
      crop.width = sw;
      crop.height = sh;
      crop.getContext("2d").drawImage(els.canvas, sx, sy, sw, sh, 0, 0, sw, sh);
      els.canvas.width = sw;
      els.canvas.height = sh;
      els.canvas.getContext("2d").drawImage(crop, 0, 0);
    }

    prepareCapturedImage();
    const blob = await canvasToBlob(els.canvas);
    if (!blob) throw new Error("تعذر إنشاء صورة الالتقاط.");

    setStatus("جارٍ تحليل الصورة...", "active");
    const base64 = await blobToBase64(blob);
    const plateInfo = await callPlateAnalysis(base64);
    if (!plateInfo?.plate) {
      setStatus("لم يتم التعرف على لوحة واضحة — أعد المحاولة.", "error");
      return;
    }

    const plate = String(plateInfo.plate).trim();
    const confidence = clamp(Number(plateInfo.confidence) || 0, 0, 1);
    if (plate.length < 2 || confidence < 0.55) {
      setStatus("الصورة غير واضحة بدرجة كافية — أعد المحاولة.", "error");
      return;
    }
    if (state.lastPlate === plate && Date.now() - state.lastPlateTime < 30000) {
      setStatus(`تم تسجيل اللوحة ${plate} مؤخرًا`, "active");
      return;
    }
    setStatus(`تم التعرف على اللوحة: ${plate} بثقة ${(confidence * 100).toFixed(0)}%`, "active");

    const imageUrl = await uploadImage(blob, plate);
    await saveRecord({
      plate_text: plate,
      confidence,
      image_url: imageUrl,
      company_id: state.profile?.company_id || null,
      camera_name: els.cameraSelect.options[els.cameraSelect.selectedIndex]?.textContent || "افتراضية",
    });
    state.lastPlate = plate;
    state.lastPlateTime = Date.now();
    await loadRecords();
  } catch (error) {
    console.error("Capture error:", error);
    setStatus(`خطأ في المعالجة: ${error.message}`, "error");
  } finally {
    state.isProcessing = false;
  }
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function prepareCapturedImage() {
  const sourceWidth = els.canvas.width;
  const sourceHeight = els.canvas.height;
  if (!sourceWidth || !sourceHeight) return;
  const scale = sourceWidth < 1200 ? Math.min(2, 1600 / sourceWidth) : 1;
  const output = document.createElement("canvas");
  output.width = Math.round(sourceWidth * scale);
  output.height = Math.round(sourceHeight * scale);
  const context = output.getContext("2d", { alpha: false });
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.filter = "contrast(1.12) saturate(1.08)";
  context.drawImage(els.canvas, 0, 0, output.width, output.height);
  els.canvas.width = output.width;
  els.canvas.height = output.height;
  els.canvas.getContext("2d").drawImage(output, 0, 0);
}

function canvasToBlob(canvas) {
  return new Promise((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", DETECTION_CONFIG.captureQuality)
  );
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

async function callPlateAnalysis(base64Image) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error("انتهت جلسة الدخول. سجّل الدخول مرة أخرى.");

  const response = await fetch(`${SUPABASE_URL}/functions/v1/${GEMINI_EDGE_FUNCTION}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${session.access_token}`,
      apikey: SUPABASE_ANON_KEY,
    },
    body: JSON.stringify({ image: base64Image, mimeType: "image/jpeg" }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || result.message || "فشل خدمة تحليل اللوحات.");
  return result;
}

async function uploadImage(blob, plateText) {
  if (!state.user) return null;
  const safePlate = plateText.replace(/[^a-zA-Z0-9\u0600-\u06FF]/g, "").slice(0, 30) || "unknown";
  const fileName = `${state.user.id}/${Date.now()}_${safePlate}.jpg`;
  const { error } = await supabase.storage
    .from(APP_CONFIG.storageBucket)
    .upload(fileName, blob, { contentType: "image/jpeg", upsert: false });
  if (error) {
    console.warn("Image upload:", error.message);
    showToast("تم حفظ السجل دون رفع الصورة.", "error");
    return null;
  }
  const { data } = supabase.storage.from(APP_CONFIG.storageBucket).getPublicUrl(fileName);
  return data?.publicUrl || null;
}

async function saveRecord(record) {
  const { error } = await supabase.from("plate_records").insert({
    user_id: state.user.id,
    ...record,
  });
  if (error) {
    console.error("Save record:", error.message);
    throw new Error(`فشل حفظ السجل: ${error.message}`);
  }
  showToast("تم حفظ السجل بنجاح.");
}

els.refreshRecords.addEventListener("click", loadRecords);

async function loadRecords() {
  els.recordsList.innerHTML = '<li class="empty-state">جارٍ تحميل السجلات...</li>';
  const { data, error } = await supabase
    .from("plate_records")
    .select("id,plate_text,confidence,camera_name,created_at,image_url,company_id,companies(name)")
    .order("created_at", { ascending: false })
    .limit(APP_CONFIG.recordsPerPage);

  if (error) {
    els.recordsList.innerHTML = `<li class="empty-state">تعذر تحميل السجلات: ${escapeHtml(error.message)}</li>`;
    return;
  }
  if (!data?.length) {
    els.recordsList.innerHTML = '<li class="empty-state">لا توجد سجلات بعد</li>';
    return;
  }
  els.recordsList.innerHTML = data.map((record) => `
    <li>
      <div class="plate">${escapeHtml(record.plate_text || "-")}</div>
      <div class="meta">
        ${record.created_at ? escapeHtml(new Date(record.created_at).toLocaleString("ar-EG")) : ""}<br>
        ${record.companies?.name ? `🏢 ${escapeHtml(record.companies.name)} • ` : ""}
        ${record.camera_name ? `📷 ${escapeHtml(record.camera_name)}` : ""}
        ${record.confidence != null ? ` • ثقة ${(Number(record.confidence) * 100).toFixed(0)}%` : ""}
        ${record.image_url ? `<br><a href="${escapeHtml(record.image_url)}" target="_blank" rel="noopener">عرض الصورة</a>` : ""}
      </div>
    </li>
  `).join("");
}

els.createUserBtn.addEventListener("click", openCreateUserModal);
els.createCompanyBtn.addEventListener("click", openCreateCompanyModal);

async function loadUsers() {
  if (!els.usersList) return;
  els.usersList.textContent = "جارٍ تحميل المستخدمين...";
  const { data, error } = await supabase
    .from("profiles")
    .select("id,email,role,company_id,company_name,created_at,companies(name)")
    .order("created_at", { ascending: false });
  if (error) {
    els.usersList.textContent = `تعذر تحميل المستخدمين: ${error.message}`;
    return;
  }
  if (!data?.length) {
    els.usersList.textContent = "لا يوجد مستخدمون.";
    return;
  }
  els.usersList.innerHTML = data.map((user) => `
    <div class="user-row">
      <div>
        <strong>${escapeHtml(user.email || "")}</strong>
        <div class="meta">${escapeHtml(user.companies?.name || user.company_name || "بدون شركة")}</div>
      </div>
      <div class="user-actions">
        <span class="role-badge">${escapeHtml(user.role || ROLES.USER)}</span>
        <button class="secondary-btn assign-company-btn" type="button" data-user-id="${escapeHtml(user.id)}">تعيين شركة</button>
      </div>
    </div>
  `).join("");
  els.usersList.querySelectorAll(".assign-company-btn").forEach((button) => {
    button.addEventListener("click", () => openAssignCompanyModal(button.dataset.userId));
  });
}

async function loadCompanies() {
  els.companiesList.textContent = "جارٍ تحميل الشركات...";
  const { data, error } = await supabase
    .from("companies")
    .select("id,name,phone,address,is_active,created_at")
    .order("name", { ascending: true });
  if (error) {
    els.companiesList.textContent = `تعذر تحميل الشركات: ${error.message}`;
    return;
  }
  if (!data?.length) {
    els.companiesList.innerHTML = '<div class="empty-state">لا توجد شركات مضافة بعد</div>';
    return;
  }
  els.companiesList.innerHTML = data.map((company) => `
    <div class="user-row">
      <div>
        <strong>${escapeHtml(company.name)}</strong>
        <div class="meta">${escapeHtml(company.address || "بدون عنوان")} • ${escapeHtml(company.phone || "بدون هاتف")}</div>
      </div>
      <span class="role-badge">${company.is_active ? "نشطة" : "موقفّة"}</span>
    </div>
  `).join("");
}

function openCreateCompanyModal() {
  els.modalContainer.innerHTML = `
    <div class="modal-overlay" id="modal-overlay">
      <div class="modal-box" role="dialog" aria-modal="true" aria-labelledby="company-modal-title">
        <h3 id="company-modal-title">إضافة شركة جديدة</h3>
        <input id="company-name" type="text" placeholder="اسم الشركة" autocomplete="organization">
        <input id="company-phone" type="tel" placeholder="رقم الهاتف">
        <input id="company-address" type="text" placeholder="عنوان الشركة">
        <div id="company-modal-error" class="alert"></div>
        <div class="modal-actions">
          <button id="company-confirm" class="btn-confirm" type="button">حفظ الشركة</button>
          <button id="company-cancel" class="btn-cancel" type="button">إلغاء</button>
        </div>
      </div>
    </div>
  `;
  document.getElementById("company-cancel").addEventListener("click", closeModal);
  document.getElementById("modal-overlay").addEventListener("click", (event) => {
    if (event.target.id === "modal-overlay") closeModal();
  });
  document.getElementById("company-confirm").addEventListener("click", createCompany);
  document.getElementById("company-name").focus();
}

async function createCompany() {
  const name = document.getElementById("company-name").value.trim();
  const phone = document.getElementById("company-phone").value.trim();
  const address = document.getElementById("company-address").value.trim();
  const errorBox = document.getElementById("company-modal-error");
  if (!name) {
    errorBox.textContent = "اسم الشركة مطلوب.";
    return;
  }
  const confirm = document.getElementById("company-confirm");
  confirm.disabled = true;
  const { error } = await supabase.from("companies").insert({
    name,
    phone,
    address,
    is_active: true,
  });
  if (error) {
    errorBox.textContent = `تعذر إضافة الشركة: ${error.message}`;
    confirm.disabled = false;
    return;
  }
  closeModal();
  showToast("تمت إضافة الشركة بنجاح.");
  await loadCompanies();
}

async function openCreateUserModal() {
  const { data: companies } = await supabase
    .from("companies")
    .select("id,name")
    .eq("is_active", true)
    .order("name");
  els.modalContainer.innerHTML = `
    <div class="modal-overlay" id="modal-overlay">
      <div class="modal-box" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <h3 id="modal-title">إنشاء مستخدم جديد</h3>
        <input id="new-email" type="email" placeholder="البريد الإلكتروني" autocomplete="off">
        <input id="new-password" type="password" placeholder="كلمة المرور (6 أحرف على الأقل)" autocomplete="new-password">
        <input id="new-company" type="text" placeholder="اسم الشركة">
        <select id="new-company-id" aria-label="الشركة المسندة">
          <option value="">بدون شركة</option>
          ${(companies || []).map((company) => `<option value="${escapeHtml(company.id)}">${escapeHtml(company.name)}</option>`).join("")}
        </select>
        <select id="new-role">
          <option value="user">مستخدم</option>
          <option value="developer">مطور</option>
          <option value="admin">مسؤول</option>
        </select>
        <div id="modal-error" class="alert"></div>
        <div class="modal-actions">
          <button id="modal-confirm" class="btn-confirm" type="button">إنشاء</button>
          <button id="modal-cancel" class="btn-cancel" type="button">إلغاء</button>
        </div>
      </div>
    </div>
  `;
  document.getElementById("modal-cancel").addEventListener("click", closeModal);
  document.getElementById("modal-overlay").addEventListener("click", (event) => {
    if (event.target.id === "modal-overlay") closeModal();
  });
  document.getElementById("modal-confirm").addEventListener("click", createUserViaEdgeFunction);
  document.getElementById("new-email").focus();
}

function closeModal() {
  els.modalContainer.innerHTML = "";
}

async function openAssignCompanyModal(userId) {
  const { data: companies } = await supabase
    .from("companies")
    .select("id,name")
    .eq("is_active", true)
    .order("name");
  els.modalContainer.innerHTML = `
    <div class="modal-overlay" id="modal-overlay">
      <div class="modal-box" role="dialog" aria-modal="true">
        <h3>تعيين شركة للمستخدم</h3>
        <select id="assign-company-id">
          <option value="">إزالة الشركة</option>
          ${(companies || []).map((company) => `<option value="${escapeHtml(company.id)}">${escapeHtml(company.name)}</option>`).join("")}
        </select>
        <div id="assign-modal-error" class="alert"></div>
        <div class="modal-actions">
          <button id="assign-confirm" class="btn-confirm" type="button">حفظ</button>
          <button id="assign-cancel" class="btn-cancel" type="button">إلغاء</button>
        </div>
      </div>
    </div>
  `;
  document.getElementById("assign-cancel").addEventListener("click", closeModal);
  document.getElementById("modal-overlay").addEventListener("click", (event) => {
    if (event.target.id === "modal-overlay") closeModal();
  });
  document.getElementById("assign-confirm").addEventListener("click", async () => {
    const companyId = document.getElementById("assign-company-id").value || null;
    const company = (companies || []).find((item) => item.id === companyId);
    const { error } = await supabase
      .from("profiles")
      .update({ company_id: companyId, company_name: company?.name || null })
      .eq("id", userId);
    if (error) {
      document.getElementById("assign-modal-error").textContent = `تعذر التعيين: ${error.message}`;
      return;
    }
    closeModal();
    showToast("تم تحديث شركة المستخدم.");
    await loadUsers();
  });
}

async function createUserViaEdgeFunction() {
  const email = document.getElementById("new-email").value.trim();
  const password = document.getElementById("new-password").value;
  const companyName = document.getElementById("new-company").value.trim();
  const companyId = document.getElementById("new-company-id").value || null;
  const role = document.getElementById("new-role").value;
  const errorBox = document.getElementById("modal-error");
  const confirm = document.getElementById("modal-confirm");
  errorBox.textContent = "";

  if (!email || password.length < 6) {
    errorBox.textContent = "أدخل بريدًا صحيحًا وكلمة مرور من 6 أحرف على الأقل.";
    return;
  }

  confirm.disabled = true;
  confirm.textContent = "جارٍ الإنشاء...";
  try {
    const { data: { session } } = await supabase.auth.getSession();
    const response = await fetch(`${SUPABASE_URL}/functions/v1/${CREATE_USER_EDGE_FUNCTION}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session.access_token}`,
        apikey: SUPABASE_ANON_KEY,
      },
      body: JSON.stringify({ email, password, role, company_name: companyName, company_id: companyId }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || result.message || "فشل إنشاء المستخدم.");
    closeModal();
    showToast("تم إنشاء المستخدم بنجاح.");
    await loadUsers();
  } catch (error) {
    errorBox.textContent = `خطأ: ${error.message}`;
  } finally {
    if (document.getElementById("modal-confirm")) {
      confirm.disabled = false;
      confirm.textContent = "إنشاء";
    }
  }
}

window.addEventListener("beforeunload", () => stopCamera(false));

init().catch((error) => {
  console.error("Application initialization:", error);
  showLoginUI();
  setAuthError(`تعذر تهيئة النظام: ${error.message}`);
});
