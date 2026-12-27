/* ============================================================
   نظامكو - عقل الوكيل "سند"
   agent.js - v4.0 (Multi-Model + Cache + Retry)
   ============================================================ */

(function () {
    'use strict';

    window.Nezamko = window.Nezamko || {};

    // ============================================================
    // التحقق من المتطلبات
    // ============================================================
    if (!Nezamko.AgentConfig || !Nezamko.AgentPrompts) {
        console.error('❌ AgentConfig أو AgentPrompts مش موجودين');
        return;
    }

    if (!Nezamko.AgentStorage) {
        console.error('❌ AgentStorage مش موجود');
        return;
    }

    var config = Nezamko.AgentConfig;
    var prompts = Nezamko.AgentPrompts;
    var storage = Nezamko.AgentStorage;

    // ============================================================
    // STATE
    // ============================================================
    var agentState = {
        user: null,
        userState: {},
        conversationId: null,
        messages: [],
        isLoading: false,
        apiUsage: {
            count: 0,
            date: null,
            byModel: {}
        },
        preferences: {
            persona: 'mentor',
            is_proactive: true
        },
        // منع الطلبات المتكررة
        pendingRequests: {}
    };

    // ============================================================
    // RESPONSE CACHE — للأسئلة المتكررة
    // ============================================================
    var ResponseCache = {
        cache: {},

       _key: function (message) {
    var str = String(message).trim().toLowerCase().replace(/\s+/g, ' ');
    // لو الرسالة طويلة، خد هاش من كل الكلام مش أول 150 حرف بس
    if (str.length > 150) {
        var hash = 0;
        for (var i = 0; i < str.length; i++) {
            hash = ((hash << 5) - hash) + str.charCodeAt(i);
            hash = hash & hash;
        }
        return str.slice(0, 80) + '::' + Math.abs(hash).toString(36);
    }
    return str;
},

        _load: function () {
            if (!config.api.CACHE_CONFIG.enabled) {
                this.cache = {};
                try { localStorage.removeItem(config.api.RESPONSE_CACHE_KEY); } catch (e) {}
                return;
            }
            try {
                var raw = localStorage.getItem(config.api.RESPONSE_CACHE_KEY);
                if (raw) this.cache = JSON.parse(raw);
            } catch (e) {
                this.cache = {};
            }
        },

        _save: function () {
            try {
                localStorage.setItem(config.api.RESPONSE_CACHE_KEY, JSON.stringify(this.cache));
            } catch (e) {}
        },

        get: function (message) {
            if (!config.api.CACHE_CONFIG.enabled) return null;
            if (String(message).length < config.api.CACHE_CONFIG.minLength) return null;

            var key = this._key(message);
            var entry = this.cache[key];
            if (!entry) return null;

            // شيك على TTL
            if (Date.now() - entry.time > config.api.CACHE_CONFIG.ttl) {
                delete this.cache[key];
                this._save();
                return null;
            }

            return entry.response;
        },

        set: function (message, response) {
            if (!config.api.CACHE_CONFIG.enabled) return;
            if (String(message).length < config.api.CACHE_CONFIG.minLength) return;

            var key = this._key(message);
            this.cache[key] = {
                response: response,
                time: Date.now()
            };

            // حد أقصى للمدخلات
            var keys = Object.keys(this.cache);
            if (keys.length > config.api.CACHE_CONFIG.maxEntries) {
                // امسح الأقدم
                var sorted = keys.sort(function (a, b) {
                    return this.cache[a].time - this.cache[b].time;
                }.bind(this));
                delete this.cache[sorted[0]];
            }

            this._save();
        },

        clear: function () {
            this.cache = {};
            this._save();
        },

        stats: function () {
            var keys = Object.keys(this.cache);
            return {
                count: keys.length,
                max: config.api.CACHE_CONFIG.maxEntries
            };
        }
    };

    // ============================================================
    // INIT
    // ============================================================
    function init() {
        agentState.user = Nezamko.Auth.getUser();
        if (!agentState.user) {
            console.warn('⚠️ Agent: مفيش مستخدم مسجّل');
            return Promise.resolve(false);
        }

        loadApiUsage();
        ResponseCache._load();

        return Promise.all([
            refreshUserState(),
            loadPreferences()
        ]).then(function () {
            console.log('✅ Agent v4.0 initialized for:', agentState.user.full_name || agentState.user.username);
            console.log('   Models:', config.getModelsByPriority().join(' → '));
            return true;
        }).catch(function (e) {
            console.error('Agent init error:', e);
            return true;
        });
    }

    // ============================================================
    // LOAD PREFERENCES
    // ============================================================
    function loadPreferences() {
        return storage.getUserState().then(function (state) {
            if (state) {
                agentState.preferences.persona = state.persona || 'mentor';
                agentState.preferences.is_proactive = state.is_proactive !== false;

                try {
                    localStorage.setItem('nezamko_agent_persona', agentState.preferences.persona);
                } catch (e) {}
            }
            return agentState.preferences;
        }).catch(function () {
            return agentState.preferences;
        });
    }

    // ============================================================
    // REFRESH USER STATE
    // ============================================================
    function refreshUserState() {
        var uid = agentState.user.id;
        var today = Nezamko.Helpers.todayISO();

        return Promise.all([
            Nezamko.SB.select('tasks', 'user_id=eq.' + uid + '&select=id,status,title,description,category,priority,due_date,estimated_minutes,is_frog,completed_at&limit=100'),
            Nezamko.SB.select('habits', 'user_id=eq.' + uid + '&select=id,name,description,type,icon,color,target_frequency,target_count,is_active,streak,best_streak,total_completed&limit=100'),
            Nezamko.SB.select('time_sessions', 'user_id=eq.' + uid + '&started_at=gte.' + today + 'T00:00:00&select=duration_minutes'),
            Nezamko.SB.select('goals', 'user_id=eq.' + uid + '&select=id,title,description,type,category,target_date,progress,milestones,status&limit=100'),
            Nezamko.SB.select('daily_reviews', 'user_id=eq.' + uid + '&select=id,review_date,what_went_well,what_went_wrong,what_to_improve,productivity_score,energy_level,mood&order=review_date.desc&limit=30'),
            Nezamko.SB.select('routines', 'user_id=eq.' + uid + '&select=id,title,description,frequency,day_of_week,day_of_month,time_of_day,duration_minutes,is_active,last_completed&limit=100'),
            Nezamko.SB.select('time_blocks', 'user_id=eq.' + uid + '&block_date=eq.' + today + '&select=id,title,start_time,end_time,block_date,task_id,notes,color&limit=100'),
            Nezamko.SB.select('distractions', 'user_id=eq.' + uid + '&occurred_at=gte.' + today + 'T00:00:00&select=id,name,category,duration_minutes,note,occurred_at&limit=100'),
            Nezamko.SB.select('journal', 'user_id=eq.' + uid + '&entry_date=eq.' + today + '&select=id,title,content,mood,gratitude,entry_date&limit=10'),
            Nezamko.SB.select('habit_logs', 'user_id=eq.' + uid + '&log_date=eq.' + today + '&select=habit_id,completed,count'),
            Nezamko.SB.select('achievements', 'user_id=eq.' + uid + '&select=id,title,description,earned_at&order=earned_at.desc&limit=20')
        ]).then(function (results) {
            var tasks = results[0] || [];
            var habits = results[1] || [];
            var sessions = results[2] || [];
            var goals = results[3] || [];
            var reviews = results[4] || [];
            var routines = results[5] || [];
            var timeBlocks = results[6] || [];
            var distractions = results[7] || [];
            var journal = results[8] || [];
            var habitLogs = results[9] || [];
            var achievements = results[10] || [];

            var totalMinutes = sessions.reduce(function (s, x) { return s + (x.duration_minutes || 0); }, 0);
            var hoursToday = Math.round((totalMinutes / 60) * 10) / 10;

            var completed = tasks.filter(function (t) { return t.status === 'completed'; });
            var pending = tasks.filter(function (t) {
                return t.status !== 'completed' && t.status !== 'cancelled';
            });
            var scheduledTaskIds = {};
            timeBlocks.forEach(function (block) {
                if (block.task_id) scheduledTaskIds[String(block.task_id)] = true;
            });
            var todayTasks = pending.filter(function (task) {
                return task.due_date === today || scheduledTaskIds[String(task.id)];
            });
            var completedToday = completed.filter(function (t) {
                return t.completed_at && t.completed_at.indexOf(today) === 0;
            });

            var streak = calculateReviewStreak(reviews);

            agentState.userState = {
                id: uid,
                currentDate: today,
                name: agentState.user.full_name || agentState.user.username || 'صاحبي',
                username: agentState.user.username,
                level: Math.floor((agentState.user.xp || 0) / 100) + 1,
                xp: agentState.user.xp || 0,
                tasksCompletedToday: completedToday.length,
                tasksCompleted: completed.length,
                tasksCount: tasks.length,
                todayTasks: todayTasks.slice(0, 20),
                tasks: pending.slice(0, 100),
                habits: habits,
                habitsCount: habits.length,
                goals: goals,
                goalsCount: goals.length,
                reviews: reviews,
                reviewsCount: reviews.length,
                routines: routines,
                routinesCount: routines.length,
                timeBlocks: timeBlocks,
                timeBlocksCount: timeBlocks.length,
                distractions: distractions,
                distractionsCount: distractions.length,
                distractionMinutes: distractions.reduce(function (sum, item) { return sum + (item.duration_minutes || 0); }, 0),
                journal: journal,
                journalCount: journal.length,
                habitLogs: habitLogs,
                achievements: achievements,
                achievementsCount: achievements.length,
                hoursToday: hoursToday,
                dailyGoal: agentState.user.daily_goal_hours || 4,
                currentStreak: streak || (habits.length ? Math.max.apply(null, habits.map(function (h) { return h.streak || 0; })) : 0),
                currentTime: prompts.getCurrentTimeArabic(),
                timeOfDay: prompts.getTimeOfDay(),
                hasReviewedToday: reviews.length > 0 && reviews[0].review_date === today
            };

            return agentState.userState;
        }).catch(function (e) {
            console.error('refreshUserState error:', e);
            agentState.userState = {
                id: uid,
                name: agentState.user.full_name || 'صاحبي',
                level: 1,
                xp: 0,
                tasksCompletedToday: 0,
                habitsCount: 0,
                goalsCount: 0,
                hoursToday: 0,
                dailyGoal: 4,
                currentStreak: 0,
                currentTime: prompts.getCurrentTimeArabic(),
                timeOfDay: prompts.getTimeOfDay(),
                todayTasks: [],
                tasks: [],
                habits: [],
                goals: [],
                routines: [],
                routinesCount: 0,
                timeBlocks: [],
                timeBlocksCount: 0,
                distractions: [],
                distractionsCount: 0,
                distractionMinutes: 0,
                journal: [],
                journalCount: 0,
                habitLogs: [],
                achievements: [],
                achievementsCount: 0,
                hasReviewedToday: false
            };
            return agentState.userState;
        });
    }

    function calculateReviewStreak(reviews) {
        if (!reviews || reviews.length === 0) return 0;
        var daysSet = {};
        reviews.forEach(function (r) { daysSet[r.review_date] = true; });
        var days = Object.keys(daysSet).sort().reverse();
        if (days.length === 0) return 0;

        var today = Nezamko.Helpers.todayISO();
        var yesterday = new Date(Date.now() - 86400000).toISOString().split('T')[0];
        if (days[0] !== today && days[0] !== yesterday) return 0;

        var streak = 1;
        for (var i = 1; i < days.length; i++) {
            var prev = new Date(days[i - 1]);
            var curr = new Date(days[i]);
            var diff = Math.round((prev - curr) / 86400000);
            if (diff === 1) streak++;
            else break;
        }
        return streak;
    }

    // ============================================================
    // CONVERSATIONS
    // ============================================================
    function startConversation(options) {
        options = options || {};

        var promise = options.forceNew
            ? storage.startNewConversation(options.title)
            : storage.ensureConversation();

        return promise.then(function (convId) {
            agentState.conversationId = convId;
            return storage.loadMessages(convId).then(function (messages) {
                agentState.messages = messages || [];
                return {
                    conversationId: convId,
                    messages: agentState.messages
                };
            });
        }).catch(function (e) {
            console.error('startConversation error:', e);
            agentState.messages = [];
            return { conversationId: null, messages: [] };
        });
    }

    function loadConversation(conversationId) {
        return storage.switchConversation(conversationId).then(function () {
            agentState.conversationId = conversationId;
            return storage.loadMessages(conversationId).then(function (messages) {
                agentState.messages = messages || [];
                return agentState.messages;
            });
        });
    }

    function getConversations() {
        return storage.loadConversations();
    }

    function newConversation() {
        return storage.startNewConversation().then(function (convId) {
            agentState.conversationId = convId;
            agentState.messages = [];
            return convId;
        });
    }

    // ============================================================
    // WELCOME & TIPS
    // ============================================================
    // ============================================================
    // SLEEP HELPER
    // ============================================================
    function sleep(ms) {
        return new Promise(function (resolve) { setTimeout(resolve, ms); });
    }

    // ============================================================
    // FETCH WITH TIMEOUT
    // ============================================================
    function fetchWithTimeout(url, options, timeoutMs) {
        return new Promise(function (resolve, reject) {
            var timer = setTimeout(function () {
                reject(new Error(config.errors.timeout || 'Timeout'));
            }, timeoutMs);

            fetch(url, options).then(function (res) {
                clearTimeout(timer);
                resolve(res);
            }).catch(function (err) {
                clearTimeout(timer);
                reject(err);
            });
        });
    }

    // ============================================================
    // CALL GEMINI API
    // ============================================================
    function callGeminiAPI(messages, options) {
        options = options || {};
        if (window.location.protocol === 'file:') {
            return Promise.reject(new Error(
                'أنت فاتح الصفحة كملف من الجهاز. افتح رابط الموقع المنشور على Vercel؛ لا تحتاج إلى localhost.'
            ));
        }

        var payload = {
            messages: messages.map(function (message) {
                return {
                    role: message.role,
                    content: String(message.content || '')
                };
            })
        };
        if (options.jsonMode) payload.responseMimeType = 'application/json';

        return fetchWithTimeout(config.api.GEMINI_API_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        }, config.api.TIMEOUT_MS || 30000).then(function (res) {
            return res.json().catch(function () { return {}; }).then(function (data) {
                if (!res.ok) {
                    var message = data.error;
                    if (!message && res.status === 404) {
                        message = 'خدمة سند غير موجودة على الاستضافة. تأكد من نشر server.py وإعداد Python في vercel.json.';
                    } else if (!message && (res.status === 401 || res.status === 403)) {
                        message = 'الاستضافة رفضت طلب سند. تحقق من حماية النشر في Vercel وافتح رابط الموقع المنشور نفسه.';
                    } else if (!message) {
                        message = 'خدمة سند على الاستضافة أعادت خطأ HTTP ' + res.status + '. راجع سجلات وظيفة Vercel.';
                    }
                    var error = new Error(message);
                    error.status = res.status;
                    throw error;
                }
                if (!data.response || !String(data.response).trim()) {
                    throw new Error('وصل رد فارغ من Gemini. جرّب صياغة طلبك مرة أخرى.');
                }
                return String(data.response).trim();
            });
        }).catch(function (error) {
            if (error.name === 'AbortError' || error.message === config.errors.timeout) {
                throw new Error('استغرق رد Gemini وقتاً أطول من المتوقع. جرّب مرة أخرى.');
            }
            if (error.message && (error.message.indexOf('Failed to fetch') !== -1 || error.message.indexOf('NetworkError') !== -1)) {
                throw new Error('تعذر الوصول إلى خدمة سند. افتح رابط الموقع المنشور عبر HTTPS وتحقق من اتصال الإنترنت وإعدادات GEMINI_API_KEY في Vercel.');
            }
            throw error;
        });
    }

    // ============================================================
    // CALL AI
    // ============================================================
    function callAI(messages, options) {
        var model = config.api.MODELS.default;
        return callGeminiAPI(messages, options).then(function (response) {
            incrementApiUsage(model);
            return {
                response: response,
                source: 'ai',
                model: model
            };
        });
    }

    // ============================================================
    // BUILD MESSAGES FOR API
    // ============================================================
    // ============================================================
// BUILD MESSAGES FOR API — v2.0 (with systemPromptOverride)
// ============================================================
function buildApiMessages(userMessage, systemPromptOverride, executionResult, includeHistory) {
    var personality = agentState.preferences.persona || 'mentor';
    var systemPrompt = systemPromptOverride || prompts.buildSystemPrompt(agentState.userState, personality);
    if (executionResult) {
        systemPrompt += '\n\n== نتيجة تنفيذ الكود ==\n' +
            'نتيجة العملية التي نفذها كود المنصة مباشرةً: ' +
            String(executionResult.response || 'تمت معالجة الطلب بدون رسالة تفصيلية.') +
            '\nاعتمد على هذه النتيجة فقط عند وصف التنفيذ. لا تدّعِ نجاح عملية فشلت، ولا تدّعِ تنفيذ شيء لم يرد في النتيجة.';
    }

    var messages = [{ role: 'system', content: systemPrompt }];

    // ⚠️ في Study Mode، مش بنضيف الرسائل القديمة (عشان السياق يكون نضيف)
    if (includeHistory !== false) {
        var recent = (agentState.messages || []).slice(-10);
        if (recent.length && recent[recent.length - 1].role === 'user' &&
            recent[recent.length - 1].content === userMessage) {
            recent.pop();
        }
        recent.forEach(function (m) {
            if (m.role === 'user' || m.role === 'assistant') {
                messages.push({ role: m.role, content: m.content });
            }
        });
    }

    messages.push({ role: 'user', content: userMessage });

    return messages;
}

// ============================================================
// EXECUTABLE ACTIONS
// سند ينفّذ أوامر المنصة مباشرة ويعيد النتيجة للمستخدم
// ============================================================
function loadTodayTasks(uid) {
    var today = Nezamko.Helpers.todayISO();
    return Promise.all([
        Nezamko.SB.select('tasks',
            'user_id=eq.' + encodeURIComponent(uid) +
            '&status=neq.completed&status=neq.cancelled' +
            '&select=id,title,priority,status,due_date,estimated_minutes&limit=100'
        ),
        Nezamko.SB.select('time_blocks',
            'user_id=eq.' + encodeURIComponent(uid) +
            '&block_date=eq.' + today + '&select=task_id&limit=100'
        )
    ]).then(function (results) {
        var scheduledTaskIds = {};
        (results[1] || []).forEach(function (block) {
            if (block.task_id) scheduledTaskIds[String(block.task_id)] = true;
        });
        return (results[0] || []).filter(function (task) {
            return task.due_date === today || scheduledTaskIds[String(task.id)];
        });
    });
}

function completeTodayTasks(uid) {
    return loadTodayTasks(uid).then(function (todayTasks) {
        if (!todayTasks.length) throw new Error('مفيش مهام مفتوحة لنهارده');
        var completedCount = 0;
        return todayTasks.reduce(function (chain, task) {
            return chain.then(function () {
                return Nezamko.SB.update('tasks',
                    'id=eq.' + encodeURIComponent(task.id) +
                    '&user_id=eq.' + encodeURIComponent(uid), {
                        status: 'completed',
                        completed_at: new Date().toISOString()
                    }
                ).then(function () { completedCount += 1; });
            });
        }, Promise.resolve()).then(function () {
            return todayTasks.length;
        }).catch(function (error) {
            if (completedCount) {
                error.message = 'تم إكمال ' + completedCount + ' من ' + todayTasks.length +
                    ' مهمة، ثم توقف التنفيذ: ' + (error.message || 'خطأ غير معروف.');
            }
            throw error;
        });
    }).then(function (count) {
        refreshUserState();
        return { response: 'أنجزت ' + count + ' مهمة تخص النهارده ✅', source: 'action', model: null };
    }).catch(function (error) {
        return { response: error.message || 'ما قدرتش أكمل مهام النهارده.', source: 'action', model: null };
    });
}

function executeUserCommand(text) {
    var message = String(text || '').trim();
    if (!message) return Promise.resolve(null);

    var uid = agentState.user && agentState.user.id;
    if (!uid) return Promise.resolve(null);

    var lower = message.toLowerCase();

    function cleanTitle(value) {
        return String(value || '')
            .trim()
            .replace(/^(?:اسمها|تسمى|تسمي|باسم|عنوانها|اسمها)\s+/i, '')
            .replace(/[.!؟]+$/, '')
            .trim();
    }

    function findByTitle(rows, title, field) {
        if (!rows || !rows.length) return null;
        var needle = String(title || '').trim().toLower();
        var nameField = field || 'title';
        return rows.find(function (row) {
            var candidate = String(row[nameField] || '').trim().toLower();
            return candidate === needle || candidate.indexOf(needle) !== -1 || needle.indexOf(candidate) !== -1;
        }) || null;
    }

    function insertAndRespond(table, payload, successText) {
        return Nezamko.SB.insert(table, payload).then(function () {
            refreshUserState();
            return { response: successText, source: 'action', model: null };
        }).catch(function (error) {
            return {
                response: 'معذرة، ما قدرتش أنفذ العملية: ' + (error.message || 'خطأ غير معروف'),
                source: 'action',
                model: null
            };
        });
    }

    if (/(اعمل|اعرض|قول|خد)\s*(لي)?\s*(ملخص|تلخيص|إحاطة|احاطة)\s*(اليوم|يومي)?/i.test(message)) {
        return refreshUserState().then(function (us) {
            var topTask = (us.tasks || []).slice().sort(function (a, b) {
                var rank = { urgent: 4, high: 3, medium: 2, low: 1 };
                return (rank[b.priority] || 1) - (rank[a.priority] || 1);
            })[0];
            var response =
                'إحاطة سند ليومك 📋\n' +
                '• مهام حالية: ' + (us.tasksCount || 0) + '\n' +
                '• مكتملة النهارده: ' + (us.tasksCompletedToday || 0) + '\n' +
                '• عادات نشطة: ' + (us.habitsCount || 0) + '\n' +
                '• روتينات نشطة: ' + (us.routinesCount || 0) + '\n' +
                '• بلوكات اليوم: ' + (us.timeBlocksCount || 0) + '\n' +
                '• مشتتات النهارده: ' + (us.distractionMinutes || 0) + ' دقيقة\n' +
                '• مراجعة اليوم: ' + (us.hasReviewedToday ? 'منفذة' : 'لسه مطلوبة') + '\n\n' +
                'الخطوة الذكية الآن: ' +
                (topTask
                    ? '**' + topTask.title + '** — جلسة تركيز 25 دقيقة.'
                    : 'جهّز مهمة واحدة سهلة ومنفذة خلال 25 دقيقة.');
            return { response: response, source: 'action', model: null };
        });
    }

    if (/(امسح|احذف|شيل)\s*(كل|كلها|المهام)\s*(المكتملة|المنفذة)/i.test(message)) {
        return Nezamko.SB.select('tasks', 'user_id=eq.' + uid + '&status=eq.completed&select=id&limit=100')
            .then(function (tasks) {
                if (!tasks || !tasks.length) throw new Error('لا توجد مهام مكتملة للحذف');
                return Promise.all(tasks.map(function (task) {
                    return Nezamko.SB.remove('tasks', 'id=eq.' + task.id);
                }));
            })
            .then(function () {
                refreshUserState();
                return { response: 'تم حذف جميع المهام المكتملة 🧹', source: 'action', model: null };
            })
            .catch(function (error) {
                return { response: error.message || 'ما قدرتش أنفذ التنظيف.', source: 'action', model: null };
            });
    }

    var addTasksMatch = message.match(/(?:اعمل|اعملي|اعملى|اعمللي|اعمللى)\s+(?:لي\s*)?مهام(?:\s*[:\-]\s*)(.+)/i);
    if (addTasksMatch && addTasksMatch[1]) {
        var taskNames = addTasksMatch[1]
            .split(/(?:\n|،|,|؛|\sو\s)/)
            .map(function (name) {
                return name.replace(/^(?:اسمها|تسمي|تسمى|باسم|رقم)\s*/i, '')
                    .replace(/[.!؟]+$/, '')
                    .trim();
            })
            .filter(function (name) { return name && name.length > 1; });

        if (!taskNames.length) {
            return Promise.resolve({
                response: 'ابعثلي أسماء المهام في سطر واحد أو مفصول بفاصلة؛ مثلًا: اعملي مهام: مذاكرة، كتابة تقرير، مراجعة الدرس.',
                source: 'action',
                model: null
            });
        }

        return Promise.all(taskNames.map(function (name) {
            return Nezamko.SB.insert('tasks', {
                user_id: uid,
                title: name,
                description: null,
                priority: 'medium',
                category: 'general',
                due_date: Nezamko.Helpers.todayISO(),
                estimated_minutes: 25,
                status: 'pending',
                is_frog: false
            });
        })).then(function () {
            refreshUserState();
            return {
                response: 'أضفت فعلاً ' + taskNames.length + ' مهام لنهارده ✅\n• ' + taskNames.join('\n• '),
                source: 'action',
                model: null
            };
        }).catch(function (error) {
            return {
                response: 'ما قدرتش أضيف المهام: ' + (error.message || 'خطأ غير معروف'),
                source: 'action',
                model: null
            };
        });
    }

    if (/^(?:اعمل|اعملي|اعملى|اعمللي|اعمللى|ضيفلي|ضفلي)\s+(?:لي\s*)?(?:مهام|تاسكات)(?!(?:\s*[:\-]))/i.test(message)) {
        return Promise.resolve({
            response: 'محتاج أسماء المهام علشان أضيفها فعليًا.\nقول: **اعملي مهام: مراجعة الدرس، كتابة التقرير، ترتيب الملفات**',
            source: 'action',
            model: null
        });
    }

    if (/^(?:اعمل|اعملي|اعملى|اعمللي|اعمللى)\s+(?:لي\s*)?مهام(?:\s+(?:اليوم|انهارده|نهارده|النهارده))?\s*[.!؟]*$/i.test(message)) {
        return Promise.resolve({
            response: 'محتاج أسماء المهام علشان أضيفها فعليًا.\nقول: **اعملي مهام: مراجعة الدرس، كتابة التقرير، ترتيب الملفات**',
            source: 'action',
            model: null
        });
    }

    var addMatch = message.match(/(?:ضيف|أضف|سجل|سجّل|انشئ|أنشئ|اعمل|عمل)\s+(?:لي\s*)?(?:مهمة|تاسك)(?:\s+(?:اسمها|تسمى|تسمي|عنوانها))?\s*(?:[:\-]\s*)?(.+)/i);
    if (addMatch && addMatch[1]) {
        var title = addMatch[1].trim().replace(/^(?:اسمها|تسمى|تسمي|باسم)\s+/i, '').replace(/[.!؟]+$/, '').trim();
        if (title) {
            return Nezamko.SB.insert('tasks', {
                user_id: uid,
                title: title,
                description: null,
                priority: 'medium',
                category: 'general',
                due_date: null,
                estimated_minutes: 25,
                status: 'pending',
                is_frog: false
            }).then(function () {
                refreshUserState();
                return {
                    response: 'تمت الإضافة ✅\nأضفت المهمة: **' + title + '**',
                    source: 'action',
                    model: null
                };
            }).catch(function (error) {
                return {
                    response: 'معذرة، ما قدرتش أضيف المهمة دلوقتي: ' + (error.message || 'خطأ غير معروف'),
                    source: 'action',
                    model: null
                };
            });
        }
    }

    var completeTodayTasksMatch = message.match(/(?:كمل|كَمّل|خلص|خلّص|أنهي|انهى|اكمل|أكمل)\s+(?:(?:كل|جميع)\s*)?(?:مهام|المهام|مهامي)(?:\s+(?:بتاعت(?:ي|نا)?|بتاعة|الخاصة))?\s*(?:انهارده|نهارده|النهارده|اليومي|اليومى|اليوم)/i);
    if (completeTodayTasksMatch) return completeTodayTasks(uid);

    var completeMatch = message.match(/(?:كمل|كَمّل|خلص|خلّص|أنهي|انهى|اكمل|أكمل)\s+(?:مهمة\s*)?(?:اسمها\s*)?(.+)/i);
    if (completeMatch && completeMatch[1]) {
        var completeTitle = completeMatch[1].trim().replace(/^(?:اسمها|باسم)\s+/i, '').replace(/[.!؟]+$/, '').trim();
        return Nezamko.SB.select('tasks', 'user_id=eq.' + uid + '&select=id,title&limit=100')
            .then(function (tasks) {
                var found = findTask(tasks, completeTitle);
                if (!found) throw new Error('مفيش مهمة باسم "' + completeTitle + '"');
                return Nezamko.SB.update('tasks', 'id=eq.' + found.id, {
                    status: 'completed',
                    completed_at: new Date().toISOString()
                });
            })
            .then(function () {
                refreshUserState();
                return {
                    response: 'أنجزت المهمة ✅\nتم وضعها كمهمة مكتملة: **' + completeTitle + '**',
                    source: 'action',
                    model: null
                };
            })
            .catch(function (error) {
                return { response: error.message || 'ما قدرتش أكمل المهمة.', source: 'action', model: null };
            });
    }

    var todayTasksGroupMatch = message.match(/(?:امسح|احذف|شيل|نضف|نظف|الغِ|الغاء)\s+(?:(?:كل|جميع)\s*)?(?:مهام|المهام|تاسكات|مهامي)(?:\s+(?:بتاعت(?:ي|نا)?|بتاعة|الخاصة))?\s*(?:انهارده|نهارده|النهارده|اليومى|اليومي|اليوم)/i);
    if (todayTasksGroupMatch) {
        return loadTodayTasks(uid)
            .then(function (todayTasks) {
                if (!todayTasks.length) throw new Error('مفيش مهام مسجلة لنهارده');
                var deletedCount = 0;
                return todayTasks.reduce(function (chain, task) {
                    return chain.then(function () {
                        return Nezamko.SB.remove('tasks',
                            'id=eq.' + encodeURIComponent(task.id) +
                            '&user_id=eq.' + encodeURIComponent(uid)
                        ).then(function () { deletedCount += 1; });
                    });
                }, Promise.resolve()).then(function () {
                    return todayTasks.length;
                }).catch(function (error) {
                    if (deletedCount) {
                        error.message = 'تم حذف ' + deletedCount + ' من ' + todayTasks.length +
                            ' مهمة، ثم توقف الحذف: ' + (error.message || 'خطأ غير معروف.');
                    }
                    throw error;
                });
            })
            .then(function (count) {
                refreshUserState();
                return {
                    response: 'تم حذف ' + count + ' مهمة تخص النهارده 🧹',
                    source: 'action',
                    model: null
                };
            })
            .catch(function (error) {
                return { response: error.message || 'ما قدرتش احذف مهام النهارده.', source: 'action', model: null };
            });
    }

    var dailyListMatch = message.match(/(?:اعمل|اعملي|اعملى|اعمللي|اعمللى|جهز|رتب|ابعت|أبعت)\s+(?:لي\s*)?(?:قائمة|قايمة)\s+(?:(?:ال)?مهام(?:ي)?\s*)?(?:اليوم|انهارده|نهارده|النهارده|اليومية|اليومى|يومي)/i);
    if (dailyListMatch) {
        return loadTodayTasks(uid)
            .then(function (relevant) {
                relevant = relevant.slice(0, 20);
                if (!relevant.length) throw new Error('مفيش مهام مفتوحة لنهارده');
                var lines = relevant.map(function (task, index) {
                    return (index + 1) + '. ' + task.title + ' — ' + (task.priority === 'urgent' ? 'عاجلة' : task.priority === 'high' ? 'عالية' : 'متوسطة');
                });
                return 'قائمة مهام النهارده جاهزة ✅\n' + lines.join('\n');
            })
            .then(function (response) {
                refreshUserState();
                return { response: response, source: 'action', model: null };
            })
            .catch(function (error) {
                return { response: error.message || 'ما قدرتش أجهز قائمة المهام.', source: 'action', model: null };
            });
    }

    var bulkEntityMatch = message.match(/(?:امسح|احذف|شيل|نضف|نظف)\s+(?:كل\s*)?(?:العادات|الاهداف|الأهداف|الروتين|المشتتات|البلوكات|اليوميات|المراجعات)/i);
    if (bulkEntityMatch) {
        var entityText = message;
        var configByEntity = [
            { pattern: /(العادات)/i, table: 'habits', label: 'العادات' },
            { pattern: /(الاهداف|الأهداف)/i, table: 'goals', label: 'الأهداف' },
            { pattern: /(الروتين)/i, table: 'routines', label: 'الروتين' },
            { pattern: /(المشتتات)/i, table: 'distractions', label: 'المشتتات' },
            { pattern: /(البلوكات)/i, table: 'time_blocks', label: 'البلوكات' },
            { pattern: /(اليوميات)/i, table: 'journal', label: 'اليوميات' },
            { pattern: /(المراجعات)/i, table: 'daily_reviews', label: 'المراجعات' }
        ];
        var foundConfig = configByEntity.find(function (item) { return item.pattern.test(entityText); });
        if (foundConfig) {
            var cleanup = Nezamko.SB.remove(foundConfig.table, 'user_id=eq.' + uid);
            if (foundConfig.table === 'habits') {
                cleanup = Nezamko.SB.select('habits', 'user_id=eq.' + uid + '&select=id&limit=100')
                    .then(function (rows) {
                        return Promise.all((rows || []).map(function (row) {
                            return Nezamko.SB.remove('habit_logs', 'habit_id=eq.' + row.id);
                        }));
                    })
                    .then(function () {
                        return Nezamko.SB.remove('habits', 'user_id=eq.' + uid);
                    });
            }
            return cleanup.then(function () {
                refreshUserState();
                return { response: 'تم حذف ' + foundConfig.label + ' جميعًا 🧹', source: 'action', model: null };
            }).catch(function (error) {
                return { response: 'ما قدرتش أحذف ' + foundConfig.label + ': ' + (error.message || 'خطأ غير معروف'), source: 'action', model: null };
            });
        }
    }

    var deleteMatch = message.match(/(?:امسح|احذف|شيل)\s+(?:مهمة\s*)?(?:اسمها\s*)?(.+)/i);
    if (deleteMatch && deleteMatch[1]) {
        var deleteTitle = deleteMatch[1].trim().replace(/^(?:اسمها|باسم)\s+/i, '').replace(/[.!؟]+$/, '').trim();
        return Nezamko.SB.select('tasks', 'user_id=eq.' + uid + '&select=id,title&limit=100')
            .then(function (tasks) {
                var found = findTask(tasks, deleteTitle);
                if (!found) throw new Error('مفيش مهمة باسم "' + deleteTitle + '"');
                return Nezamko.SB.remove('tasks', 'id=eq.' + found.id);
            })
            .then(function () {
                refreshUserState();
                return {
                    response: 'تم حذف المهمة 🗑️\nالمهمة: **' + deleteTitle + '**',
                    source: 'action',
                    model: null
                };
            })
            .catch(function (error) {
                return { response: error.message || 'ما قدرتش أحذف المهمة.', source: 'action', model: null };
            });
    }

    var habitMatch = message.match(/(?:ضيف|أضف|سجل|سجّل|انشئ|أنشئ)\s+(?:لي\s*)?عادة(?:\s+(?:اسمها|تسمى|تسمي|عنوانها))?\s*(?:[:\-]\s*)?(.+)/i);
    if (habitMatch && habitMatch[1]) {
        var habitName = cleanTitle(habitMatch[1]);
        return insertAndRespond('habits', {
            user_id: uid,
            name: habitName,
            description: null,
            type: 'positive',
            icon: '⭐',
            color: '#20C997',
            target_frequency: 'daily',
            target_count: 1,
            is_active: true
        }, 'تمت الإضافة ✅\nأضفت عادة جديدة: **' + habitName + '**');
    }

    var deleteHabitMatch = message.match(/(?:امسح|احذف|شيل)\s+(?:ال)?عادة(?:\s+(?:اسمها|باسم))?\s*(?:[:\-]\s*)?(.+)/i);
    if (deleteHabitMatch && deleteHabitMatch[1]) {
        var deleteHabitName = cleanTitle(deleteHabitMatch[1]);
        return Nezamko.SB.select('habits', 'user_id=eq.' + uid + '&select=id,name&limit=100')
            .then(function (rows) {
                var found = findByTitle(rows, deleteHabitName, 'name');
                if (!found) throw new Error('مفيش عادة باسم "' + deleteHabitName + '"');
                return Nezamko.SB.remove('habit_logs', 'habit_id=eq.' + found.id)
                    .catch(function () {})
                    .then(function () { return Nezamko.SB.remove('habits', 'id=eq.' + found.id); });
            })
            .then(function () { return { response: 'تم حذف العادة 🗑️\n**' + deleteHabitName + '**', source: 'action', model: null }; })
            .catch(function (error) { return { response: error.message || 'ما قدرتش أحذف العادة.', source: 'action', model: null }; });
    }

    var goalMatch = message.match(/(?:ضيف|أضف|سجل|سجّل|انشئ|أنشئ)\s+(?:لي\s*)?(?:هدف|غايه|غاية)(?:\s+(?:اسمها|تسمى|تسمي|عنوانها))?\s*(?:[:\-]\s*)?(.+)/i);
    if (goalMatch && goalMatch[1]) {
        var goalTitle = cleanTitle(goalMatch[1]);
        return insertAndRespond('goals', {
            user_id: uid,
            title: goalTitle,
            description: null,
            type: 'general',
            category: 'general',
            target_date: null,
            progress: 0,
            icon: '🎯',
            color: '#35A7FF',
            milestones: [],
            status: 'active'
        }, 'تمت الإضافة 🎯\nأضفت هدفاً جديداً: **' + goalTitle + '**');
    }

    var deleteGoalMatch = message.match(/(?:امسح|احذف|شيل)\s+(?:ال)?(?:هدف|غايه|غاية)(?:\s+(?:اسمها|باسم))?\s*(?:[:\-]\s*)?(.+)/i);
    if (deleteGoalMatch && deleteGoalMatch[1]) {
        var deleteGoalTitle = cleanTitle(deleteGoalMatch[1]);
        return Nezamko.SB.select('goals', 'user_id=eq.' + uid + '&select=id,title&limit=100')
            .then(function (rows) {
                var found = findByTitle(rows, deleteGoalTitle);
                if (!found) throw new Error('مفيش هدف باسم "' + deleteGoalTitle + '"');
                return Nezamko.SB.remove('goals', 'id=eq.' + found.id);
            })
            .then(function () { return { response: 'تم حذف الهدف 🗑️\n**' + deleteGoalTitle + '**', source: 'action', model: null }; })
            .catch(function (error) { return { response: error.message || 'ما قدرتش أحذف الهدف.', source: 'action', model: null }; });
    }

    var routineMatch = message.match(/(?:ضيف|أضف|انشئ|أنشئ)\s+(?:لي\s*)?(?:روتين|روتين يومي)(?:\s+(?:اسمها|تسمى|تسمي|عنوانها))?\s*(?:[:\-]\s*)?(.+)/i);
    if (routineMatch && routineMatch[1]) {
        var routineTitle = cleanTitle(routineMatch[1]);
        return insertAndRespond('routines', {
            user_id: uid,
            title: routineTitle,
            description: null,
            frequency: 'daily',
            day_of_week: null,
            day_of_month: null,
            time_of_day: null,
            duration_minutes: 30,
            icon: '🔄',
            color: '#20C997',
            is_active: true
        }, 'تمت الإضافة 🔄\nأضفت روتيناً جديداً: **' + routineTitle + '**');
    }

    var deleteRoutineMatch = message.match(/(?:امسح|احذف|شيل)\s+(?:ال)?روتين(?:\s+(?:اسمها|باسم))?\s*(?:[:\-]\s*)?(.+)/i);
    if (deleteRoutineMatch && deleteRoutineMatch[1]) {
        var deleteRoutineTitle = cleanTitle(deleteRoutineMatch[1]);
        return Nezamko.SB.select('routines', 'user_id=eq.' + uid + '&select=id,title&limit=100')
            .then(function (rows) {
                var found = findByTitle(rows, deleteRoutineTitle);
                if (!found) throw new Error('مفيش روتين باسم "' + deleteRoutineTitle + '"');
                return Nezamko.SB.remove('routines', 'id=eq.' + found.id);
            })
            .then(function () { return { response: 'تم حذف الروتين 🗑️\n**' + deleteRoutineTitle + '**', source: 'action', model: null }; })
            .catch(function (error) { return { response: error.message || 'ما قدرتش أحذف الروتين.', source: 'action', model: null }; });
    }

    var journalMatch = message.match(/(?:اكتب|سجل|سجّل|أضف)\s+(?:لي\s*)?(?:في\s*)?(?:اليوميات|المذكرات|الدفتر|journal)(?:\s*(?:[:\-]\s*)?)(.+)/i);
    if (journalMatch && journalMatch[1]) {
        var journalContent = cleanTitle(journalMatch[1]);
        return insertAndRespond('journal', {
            user_id: uid,
            title: null,
            content: journalContent,
            mood: 'neutral',
            gratitude: [],
            entry_date: Nezamko.Helpers.todayISO()
        }, 'تم الحفظ في اليوميات 📝\n**' + journalContent + '**');
    }

    var deleteJournalMatch = message.match(/(?:امسح|احذف|شيل)\s+(?:آخر\s*)?(?:يوميه|يومية|دفتر|مذكره|مذكرة)/i);
    if (deleteJournalMatch) {
        return Nezamko.SB.select('journal', 'user_id=eq.' + uid + '&order=entry_date.desc,created_at.desc&limit=1')
            .then(function (rows) {
                if (!rows || !rows.length) throw new Error('مفيش إدخالات يوميات');
                return Nezamko.SB.remove('journal', 'id=eq.' + rows[0].id);
            })
            .then(function () { return { response: 'تم حذف آخر إدخال من اليوميات 🗑️', source: 'action', model: null }; })
            .catch(function (error) { return { response: error.message || 'ما قدرتش أحذف الإدخال.', source: 'action', model: null }; });
    }

    var reviewMatch = message.match(/(?:سجل|سجّل|احفظ)\s+(?:لي\s*)?(?:مراجعة|تقييم)\s*(?:اليوم|اليومية)?(?:\s*[:\-]\s*)(.+)/i);
    if (reviewMatch && reviewMatch[1]) {
        var reviewText = cleanTitle(reviewMatch[1]);
        return insertAndRespond('daily_reviews', {
            user_id: uid,
            review_date: Nezamko.Helpers.todayISO(),
            what_went_well: reviewText,
            what_went_wrong: null,
            what_to_improve: null,
            productivity_score: 5,
            energy_level: 5,
            mood: 'neutral'
        }, 'تم حفظ مراجعة اليوم 🎉\n**' + reviewText + '**');
    }

    var dailyPlanMatch = message.match(/(?:خطط|خططي|خططل|خططلي|خططلى)\s*(?:لي\s*)?(?:يومى|يومي|اليوم|انهارده|نهارده)|(?:اعمل|اعملي|رتب|جهز)\s+(?:لي\s*)?(?:خطة|تخطيط)\s+(?:ليومي|اليوم|انهارده|نهارده)|(?:خطة|تخطيط)\s+(?:يومي|اليوم)/i);
    if (dailyPlanMatch) {
        return Promise.resolve(null);
    }

    var weeklyListMatch = message.match(/(?:اعمل|اعملي|جهز|رتب)\s+(?:لي\s*)?(?:قايمة|قائمة|خطة)\s+(?:مهام\s*)?(?:الاسبوع|الأسبوع|اسبوعي|أسبوعي)/i);
    if (weeklyListMatch) {
        return Nezamko.SB.select('tasks', 'user_id=eq.' + uid + '&status=neq.completed&select=id,title,due_date&limit=20')
            .then(function (tasks) {
                var selected = (tasks || []).filter(function (task) {
                    return !task.due_date;
                }).slice(0, 7);
                if (!selected.length) throw new Error('مفيش مهام حالية لإنشاء قائمة الأسبوع');
                return Promise.all(selected.map(function (task, index) {
                    var due = new Date();
                    due.setDate(due.getDate() + index);
                    var dueDate = due.getFullYear() + '-' +
                        String(due.getMonth() + 1).padStart(2, '0') + '-' +
                        String(due.getDate()).padStart(2, '0');
                    return Nezamko.SB.update('tasks', 'id=eq.' + task.id, { due_date: dueDate });
                })).then(function () {
                    var lines = selected.map(function (task, index) {
                        var due = new Date();
                        due.setDate(due.getDate() + index);
                        return '• ' + Nezamko.Helpers.formatDate(due) + ' — ' + task.title;
                    });
                    return 'وزعت مهام الأسبوع وربطت تواريخها بالمهمة ✅\n' + lines.join('\n');
                });
            })
            .then(function (response) {
                refreshUserState();
                return { response: response, source: 'action', model: null };
            })
            .catch(function (error) {
                return { response: 'ما قدرتش أنشئ قائمة الأسبوع: ' + (error.message || 'خطأ غير معروف'), source: 'action', model: null };
            });
    }

    var blockMatch = message.match(/(?:ضيف|أضف|انشئ|أنشئ)\s+(?:لي\s*)?(?:بلوك|وقت|فترة)(?:\s+(?:اسمها|تسمى|تسمي|عنوانها))?\s*(?:[:\-]\s*)?(.+)/i);
    if (blockMatch && blockMatch[1]) {
        var blockTitle = cleanTitle(blockMatch[1]);
        var now = new Date();
        var startMinutes = Math.ceil((now.getHours() * 60 + now.getMinutes()) / 15) * 15;
        if (startMinutes >= 1425) startMinutes = 540;
        var endMinutes = startMinutes + 60;
        function timeString(minutes) {
            return String(Math.floor(minutes / 60)).padStart(2, '0') + ':' + String(minutes % 60).padStart(2, '0');
        }
        return insertAndRespond('time_blocks', {
            user_id: uid,
            title: blockTitle,
            start_time: timeString(startMinutes),
            end_time: timeString(endMinutes),
            color: '#20C997',
            block_date: Nezamko.Helpers.todayISO(),
            task_id: null,
            notes: 'تمت الإضافة بواسطة سند'
        }, 'تمت جدولة بلوك جديد 📅\n**' + blockTitle + '** من **' + timeString(startMinutes) + '** إلى **' + timeString(endMinutes) + '**');
    }

    var distractionMatch = message.match(/(?:سجل|سجّل|أضف)\s+(?:لي\s*)?(?:مشتت|تشتيت|إلهاء)(?:\s+(?:اسمه|تسمية|اسم))?\s*(?:[:\-]\s*)?(.+)/i);
    if (distractionMatch && distractionMatch[1]) {
        var distractionName = cleanTitle(distractionMatch[1]);
        return insertAndRespond('distractions', {
            user_id: uid,
            name: distractionName,
            category: 'other',
            duration_minutes: 15,
            note: 'تم التسجيل بواسطة سند',
            occurred_at: new Date().toISOString()
        }, 'تم تسجيل المشتت بإدراك الوعي ⚠️\n**' + distractionName + '** — 15 دقيقة');
    }

    var completeHabitMatch = message.match(/(?:كمل|كَمّل|خلص|خلّص|أنهي|انهى|اكمل|أكمل)\s+(?:ال)?عادة(?:\s+(?:اسمها|باسم))?\s*(?:[:\-]\s*)?(.+)/i);
    if (completeHabitMatch && completeHabitMatch[1]) {
        var completeHabitName = cleanTitle(completeHabitMatch[1]);
        var today = Nezamko.Helpers.todayISO();
        return Nezamko.SB.select('habits', 'user_id=eq.' + uid + '&select=id,name,streak,best_streak,total_completed&limit=100')
            .then(function (rows) {
                var found = findByTitle(rows, completeHabitName, 'name');
                if (!found) throw new Error('مفيش عادة باسم "' + completeHabitName + '"');
                var data = {
                    user_id: uid,
                    habit_id: found.id,
                    log_date: today,
                    completed: true,
                    count: 1
                };
                return Nezamko.SB.upsert('habit_logs', data, 'habit_id,log_date').then(function () {
                    var newStreak = (found.streak || 0) + 1;
                    return Nezamko.SB.update('habits', 'id=eq.' + found.id, {
                        streak: newStreak,
                        best_streak: Math.max(found.best_streak || 0, newStreak),
                        total_completed: (found.total_completed || 0) + 1
                    });
                });
            })
            .then(function () { return { response: 'تم تسجيل إتمام العادة 💪\n**' + completeHabitName + '**', source: 'action', model: null }; })
            .catch(function (error) { return { response: error.message || 'ما قدرتش سجل إتمام العادة.', source: 'action', model: null }; });
    }

    var completeRoutineMatch = message.match(/(?:كمل|كَمّل|خلص|خلّص|أنهي|انهى|اكمل|أكمل)\s+(?:ال)?روتين(?:\s+(?:اسمها|باسم))?\s*(?:[:\-]\s*)?(.+)/i);
    if (completeRoutineMatch && completeRoutineMatch[1]) {
        var completeRoutineName = cleanTitle(completeRoutineMatch[1]);
        return Nezamko.SB.select('routines', 'user_id=eq.' + uid + '&select=id,title&limit=100')
            .then(function (rows) {
                var found = findByTitle(rows, completeRoutineName);
                if (!found) throw new Error('مفيش روتين باسم "' + completeRoutineName + '"');
                return Nezamko.SB.update('routines', 'id=eq.' + found.id, { last_completed: new Date().toISOString() });
            })
            .then(function () { return { response: 'تم إتمام الروتين ✅\n**' + completeRoutineName + '**', source: 'action', model: null }; })
            .catch(function (error) { return { response: error.message || 'ما قدرتش سجل إتمام الروتين.', source: 'action', model: null }; });
    }

    var goalProgressMatch = message.match(/(?:خلي|اجعل|اجعلي|حددي|حدد)\s+(?:تقدم\s*)?(?:ال)?(?:هدف|غايه|غاية)\s+(.+?)\s+(?:بنسبة|بـ|الى|إلى)\s+(\d{1,3})\s*%?/i);
    if (goalProgressMatch) {
        var progressGoalName = cleanTitle(goalProgressMatch[1]);
        var progressValue = Math.max(0, Math.min(100, parseInt(goalProgressMatch[2], 10)));
        return Nezamko.SB.select('goals', 'user_id=eq.' + uid + '&select=id,title&limit=100')
            .then(function (rows) {
                var found = findByTitle(rows, progressGoalName);
                if (!found) throw new Error('مفيش هدف باسم "' + progressGoalName + '"');
                return Nezamko.SB.update('goals', 'id=eq.' + found.id, {
                    progress: progressValue,
                    status: progressValue >= 100 ? 'completed' : 'active'
                });
            })
            .then(function () { return { response: 'تم تحديث التقدم 🎯\n**' + progressGoalName + '** الآن ' + progressValue + '%', source: 'action', model: null }; })
            .catch(function (error) { return { response: error.message || 'ما قدرتش أحدث التقدم.', source: 'action', model: null }; });
    }

    var deleteBlockMatch = message.match(/(?:امسح|احذف|شيل)\s+(?:ال)?(?:بلوك|فترة|وقت)(?:\s+(?:اسمها|باسم))?\s*(?:[:\-]\s*)?(.+)/i);
    if (deleteBlockMatch && deleteBlockMatch[1]) {
        var deleteBlockTitle = cleanTitle(deleteBlockMatch[1]);
        return Nezamko.SB.select('time_blocks', 'user_id=eq.' + uid + '&select=id,title&limit=100')
            .then(function (rows) {
                var found = findByTitle(rows, deleteBlockTitle);
                if (!found) throw new Error('مفيش بلوك باسم "' + deleteBlockTitle + '"');
                return Nezamko.SB.remove('time_blocks', 'id=eq.' + found.id);
            })
            .then(function () { return { response: 'تم حذف البلوك 🗑️\n**' + deleteBlockTitle + '**', source: 'action', model: null }; })
            .catch(function (error) { return { response: error.message || 'ما قدرتش أحذف البلوك.', source: 'action', model: null }; });
    }

    var deleteDistractionMatch = message.match(/(?:امسح|احذف|شيل)\s+(?:ال)?(?:مشتت|تشتيت|إلهاء)(?:\s+(?:اسمه|باسم))?\s*(?:[:\-]\s*)?(.+)/i);
    if (deleteDistractionMatch && deleteDistractionMatch[1]) {
        var deleteDistractionName = cleanTitle(deleteDistractionMatch[1]);
        return Nezamko.SB.select('distractions', 'user_id=eq.' + uid + '&select=id,name&limit=100')
            .then(function (rows) {
                var found = findByTitle(rows, deleteDistractionName, 'name');
                if (!found) throw new Error('مفيش مشتت باسم "' + deleteDistractionName + '"');
                return Nezamko.SB.remove('distractions', 'id=eq.' + found.id);
            })
            .then(function () { return { response: 'تم حذف سجل المشتت 🗑️\n**' + deleteDistractionName + '**', source: 'action', model: null }; })
            .catch(function (error) { return { response: error.message || 'ما قدرتش أحذف سجل المشتت.', source: 'action', model: null }; });
    }

    var nameMatch = message.match(/(?:غير|غيّر|عدل|عدلي)\s+(?:اسمي|الاسم)\s+(?:الى|إلى|بـ|لـ)\s*(.+)/i);
    if (nameMatch && nameMatch[1]) {
        var newName = cleanTitle(nameMatch[1]);
        return Nezamko.SB.update('users', 'id=eq.' + uid, {
            full_name: newName,
            updated_at: new Date().toISOString()
        }).then(function () {
            try {
                var stored = JSON.parse(localStorage.getItem(Nezamko.config.SESSION_KEY) || 'null');
                if (stored && stored.user) {
                    stored.user.full_name = newName;
                    localStorage.setItem(Nezamko.config.SESSION_KEY, JSON.stringify(stored));
                }
                var user = Nezamko.Auth.getUser();
                if (user) user.full_name = newName;
            } catch (e) {}
            refreshUserState();
            return { response: 'تم تحديث اسمك ✨\nالاسم الجديد: **' + newName + '**', source: 'action', model: null };
        }).catch(function (error) {
            return { response: 'ما قدرتش أغير الاسم: ' + (error.message || 'خطأ غير معروف'), source: 'action', model: null };
        });
    }

    var pageRoutes = {
        'المهام': 'tasks.html',
        'مهامي': 'tasks.html',
        'العادات': 'habits.html',
        'العادة': 'habits.html',
        'الأهداف': 'goals.html',
        'اهدافي': 'goals.html',
        'المؤقت': 'timer.html',
        'التركيز': 'timer.html',
        'المشتتات': 'distractions.html',
        'التشتت': 'distractions.html',
        'اليوميات': 'journal.html',
        'المذكرات': 'journal.html',
        'الروتين': 'routines.html',
        'روتيني': 'routines.html',
        'البلوكات': 'time-blocks.html',
        'جدول الوقت': 'time-blocks.html',
        'المراجعة': 'daily-review.html',
        'المراجعة اليومية': 'daily-review.html',
        'اليوم': 'daily-review.html',
        'اليومي': 'daily-review.html',
        'الإحصائيات': 'stats.html',
        'احصائيات': 'stats.html',
        'الإنجازات': 'achievements.html',
        'انجازاتي': 'achievements.html',
        'الملف': 'profile.html',
        'حسابي': 'profile.html',
        'لوحة التحكم': 'dashboard.html',
        'الرئيسية': 'dashboard.html'
    };

    if (/(افتح|روح|انتقل|وديني|اوريني|أوريني)/i.test(message)) {
        var route = null;
        Object.keys(pageRoutes).forEach(function (name) {
            if (!route && lower.indexOf(name.toLowerCase()) !== -1) route = pageRoutes[name];
        });
        if (route) {
            return Promise.resolve({
                response: 'بفتحلك الصفحة الآن... 🚀',
                source: 'action',
                model: null,
                afterReply: function () { window.location.assign(route); }
            });
        }
    }

    return Promise.resolve(null);
}

var AGENT_ACTION_ENTITIES = {
    task: {
        table: 'tasks',
        nameField: 'title',
        select: 'id,title,description,category,priority,status,due_date,estimated_minutes,is_frog',
        fields: ['title', 'description', 'category', 'priority', 'status', 'due_date', 'estimated_minutes', 'is_frog'],
        defaults: { description: null, category: 'general', priority: 'medium', status: 'pending', due_date: null, estimated_minutes: 25, is_frog: false }
    },
    habit: {
        table: 'habits',
        nameField: 'name',
        select: 'id,name,description,type,target_frequency,target_count,is_active,streak,best_streak,total_completed',
        fields: ['name', 'description', 'type', 'icon', 'color', 'target_frequency', 'target_count', 'is_active'],
        defaults: { description: null, type: 'positive', icon: '⭐', color: '#20C997', target_frequency: 'daily', target_count: 1, is_active: true }
    },
    goal: {
        table: 'goals',
        nameField: 'title',
        select: 'id,title,description,type,category,target_date,progress,status,milestones',
        fields: ['title', 'description', 'type', 'category', 'target_date', 'progress', 'status', 'icon', 'color', 'milestones'],
        defaults: { description: null, type: 'short_term', category: 'personal', target_date: null, progress: 0, status: 'active', icon: '🎯', color: '#35A7FF', milestones: [] }
    },
    routine: {
        table: 'routines',
        nameField: 'title',
        select: 'id,title,description,frequency,day_of_week,day_of_month,time_of_day,duration_minutes,is_active,last_completed',
        fields: ['title', 'description', 'frequency', 'day_of_week', 'day_of_month', 'time_of_day', 'duration_minutes', 'icon', 'color', 'is_active'],
        defaults: { description: null, frequency: 'daily', day_of_week: null, day_of_month: null, time_of_day: null, duration_minutes: 30, icon: '🔄', color: '#20C997', is_active: true }
    },
    time_block: {
        table: 'time_blocks',
        nameField: 'title',
        select: 'id,title,start_time,end_time,block_date,task_id,notes,color',
        fields: ['title', 'start_time', 'end_time', 'block_date', 'task_id', 'notes', 'color'],
        defaults: { task_id: null, notes: null, color: '#20C997' }
    },
    distraction: {
        table: 'distractions',
        nameField: 'name',
        select: 'id,name,category,duration_minutes,note,occurred_at',
        fields: ['name', 'category', 'duration_minutes', 'note', 'occurred_at'],
        defaults: { category: 'other', duration_minutes: 15, note: null }
    },
    journal: {
        table: 'journal',
        nameField: 'title',
        select: 'id,title,content,mood,gratitude,entry_date',
        fields: ['title', 'content', 'mood', 'gratitude', 'entry_date'],
        defaults: { title: null, mood: 'neutral', gratitude: [] }
    },
    daily_review: {
        table: 'daily_reviews',
        nameField: 'review_date',
        select: 'id,review_date,what_went_well,what_went_wrong,what_to_improve,productivity_score,energy_level,mood',
        fields: ['review_date', 'what_went_well', 'what_went_wrong', 'what_to_improve', 'productivity_score', 'energy_level', 'mood'],
        defaults: { what_went_well: null, what_went_wrong: null, what_to_improve: null, productivity_score: 5, energy_level: 5, mood: 'neutral' }
    }
};

var AGENT_PAGE_ROUTES = {
    dashboard: 'dashboard.html',
    tasks: 'tasks.html',
    habits: 'habits.html',
    goals: 'goals.html',
    routines: 'routines.html',
    time_blocks: 'time-blocks.html',
    distractions: 'distractions.html',
    journal: 'journal.html',
    daily_review: 'daily-review.html',
    timer: 'timer.html',
    stats: 'stats.html',
    profile: 'profile.html',
    achievements: 'achievements.html'
};

function isValidAgentDate(value) {
    return /^\d{4}-\d{2}-\d{2}$/.test(value) &&
        !isNaN(new Date(value + 'T00:00:00Z').getTime()) &&
        new Date(value + 'T00:00:00Z').toISOString().slice(0, 10) === value;
}

function timeToMinutes(value) {
    if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(String(value || ''))) return null;
    var parts = value.split(':');
    return parseInt(parts[0], 10) * 60 + parseInt(parts[1], 10);
}

