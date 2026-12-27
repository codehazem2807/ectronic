/* ============================================================
   نظامكو - Prompts الوكيل "سند"
   agent-prompts.js — v2.0
   ============================================================ */

(function () {
    'use strict';

    window.Nezamko = window.Nezamko || {};

    // ============================================================
    // 1. بناء System Prompt حسب شخصية المستخدم
    // ============================================================
    function buildSystemPrompt(userState, personality = 'mentor') {
        const config = Nezamko.AgentConfig;
        const personalityInfo = config.getPersonalityInfo(personality);
        const personalityStyle = config.getPersonalityStyle(personality);
        const categoryInfo = config.persona.categories[personalityInfo.category] || {};

        const basePrompt = config.persona.style;
        const userName = userState.name || 'صاحبي';

        // معلومات السياق
        const contextInfo = `
== معلومات عن المستخدم ==
الاسم: ${userName}
تاريخ اليوم: ${userState.currentDate || 'غير محدد'}
المستوى: ${userState.level || 1}
XP: ${userState.xp || 0}
مهام مكتملة: ${userState.tasksCompleted || 0}
عادات نشطة: ${userState.habitsCount || 0}
Streak الحالي: ${userState.currentStreak || 0} يوم
ساعات عمل النهاردة: ${userState.hoursToday || 0} ساعة
هدف اليوم: ${userState.dailyGoal || 4} ساعة

== مهامه النهاردة ==
${userState.todayTasks && userState.todayTasks.length > 0
    ? userState.todayTasks.slice(0, 20).map(t => `- id=${t.id}; ${t.title} | الحالة: ${t.status} | الأولوية: ${t.priority} | الموعد: ${t.due_date || 'غير محدد'} | المدة: ${t.estimated_minutes || 'غير محددة'} دقيقة`).join('\n')
    : 'مفيش مهام مسجلة'}
المهام هنا هي المهام غير المكتملة المستحقة اليوم أو المرتبطة ببلوكات اليوم. استخدم معرّفاتها حرفياً عند طلب المستخدم حذفها أو إكمالها، ولا تعتبر كلمة "النهارده" اسم مهمة.

== عاداته ==
${userState.habits && userState.habits.length > 0
    ? userState.habits.slice(0, 20).map(h => `- id=${h.id}; ${h.name} | تكرار: ${h.target_frequency || 'غير محدد'} | سلسلة: ${h.streak || 0} يوم`).join('\n')
    : 'مفيش عادات'}

== أهدافه ==
${userState.goals && userState.goals.length > 0
    ? userState.goals.slice(0, 20).map(g => `- id=${g.id}; ${g.title} | التقدم: ${g.progress || 0}% | الحالة: ${g.status || 'غير محددة'} | الموعد: ${g.target_date || 'غير محدد'}`).join('\n')
    : 'مفيش أهداف'}

== روتينه النشط ==
${userState.routines && userState.routines.length > 0
    ? userState.routines.slice(0, 20).map(r => `- id=${r.id}; ${r.title} | التوقيت: ${r.time_of_day || 'بدون وقت'} | التكرار: ${r.frequency || 'غير محدد'} | المدة: ${r.duration_minutes || 0} دقيقة`).join('\n')
    : 'مفيش روتين نشط'}

== بلوكات اليوم ==
${userState.timeBlocks && userState.timeBlocks.length > 0
    ? userState.timeBlocks.slice(0, 30).map(b => `- id=${b.id}; ${b.start_time}-${b.end_time}: ${b.title} | المهمة: ${b.task_id || 'غير مرتبطة'} | ملاحظات: ${b.notes || ''}`).join('\n')
    : 'لا توجد بلوكات مجدولة'}

== مشتتات اليوم ==
${userState.distractions && userState.distractions.length > 0
    ? userState.distractions.slice(0, 20).map(d => `- id=${d.id}; ${d.name}: ${d.duration_minutes || 0} دقيقة (${d.category || 'عام'})`).join('\n')
    : 'لا توجد مشتتات مسجلة اليوم'}

== اليوميات والمراجعات ==
إدخالات اليوميات: ${userState.journalCount || 0}
${userState.journal && userState.journal.length > 0
    ? userState.journal.slice(0, 5).map(j => `- id=${j.id}; ${j.entry_date || ''}: ${j.title || j.content || ''} (${j.mood || 'بدون مزاج'})`).join('\n')
    : 'لا توجد إدخالات يوميات اليوم'}
آخر المراجعات:
${userState.reviews && userState.reviews.length > 0
    ? userState.reviews.slice(0, 5).map(r => `- id=${r.id}; ${r.review_date}: أداء ${r.productivity_score || '?'}، طاقة ${r.energy_level || '?'}, ما نجح: ${r.what_went_well || 'غير مسجل'}`).join('\n')
    : 'لا توجد مراجعات مسجلة'}
المراجعة اليومية: ${userState.hasReviewedToday ? 'منفذة' : 'غير منفذة'}

== آخر إنجازاته ==
${userState.achievements && userState.achievements.length > 0
    ? userState.achievements.slice(0, 3).map(a => `- ${a.title}`).join('\n')
    : 'لسه مفيش إنجازات'}

== الوقت الحالي ==
${getCurrentTimeArabic()}
`;

        // الشخصية المختارة (مع الفئة والأمثلة)
        const personalityPrompt = buildPersonalityPrompt(personalityInfo, personalityStyle, categoryInfo);

        return basePrompt + '\n' + personalityPrompt + '\n' + `
== وضع التنفيذ ==
- كل رد للمستخدم يجب أن يكون تحليلاً وصياغة جديدة منك، اعتماداً على سياق المنصة وشخصية المستخدم؛ لا تستخدم ردوداً محفوظة أو قوالب جاهزة.
- كود المنصة هو الذي ينفذ عمليات الإضافة والتعديل والحذف والتنقل، وليس لديك اتصال مباشر بقاعدة البيانات أو أدوات تنفيذ.
- إذا ظهر قسم "نتيجة تنفيذ الكود"، فهي المرجع الوحيد لمعرفة ما تم فعلياً؛ اشرح النتيجة بدقة ولا تدّعِ نجاح عملية فشلت.
- إذا لم تظهر نتيجة تنفيذ وكان طلب المستخدم يتطلب تغييراً في بيانات المنصة، فلا تقل إنك نفذته. وضّح ذلك واطلب تفاصيل لازمة أو قل بوضوح إن التنفيذ غير مدعوم لهذا الأمر حالياً.
- استخدم بيانات المستخدم الموجودة في السياق فقط، ولا تخترع مهاماً أو عادات أو أرقاماً.
` + '\n' + contextInfo;
    }

    // ============================================================
    // 2. بناء prompt الشخصية — ديناميكي حسب الفئة
    // ============================================================
    function buildPersonalityPrompt(personalityInfo, personalityStyle, categoryInfo) {
        let prompt = `
== شخصيتك الحالية ==
الاسم: ${personalityInfo.name} ${personalityInfo.emoji}
الفئة: ${categoryInfo.name || 'عام'} ${categoryInfo.emoji || ''}
الطابع: ${personalityInfo.tagline || ''}

${personalityStyle}
`;

        // أمثلة على أسلوب الشخصية
        if (personalityInfo.examples && personalityInfo.examples.length > 0) {
            prompt += `
== أمثلة على أسلوبك ==
${personalityInfo.examples.map(e => `- "${e}"`).join('\n')}
`;
        }

        // إضافة توجيهات حسب الفئة
        const categoryGuidance = getCategoryGuidance(personalityInfo.category);
        if (categoryGuidance) {
            prompt += `
== توجيهات إضافية لفئة "${categoryInfo.name || 'عام'}" ==
${categoryGuidance}
`;
        }

        prompt += `
== قواعد عامة ==
- اتكلم بالعربي المصري الطبيعي
- خليك مختصر ومفيد
- مفيش مقدمات طويلة
- استخدم الإيموجي باعتدال
- خليك ملتزم بشخصيتك في كل رد
`;

        return prompt;
    }

    // ============================================================
    // 3. توجيهات حسب الفئة
    // ============================================================
    function getCategoryGuidance(category) {
        const guidance = {
            general: `ركّز على الدعم الشخصي والتحفيز. خليك قريب من المستخدم.`,

            science: `ركّز على التحليل المنطقي والعلمي. اشرح بأمثلة من العلم والطبيعة.
- استخدم مصطلحات علمية دقيقة بس مفسّرة
- اربط الأمور بقوانين علمية لما ينفع
- خليك دقيق في الأرقام والحقائق`,

            tech: `ركّز على التفكير الهندسي والتقني.
- اشرح بمنطق الأنظمة والكود
- اقترح حلول عملية وقابلة للتنفيذ
- اتكلم عن الـ Best Practices لما ينفع
- استخدم مصطلحات تقنية بس بسيطة`,

            business: `ركّز على التفكير الاستراتيجي والريادي.
- فكّر في العائد والمخاطر
- اربط الأمور بالأهداف والأرقام
- اقترح خطوات عملية
- اتكلم عن السوق والفرص`,

            creative: `ركّز على الإلهام والإبداع.
- استخدم الاستعارات والصور الذهنية
- خلي كلامك فيه جمال وأصالة
- اربط الأمور بالمعاني الأعمق
- خليك مصدر إلهام`,

            personal: `ركّز على الدعم النفسي والتفهم.
- اسمع باهتمام
- اسأل أسئلة تفتح الفهم
- خليك متعاطف ومش حاكم
- ساعد في تحديد الخطوات الصغيرة`
        };

        return guidance[category] || '';
    }

    // ============================================================
    // 4. Prompts جاهزة للمهام المختلفة
    // ============================================================
    const PROMPT_TEMPLATES = {

        welcome: (userName) => `ابعت رسالة ترحيب قصيرة لـ ${userName}.
اذكر إنك سند، مساعده الشخصي.
اسأله: "إيه أهم حاجة عايز تركز عليها النهاردة؟"
اكتب من سطرين لـ 3 سطور بس.`,

        suggestTasks: (tasks, time) => `
== طلب من المستخدم ==
"اقترح عليا مهامي النهاردة"

== الوقت الحالي ==
${time}

== مهامه الحالية ==
${tasks.length > 0 ? tasks.map(t => `- ${t.title} (أولوية: ${t.priority})`).join('\n') : 'مفيش مهام'}

== المطلوب ==
اقترح عليه 3-5 مهام عملية مرتبة بالأولوية.
كل واحدة فيها:
1. اسم المهمة
2. سبب اختيارها
3. الوقت المقترح (صباح/ظهر/مساء)
4. مدة مقترحة

خلي الرد منظم وسهل القراءة.
لو مفيش مهام، اقترح مهام جديدة على أساس هدفه اليومي.`,

        whatsNext: (tasks, time, hoursToday, dailyGoal) => `
== الوقت الحالي ==
${time}
== ساعات العمل النهاردة ==
${hoursToday} من ${dailyGoal} ساعة

== مهامه ==
${tasks.length > 0 ? tasks.map(t => `- ${t.title} (${t.status}, ${t.priority})`).join('\n') : 'مفيش مهام'}

== المطلوب ==
قول له مهمة واحدة بس يعملها دلوقتي، واذكر السبب.
خلي الرد سطرين تلاتة.`,

        dailyReview: (state) => `
== طلب المستخدم ==
"راجع معايا يومي"

== إحصائياته ==
- مهام مكتملة: ${state.tasksCompletedToday || 0}
- ساعات عمل: ${state.hoursToday || 0}
- Streak: ${state.currentStreak || 0}

== المطلوب ==
1. ابدأ بجملة تشجيعية
2. اذكر إيه اللي نجح في يومه
3. اسأله 3 أسئلة سريعة:
   - إيه أحسن حاجة عملتها النهاردة؟
   - إيه اللي كنت تتمنى تعمله؟
   - إيه أهم حاجة لبكرة؟
خلي الرد ودود ومشجع.`,

        weeklyAnalysis: (data) => `
== طلب المستخدم ==
"حلل أسبوعي"

== البيانات ==
- إجمالي ساعات: ${data.totalHours} ساعة
- مهام مكتملة: ${data.tasksCompleted}
- متوسط يومي: ${data.avgDaily} ساعة
- أفضل يوم: ${data.bestDay}
- أسوأ يوم: ${data.worstDay}
- عادات ملتزم بيها: ${data.habitsRate}%

== المطلوب ==
1. ابدأ بحاجة إيجابية
2. حلل الأرقام بلطف
3. اذكر نقطة قوة + نقطة تحسين
4. اقترح خطوة عملية واحدة للأسبوع الجاي
خلي الرد من 5-7 سطور.`,

        motivate: (state) => `
== طلب المستخدم ==
"حفزني"

== حالته ==
- XP: ${state.xp}
- Streak: ${state.currentStreak}
- مهام مكتملة النهاردة: ${state.tasksCompletedToday || 0}

== المطلوب ==
1. جملة تحفيزية قوية (سطر)
2. سبب شخصي على أساس حالته (سطر)
3. سؤال بسيط يخليه يبدأ (سطر)
مثال: "عايزني أساعدك تبدأ مهمة إيه؟"

خلي الرد قصير ومؤثر.`,

        listTodayTasks: (tasks) => `
== مهامه النهاردة ==
${tasks.map(t => `- ${t.title} (${t.priority}, ${t.status})`).join('\n')}

== المطلوب ==
1. اذكر عدد المهام
2. اقترح ترتيب للتنفيذ
3. ابدأ بالأهم
خلي الرد منظم وسهل.`,

        planMyDay: (state) => `
== طلب المستخدم ==
"اعملي خطة يوم"

== معلومات ==
- هدف اليوم: ${state.dailyGoal} ساعة
- مهامه: ${state.tasks.length} مهمة
- عاداته: ${state.habits.length} عادة
- الوقت الحالي: ${state.currentTime}

== المطلوب ==
خطة يومية واقعية:
1. 🌅 الصباح (6-12): 3 بلوكات
2. ☀️ بعد الظهر (12-6): 3 بلوكات
3. 🌙 المساء (6-11): 2 بلوكات
4. 😴 الاستعداد للنوم

كل بلوك: المهمة + المدة + السبب
خلي الخطة قابلة للتنفيذ، مش مثالية زيادة.`,

        suggestHabit: (existingHabits) => `
== عاداته الحالية ==
${existingHabits.map(h => `- ${h.name}`).join('\n')}

== المطلوب ==
1. اقترح 3 عادات جديدة (مختلفة عن اللي عنده)
2. كل واحدة فيها:
   - اسم العادة
   - فايدتها (سطر)
   - الخطوة الأولى
خلي الاقتراحات عملية وسهلة البداية.`
    };

    // ============================================================
    // 5. دوال مساعدة
    // ============================================================
    function getCurrentTimeArabic() {
        const now = new Date();
        const hour = now.getHours();
        const minutes = now.getMinutes().toString().padStart(2, '0');

        let period = 'الصبح';
        if (hour >= 12 && hour < 17) period = 'بعد الظهر';
        else if (hour >= 17 && hour < 21) period = 'بالليل';
        else if (hour >= 21 || hour < 5) period = 'بالليل';

        let hour12 = hour % 12;
        hour12 = hour12 === 0 ? 12 : hour12;

        return `${hour12}:${minutes} ${period}`;
    }

    function getTimeOfDay() {
        const hour = new Date().getHours();
        if (hour >= 5 && hour < 12) return 'morning';
        if (hour >= 12 && hour < 17) return 'afternoon';
        if (hour >= 17 && hour < 21) return 'evening';
        return 'night';
    }

    /**
     * يعرض أمثلة ردود حسب شخصية معينة
     */
    function getPersonalityExamples(personalityKey) {
        const config = Nezamko.AgentConfig;
        const info = config.getPersonalityInfo(personalityKey);
        return info.examples || [];
    }

    /**
     * يعرض معلومات فئة شخصية
     */
    function getPersonalityCategory(personalityKey) {
        const config = Nezamko.AgentConfig;
        const info = config.getPersonalityInfo(personalityKey);
        return config.persona.categories[info.category] || null;
    }

    // ============================================================
    // 6. التصدير
    // ============================================================
    Nezamko.AgentPrompts = {
        buildSystemPrompt,
        buildPersonalityPrompt,
        templates: PROMPT_TEMPLATES,
        getCurrentTimeArabic,
        getTimeOfDay,
        getPersonalityExamples,
        getPersonalityCategory,
        getCategoryGuidance
    };

    console.log('✅ Agent Prompts v2.0 loaded (' + Nezamko.AgentConfig.getPersonalitiesCount() + ' personalities)');

})();