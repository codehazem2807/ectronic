// استخدم مفتاح anon فقط في المتصفح. لا تضع service_role أو مفاتيح مزود الذكاء الاصطناعي هنا.
export const SUPABASE_URL = "https://cfvxurqjgiwpnrgrurhb.supabase.co";
export const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNmdnh1cnFqZ2l3cG5yZ3J1cmhiIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY5MjE5OTIsImV4cCI6MjExMjQ5Nzk5Mn0.AyBwuVye_XA_y5IC4uRS0lYZXkjh0oL_HMXFdINJvh8";

export const GEMINI_EDGE_FUNCTION = "analyze-plate";
export const CREATE_USER_EDGE_FUNCTION = "create-user";

export const DETECTION_CONFIG = {
  minConfidence: 0.72,
  cooldownMs: 8000,
  videoWidth: 1280,
  videoHeight: 720,
  captureQuality: 0.92,
  detectIntervalMs: 500,
  minVehicleAreaRatio: 0.04,
};

export const APP_CONFIG = {
  appName: "نظام التعرف على لوحات السيارات",
  recordsPerPage: 20,
  storageBucket: "plate-images",
};

export const ROLES = {
  ADMIN: "admin",
  USER: "user",
  DEVELOPER: "developer",
};