function sanitizeAgentActionData(entity, data, operation) {
    var config = AGENT_ACTION_ENTITIES[entity];
    if (!config || !data || typeof data !== 'object' || Array.isArray(data)) {
        throw new Error('بيانات الأمر غير صالحة.');
    }

    var result = {};
    Object.keys(data).forEach(function (key) {
        if (config.fields.indexOf(key) === -1) {
            throw new Error('الحقل "' + key + '" غير مسموح لهذا النوع من البيانات.');
        }
        var value = data[key];
        if (value === null) {
            var nullable = ['description', 'due_date', 'target_date', 'day_of_week', 'day_of_month',
                'time_of_day', 'task_id', 'notes', 'note', 'title', 'entry_date', 'review_date',
                'block_date', 'occurred_at', 'what_went_well', 'what_went_wrong', 'what_to_improve'];
            if (nullable.indexOf(key) === -1) throw new Error('قيمة ' + key + ' لا تقبل أن تكون فارغة.');
            result[key] = null;
            return;
        }

        if (['title', 'name', 'description', 'category', 'type', 'icon', 'color',
            'frequency', 'target_frequency', 'priority', 'status', 'time_of_day', 'notes', 'note', 'mood', 'content',
            'what_went_well', 'what_went_wrong', 'what_to_improve'].indexOf(key) !== -1) {
            if (typeof value !== 'string') throw new Error('قيمة ' + key + ' يجب أن تكون نصاً.');
            value = value.trim();
            if (!value && ['title', 'name', 'content'].indexOf(key) !== -1) {
                throw new Error('لازم تحدد ' + key + '.');
            }
            var maxLength = key === 'description' || key === 'content' ? 3000 : 200;
            if (value.length > maxLength) throw new Error('قيمة ' + key + ' أطول من المسموح.');
            if (key === 'color' && value && !/^#[0-9a-f]{6}$/i.test(value)) {
                throw new Error('لون غير صالح.');
            }
            var allowedValues = {
                priority: ['urgent', 'high', 'medium', 'low'],
                status: entity === 'task' ? ['pending', 'in_progress', 'completed', 'cancelled'] : ['active', 'completed'],
                type: entity === 'habit' ? ['positive', 'negative'] : (entity === 'goal' ? ['short_term', 'long_term'] : null),
                category: entity === 'task'
                    ? ['general', 'work', 'study', 'personal', 'health', 'finance']
                    : (entity === 'goal'
                        ? ['personal', 'career', 'health', 'education', 'finance', 'creative']
                        : (entity === 'distraction'
                            ? ['social_media', 'youtube', 'phone', 'notification', 'food', 'people', 'other']
                            : null)),
                frequency: ['daily', 'weekly', 'monthly'],
                target_frequency: ['daily', 'weekly', 'monthly']
            };
            if (allowedValues[key] && allowedValues[key].indexOf(value) === -1) {
                throw new Error('قيمة ' + key + ' غير مدعومة.');
            }
            if (key === 'time_of_day' && value && timeToMinutes(value) === null) {
                throw new Error('صيغة الوقت يجب أن تكون HH:MM.');
            }
            result[key] = value || (['notes', 'note', 'description'].indexOf(key) !== -1 ? null : value);
            return;
        }

        if (['estimated_minutes', 'target_count', 'duration_minutes', 'progress',
            'day_of_week', 'day_of_month', 'productivity_score', 'energy_level'].indexOf(key) !== -1) {
            var number = Number(value);
            if (!Number.isInteger(number)) throw new Error('قيمة ' + key + ' يجب أن تكون رقماً صحيحاً.');
            if (key === 'progress' && (number < 0 || number > 100)) throw new Error('التقدم يجب أن يكون من 0 إلى 100.');
            if (key === 'productivity_score' && (number < 1 || number > 10)) throw new Error('تقييم الإنتاجية يجب أن يكون من 1 إلى 10.');
            if (key === 'energy_level' && (number < 1 || number > 10)) throw new Error('مستوى الطاقة يجب أن يكون من 1 إلى 10.');
            if (key === 'day_of_week' && (number < 0 || number > 6)) throw new Error('يوم الأسبوع غير صالح.');
            if (key === 'day_of_month' && (number < 1 || number > 31)) throw new Error('يوم الشهر غير صالح.');
            if (['estimated_minutes', 'target_count', 'duration_minutes'].indexOf(key) !== -1 &&
                (number < (key === 'estimated_minutes' ? 0 : 1) || number > 1440)) {
                throw new Error('المدة أو العدد خارج النطاق المسموح.');
            }
            result[key] = number;
            return;
        }

        if (['is_frog', 'is_active'].indexOf(key) !== -1) {
            if (typeof value !== 'boolean') throw new Error('قيمة ' + key + ' يجب أن تكون true أو false.');
            result[key] = value;
            return;
        }

        if (['due_date', 'target_date', 'review_date', 'entry_date', 'block_date'].indexOf(key) !== -1) {
            if (typeof value !== 'string' || !isValidAgentDate(value)) throw new Error('صيغة التاريخ غير صحيحة.');
            result[key] = value;
            return;
        }

        if (['start_time', 'end_time', 'time_of_day'].indexOf(key) !== -1) {
            if (typeof value !== 'string' || timeToMinutes(value) === null) throw new Error('صيغة الوقت يجب أن تكون HH:MM.');
            result[key] = value;
            return;
        }

        if (key === 'occurred_at') {
            if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}(?:T.+)?$/.test(value) ||
                !isValidAgentDate(value.slice(0, 10))) {
                throw new Error('تاريخ سجل المشتت غير صالح.');
            }
            var timestamp = new Date(value);
            if (isNaN(timestamp.getTime())) throw new Error('تاريخ سجل المشتت غير صالح.');
            result[key] = timestamp.toISOString();
            return;
        }

        if (key === 'task_id') {
            if (typeof value !== 'string' || value.length > 80) throw new Error('المهمة المرتبطة غير صالحة.');
            result[key] = value;
            return;
        }

        if (key === 'gratitude' || key === 'milestones') {
            if (!Array.isArray(value) || value.length > 20) throw new Error('صيغة القائمة غير صالحة.');
            if (key === 'gratitude' && value.some(function (item) {
                return typeof item !== 'string' || item.trim().length > 200;
            })) {
                throw new Error('يجب أن تكون عناصر الامتنان نصوصاً قصيرة.');
            }
            result[key] = value;
            return;
        }

        throw new Error('تعذر التحقق من قيمة الحقل ' + key + '.');
    });

    if (operation === 'create') {
        var payload = {};
        Object.keys(config.defaults).forEach(function (key) { payload[key] = config.defaults[key]; });
        Object.keys(result).forEach(function (key) { payload[key] = result[key]; });
        if (entity === 'journal' && !payload.entry_date) payload.entry_date = agentState.userState.currentDate;
        if (entity === 'daily_review' && !payload.review_date) payload.review_date = agentState.userState.currentDate;
        var requiredField = config.nameField;
        if (entity === 'time_block') {
            payload.block_date = payload.block_date || agentState.userState.currentDate;
            if (!payload.title) throw new Error('كل بلوك يحتاج عنواناً واضحاً.');
            if (!payload.start_time || !payload.end_time) throw new Error('كل بلوك يحتاج وقت بداية ونهاية.');
            if (timeToMinutes(payload.end_time) <= timeToMinutes(payload.start_time)) {
                throw new Error('نهاية البلوك لازم تكون بعد بدايته.');
            }
        } else if (entity === 'journal' && !payload.content) {
            throw new Error('اكتب محتوى اليوميات قبل الحفظ.');
        } else if (entity !== 'daily_review' && !payload[requiredField]) {
            throw new Error('ناقص اسم أو عنوان العنصر المطلوب.');
        }
        if (entity === 'task' && payload.due_date === null) payload.due_date = null;
        return payload;
    }
    if (operation === 'update' && !Object.keys(result).length) {
        throw new Error('حدد البيانات التي تريد تعديلها.');
    }
    return result;
}

