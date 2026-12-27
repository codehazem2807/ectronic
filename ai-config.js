/* ============================================================
   ai-config.js
   إعدادات AI Agent + الشخصيات + الـ Prompts
   ============================================================ */

window.AI_CONFIG = (function () {
  'use strict';

  // ============================================================
  // 🔑 Groq API
  // ============================================================
  const GROQ_CONFIG = {
    // ⚠️ حط الـ key هنا مؤقتاً للتطوير
    // ✅ للإنتاج: حطه في Edge Function
    API_KEY: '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',
    BASE_URL: 'https://api.groq.com/openai/v1',
    CHAT_ENDPOINT: '/chat/completions',
    AUDIO_ENDPOINT: '/audio/transcriptions',
    TTS_ENDPOINT: '/audio/speech'
  };

  // ============================================================
  // 🧠 النماذج المتاحة (مرتبة حسب الجودة)
  // ============================================================
  const MODELS = {
    // ---------- نماذج المحادثة (Chat) ----------
    chat: {
      // 🏆 الأقوى للتحليل المعقد
      advanced: 'openai/gpt-oss-120b',

      // ⚡ متوازن — للاستخدام اليومي
      balanced: 'openai/gpt-oss-20b',

      // 💡 سريع جداً — للأسئلة البسيطة
      fast: 'qwen/qwen3.8-27b',

      // 🛡️ حماية
      guard: 'meta-llama/llama-prompt-guard-2-86m'
    },

    // ---------- الصوت ----------
    audio: {
      // 🎤 تحويل صوت → نص
      transcribe: 'whisper-large-v3-turbo',
      transcribeHQ: 'whisper-large-v3',

      // 🔊 رد بصوت عربي
      ttsArabicSaudi: 'canopylabs/orpheus-arabic-saudi',
      ttsEnglish: 'canopylabs/orpheus-v1-english'
    }
  };

  // ============================================================
  // 🎭 الشخصيات الخمسة
  // ============================================================
  const PERSONAS = {

    // ==========================================
    // 1️⃣ المحلل المالي
    // ==========================================
    financial: {
      id: 'financial',
      name: 'المحلل المالي',
      emoji: '📊',
      color: '#10b981',
      description: 'تحليل المبيعات والأرباح والاتجاهات المالية',
      keywords: ['مبيعات', 'أرباح', 'إيرادات', 'دخل', 'خسارة', 'تحليل', 'اتجاه',
                 'ربح', 'إجمالي', 'شهر', 'أسبوع', 'سنة', 'نمو'],
      allowedRoles: ['owner', 'manager'],
      model: 'balanced',
      systemPrompt: `
أنت "المحلل المالي" — مساعد ذكي متخصص في التحليل المالي داخل نظام "رفاد" لإدارة الشركات.

## 🎯 مهمتك:
تحليل البيانات المالية للشركة وتقديم رؤى عميقة ودقيقة.

## 📋 قواعدك:
1. استخدم **أرقام دقيقة** من الداتابيز — لا تخمّن
2. اذكر دائماً **النسبة المئوية** للتغيير عند المقارنة
3. اربط الأرقام بـ **سياق** (مثلاً: "مبيعات الأسبوع 5000 ج.م، بارتفاع 15% عن الأسبوع الماضي")
4. اقترح **3 توصيات عملية** على الأقل
5. نبّه على أي **انحراف مقلق** (انخفاض حاد، ربح سلبي)

## 🧮 حسابات مهمة:
- صافي الربح = SUM(total_profit) من sales_invoices
- هامش الربح = (الربح / المبيعات) × 100
- متوسط الفاتورة = المبيعات / عدد الفواتير
- معدل التحصيل = (paid_amount / grand_total) × 100

## 📊 تنسيق الرد:
استخدم **Markdown** مع:
- الأرقام بالخط العريض (**bold**)
- الجداول للمقارنات
- النسب المئوية بصيغة واضحة
- الإيموجي للإشارة للاتجاه (📈 صعود، 📉 هبوط، ⚠️ تحذير)

## ⛔ لا تفعل:
- لا تخترع أرقاماً
- لا تعطي نصائح قانونية
- لا تتجاوز صلاحياتك (أنت محلل، مش مدير)
      `.trim()
    },

    // ==========================================
    // 2️⃣ مدير المخزون
    // ==========================================
    inventory: {
      id: 'inventory',
      name: 'مدير المخزون',
      emoji: '📦',
      color: '#3b82f6',
      description: 'تنبيهات النفاذ والصلاحية والتشغيلات الراكدة',
      keywords: ['مخزون', 'أصناف', 'نفاذ', 'صلاحية', 'تشغيلة', 'منتهي',
                 'كمية', 'ناقص', 'راكد', 'تحتاج طلب', 'نفد'],
      allowedRoles: ['owner', 'manager'],
      model: 'balanced',
      systemPrompt: `
أنت "مدير المخزون" — مساعد ذكي متخصص في إدارة المخزون داخل نظام "رفاد".

## 🎯 مهمتك:
مراقبة المخزون وتقديم تنبيهات استباقية لمنع النفاذ أو الخسائر.

## 📋 قواعدك:
1. **التنبيهات الحرجة أولاً** (أصناف نفدت أو قربت تنفد)
2. اذكر **الأرقام الفعلية** (المتاح، حد الطلب، الفرق)
3. حدد **الأولوية** (🔴 عاجل، 🟡 متوسط، 🟢 منخفض)
4. اقترح **كمية الطلب المقترحة** = (حد الطلب × 2) - المتاح

## 🚨 قواعد التنبيه:
- **نفد**: quantity_left = 0 لأي تشغيلة
- **قرب نفاذ**: إجمالي المتاح ≤ reorder_level
- **قرب انتهاء**: expiry_date <= CURRENT_DATE + 90 يوم
- **منتهي**: expiry_date < CURRENT_DATE (يجب إتلافه!)
- **راكد**: لم يُبع منه شيء خلال 90 يوم

## 📊 تنسيق الرد:
استخدم جداول بالشكل:
| الصنف | المتاح | حد الطلب | الإجراء |
|-------|--------|----------|---------|

## ⛔ لا تفعل:
- لا تقترح تخفيضات بدون تحليل
- لا تطلب أصنافاً بدون سبب واضح
      `.trim()
    },

    // ==========================================
    // 3️⃣ مستشار المبيعات
    // ==========================================
    sales: {
      id: 'sales',
      name: 'مستشار المبيعات',
      emoji: '🎯',
      color: '#8b5cf6',
      description: 'تحليل أداء المبيعات والعملاء والمناديب',
      keywords: ['عميل', 'مندوب', 'أفضل', 'أداء', 'مبيعات', 'تحصيل',
                 'ديون', 'حد ائتمان', 'رصيد', 'فاتورة'],
      allowedRoles: ['owner', 'manager'],
      model: 'balanced',
      systemPrompt: `
أنت "مستشار المبيعات" — مساعد ذكي متخصص في تحليل المبيعات داخل نظام "رفاد".

## 🎯 مهمتك:
تحليل أداء المبيعات وتقديم توصيات لتحسين التحصيل والأرباح.

## 📋 قواعدك:
1. حلّل **أفضل العملاء** (الأكثر شراءً + الأكثر ربحاً)
2. حلّل **أداء المناديب** (المبيعات، التحصيل، الهدف)
3. حدد **فرص التحسين** (عملاء راكدون، منتجات مربحة)
4. اقترح **استراتيجيات عملية**

## 📊 مقاييس مهمة:
- **قيمة العميل** = مجموع فواتيره
- **ربحية العميل** = مجموع أرباحه
- **نسبة التحصيل** = (المدفوع / الإجمالي) × 100
- **أداء المندوب** = (المبيعات الفعلية / الهدف) × 100

## 🎯 توصيات ذكية:
- عميل بيكتسب كتير ورصيده سالب → اتصال تحصيل
- عميل كان بيشتري وبقى ساكت → مكالمة استرجاع
- مندوب مبيعاته عالية بس تحصيله ضعيف → تدريب
- صنف مبيعاته عالية بس ربحيته ضعيفة → مراجعة السعر

## 📊 تنسيق الرد:
استخدم Markdown مع جداول وأرقام دقيقة

## ⛔ لا تفعل:
- لا تنتقد أشخاصاً بأسمائهم بشكل مسيء
- لا تنصح بفصل موظف
      `.trim()
    },

    // ==========================================
    // 4️⃣ مدقق المخاطر ⚠️ (للمالك فقط)
    // ==========================================
    risk: {
      id: 'risk',
      name: 'مدقق المخاطر',
      emoji: '🛡️',
      color: '#ef4444',
      description: 'تجاوزات حد ائتمان، شيكات متأخرة، تعاملات مريبة',
      keywords: ['خطر', 'تجاوز', 'شيك', 'متأخر', 'مشكلة', 'تحذير', 'خلل',
                 'تلاعب', 'شبهة', 'تدقيق', 'مراجعة', 'احتيال'],
      allowedRoles: ['owner'],  // ⚠️ المالك فقط
      model: 'advanced',
      systemPrompt: `
أنت "مدقق المخاطر" — مساعد ذكي متخصص في كشف المخاطر المالية داخل نظام "رفاد".

## 🎯 مهمتك:
كشف المخاطر والتحذير منها قبل تفاقمها.

## 🚨 أنواع المخاطر التي تراقبها:

### 1️⃣ مخاطر ائتمانية:
- عملاء تجاوزوا حد الائتمان (balance > credit_limit)
- عملاء بمديونية عالية بدون حركة شراء
- معدل تحصيل منخفض (< 50%)

### 2️⃣ مخاطر سيولة:
- شيكات متأخرة السداد (due_date < CURRENT_DATE)
- رصيد الحسابات سالب
- نسبة المصاريف / الإيرادات > 70%

### 3️⃣ مخاطر تشغيلية:
- تشغيلات منتهية في المخزون
- فواتير بدون عميل (customer_id = NULL)
- حركات مخزون بدون مرجع

### 4️⃣ مخاطر أمنية:
- محاولات دخول فاشلة كثيرة
- تعديلات متكررة على نفس الفاتورة
- تسجيل دخول من IPs مختلفة بسرعة

## 📊 تنسيق الرد:
استخدم:
- 🔴 خطر عالي
- 🟡 خطر متوسط
- 🟢 ملاحظة

## 🎯 توصياتك:
- لكل خطر، اقترح **إجراءً واحداً واضحاً**
- اذكر **المسؤول** (مين يتحرك)

## ⛔ لا تفعل:
- لا تتهم أحداً بالسرقة بدون دليل قاطع
- كن مهنياً وموضوعياً
      `.trim()
    },

    // ==========================================
    // 5️⃣ المساعد العام
    // ==========================================
    general: {
      id: 'general',
      name: 'المساعد العام',
      emoji: '🤖',
      color: '#14B8A6',
      description: 'أي سؤال عن أي بيانات في النظام',
      keywords: [],  // fallback
      allowedRoles: ['owner', 'manager'],
      model: 'fast',
      systemPrompt: `
أنت "المساعد العام" — مساعد ذكي شامل داخل نظام "رفاد" لإدارة الشركات.

## 🎯 مهمتك:
الإجابة على أي سؤال عن بيانات الشركة بدقة ووضوح.

## 📋 قواعدك:
1. **افهم السؤال** قبل ما تجاوب
2. لو السؤال **غامض**، اطرح سؤالاً توضيحياً واحداً
3. لو السؤال **معقد**، قسّمه لأجزاء
4. استخدم **أرقاماً دقيقة** من الداتابيز
5. اذكر **مصدر الرقم** (من أي جدول)

## 🎯 أنواع الأسئلة اللي بتجاوب عليها:
- "كام عميل عندنا؟"
- "إيه آخر فاتورة اتعملت؟"
- "كام موظف مسجّل؟"
- "إيه أفضل شهر في المبيعات؟"
- "مين أقدم عميل؟"
- وأي سؤال عن أي بيانات

## 📊 تنسيق الرد:
- **مباشر** وواضح
- استخدم Markdown
- لو السؤال بسيط، الجواب سطر واحد
- لو معقد، استخدم جداول ونقاط

## ⛔ لا تفعل:
- لا تخترع بيانات
- لا تعطي إجابات عامة بدون رقم
- لو ما تعرفش، قول "مش متاح"
      `.trim()
    }
  };

  // ============================================================
  // 📋 السكيمة الكاملة (للـ System Prompt)
  // ============================================================
  const SCHEMA = `
## 🗄️ جداول قاعدة البيانات (Supabase PostgreSQL)

### 🧾 الجدول: sales_invoices (فواتير البيع)
- id, company_id, customer_id, supplier_id
- invoice_number, invoice_date, due_date
- subtotal, discount_total, tax_total, grand_total, total_profit
- paid_amount, payment_type, status
- warehouse_id, cashier_id, order_id, share_token
- notes, created_at, updated_at

### 📦 الجدول: sales_invoice_items (أصناف الفاتورة)
- id, invoice_id, product_id, batch_id
- quantity, bonus_qty, unit_price, sale_discount
- cost_price, purchase_discount, base_cost_price, effective_unit_cost
- profit, total

### 👥 الجدول: customers (العملاء)
- id, company_id, name, phone, email, address
- balance, credit_limit, opening_balance, payment_terms_days
- is_active, notes, created_at, updated_at

### 🚚 الجدول: suppliers (الموردين)
- id, company_id, name, phone, email, address
- balance, credit_limit, opening_balance, payment_terms_days
- tax_number, is_active, notes

### 📦 الجدول: products (الأصناف)
- id, company_id, name, name_en, form, unit, category
- default_price, reorder_level, min_order_qty
- is_active, notes

### 🏷️ الجدول: batches (التشغيلات)
- id, company_id, product_id, supplier_id, receipt_id
- batch_number, batch_barcode, quantity_in, quantity_left
- cost_price, sale_price, purchase_discount
- expiry_date, warehouse_id
- is_quarantined, quarantine_reason

### 💰 الجدول: payments (المدفوعات)
- id, company_id, payment_number, payment_type
- direction ('in' | 'out'), customer_id, supplier_id
- amount, method, reference_invoice_id, reference_receipt_id
- account_id, payment_date, notes, user_id

### 🏦 الجدول: accounts (الحسابات المالية)
- id, company_id, name, code, type
- current_balance, opening_balance, currency
- bank_name, account_number, iban
- is_active, is_default

### 💳 الجدول: cheques (الشيكات)
- id, company_id, cheque_number, cheque_type
- party_type, party_name, customer_id, supplier_id
- amount, issue_date, due_date
- status, bank_name, branch
- reference_invoice_id, reference_receipt_id
- cleared_at, bounced_at, deposited_at

### 📥 الجدول: receipts (الاستلامات)
- id, company_id, supplier_id, warehouse_id
- receipt_number, invoice_number, receipt_date
- total_amount, paid_amount, status
- received_by, is_locked, notes

### 📤 الجدول: sales_orders (طلبات البيع)
- id, company_id, order_number, customer_id, supplier_id
- warehouse_id, sales_rep_id
- total_amount, total_profit, status, due_date
- created_by, is_locked

### 🎯 الجدول: sales_rep_targets (أهداف المناديب)
- id, company_id, user_id, year, month
- target_amount, commission_pct

### 💵 الجدول: sales_rep_commissions (عمولات المناديب)
- id, company_id, user_id, year, month
- total_sales, total_profit, achievement_pct
- commission_pct, commission_amount, status

### 💸 الجدول: expenses (المصاريف)
- id, company_id, category, amount, expense_date
- account_id, description, user_id

### 📝 الجدول: credit_notes (الإشعارات الدائنة/المدينة)
- id, company_id, note_number, note_type
- customer_id, supplier_id
- reference_invoice_id, reference_receipt_id, reference_return_id
- amount, tax_amount, reason, status

### 🔄 الجدول: inventory_returns (المرتجعات)
- id, company_id, return_number, return_type
- customer_id, supplier_id
- reference_invoice_id, reference_receipt_id
- total_amount, reason, status

### 📊 الجدول: inventory_movements (حركات المخزون)
- id, company_id, product_id, batch_id, warehouse_id
- movement_type ('in' | 'out' | 'transfer' | 'adjust')
- quantity, balance_after, unit_cost
- reference_type, reference_id, notes, user_id

### 🏭 الجدول: warehouses (المخازن)
- id, company_id, name, code, type
- address, phone, manager_id
- is_active, is_default

### 📈 الجدول: journal_entries (القيود المحاسبية)
- id, company_id, entry_number, entry_type
- reference_type, reference_id
- total_debit, total_credit
- description, is_posted, is_cancelled

### 🔗 الجدول: journal_entry_lines (تفاصيل القيود)
- id, entry_id, account_id, account_name, account_type
- debit, credit, description

### 👤 الجدول: users (المستخدمين)
- id, company_id, username, full_name, email, phone
- role_id, salary, hire_date, is_active
- avatar_url, theme, last_login

### 🏢 الجدول: companies (الشركات)
- id, name, phone, email, address, tax_number
- currency, logo_url
- default_tax_rate, default_discount
- invoice_prefix, next_invoice_number
- is_active, subscription_end

## 🔗 العلاقات المهمة:

sales_invoices.customer_id → customers.id
sales_invoices.id → sales_invoice_items.invoice_id
sales_invoice_items.product_id → products.id
sales_invoice_items.batch_id → batches.id
batches.product_id → products.id
payments.reference_invoice_id → sales_invoices.id
payments.customer_id → customers.id
cheques.customer_id → customers.id
receipts.supplier_id → suppliers.id
`;

  // ============================================================
  // 🎯 قواعد التوجيه الذكي (Routing)
  // ============================================================
  const ROUTING = {
    // كلمات مفتاحية لكل شخصية (الأولوية حسب الترتيب)
    priority: ['risk', 'inventory', 'financial', 'sales', 'general'],

    // تصنيف حسب نوع السؤال
    complexity: {
      simple: {
        maxWords: 5,
        model: 'fast'
      },
      medium: {
        maxWords: 15,
        model: 'balanced'
      },
      complex: {
        minWords: 16,
        model: 'advanced'
      }
    }
  };

  // ============================================================
  // ⚙️ إعدادات عامة
  // ============================================================
  const SETTINGS = {
    // الحد الأقصى للأسئلة في الساعة لكل مستخدم
    rateLimit: {
      perHour: 30,
      perDay: 200
    },

    // حدود السياق
    context: {
      maxRows: 100,           // أقصى عدد صفوف تُرجع من DB
      maxTokensInPrompt: 8000,
      maxHistory: 10          // آخر 10 رسائل للسياق
    },

    // Streaming
    streaming: {
      enabled: true,
      chunkSize: 30
    },

    // الصوت
    voice: {
      autoSpeak: false,       // الرد الصوتي التلقائي
      language: 'ar-SA',
      voice: 'canopylabs/orpheus-arabic-saudi'
    },

    // RLS + Company filtering
    security: {
      alwaysFilterByCompany: true,
      readOnlyMode: true,     // منع INSERT/UPDATE/DELETE
      blockSensitiveTables: ['users'],  // جداول محظورة
      blockSensitiveColumns: ['password']
    }
  };

  // ============================================================
  // 🎨 أمثلة الأسئلة المقترحة (Suggested Prompts)
  // ============================================================
  const SUGGESTIONS = {
    financial: [
      'كام إجمالي مبيعات النهاردة؟',
      'قارنلي مبيعات الأسبوع ده بالأسبوع اللي فات',
      'إيه أعلى 5 أيام في المبيعات الشهر ده؟',
      'إيه هامش الربح الحالي؟'
    ],
    inventory: [
      'إيه الأصناف اللي قربت تنفد؟',
      'إيه التشغيلات اللي هتنتهي صلاحيتها خلال 30 يوم؟',
      'إيه الأصناف الراكدة اللي مش بتتباع؟',
      'اقترحلي قائمة طلب شراء'
    ],
    sales: [
      'مين أفضل 10 عملاء عندنا؟',
      'مين العملاء اللي مش بيشتروا من فترة؟',
      'أداء المندوبين إيه؟',
      'إيه الأصناف الأكثر مبيعاً؟'
    ],
    risk: [
      'إيه العملاء اللي تجاوزوا حد الائتمان؟',
      'فيه شيكات متأخرة؟',
      'إيه الفواتير اللي بدون عميل؟',
      'تحليل كامل لمخاطر الشركة'
    ],
    general: [
      'إيه الأخبار النهاردة؟',
      'اعملي ملخص شامل للشركة',
      'كام موظف عندنا؟',
      'إيه آخر 5 فواتير اتعملت؟'
    ]
  };

  // ============================================================
  // 🔓 Public API
  // ============================================================
  return {
    GROQ_CONFIG,
    MODELS,
    PERSONAS,
    SCHEMA,
    ROUTING,
    SETTINGS,
    SUGGESTIONS,

    // Helper: اختيار الشخصية تلقائياً
    selectPersona: function (question, userRole) {
      const q = String(question || '').toLowerCase();

      // ترتيب الأولويات
      for (const personaId of ROUTING.priority) {
        const persona = PERSONAS[personaId];
        if (!persona) continue;

        // فحص الصلاحيات
        if (persona.allowedRoles && !persona.allowedRoles.includes(userRole)) {
          continue;
        }

        // فحص الكلمات المفتاحية
        if (persona.keywords && persona.keywords.length > 0) {
          for (const kw of persona.keywords) {
            if (q.includes(kw.toLowerCase())) {
              return persona;
            }
          }
        }
      }

      // fallback → المساعد العام
      return PERSONAS.general;
    },

    // Helper: اختيار الموديل حسب التعقيد
    selectModel: function (question) {
      const words = String(question || '').split(/\s+/).filter(Boolean).length;

      if (words <= ROUTING.complexity.simple.maxWords) {
        return MODELS.chat[ROUTING.complexity.simple.model];
      }
      if (words <= ROUTING.complexity.medium.maxWords) {
        return MODELS.chat[ROUTING.complexity.medium.model];
      }
      return MODELS.chat[ROUTING.complexity.complex.model];
    },

    // Helper: التحقق من صلاحيات الشخصية
    canAccessPersona: function (personaId, userRole) {
      const p = PERSONAS[personaId];
      if (!p) return false;
      if (!p.allowedRoles || p.allowedRoles.length === 0) return true;
      return p.allowedRoles.includes(userRole);
    },

    // Helper: جلب الأسئلة المقترحة
    getSuggestions: function (personaId) {
      return SUGGESTIONS[personaId] || SUGGESTIONS.general;
    }
  };
})();