function parseAgentPlanResponse(rawResponse) {
    var text = String(rawResponse || '').replace(/^\uFEFF/, '').trim();
    var fenced = text.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
    if (fenced) text = fenced[1].trim();
    return JSON.parse(text);
}

function planAgentActionWithAI(userMessage, onExecution, options) {
    options = options || {};
    var instruction = `
== مخطط أوامر المنصة ==
حوّل طلب المستخدم إلى عملية محددة للتنفيذ المحلي. يجب أن يكون ردك JSON صالحاً فقط:
{"actions":[],"response":"رد مصري طبيعي أو سؤال توضيحي"}
إذا كان الطلب محادثة أو ملتبساً، أعد actions فارغة واجعل response جواباً مفيداً أو سؤالاً واحداً واضحاً.
إذا طلب المستخدم تنفيذ أمر، أعد actions بعملية أو أكثر، واجعل response فارغة؛ كود المنصة سينفذها ثم سيطلب منك صياغة النتيجة.
لا تقل أبداً إنك لا تستطيع تنفيذ أوامر المنصة؛ استخدم الأدوات المتاحة أدناه. لا تخترع بيانات، ولا تنفذ إلا ما طلبه المستخدم صراحة.
الأقسام المدعومة: المهام task، العادات habit، الأهداف goal، الروتين routine، بلوكات الوقت time_block، المشتتات distraction، اليوميات journal، المراجعات daily_review، وفتح الصفحات page.
من صفحة المؤقت فقط، ادعم تحكم timer بالعمليات الصريحة: start, pause, stop, set_mode (data.mode: stopwatch/pomodoro/custom), set_duration (data.minutes: 1-240، يتطلب نمط custom)، select_task (target_name: اسم مهمة موجودة). أمثلة: {"entity":"timer","operation":"start"} أو {"entity":"timer","operation":"set_mode","data":{"mode":"pomodoro"}}. لا تبدأ أو توقف أو تغير إعداداً إلا بطلب واضح، ولا تدّع أن التحكم متاح إذا أعاد التنفيذ خطأ.
العمليات: create, update, delete, complete, list؛ وللتنقل استخدم entity=page وoperation=open.
شكل العملية: {"entity":"time_block","operation":"create","target_id":null,"target_name":null,"data":{"title":"مذاكرة","start_time":"14:00","end_time":"15:00","block_date":"${agentState.userState.currentDate}","task_id":null,"notes":null,"color":"#20C997"}}
استخدم أسماء الحقول المطابقة لأسماء أعمدة المنصة. للتعديل والحذف استخدم id من سياق المستخدم في target_id، أو استخدم target_name مطابقاً لأقرب اسم في السياق حتى لو المستخدم اختصره أو ذكر وصفاً قريباً أو أخطأ إملائياً؛ افهم الإشارة من المحادثة السابقة ومن العنصر الذي يُناقش حالياً، ولا تطلب الاسم الدقيق ولا تقل إن العنصر غير مطلوب إلا إذا كان فعل المستخدم ليس واضحاً فعلاً.
لا تستخدم ID غير ظاهر في السياق. إذا تطابق العنصران أو أكثر بصورة متقاربة، لا تُنفّذ حذفاً أو إتماماً عاماً؛ اعترض بسؤال توضيحي قصير يذكر الخيارات المتشابهة.
الحقول المسموحة:
- task: title, description, category (general/work/study/personal/health/finance), priority (urgent/high/medium/low), status (pending/in_progress/completed/cancelled), due_date, estimated_minutes, is_frog.
- habit: name, description, type (positive/negative), icon, color, target_frequency (daily/weekly/monthly), target_count, is_active.
- goal: title, description, type (short_term/long_term), category (personal/career/health/education/finance/creative), target_date, progress (0-100), status (active/completed), icon, color, milestones.
- routine: title, description, frequency (daily/weekly/monthly), day_of_week (0-6), day_of_month (1-31), time_of_day, duration_minutes, icon, color, is_active.
- time_block: title, start_time, end_time, block_date, task_id, notes, color. الأوقات HH:MM والتاريخ YYYY-MM-DD، والنهاية بعد البداية.
- distraction: name, category (social_media/youtube/phone/notification/food/people/other), duration_minutes, note, occurred_at (تاريخ ISO اختياري).
- journal: title, content, mood, gratitude (array of strings), entry_date.
- daily_review: review_date, what_went_well, what_went_wrong, what_to_improve, productivity_score (1-10), energy_level (1-10), mood.
- page.open: data.page من dashboard, tasks, habits, goals, routines, time_blocks, distractions, journal, daily_review, timer, stats, profile, achievements.
لتعديل الملف الشخصي فقط: entity=profile وoperation=update وdata فيها full_name أو daily_goal_hours.
كل عملية create تحتاج اسم/عنوان، ومحتوى لليوميات؛ عمليات update وdelete وcomplete تحتاج target_id أو target_name.
استخدم category=general افتراضياً للمهام، وcategory=personal وtype=short_term افتراضياً للأهداف. لا تخترع milestones.
عند طلب حذف أو إكمال مهام اليوم، استخدم معرّفات المهام المطابقة الظاهرة في السياق كعمليات منفصلة؛ لا تستخدم "النهارده" كاسم مهمة ولا تخترع معرّفات. الحد الأقصى 20 عملية.
لإنشاء خطة يوم، أنشئ مجموعة time_block تغطي الوقت والهدف اللذين طلبهما المستخدم، وتراعي المهام والعادات والروتين والبلوكات الحالية والوقت الحالي. لا تكرر أو تتداخل مع بلوك قائم، ولا تحذف أو تستبدل بلوكات قائمة إلا إذا طلب ذلك صراحة. احسب مدد البلوكات بحيث تطابق عدد الساعات الذي طلبه المستخدم، وضع فترات راحة مناسبة إذا طلبها.
لا تنشئ مهام أو عادات وهمية. إذا كان ينقص الطلب اسم أو معلومة لازمة، اسأل عنها ولا تنفذ عملية ناقصة.
لا تستخدم عمليات أو جداول أو حقولاً خارج القائمة المتاحة في التعليمات.
`;
    var studyPlanInstruction = options.studyMode
        ? '\nفي وضع الدراسة: إذا لم يكن هناك إجراء مطلوب، أجب عن السؤال كمدرس متخصص وفق المادة والمستوى وسياق المذاكرة الوارد بالتعليمات، ولا تحوّل السؤال الأكاديمي إلى أمر تنفيذي.'
        : '';
    var systemPrompt = prompts.buildSystemPrompt(
        agentState.userState,
        agentState.preferences.persona || 'mentor'
    ) + (options.systemPromptOverride ? '\n\n' + options.systemPromptOverride : '') +
        studyPlanInstruction + '\n' + instruction;

    return refreshUserState().then(function () {
        systemPrompt = prompts.buildSystemPrompt(
            agentState.userState,
            agentState.preferences.persona || 'mentor'
        ) + (options.systemPromptOverride ? '\n\n' + options.systemPromptOverride : '') +
            studyPlanInstruction + '\n' + instruction;
        return callAI(buildApiMessages(userMessage, systemPrompt, null, !options.studyMode), { jsonMode: true })
            .then(function (result) {
                try {
                    return { result: result, plan: parseAgentPlanResponse(result.response) };
                } catch (parseError) {
                    var retryPrompt = systemPrompt +
                        '\nأعد المحاولة: أرجع كائن JSON كاملاً فقط، بلا Markdown أو نص قبله أو بعده، وبالبنية المحددة.';
                    return callAI(buildApiMessages(userMessage, retryPrompt, null, !options.studyMode), { jsonMode: true })
                        .then(function (retryResult) {
                            try {
                                return { result: retryResult, plan: parseAgentPlanResponse(retryResult.response) };
                            } catch (retryParseError) {
                                throw new Error('تعذر قراءة رد Gemini كخطة JSON مكتملة حتى بعد إعادة المحاولة.');
                            }
                        });
                }
            });
    }).then(function (parsedResult) {
        var result = parsedResult.result;
        var plan = parsedResult.plan;
        if (!plan || !Array.isArray(plan.actions) || plan.actions.length > 20) {
            throw new Error('صيغة خطة التنفيذ من Gemini غير صالحة.');
        }
        if (plan.actions.length === 0) {
            if (typeof plan.response !== 'string' || !plan.response.trim()) {
                throw new Error('Gemini لم يرجع ردّاً أو أمراً صالحاً.');
            }
            return {
                result: { response: plan.response.trim(), source: 'ai', model: result.model },
                executionResult: null
            };
        }

        return executeStructuredAgentActions(plan.actions, userMessage).then(function (executionResult) {
            if (typeof onExecution === 'function') onExecution(executionResult);
            return generateAIResponse(userMessage, {
                executionResult: executionResult,
                systemPromptOverride: options.studyMode ? options.systemPromptOverride : null,
                studyMode: !!options.studyMode
            }).then(function (reply) {
                return { result: reply, executionResult: executionResult };
            });
        });
    });
}

function normalizeAgentTargetName(value) {
    return String(value || '')
        .toLowerCase()
        .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
        .replace(/[أإآ]/g, 'ا')
        .replace(/ى/g, 'ي')
        .replace(/ؤ/g, 'و')
        .replace(/ئ/g, 'ي')
        .replace(/ة/g, 'ه')
        .replace(/[^\p{L}\p{N}]+/gu, ' ')
        .replace(/\b(?:ال|ده|دي|دا|اللي|بتاع|بتاعه|بتاعها|تاعت|مهمه|مهمة|عادة|هدف|روتين|بلوك)\b/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function levenshteinAgentTarget(a, b) {
    if (!a || !b) return 999;
    var previous = [];
    var i;
    var j;
    for (i = 0; i <= b.length; i++) previous[i] = i;
    for (i = 1; i <= a.length; i++) {
        var current = [i];
        for (j = 1; j <= b.length; j++) {
            current[j] = Math.min(
                current[j - 1] + 1,
                previous[j] + 1,
                previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
            );
        }
        previous = current;
    }
    return previous[b.length];
}

function scoreAgentTargetMatch(needle, candidate) {
    if (!needle || !candidate) return 0;
    if (needle === candidate) return 100;
    if (candidate.indexOf(needle) !== -1 || needle.indexOf(candidate) !== -1) {
        var shorter = Math.min(needle.length, candidate.length);
        var longer = Math.max(needle.length, candidate.length);
        return 82 + Math.round((shorter / longer) * 12);
    }

    var needleTokens = needle.split(' ').filter(Boolean);
    var candidateTokens = candidate.split(' ').filter(Boolean);
    var matchedTokens = needleTokens.filter(function (token) {
        return candidateTokens.indexOf(token) !== -1 ||
            candidateTokens.some(function (candidateToken) {
                return token.length >= 4 && candidateToken.indexOf(token) !== -1;
            });
    }).length;
    var tokenScore = needleTokens.length
        ? 70 * matchedTokens / needleTokens.length
        : 0;

    var distance = levenshteinAgentTarget(needle, candidate);
    var longer = Math.max(needle.length, candidate.length);
    var editScore = longer ? 75 * (1 - distance / longer) : 0;
    return Math.max(tokenScore, editScore);
}

function resolveAgentActionTarget(entity, uid, action) {
    var config = AGENT_ACTION_ENTITIES[entity];
    var query = 'user_id=eq.' + encodeURIComponent(uid);
    if (action.target_id) {
        query += '&id=eq.' + encodeURIComponent(action.target_id);
    } else {
        if (!action.target_name) {
            return Promise.reject(new Error('حدد العنصر المطلوب بالاسم أو المعرّف.'));
        }
    }
    query += '&select=id,' + config.nameField + (config.fields.indexOf('description') !== -1 ? ',description' : '') + '&limit=100';
    return Nezamko.SB.select(config.table, query).then(function (rows) {
        rows = rows || [];
        if (action.target_id) {
            return rows.find(function (row) { return String(row.id) === String(action.target_id); }) || null;
        }
        if (action.target_name) {
            var needle = normalizeAgentTargetName(action.target_name);
            var scored = rows.map(function (row) {
                var name = normalizeAgentTargetName(row[config.nameField]);
                var description = normalizeAgentTargetName(row.description);
                var score = scoreAgentTargetMatch(needle, name);
                var descriptionScore = description ? scoreAgentTargetMatch(needle, description) : 0;
                return {
                    row: row,
                    score: Math.max(score, descriptionScore * 0.9)
                };
            }).filter(function (item) { return item.score >= 55; })
                .sort(function (a, b) { return b.score - a.score; });

            if (!scored.length) return null;
            if (scored.length > 1 && scored[0].score - scored[1].score < 8 &&
                scored[0].score < 95) {
                throw new Error('فيه أكتر من عنصر قريب من المطلوب؛ اذكر اسم أقرب أو المعرّف الظاهر في السياق.');
            }
            return scored[0].row;
        }
        return null;
    }).then(function (row) {
        if (!row) throw new Error('لم أجد العنصر المطلوب في بيانات حسابك.');
        return row;
    });
}

function validatePlannedTimeBlocks(actions, uid) {
    var blockActions = actions.filter(function (action) {
        return action.entity === 'time_block' &&
            (action.operation === 'create' || action.operation === 'update');
    });
    if (!blockActions.length) return Promise.resolve();

    return Promise.all(blockActions.map(function (action) {
        if (action.operation === 'create') {
            action.resolvedBlock = action.data;
            return Promise.resolve();
        }
        return resolveAgentActionTarget('time_block', uid, action).then(function (row) {
            action.target_id = row.id;
            return Nezamko.SB.select('time_blocks',
                'id=eq.' + encodeURIComponent(row.id) +
                '&user_id=eq.' + encodeURIComponent(uid) +
                '&select=id,title,start_time,end_time,block_date&limit=1'
            ).then(function (current) {
                if (!current || !current[0]) throw new Error('لم أجد البلوك المطلوب تعديله.');
                action.resolvedBlock = Object.assign({}, current[0], action.data);
            });
        });
    })).then(function () {
        blockActions.forEach(function (action) {
            var block = action.resolvedBlock;
            if (!isValidAgentDate(block.block_date) ||
                timeToMinutes(block.start_time) === null ||
                timeToMinutes(block.end_time) === null ||
                timeToMinutes(block.end_time) <= timeToMinutes(block.start_time)) {
                throw new Error('موعد أحد البلوكات غير صالح.');
            }
        });
        var dates = [];
        blockActions.forEach(function (action) {
            if (dates.indexOf(action.resolvedBlock.block_date) === -1) dates.push(action.resolvedBlock.block_date);
        });
        return Promise.all(dates.map(function (date) {
            var dateActions = blockActions.filter(function (action) {
                return action.resolvedBlock.block_date === date;
            });
            var excludedIds = dateActions.filter(function (action) {
                return action.operation === 'update';
            }).map(function (action) { return String(action.target_id); });
            var deletedIds = actions.filter(function (action) {
                return action.entity === 'time_block' && action.operation === 'delete' && action.target_id;
            }).map(function (action) { return String(action.target_id); });

            return Nezamko.SB.select('time_blocks',
                'user_id=eq.' + encodeURIComponent(uid) +
                '&block_date=eq.' + date +
                '&select=id,title,start_time,end_time&limit=100'
            ).then(function (rows) {
                var intervals = (rows || []).filter(function (row) {
                    return excludedIds.indexOf(String(row.id)) === -1 &&
                        deletedIds.indexOf(String(row.id)) === -1;
                }).map(function (row) {
                    return {
                        id: String(row.id),
                        title: row.title,
                        start: timeToMinutes(String(row.start_time).slice(0, 5)),
                        end: timeToMinutes(String(row.end_time).slice(0, 5))
                    };
                });
                dateActions.forEach(function (action) {
                    var block = action.resolvedBlock;
                    var candidate = {
                        id: String(action.target_id || ''),
                        title: block.title,
                        start: timeToMinutes(block.start_time),
                        end: timeToMinutes(block.end_time)
                    };
                    var conflict = intervals.find(function (interval) {
                        return candidate.start < interval.end && interval.start < candidate.end;
                    });
                    if (conflict) {
                        throw new Error('البلوك "' + candidate.title + '" يتعارض مع "' + conflict.title + '".');
                    }
                    intervals.push(candidate);
                });
            });
        }));
    });
}

function executeStructuredAgentActions(actions, userMessage) {
    var uid = agentState.user && agentState.user.id;
    if (!uid) return Promise.reject(new Error('سجّل الدخول أولاً لتنفيذ أوامر المنصة.'));
    if (!Array.isArray(actions) || !actions.length || actions.length > 20) {
        return Promise.reject(new Error('عدد العمليات المطلوبة غير صالح.'));
    }

    var negatedIntent = /(?:مش\s+(?:عايز|عاوز|محتاج)\s+(?:تعمل|تضيف|تحذف|تمسح|تشيل|تعدل|تغير|تسجل|تخطط|تكمل)|ما\s+(?:تعمل|تضيف|تحذف|تمسح|تشيل|تعدل|تغير|تسجل|تخطط|تكمل)(?:ش)?|don't\s+(?:create|add|update|change|delete|remove|complete|finish)|do not\s+(?:create|add|update|change|delete|remove|complete|finish))/i.test(userMessage);
    var deleteIntent = !negatedIntent && /(احذف|حذف|امسح|امسحي|امسحها|امسحوا|شيل|شيلها|ابعد|ابعدها|نَزِل|ازل|أزل|الغِ|الغاء|إلغاء|delete|remove)/i.test(userMessage);
    var updateIntent = !negatedIntent && /(عدل|عدّل|عدلي|عدله|عدّلها|تعديل|غير|غيّر|غيرها|غيّرها|حدّث|حدث|ظبط|اضبط|update|change|edit)/i.test(userMessage);
    var createIntent = !negatedIntent && /(اعمل|اعملي|أنشئ|انشئ|ضيف|أضف|سجل|سجّل|اكتب|اكتبلي|خطط|خططلي|خططلى|جهز|حضّر|رتب|رتّب|نظم|نظّم|حط|عايز|عاوز|محتاج|أريد|خطة|جدول|create|add|plan|schedule)/i.test(userMessage);
    var timerMethodNames = {
        start: 'start',
        pause: 'pause',
        stop: 'stop',
        set_mode: 'setMode',
        set_duration: 'setDuration',
        select_task: 'selectTask'
    };
    var prepared = actions.map(function (action) {
        if (!action || typeof action !== 'object' || Array.isArray(action)) {
            throw new Error('فيه عملية تنفيذ بصيغة غير صحيحة.');
        }
        var entity = String(action.entity || '');
        var operation = String(action.operation || '');
        if (entity === 'page' && operation === 'open') {
            var page = action.data && action.data.page;
            if (!AGENT_PAGE_ROUTES[page]) throw new Error('الصفحة المطلوبة غير مدعومة.');
            return { entity: entity, operation: operation, page: page };
        }
        if (entity === 'timer') {
            var timerActions = {
                start: /(?:ابدأ|ابدألي|شغل|شغّل).{0,30}(?:المؤقت|تايمر|جلسة|دقيقة|دقايق)|\bstart\s+(?:the\s+)?timer\b/i,
                pause: /(?:وقف|أوقف|اوقف|علّق|علق)\s+(?:ال)?(?:مؤقت|تايمر)|\bpause\s+(?:the\s+)?timer\b/i,
                stop: /(?:انه[ىي]|أنهِ|اقفل|أقفل|وقف نهائي).{0,30}(?:المؤقت|تايمر)|(?:وقف|أوقف|اوقف)\s+(?:ال)?(?:مؤقت|تايمر)\s+نهائي|\bstop\s+(?:the\s+)?timer\b/i,
                set_mode: /(?:غير|غيّر|بدل|حوّل|اجعل|خل[ىي]).{0,30}(?:المؤقت|تايمر|نمط|mode|بومودورو|pomodoro)|\b(?:set|change)\s+timer\s+(?:mode|to)\b/i,
                set_duration: /(?:خلي|خلّي|حدد|حدّد|غير|غيّر|اجعل).{0,30}(?:المؤقت|تايمر|دقيقة|minutes|مدة)|\b(?:set|change)\s+timer\s+(?:duration|to)\b/i,
                select_task: /(?:اختار|اختَر|حدد|حدّد|اربط|ركز على|خليني أذاكر).{0,50}(?:مهمة|المؤقت|جلسة)|\b(?:select|focus on)\s+(?:task|timer)\b/i
            };
            if (!Nezamko.TimerControl || !timerMethodNames[operation] ||
                !Nezamko.TimerControl[timerMethodNames[operation]]) {
                throw new Error('تحكم سند بالمؤقت متاح من صفحة المؤقت فقط.');
            }
            if (!timerActions[operation] || !timerActions[operation].test(userMessage) ||
                /(?:مش\s+(?:عايز|عاوز|محتاج)|ما\s+تعملش|don't|do not)/i.test(userMessage)) {
                throw new Error('لازم يكون طلب التحكم في المؤقت صريحاً.');
            }
            var timerData = action.data || {};
            if (operation === 'set_mode' &&
                ['stopwatch', 'pomodoro', 'custom'].indexOf(timerData.mode) === -1) {
                throw new Error('نمط المؤقت المطلوب غير مدعوم.');
            }
            if (operation === 'set_duration' &&
                (!Number.isInteger(Number(timerData.minutes)) || Number(timerData.minutes) < 1 || Number(timerData.minutes) > 240)) {
                throw new Error('مدة المؤقت يجب أن تكون من دقيقة إلى 240 دقيقة.');
            }
            if (operation === 'select_task' &&
                (typeof action.target_name !== 'string' || !action.target_name.trim() || action.target_name.trim().length > 100)) {
                throw new Error('حدد اسم المهمة التي تريد ربطها بالمؤقت.');
            }
            return {
                entity: entity,
                operation: operation,
                data: timerData,
                target_name: action.target_name || null
            };
        }
        if (entity === 'profile' && operation === 'update') {
            if (!updateIntent) throw new Error('التعديل لم يكن طلباً صريحاً.');
            var profileData = action.data || {};
            var allowedProfileFields = ['full_name', 'daily_goal_hours'];
            var profilePayload = {};
            Object.keys(profileData).forEach(function (key) {
                if (allowedProfileFields.indexOf(key) === -1) throw new Error('حقل الملف الشخصي غير مسموح.');
                if (key === 'full_name') {
                    if (typeof profileData[key] !== 'string' || !profileData[key].trim()) throw new Error('الاسم غير صالح.');
                    profilePayload.full_name = profileData[key].trim().slice(0, 100);
                } else {
                    var hours = Number(profileData[key]);
                    if (!Number.isFinite(hours) || hours < 0.5 || hours > 24) throw new Error('هدف الساعات يجب أن يكون بين نصف ساعة و24 ساعة.');
                    profilePayload.daily_goal_hours = hours;
                }
            });
            if (!Object.keys(profilePayload).length) throw new Error('لم يحدد تعديل الملف الشخصي.');
            return { entity: entity, operation: operation, data: profilePayload };
        }

        var config = AGENT_ACTION_ENTITIES[entity];
        if (!config || ['create', 'update', 'delete', 'complete', 'list'].indexOf(operation) === -1) {
            throw new Error('نوع العملية غير مدعوم في المنصة.');
        }
        if (operation === 'create' && !createIntent) throw new Error('الإضافة أو التخطيط لم يُطلبا صراحة.');
        if (operation === 'update' && !updateIntent) throw new Error('التعديل لم يُطلب صراحة.');
        if (operation === 'delete' && !deleteIntent) throw new Error('الحذف لم يُطلب صراحة.');
        if (operation === 'complete' && (negatedIntent ||
            !/(كمل|كمّل|خلص|خلّص|أنهي|انهى|أكمل|اكمل|اتمام|أتم|سجل|سجّل|complete|finish)/i.test(userMessage))) {
            throw new Error('إتمام العنصر لم يُطلب صراحة.');
        }
        if (operation === 'update' || operation === 'delete' || operation === 'complete') {
            if (!action.target_id && !action.target_name) throw new Error('حدد العنصر الذي تريد تعديله أو حذفه.');
        }
        var data = operation === 'create' || operation === 'update'
            ? sanitizeAgentActionData(entity, action.data || {}, operation)
            : {};
        if (entity === 'time_block' && operation === 'create' && !data.block_date) {
            data.block_date = agentState.userState.currentDate;
        }
        return {
            entity: entity,
            operation: operation,
            target_id: action.target_id || null,
            target_name: action.target_name || null,
            data: data
        };
    });

    var outcomes = [];
    var afterReply = [];

    function runAction(action) {
        if (action.entity === 'page') {
            return Promise.resolve().then(function () {
                afterReply.push(function () { window.location.assign(AGENT_PAGE_ROUTES[action.page]); });
                return 'تم فتح صفحة ' + action.page + '.';
            });
        }
        if (action.entity === 'timer') {
            var timerControl = Nezamko.TimerControl;
            if (action.operation === 'select_task') {
                return timerControl.selectTask(action.target_name);
            }
            if (action.operation === 'set_mode') {
                return timerControl.setMode(action.data.mode);
            }
            if (action.operation === 'set_duration') {
                return timerControl.setDuration(Number(action.data.minutes));
            }
            return timerControl[timerMethodNames[action.operation]]();
        }
        if (action.entity === 'profile') {
            return Nezamko.SB.update('users', 'id=eq.' + encodeURIComponent(uid), action.data)
                .then(function () {
                    if (action.data.full_name) {
                        try {
                            var stored = JSON.parse(localStorage.getItem(Nezamko.config.SESSION_KEY) || 'null');
                            if (stored && stored.user) {
                                stored.user.full_name = action.data.full_name;
                                localStorage.setItem(Nezamko.config.SESSION_KEY, JSON.stringify(stored));
                            }
                            var user = Nezamko.Auth.getUser();
                            if (user) user.full_name = action.data.full_name;
                        } catch (error) {
                            console.warn('Could not refresh cached profile name:', error);
                        }
                    }
                    return refreshUserState().then(function () {
                        return 'تم تحديث الملف الشخصي فعلياً.';
                    });
                });
        }

        var config = AGENT_ACTION_ENTITIES[action.entity];
        if (action.operation === 'list') {
            return Nezamko.SB.select(config.table,
                'user_id=eq.' + encodeURIComponent(uid) +
                '&select=' + config.select +
                '&order=created_at.desc&limit=30'
            ).then(function (rows) {
                return 'البيانات الحالية في قسم ' + action.entity + ': ' +
                    JSON.stringify((rows || []).slice(0, 30));
            });
        }
        if (action.operation === 'create') {
            var payload = Object.assign({ user_id: uid }, config.defaults, action.data);
            if (action.entity === 'time_block' && payload.task_id) {
                return Nezamko.SB.select('tasks',
                    'id=eq.' + encodeURIComponent(payload.task_id) +
                    '&user_id=eq.' + encodeURIComponent(uid) + '&select=id&limit=1'
                ).then(function (tasks) {
                    if (!tasks || !tasks.length) throw new Error('المهمة المرتبطة غير موجودة في حسابك.');
                    return Nezamko.SB.insert(config.table, payload);
                }).then(function () { return 'تم إنشاء بلوك: ' + payload.title + ' من ' + payload.start_time + ' إلى ' + payload.end_time + '.'; });
            }
            if (action.entity === 'time_block') {
                return Nezamko.SB.insert(config.table, payload).then(function () {
                    return 'تم إنشاء بلوك: ' + payload.title + ' من ' + payload.start_time + ' إلى ' + payload.end_time + '.';
                });
            }
            if (action.entity === 'distraction') payload.occurred_at = payload.occurred_at || new Date().toISOString();
            if (action.entity === 'journal') payload.entry_date = payload.entry_date || agentState.userState.currentDate;
            if (action.entity === 'daily_review') payload.review_date = payload.review_date || agentState.userState.currentDate;
            return Nezamko.SB.insert(config.table, payload).then(function () {
                return 'تم إنشاء ' + action.entity + ': ' + (payload[config.nameField] || '') + '.';
            });
        }

        return resolveAgentActionTarget(action.entity, uid, action).then(function (target) {
            var scopedFilter = 'id=eq.' + encodeURIComponent(target.id) +
                '&user_id=eq.' + encodeURIComponent(uid);
            if (action.operation === 'delete') {
                var removePromise = action.entity === 'habit'
                    ? Nezamko.SB.remove('habit_logs', 'habit_id=eq.' + encodeURIComponent(target.id))
                        .then(function () { return Nezamko.SB.remove(config.table, scopedFilter); })
                    : Nezamko.SB.remove(config.table, scopedFilter);
                return removePromise.then(function () {
                    return 'تم حذف ' + action.entity + ': ' + (target[config.nameField] || '') + '.';
                });
            }
            if (action.operation === 'update') {
                return Nezamko.SB.update(config.table, scopedFilter, action.data).then(function () {
                    return 'تم تعديل ' + action.entity + ': ' + (target[config.nameField] || '') + '.';
                });
            }
            if (action.operation === 'complete' && action.entity === 'task') {
                return Nezamko.SB.update(config.table, scopedFilter, {
                    status: 'completed',
                    completed_at: new Date().toISOString()
                }).then(function () { return 'تم إكمال المهمة: ' + target[config.nameField] + '.'; });
            }
            if (action.operation === 'complete' && action.entity === 'habit') {
                var today = agentState.userState.currentDate;
                var logFilter = 'habit_id=eq.' + encodeURIComponent(target.id) +
                    '&user_id=eq.' + encodeURIComponent(uid) +
                    '&log_date=eq.' + encodeURIComponent(today) +
                    '&select=completed&limit=1';
                return Nezamko.SB.select('habit_logs', logFilter).then(function (logs) {
                    var wasAlreadyCompleted = !!(logs && logs[0] && logs[0].completed);
                    return Nezamko.SB.upsert('habit_logs', {
                        user_id: uid,
                        habit_id: target.id,
                        log_date: today,
                        completed: true,
                        count: 1
                    }, 'habit_id,log_date').then(function () {
                        if (wasAlreadyCompleted) return null;
                        return Nezamko.SB.select('habits',
                            'id=eq.' + encodeURIComponent(target.id) +
                            '&user_id=eq.' + encodeURIComponent(uid) +
                            '&select=streak,best_streak,total_completed&limit=1'
                        );
                    });
                }).then(function (rows) {
                    if (!rows) return;
                    var current = rows && rows[0] || {};
                    var streak = (current.streak || 0) + 1;
                    return Nezamko.SB.update('habits', scopedFilter, {
                        streak: streak,
                        best_streak: Math.max(current.best_streak || 0, streak),
                        total_completed: (current.total_completed || 0) + 1
                    });
                }).then(function () { return 'تم تسجيل إتمام العادة: ' + target[config.nameField] + '.'; });
            }
            if (action.operation === 'complete' && action.entity === 'routine') {
                return Nezamko.SB.update(config.table, scopedFilter, {
                    last_completed: new Date().toISOString()
                }).then(function () { return 'تم تسجيل إتمام الروتين: ' + target[config.nameField] + '.'; });
            }
            if (action.operation === 'complete' && action.entity === 'goal') {
                return Nezamko.SB.update(config.table, scopedFilter, {
                    progress: 100,
                    status: 'completed'
                }).then(function () { return 'تم إكمال الهدف: ' + target[config.nameField] + '.'; });
            }
            throw new Error('الإجراء غير صالح لهذا القسم.');
        });
    }

    return validatePlannedTimeBlocks(prepared, uid).then(function () {
        return prepared.reduce(function (chain, action) {
            return chain.then(function () {
                return runAction(action).then(function (message) {
                    outcomes.push(message);
                });
            });
        }, Promise.resolve());
    }).then(function () {
        return refreshUserState().then(function () {
            return {
                response: 'تم التنفيذ في كود المنصة:\n' + outcomes.map(function (line) { return '- ' + line; }).join('\n'),
                source: 'action',
                model: null,
                afterReply: afterReply.length ? function () {
                    afterReply.forEach(function (callback) { callback(); });
                } : null
            };
        });
    }).catch(function (error) {
        if (outcomes.length) {
            error.message = 'تم تنفيذ بعض العمليات (' + outcomes.join('، ') +
                ') ثم توقف التنفيذ بسبب: ' + (error.message || 'خطأ غير معروف');
        }
        return {
            response: 'تعذر إكمال التنفيذ: ' + (error.message || 'خطأ غير معروف'),
            source: 'action',
            model: null
        };
    });
}

function findTask(tasks, title) {
    if (!tasks || !tasks.length) return null;
    var needle = String(title || '').trim().toLowerCase();
    return tasks.find(function (task) {
        var candidate = String(task.title || '').trim().toLowerCase();
        return candidate === needle || candidate.indexOf(needle) !== -1 || needle.indexOf(candidate) !== -1;
    }) || null;
}

// ============================================================
// AI RESPONSE — every assistant reply is generated by Gemini
// ============================================================
function generateAIResponse(userMessage, options) {
    options = options || {};
    var systemPromptOverride = options.systemPromptOverride || null;
    var studyMode = options.studyMode || false;
    var executionResult = options.executionResult || null;

    // Prevent only duplicate requests while the exact same request is in flight.
    var requestKey = String(userMessage).trim().toLowerCase().slice(0, 100);
    if (!studyMode && agentState.pendingRequests[requestKey]) {
        console.log('⏳ في طلب شغال بنفس الرسالة — بنستنى');
        return agentState.pendingRequests[requestKey];
    }

    var promise = refreshUserState().then(function () {
        var responsePrompt = systemPromptOverride;
        if (studyMode && systemPromptOverride) {
            responsePrompt = prompts.buildSystemPrompt(
                agentState.userState,
                agentState.preferences.persona || 'mentor'
            ) + '\n\n' + systemPromptOverride;
        }
        var messages = buildApiMessages(userMessage, responsePrompt, executionResult, !studyMode);
        return callAI(messages);
    }).catch(function (e) {
        console.error('generateAIResponse error:', e);
        throw e;
    }).then(function (result) {
        if (!studyMode) delete agentState.pendingRequests[requestKey];
        return result;
    }, function (error) {
        if (!studyMode) delete agentState.pendingRequests[requestKey];
        throw error;
    });

    if (!studyMode) {
        agentState.pendingRequests[requestKey] = promise;
    }
    return promise;
}

// ============================================================
// SEND MESSAGE
// ============================================================
function sendMessage(userMessage, options) {
        options = options || {};
        if (!userMessage || !String(userMessage).trim()) {
            return Promise.reject(new Error('رسالة فاضية'));
        }

        var text = String(userMessage).trim();

        var persistStudyConversation = !options.studyMode;
        var conversationPromise = options.studyMode
            ? Promise.resolve(null)
            : agentState.conversationId
            ? Promise.resolve(agentState.conversationId)
            : storage.ensureConversation().then(function (id) {
                agentState.conversationId = id;
                return id;
            });

        var executionResult = null;

        return conversationPromise.then(function (convId) {
            if (!persistStudyConversation) return null;
            return storage.saveMessage({
                conversationId: convId,
                role: 'user',
                content: text,
                metadata: {}
            }).then(function (savedUserMsg) {
                if (!agentState.messages) agentState.messages = [];
                agentState.messages.push(savedUserMsg);

                if (agentState.messages.length === 1) {
                    var title = storage.autoTitleFromMessage(text);
                    storage.updateConversationTitle(convId, title);
                }

                return savedUserMsg;
            });
        }).then(function () {
            return executeUserCommand(text).then(function (actionResult) {
                executionResult = actionResult;
                if (actionResult) {
                    return generateAIResponse(text, {
                        executionResult: actionResult,
                        systemPromptOverride: options.studyMode ? options.systemPromptOverride : null,
                        studyMode: !!options.studyMode
                    });
                }
                return planAgentActionWithAI(text, function (result) {
                    executionResult = result;
                }, options).then(function (planResult) {
                    executionResult = planResult.executionResult;
                    return planResult.result;
                });
            });
        }).then(function (result) {
            if (!persistStudyConversation) {
                if (executionResult && executionResult.afterReply) {
                    setTimeout(executionResult.afterReply, 450);
                }
                return {
                    userMessage: text,
                    response: result.response,
                    source: result.source,
                    model: result.model || null,
                    conversationId: null
                };
            }
            return storage.saveMessage({
                conversationId: agentState.conversationId,
                role: 'assistant',
                content: result.response,
                metadata: {
                    source: result.source,
                    model: result.model || null
                }
            }).then(function (savedAssistantMsg) {
                agentState.messages.push(savedAssistantMsg);

                if (result.source === 'ai' && !options.studyMode) {
                    tryAutoInsight(text, result.response);
                }
                if (executionResult && executionResult.afterReply) {
                    setTimeout(executionResult.afterReply, 450);
                }

                return {
                    userMessage: text,
                    response: result.response,
                    source: result.source,
                    model: result.model || null,
                    conversationId: agentState.conversationId
                };
            });
        }).catch(function (e) {
            console.error('sendMessage error:', e);
            if (executionResult) e.executionResult = executionResult;
            throw e;
        });
    }

    function generateWelcome() {
        return generateAIResponse(
            'اكتب رسالة ترحيب قصيرة ودافئة للمستخدم. عرّف بنفسك كسند، وابدأ بتحية مناسبة للوقت، ثم اسأله عن أهم شيء يريد إنجازه اليوم. استخدم بياناته الحالية لتخصيص التحية، ولا تتجاوز 3 أسطر.'
        ).then(function (result) {
            return result.response;
        });
    }

    // ============================================================
    // AUTO INSIGHTS
    // ============================================================
    function tryAutoInsight(userMessage, aiResponse) {
        var hasNumbers = /\d/.test(aiResponse);
        var hasAdvice = /(نصيحة|اقتراح|جرب|حاول|لازم)/.test(aiResponse);

        if (!hasNumbers && !hasAdvice) return;

        var recentInsightsKey = 'nezamko_last_insight_time';
        var lastTime = parseInt(localStorage.getItem(recentInsightsKey) || '0');
        var hourAgo = Date.now() - 60 * 60 * 1000;

        if (lastTime > hourAgo) return;

        try { localStorage.setItem(recentInsightsKey, String(Date.now())); } catch (e) {}

        storage.saveInsight({
            type: 'conversation_insight',
            title: 'ملاحظة من محادثة',
            content: aiResponse.slice(0, 200),
            severity: 'info',
            data: { user_message: userMessage.slice(0, 100) }
        }).catch(function () {});
    }

    function generateInsight(type, title, content, severity, data) {
        return storage.saveInsight({
            type: type,
            title: title,
            content: content,
            severity: severity || 'info',
            data: data || {}
        });
    }

    // ============================================================
    // AUTO SUGGESTIONS
    // ============================================================
    function generateDailySuggestions() {
        var prompt = 'أنشئ من اقتراح إلى ثلاثة اقتراحات عملية وشخصية بناءً على بيانات المستخدم في السياق، وتجنب تكرار الاقتراحات العامة. أعد JSON فقط بهذا الشكل: [{"type":"daily_review","title":"عنوان قصير","description":"خطوة عملية مناسبة للبيانات","priority":"high","action_url":"daily-review.html"}]. استخدم type من add_task أو daily_review أو start_focus أو prioritize، وpriority من high أو medium أو low، واجعل action_url أحد هذه المسارات فقط: tasks.html, habits.html, goals.html, routines.html, timer.html, distractions.html, time-blocks.html, daily-review.html, dashboard.html. لا تخترع بيانات.';
        var allowedTypes = ['add_task', 'daily_review', 'start_focus', 'prioritize'];
        var allowedRoutes = [
            'tasks.html', 'habits.html', 'goals.html', 'routines.html',
            'timer.html', 'distractions.html', 'time-blocks.html',
            'daily-review.html', 'dashboard.html'
        ];

        return generateAIResponse(prompt).then(function (result) {
            var content = result.response.trim()
                .replace(/^```(?:json)?\s*/i, '')
                .replace(/\s*```$/, '');
            var suggestions;
            try {
                suggestions = JSON.parse(content);
            } catch (error) {
                throw new Error('لم يرجع Gemini اقتراحات بالصيغة المطلوبة.');
            }
            if (!Array.isArray(suggestions)) {
                throw new Error('صيغة اقتراحات Gemini غير صحيحة.');
            }

            return Promise.all(suggestions.slice(0, 3).map(function (suggestion) {
                if (!suggestion || typeof suggestion.title !== 'string' || !suggestion.title.trim()) {
                    return null;
                }
                if (allowedTypes.indexOf(suggestion.type) === -1) return null;
                var route = allowedRoutes.indexOf(suggestion.action_url) !== -1
                    ? suggestion.action_url
                    : null;
                return storage.saveSuggestion({
                    type: suggestion.type,
                    title: suggestion.title.trim().slice(0, 100),
                    description: typeof suggestion.description === 'string'
                        ? suggestion.description.trim().slice(0, 300)
                        : '',
                    priority: ['high', 'medium', 'low'].indexOf(suggestion.priority) !== -1
                        ? suggestion.priority
                        : 'medium',
                    action_url: route
                });
            }));
        });
    }

    // ============================================================
    // BRIEFING & REVIEW
    // ============================================================
    function maybeSendBriefing() {
        return storage.getUserState().then(function (state) {
            if (!state || !state.is_proactive) return false;

            var lastBriefing = state.last_briefing_at ? new Date(state.last_briefing_at) : null;
            var today = new Date();
            today.setHours(0, 0, 0, 0);

            if (lastBriefing && lastBriefing >= today) return false;
            if (new Date().getHours() < 7) return false;

            return generateAIResponse(
                'اكتب إحاطة صباحية قصيرة ومخصصة لليوم، اعتماداً على المهام والعادات والروتين والبلوكات والمشتتات الموجودة في سياق المستخدم. اختر خطوة عملية واحدة مناسبة للوقت الحالي، ولا تخترع بيانات غير موجودة.'
            ).then(function (result) {
                return storage.saveMessage({
                    conversationId: agentState.conversationId,
                    role: 'assistant',
                    content: result.response,
                    metadata: { type: 'auto_briefing', source: 'ai', model: result.model }
                }).then(function (msg) {
                    agentState.messages.push(msg);
                    storage.markBriefingSent();
                    return msg;
                });
            });
        }).catch(function (e) {
            console.warn('maybeSendBriefing error:', e);
            return false;
        });
    }

    function maybeSendReviewReminder() {
        return storage.getUserState().then(function (state) {
            if (!state || !state.is_proactive) return false;

            var lastReview = state.last_review_at ? new Date(state.last_review_at) : null;
            var today = new Date();
            today.setHours(0, 0, 0, 0);

            if (lastReview && lastReview >= today) return false;

            var hour = new Date().getHours();
            if (hour < 20) return false;

            var us = agentState.userState || {};
            if (us.hasReviewedToday) return false;
            return generateAIResponse(
                'اكتب تذكيراً مسائياً لطيفاً ومخصصاً لمراجعة اليوم. استخدم بيانات الإنجاز والمراجعة الموجودة في السياق، واطلب من المستخدم إجابة سؤالين أو ثلاثة قصار تساعده يراجع يومه ويجهز لبكرة.'
            ).then(function (result) {
                return storage.saveMessage({
                    conversationId: agentState.conversationId,
                    role: 'assistant',
                    content: result.response,
                    metadata: { type: 'auto_review_reminder', source: 'ai', model: result.model }
                }).then(function (msg) {
                    agentState.messages.push(msg);
                    storage.markReviewSent();
                    return msg;
                });
            });
        }).catch(function (e) {
            console.warn('maybeSendReviewReminder error:', e);
            return false;
        });
    }

    // ============================================================
    // PERSONALITY
    // ============================================================
    function setPersonality(key) {
        agentState.preferences.persona = key;
        try { localStorage.setItem('nezamko_agent_persona', key); } catch (e) {}

        return storage.saveUserState({ persona: key }).then(function () {
            console.log('✅ تم تغيير الشخصية لـ:', key);
            return true;
        });
    }

    function getPersonality() {
        return agentState.preferences.persona || 'mentor';
    }

    // ============================================================
    // API USAGE (Multi-Model)
    // ============================================================
    function loadApiUsage() {
        try {
            var saved = JSON.parse(localStorage.getItem(config.api.API_USAGE_KEY) || '{}');
            var today = new Date().toDateString();

            if (saved.date === today) {
                agentState.apiUsage = {
                    count: saved.count || 0,
                    date: today,
                    byModel: saved.byModel || {}
                };
            } else {
                // يوم جديد → صفّر
                agentState.apiUsage = {
                    count: 0,
                    date: today,
                    byModel: {}
                };
                localStorage.setItem(config.api.API_USAGE_KEY, JSON.stringify(agentState.apiUsage));
            }
        } catch (e) {
            agentState.apiUsage = {
                count: 0,
                date: new Date().toDateString(),
                byModel: {}
            };
        }
    }

    function incrementApiUsage(modelName) {
        agentState.apiUsage.count = (agentState.apiUsage.count || 0) + 1;

        if (!agentState.apiUsage.byModel) agentState.apiUsage.byModel = {};
        if (modelName) {
            agentState.apiUsage.byModel[modelName] = (agentState.apiUsage.byModel[modelName] || 0) + 1;
        }

        try {
            localStorage.setItem(config.api.API_USAGE_KEY, JSON.stringify(agentState.apiUsage));
        } catch (e) {}
    }

    function getModelUsage(modelName) {
        if (!agentState.apiUsage.byModel) return 0;
        return agentState.apiUsage.byModel[modelName] || 0;
    }

    function getApiUsage() {
        var model = config.api.MODELS.default;
        var usedForModel = getModelUsage(model);
        var modelLimit = config.getModelLimit(model);

        return {
            count: usedForModel,
            totalCount: agentState.apiUsage.count || 0,
            limit: modelLimit,
            percent: Math.round((usedForModel / modelLimit) * 100),
            byModel: agentState.apiUsage.byModel || {}
        };
    }

    function getFullUsage() {
        var result = {
            total: agentState.apiUsage.count || 0,
            softLimit: config.api.SOFT_LIMIT,
            hardLimit: config.api.HARD_LIMIT,
            models: {},
            cache: ResponseCache.stats()
        };

        config.getModelsByPriority().forEach(function (m) {
            result.models[m] = {
                used: getModelUsage(m),
                limit: config.getModelLimit(m)
            };
        });

        return result;
    }

    // ============================================================
    // CLEANUP
    // ============================================================
    function destroy() {
        storage.clearCache();
        ResponseCache.clear();
        agentState.user = null;
        agentState.conversationId = null;
        agentState.messages = [];
        agentState.userState = {};
        agentState.pendingRequests = {};
        console.log('✅ Agent v4.0 destroyed');
    }

    // ============================================================
    // EXPORT
    // ============================================================
    Nezamko.Agent = {
        // Init
        init: init,
        destroy: destroy,

        // State
        refreshUserState: refreshUserState,
        getUserState: function () { return agentState.userState; },
        getConversationId: function () { return agentState.conversationId; },
        getMessages: function () { return agentState.messages; },

        // Conversations
        startConversation: startConversation,
        loadConversation: loadConversation,
        newConversation: newConversation,
        getConversations: getConversations,

        // Messages
        sendMessage: sendMessage,
        aiReply: generateAIResponse,

        // AI-generated welcome
        generateWelcome: generateWelcome,

        // Insights
        generateInsight: generateInsight,

        // Suggestions
        generateDailySuggestions: generateDailySuggestions,

        // Auto messages
        maybeSendBriefing: maybeSendBriefing,
        maybeSendReviewReminder: maybeSendReviewReminder,

        // Personality
        setPersonality: setPersonality,
        getPersonality: getPersonality,

        // API usage
        getApiUsage: getApiUsage,
        getFullUsage: getFullUsage,

        // Cache
        clearCache: function () { ResponseCache.clear(); },
        getCacheStats: function () { return ResponseCache.stats(); },

        // Config access
        config: config,

        // Storage access
        storage: storage
    };

    console.log('✅ Agent Core v4.0 loaded (Multi-Model + Cache)');

})();