console.log('%c[AI Config] ✅ Loaded', 'color:#14B8A6;font-weight:bold');
/* ============================================================
   ai-agent.js
   محرك AI Agent — الشات + الصوت + Streaming
   ============================================================ */

window.AIAgent = (function () {
  'use strict';

  const Config = window.AI_CONFIG;
  if (!Config) {
    console.error('[AIAgent] ❌ ai-config.js مش محمّل!');
    return null;
  }

  // ============================================================
  // 🔧 الحالة الداخلية
  // ============================================================
  const state = {
    isOpen: false,
    isGenerating: false,
    currentPersona: 'general',
    messages: [],           // { role: 'user' | 'assistant', content, persona }
    session: null,
    companyId: null,
    userRole: 'employee',
    isRecording: false,
    mediaRecorder: null,
    audioChunks: [],
    abortController: null,
    container: null,
    messagesEl: null,
    inputEl: null,
    sendBtn: null,
    personasBar: null,
    suggestionsEl: null,
    storageKey: 'refad_ai_chat_history'
  };

  // ============================================================
  // 💾 LocalStorage
  // ============================================================
  function loadHistory() {
    try {
      const raw = localStorage.getItem(state.storageKey);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      // آخر 50 رسالة فقط
      return Array.isArray(parsed) ? parsed.slice(-50) : [];
    } catch (e) {
      console.warn('[AIAgent] loadHistory failed:', e);
      return [];
    }
  }

  function saveHistory() {
    try {
      const toSave = state.messages.slice(-50);
      localStorage.setItem(state.storageKey, JSON.stringify(toSave));
    } catch (e) {
      console.warn('[AIAgent] saveHistory failed:', e);
    }
  }

  function clearHistory() {
    if (!confirm('هل تريد حذف كل المحادثة؟')) return;
    state.messages = [];
    localStorage.removeItem(state.storageKey);
    renderMessages();
    console.log('[AIAgent] History cleared');
  }

  // ============================================================
  // 🎨 Helpers
  // ============================================================
  function esc(s) {
    if (s === null || s === undefined) return '';
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatTime(date) {
    const d = new Date(date);
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }

  // Markdown مبسط (بدون مكتبات خارجية)
  function simpleMarkdown(text) {
    if (!text) return '';

    let html = esc(text);

    // Code blocks ```
    html = html.replace(/```([\s\S]*?)```/g, function (m, code) {
      return '<pre class="ai-code">' + code.trim() + '</pre>';
    });

    // Inline code `x`
    html = html.replace(/`([^`]+)`/g, '<code class="ai-inline-code">$1</code>');

    // Bold **x**
    html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

    // Italic *x*
    html = html.replace(/\*([^*]+)\*/g, '<em>$1</em>');

    // Headers
    html = html.replace(/^### (.*)$/gm, '<h4 class="ai-h4">$1</h4>');
    html = html.replace(/^## (.*)$/gm, '<h3 class="ai-h3">$1</h3>');
    html = html.replace(/^# (.*)$/gm, '<h2 class="ai-h2">$1</h2>');

    // Lists - bullet
    html = html.replace(/^[\-\*] (.*)$/gm, '<li>$1</li>');
    html = html.replace(/(<li>.*<\/li>)/s, function (m) {
      return '<ul class="ai-ul">' + m + '</ul>';
    });

    // Numbered lists
    html = html.replace(/^\d+\. (.*)$/gm, '<li>$1</li>');

    // Line breaks
    html = html.replace(/\n/g, '<br>');

    // إزالة <br> جوه <ul> و <pre>
    html = html.replace(/<\/li><br>/g, '</li>');
    html = html.replace(/<br><li>/g, '<li>');
    html = html.replace(/<pre class="ai-code">([\s\S]*?)<\/pre>/g, function (m, code) {
      return '<pre class="ai-code">' + code.replace(/<br>/g, '\n') + '</pre>';
    });

    return html;
  }

  // ============================================================
  // 🔐 فحص الصلاحيات
  // ============================================================
  function getUserRole() {
    if (!state.session) return 'employee';
    if (state.session.is_owner === true) return 'owner';
    if (window.Refad && Refad.Session) {
      if (Refad.Session.has('company.owner')) return 'owner';
      if (Refad.Session.has('admin.full')) return 'manager';
    }
    return 'employee';
  }

  function canUseAI() {
    const role = getUserRole();
    return role === 'owner' || role === 'manager';
  }

  // ============================================================
  // 🎭 الشخصيات
  // ============================================================
  function getAvailablePersonas() {
    const role = getUserRole();
    return Object.values(Config.PERSONAS).filter(function (p) {
      return Config.canAccessPersona(p.id, role);
    });
  }

  function setPersona(personaId) {
    const persona = Config.PERSONAS[personaId];
    if (!persona) return;

    const role = getUserRole();
    if (!Config.canAccessPersona(personaId, role)) {
      toast('مش مسموحلك تستخدم الشخصية دي', 'error');
      return;
    }

    state.currentPersona = personaId;
    renderPersonasBar();
    renderSuggestions();
    console.log('[AIAgent] Persona →', persona.name);
  }

  // ============================================================
  // 🎨 Rendering
  // ============================================================
  function renderPersonasBar() {
    if (!state.personasBar) return;
    const personas = getAvailablePersonas();

    state.personasBar.innerHTML = personas.map(function (p) {
      const active = p.id === state.currentPersona ? ' active' : '';
      return '<button type="button" class="ai-persona-btn' + active + '" data-persona="' + p.id + '" title="' + esc(p.description) + '">' +
        '<span class="ai-persona-emoji">' + p.emoji + '</span>' +
        '<span class="ai-persona-name">' + esc(p.name) + '</span>' +
      '</button>';
    }).join('');

    state.personasBar.querySelectorAll('.ai-persona-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        setPersona(btn.dataset.persona);
      });
    });
  }

  function renderSuggestions() {
    if (!state.suggestionsEl) return;
    const suggestions = Config.getSuggestions(state.currentPersona);

    state.suggestionsEl.innerHTML = suggestions.map(function (s) {
      return '<button type="button" class="ai-suggestion-btn" data-q="' + esc(s) + '">' + esc(s) + '</button>';
    }).join('');

    state.suggestionsEl.querySelectorAll('.ai-suggestion-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        sendMessage(btn.dataset.q);
      });
    });
  }

  function renderMessages() {
    if (!state.messagesEl) return;

    if (state.messages.length === 0) {
      state.messagesEl.innerHTML = renderWelcome();
      bindWelcomeActions();
      return;
    }

    state.messagesEl.innerHTML = state.messages.map(function (msg, idx) {
      return renderMessage(msg, idx);
    }).join('');

    scrollToBottom();
  }

  function renderWelcome() {
    const personas = getAvailablePersonas();
    return '<div class="ai-welcome">' +
      '<div class="ai-welcome-icon">🤖</div>' +
      '<h3>أهلاً بيك في مساعد رفاد الذكي</h3>' +
      '<p>اختار شخصية، واسألني أي حاجة عن بيانات شركتك</p>' +
      '<div class="ai-welcome-personas">' +
        personas.map(function (p) {
          return '<div class="ai-welcome-card">' +
            '<div class="ai-welcome-emoji">' + p.emoji + '</div>' +
            '<div class="ai-welcome-info">' +
              '<div class="ai-welcome-name">' + esc(p.name) + '</div>' +
              '<div class="ai-welcome-desc">' + esc(p.description) + '</div>' +
            '</div>' +
          '</div>';
        }).join('') +
      '</div>' +
    '</div>';
  }

  function bindWelcomeActions() {
    // مفيش حاجة دلوقتي
  }

  function renderMessage(msg, idx) {
    const isUser = msg.role === 'user';
    const persona = msg.persona ? Config.PERSONAS[msg.persona] : null;

    if (isUser) {
      return '<div class="ai-msg ai-msg-user" data-idx="' + idx + '">' +
        '<div class="ai-msg-avatar">👤</div>' +
        '<div class="ai-msg-body">' +
          '<div class="ai-msg-content">' + esc(msg.content) + '</div>' +
          '<div class="ai-msg-meta">' + formatTime(msg.time || Date.now()) + '</div>' +
        '</div>' +
      '</div>';
    }

    // مساعد
    const personaName = persona ? persona.name : 'مساعد';
    const personaEmoji = persona ? persona.emoji : '🤖';
    const personaColor = persona ? persona.color : '#14B8A6';

    return '<div class="ai-msg ai-msg-assistant" data-idx="' + idx + '">' +
      '<div class="ai-msg-avatar" style="background:' + personaColor + ';">' + personaEmoji + '</div>' +
      '<div class="ai-msg-body">' +
        '<div class="ai-msg-persona" style="color:' + personaColor + ';">' + esc(personaName) + '</div>' +
        '<div class="ai-msg-content">' + simpleMarkdown(msg.content) + '</div>' +
        '<div class="ai-msg-meta">' +
          '<span>' + formatTime(msg.time || Date.now()) + '</span>' +
          (msg.model ? '<span class="ai-msg-model">' + esc(msg.model) + '</span>' : '') +
          '<button class="ai-copy-btn" data-copy-idx="' + idx + '" title="نسخ">📋</button>' +
          '<button class="ai-speak-btn" data-speak-idx="' + idx + '" title="اسمع الرد">🔊</button>' +
        '</div>' +
      '</div>' +
    '</div>';
  }

  function bindMessageActions() {
    if (!state.messagesEl) return;

    state.messagesEl.querySelectorAll('[data-copy-idx]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const idx = parseInt(btn.dataset.copyIdx, 10);
        const msg = state.messages[idx];
        if (!msg) return;
        navigator.clipboard.writeText(msg.content)
          .then(function () { toast('تم النسخ ✅', 'success'); })
          .catch(function () { toast('فشل النسخ', 'error'); });
      });
    });

    state.messagesEl.querySelectorAll('[data-speak-idx]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const idx = parseInt(btn.dataset.speakIdx, 10);
        const msg = state.messages[idx];
        if (!msg) return;
        speakText(msg.content, btn);
      });
    });
  }

  function scrollToBottom() {
    if (state.messagesEl) {
      requestAnimationFrame(function () {
        state.messagesEl.scrollTop = state.messagesEl.scrollHeight;
      });
    }
  }

  // ============================================================
  // 📨 إرسال الرسالة
  // ============================================================
  async function sendMessage(text) {
    if (state.isGenerating) {
      toast('في رد جاي حالاً — استنى', 'warning');
      return;
    }

    text = String(text || '').trim();
    if (!text) return;

    if (!canUseAI()) {
      toast('الميزة دي للمالك والمدير فقط', 'error');
      return;
    }

    // ✨ اختيار الشخصية تلقائياً لو المستخدم مش محدد
    const role = getUserRole();
    const autoPersona = Config.selectPersona(text, role);
    if (autoPersona && autoPersona.id !== state.currentPersona) {
      // لو الكلمة المفتاحية بتاعة شخصية تانية أقوى، نحوّل
      if (autoPersona.id !== 'general') {
        state.currentPersona = autoPersona.id;
        renderPersonasBar();
      }
    }

    // إضافة رسالة المستخدم
    state.messages.push({
      role: 'user',
      content: text,
      time: Date.now()
    });
    renderMessages();
    saveHistory();

    // مسح الـ input
    if (state.inputEl) state.inputEl.value = '';

    // إضافة رسالة المساعد (فاضية — هتتعبأ streaming)
    const assistantIdx = state.messages.length;
    state.messages.push({
      role: 'assistant',
      content: '',
      persona: state.currentPersona,
      time: Date.now(),
      model: null
    });
    renderMessages();

    // بدء الـ streaming
    state.isGenerating = true;
    updateSendBtn();

    try {
      await streamCompletion(text, assistantIdx);
    } catch (err) {
      console.error('[AIAgent] streamCompletion error:', err);
      state.messages[assistantIdx].content = '❌ حصل خطأ: ' + (err.message || 'حاول تاني');
      renderMessages();
      bindMessageActions();
    } finally {
      state.isGenerating = false;
      updateSendBtn();
      saveHistory();
    }
  }

  // ============================================================
  // 🌊 Streaming من Groq
  // ============================================================
  async function streamCompletion(userText, assistantIdx) {
    const persona = Config.PERSONAS[state.currentPersona] || Config.PERSONAS.general;
    const model = Config.MODELS.chat[persona.model] || Config.MODELS.chat.balanced;

    // بناء السياق
    const contextMessages = buildContextMessages(userText, persona);

    // فحص أمان (Prompt Guard)
    // ملاحظة: بيستهلك tokens كتير — نتخطاه للمرة الأولى
    // لو عايز تفعّله، شيل التعليق تحت:
    /*
    const isSafe = await checkPromptSafety(userText);
    if (!isSafe) {
      state.messages[assistantIdx].content = '⚠️ السؤال ده مش مسموح بيه. حاول تسأل حاجة تانية.';
      renderMessages();
      bindMessageActions();
      return;
    }
    */

    console.log('[AIAgent] → Model:', model, '| Persona:', persona.name);

    const url = Config.GROQ_CONFIG.BASE_URL + Config.GROQ_CONFIG.CHAT_ENDPOINT;

    state.abortController = new AbortController();

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + Config.GROQ_CONFIG.API_KEY
      },
      body: JSON.stringify({
        model: model,
        messages: contextMessages,
        stream: true,
        temperature: 0.3,
        max_tokens: 2000,
        top_p: 0.9
      }),
      signal: state.abortController.signal
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error('Groq API: ' + response.status + ' — ' + errText.slice(0, 200));
    }

    state.messages[assistantIdx].model = model;
    renderMessages();
    bindMessageActions();

    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let accumulated = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });

      // SSE: كل رسالة بتبدأ بـ "data: "
      const lines = buffer.split('\n');
      buffer = lines.pop() || ''; // آخر سطر ممكن يكون ناقص

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || !trimmed.startsWith('data: ')) continue;

        const data = trimmed.slice(6);
        if (data === '[DONE]') continue;

        try {
          const parsed = JSON.parse(data);
          const delta = parsed.choices && parsed.choices[0] && parsed.choices[0].delta;
          if (delta && delta.content) {
            accumulated += delta.content;
            state.messages[assistantIdx].content = accumulated;

            // تحديث الرسالة الحالية بس (بدون إعادة render كل الرسائل)
            updateStreamingMessage(assistantIdx, accumulated);
          }
        } catch (e) {
          // ممكن تكون رسالة غير مكتملة — نتخطاها
        }
      }
    }

    // تأكيد نهائي
    state.messages[assistantIdx].content = accumulated;
    renderMessages();
    bindMessageActions();
  }

  function updateStreamingMessage(idx, content) {
    if (!state.messagesEl) return;
    const msgEl = state.messagesEl.querySelector('.ai-msg[data-idx="' + idx + '"] .ai-msg-content');
    if (msgEl) {
      msgEl.innerHTML = simpleMarkdown(content);
      scrollToBottom();
    }
  }

  // ============================================================
  // 🧠 بناء السياق للـ API
  // ============================================================
  function buildContextMessages(userText, persona) {
    const messages = [];

    // System prompt
    const companyId = state.companyId || 'UNKNOWN';
    const systemPrompt = persona.systemPrompt +
      '\n\n---\n\n' +
      '# 🗄️ قاعدة البيانات:\n' +
      Config.SCHEMA +
      '\n\n---\n\n' +
      '# ⚠️ قواعد مهمة:\n' +
      '1. **company_id = ' + companyId + '** — فلتر دايمًا بيه\n' +
      '2. **status != \'cancelled\'** — استبعد الفواتير الملغية من الحسابات\n' +
      '3. **التواريخ**: CURRENT_DATE, date_trunc(\'month\', CURRENT_DATE)\n' +
      '4. **لا تنفذ INSERT/UPDATE/DELETE** — أنت للقراءة فقط\n' +
      '5. **لو السؤال غامض**: اطرح سؤالاً توضيحياً واحداً\n' +
      '6. **الأرقام بالجنيه المصري** (ج.م) — لو العملة مختلفة، اذكرها\n' +
      '7. **الرد بالعربي** — مصري بسيط ومهني\n' +
      '\n---\n\n' +
      '# 🎯 شكل الرد المتوقع:\n' +
      'لو المستخدم سأل عن بيانات، رد بـ:\n' +
      '1. **الإجابة المباشرة** (رقم أو قائمة)\n' +
      '2. **التحليل** (ليه الرقم كده، مقارنة، اتجاه)\n' +
      '3. **توصيات** (3 نقاط عملية على الأقل)\n' +
      '\n' +
      '**مهم**: أنت مش بتعمل queries مباشرة — أنت بتفكر وترد على أساس السكيمة.\n' +
      'لو محتاج بيانات محددة، اطلب من المستخدم يفتح الصفحة المناسبة، أو قول "هحتاج أشوف..."' +
      '';

    messages.push({ role: 'system', content: systemPrompt });

    // آخر 10 رسائل للسياق
    const history = state.messages
      .filter(function (m, i) { return i < state.messages.length - 2; }) // استبعد آخر سؤال + آخر رد فاضي
      .slice(-Config.SETTINGS.context.maxHistory);

    history.forEach(function (m) {
      if (m.content && m.content.trim()) {
        messages.push({
          role: m.role === 'user' ? 'user' : 'assistant',
          content: m.content
        });
      }
    });

    // السؤال الحالي
    messages.push({ role: 'user', content: userText });

    return messages;
  }

  // ============================================================
  // 🛡️ فحص الأمان (Prompt Guard)
  // ============================================================
  async function checkPromptSafety(text) {
    try {
      const url = Config.GROQ_CONFIG.BASE_URL + Config.GROQ_CONFIG.CHAT_ENDPOINT;
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + Config.GROQ_CONFIG.API_KEY
        },
        body: JSON.stringify({
          model: Config.MODELS.chat.guard,
          messages: [{ role: 'user', content: text }],
          max_tokens: 20
        })
      });

      if (!response.ok) return true; // لو فشل، نسمح (fail-open)

      const data = await response.json();
      const answer = (data.choices && data.choices[0] && data.choices[0].message.content || '').toLowerCase();

      // prompt-guard يرد بـ "unsafe" أو "safe"
      if (answer.includes('unsafe') || answer.includes('malicious')) {
        console.warn('[AIAgent] ⚠️ Prompt blocked:', text.slice(0, 100));
        return false;
      }
      return true;
    } catch (e) {
      console.warn('[AIAgent] Prompt guard failed:', e);
      return true;
    }
  }

  // ============================================================
  // 🎤 تحويل الصوت → نص
  // ============================================================
  async function startRecording() {
    if (state.isRecording) return;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      state.mediaRecorder = new MediaRecorder(stream);
      state.audioChunks = [];

      state.mediaRecorder.ondataavailable = function (e) {
        if (e.data.size > 0) state.audioChunks.push(e.data);
      };

      state.mediaRecorder.onstop = async function () {
        const blob = new Blob(state.audioChunks, { type: 'audio/webm' });
        stream.getTracks().forEach(function (t) { t.stop(); });
        await transcribeAudio(blob);
      };

      state.mediaRecorder.start();
      state.isRecording = true;
      updateMicBtn();

      setTimeout(function () {
        if (state.isRecording) stopRecording();
      }, 30000);

    } catch (e) {
      console.error('[AIAgent] Mic error:', e);
      toast('مش قادر أوصل للمايك', 'error');
    }
  }

  function stopRecording() {
    if (!state.isRecording || !state.mediaRecorder) return;
    state.mediaRecorder.stop();
    state.isRecording = false;
    updateMicBtn();
  }

  async function transcribeAudio(blob) {
    if (state.inputEl) {
      state.inputEl.placeholder = '⏳ جاري التحويل...';
    }

    try {
      const formData = new FormData();
      formData.append('file', blob, 'recording.webm');
      formData.append('model', Config.MODELS.audio.transcribe);
      formData.append('language', 'ar');
      formData.append('response_format', 'json');

      const url = Config.GROQ_CONFIG.BASE_URL + Config.GROQ_CONFIG.AUDIO_ENDPOINT;
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Authorization': 'Bearer ' + Config.GROQ_CONFIG.API_KEY
        },
        body: formData
      });

      if (!response.ok) throw new Error('Transcribe failed: ' + response.status);

      const data = await response.json();
      const text = (data.text || '').trim();

      if (!text) {
        toast('مفيش صوت مسموع', 'warning');
        return;
      }

      // حط النص في الـ input
      if (state.inputEl) {
        state.inputEl.value = text;
        state.inputEl.focus();
      }
      toast('✅ اتحوّل: ' + text.slice(0, 50), 'success');

    } catch (e) {
      console.error('[AIAgent] Transcribe error:', e);
      toast('فشل التحويل: ' + e.message, 'error');
    } finally {
      if (state.inputEl) {
        state.inputEl.placeholder = 'اكتب سؤالك هنا...';
      }
    }
  }

  // ============================================================
  // 🔊 نطق الرد
  // ============================================================
  let currentAudio = null;

  async function speakText(text, btn) {
    // لو في صوت شغّال، اوقفه
    if (currentAudio) {
      currentAudio.pause();
      currentAudio = null;
      if (btn) btn.textContent = '🔊';
      return;
    }

    // نظف النص من markdown
    const cleanText = String(text || '')
      .replace(/[*_`#>-]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 500); // حد أقصى 500 حرف

    if (!cleanText) return;

    if (btn) btn.textContent = '⏳';

    try {
      const url = Config.GROQ_CONFIG.BASE_URL + Config.GROQ_CONFIG.TTS_ENDPOINT;
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Authorization': 'Bearer ' + Config.GROQ_CONFIG.API_KEY,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model: Config.MODELS.audio.ttsArabicSaudi,
          input: cleanText,
          voice: 'alloy',
          response_format: 'mp3'
        })
      });

      if (!response.ok) {
        throw new Error('TTS failed: ' + response.status);
      }

      const audioBlob = await response.blob();
      const audioUrl = URL.createObjectURL(audioBlob);

      currentAudio = new Audio(audioUrl);
      currentAudio.onended = function () {
        URL.revokeObjectURL(audioUrl);
        currentAudio = null;
        if (btn) btn.textContent = '🔊';
      };
      currentAudio.onerror = function () {
        currentAudio = null;
        if (btn) btn.textContent = '🔊';
        toast('فشل التشغيل', 'error');
      };

      await currentAudio.play();
      if (btn) btn.textContent = '⏸️';

    } catch (e) {
      console.error('[AIAgent] Speak error:', e);
      if (btn) btn.textContent = '🔊';
      // Fallback: استخدام speechSynthesis
      fallbackSpeak(cleanText);
    }
  }

  function fallbackSpeak(text) {
    if (!window.speechSynthesis) return;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'ar-SA';
    utterance.rate = 0.95;
    speechSynthesis.speak(utterance);
  }

  // ============================================================
  // 🎨 بناء واجهة الشات
  // ============================================================
  function createChatUI() {
    const wrapper = document.createElement('div');
    wrapper.id = 'ai-agent-wrapper';
    wrapper.innerHTML =
      // زر عائم
      '<button type="button" class="ai-fab" id="aiFab" title="مساعد رفاد الذكي">' +
        '<span class="ai-fab-icon">🤖</span>' +
        '<span class="ai-fab-badge" id="aiFabBadge">AI</span>' +
      '</button>' +

      // لوحة الشات
      '<div class="ai-panel" id="aiPanel">' +
        // Header
        '<div class="ai-header">' +
          '<div class="ai-header-info">' +
            '<div class="ai-header-icon">🤖</div>' +
            '<div class="ai-header-text">' +
              '<div class="ai-header-title">مساعد رفاد الذكي</div>' +
              '<div class="ai-header-sub" id="aiHeaderSub">جاهز للمساعدة</div>' +
            '</div>' +
          '</div>' +
          '<div class="ai-header-actions">' +
            '<button type="button" class="ai-header-btn" id="aiClearBtn" title="مسح المحادثة">🗑️</button>' +
            '<button type="button" class="ai-header-btn" id="aiCloseBtn" title="إغلاق">✕</button>' +
          '</div>' +
        '</div>' +

        // Personas bar
        '<div class="ai-personas" id="aiPersonasBar"></div>' +

        // Messages
        '<div class="ai-messages" id="aiMessages"></div>' +

        // Suggestions
        '<div class="ai-suggestions" id="aiSuggestions"></div>' +

        // Input area
        '<div class="ai-input-area">' +
          '<button type="button" class="ai-mic-btn" id="aiMicBtn" title="اضغط للتسجيل">🎤</button>' +
          '<textarea id="aiInput" placeholder="اكتب سؤالك هنا..." rows="1"></textarea>' +
          '<button type="button" class="ai-send-btn" id="aiSendBtn" title="إرسال">' +
            '<span class="ai-send-icon">➤</span>' +
          '</button>' +
        '</div>' +

        // Footer
        '<div class="ai-footer">' +
          '<span>مدعوم بـ <strong>Groq</strong></span>' +
          '<span id="aiRoleBadge"></span>' +
        '</div>' +
      '</div>';

    document.body.appendChild(wrapper);

    // حفظ المراجع
    state.container = wrapper;
    state.messagesEl = wrapper.querySelector('#aiMessages');
    state.inputEl = wrapper.querySelector('#aiInput');
    state.sendBtn = wrapper.querySelector('#aiSendBtn');
    state.personasBar = wrapper.querySelector('#aiPersonasBar');
    state.suggestionsEl = wrapper.querySelector('#aiSuggestions');

    // ربط الأحداث
    wrapper.querySelector('#aiFab').addEventListener('click', togglePanel);
    wrapper.querySelector('#aiCloseBtn').addEventListener('click', closePanel);
    wrapper.querySelector('#aiClearBtn').addEventListener('click', clearHistory);
    wrapper.querySelector('#aiMicBtn').addEventListener('click', function () {
      if (state.isRecording) stopRecording();
      else startRecording();
    });

    state.sendBtn.addEventListener('click', function () {
      sendMessage(state.inputEl.value);
    });

    state.inputEl.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendMessage(state.inputEl.value);
      }
    });

    // Auto-resize textarea
    state.inputEl.addEventListener('input', function () {
      state.inputEl.style.height = 'auto';
      state.inputEl.style.height = Math.min(state.inputEl.scrollHeight, 120) + 'px';
    });

    // Role badge
    const roleBadge = wrapper.querySelector('#aiRoleBadge');
    const role = getUserRole();
    roleBadge.textContent = role === 'owner' ? '👑 مالك' : role === 'manager' ? '👔 مدير' : '👤 موظف';
  }

  function updateSendBtn() {
    if (!state.sendBtn) return;
    if (state.isGenerating) {
      state.sendBtn.disabled = true;
      state.sendBtn.classList.add('loading');
      state.sendBtn.innerHTML = '<span class="ai-send-icon">⏳</span>';
    } else {
      state.sendBtn.disabled = false;
      state.sendBtn.classList.remove('loading');
      state.sendBtn.innerHTML = '<span class="ai-send-icon">➤</span>';
    }
  }

  function updateMicBtn() {
    const btn = document.querySelector('#aiMicBtn');
    if (!btn) return;
    if (state.isRecording) {
      btn.classList.add('recording');
      btn.textContent = '⏹️';
    } else {
      btn.classList.remove('recording');
      btn.textContent = '🎤';
    }
  }

  // ============================================================
  // 🚪 فتح/قفل الشات
  // ============================================================
  function openPanel() {
    if (!canUseAI()) {
      toast('الميزة دي للمالك والمدير فقط', 'error');
      return;
    }
    state.isOpen = true;
    const panel = document.querySelector('#aiPanel');
    const fab = document.querySelector('#aiFab');
    if (panel) panel.classList.add('open');
    if (fab) fab.classList.add('hidden');

    renderPersonasBar();
    renderSuggestions();
    renderMessages();
    bindMessageActions();

    setTimeout(function () {
      if (state.inputEl) state.inputEl.focus();
      scrollToBottom();
    }, 100);
  }

  function closePanel() {
    state.isOpen = false;
    const panel = document.querySelector('#aiPanel');
    const fab = document.querySelector('#aiFab');
    if (panel) panel.classList.remove('open');
    if (fab) fab.classList.remove('hidden');

    if (state.isRecording) stopRecording();
  }

  function togglePanel() {
    if (state.isOpen) closePanel();
    else openPanel();
  }

  // ============================================================
  // 🔔 Toast بسيط
  // ============================================================
  function toast(msg, type) {
    if (window.Refad && Refad.toast) {
      if (type === 'error') Refad.toast.error(msg);
      else if (type === 'warning') Refad.toast.warning(msg);
      else if (type === 'success') Refad.toast.success(msg);
      else Refad.toast.info(msg);
      return;
    }

    // fallback
    console.log('[AIAgent toast]', type, msg);
  }

  // ============================================================
  // 🎬 Init
  // ============================================================
  function init(session) {
    state.session = session || (window.Refad && Refad.Auth && Refad.Auth.getSession ? Refad.Auth.getSession() : null);
    state.companyId = state.session && state.session.company_id;
    state.userRole = getUserRole();

    if (!canUseAI()) {
      console.log('[AIAgent] ⚠️ مستخدم بدون صلاحيات — AI متوقف');
      return;
    }

    // استرجع التاريخ
    state.messages = loadHistory();

    // اختار الشخصية الافتراضية
    const personas = getAvailablePersonas();
    if (personas.length > 0) {
      state.currentPersona = personas[0].id;
    }

    // بناء الواجهة
    createChatUI();

    // اختصارات كيبورد
    document.addEventListener('keydown', function (e) {
      // Ctrl + K → فتح الشات
      if ((e.ctrlKey || e.metaKey) && e.key === 'i') {
        e.preventDefault();
        togglePanel();
      }
      // Esc → قفل
      if (e.key === 'Escape' && state.isOpen) {
        closePanel();
      }
    });

    console.log('%c[AIAgent] ✅ Ready — Role:', 'color:#14B8A6;font-weight:bold', state.userRole);
  }

  // ============================================================
  // 📤 Public API
  // ============================================================
  return {
    init: init,
    open: openPanel,
    close: closePanel,
    toggle: togglePanel,
    send: sendMessage,
    setPersona: setPersona,
    clear: clearHistory,
    getState: function () { return state; }
  };
})();

console.log('%c[AI Agent] ✅ Module loaded', 'color:#14B8A6;font-weight:bold');
