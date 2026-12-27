/* ============================================================
   نظامكو - طبقة التخزين للوكيل "سند"
   agent-storage.js - v2.0
   ============================================================ */

(function () {
    'use strict';

    window.Nezamko = window.Nezamko || {};

    if (!Nezamko.SB) {
        console.error('❌ AgentStorage: Nezamko.SB مش موجود');
        return;
    }

    var SB = Nezamko.SB;

    // ============================================================
    // STATE (local cache)
    // ============================================================
    var cache = {
        currentUser: null,
        currentConversationId: null,
        currentUserState: null,
        conversationsList: [],
        messagesCache: {}, // { conversationId: [messages] }
        insightsCache: [],
        suggestionsCache: [],
        // منع race conditions
        pendingUserStateCreate: null
    };

    // ============================================================
    // HELPERS
    // ============================================================
    function nowISO() {
        return new Date().toISOString();
    }

    function getUserId() {
        if (!cache.currentUser) {
            cache.currentUser = Nezamko.Auth ? Nezamko.Auth.getUser() : null;
        }
        return cache.currentUser ? cache.currentUser.id : null;
    }

    function log() {
        var args = Array.prototype.slice.call(arguments);
        args.unshift('📦 AgentStorage:');
        console.log.apply(console, args);
    }

    function logErr() {
        var args = Array.prototype.slice.call(arguments);
        args.unshift('❌ AgentStorage:');
        console.error.apply(console, args);
    }

    function sleep(ms) {
        return new Promise(function (resolve) { setTimeout(resolve, ms); });
    }

    /**
     * Retry helper
     */
    function withRetry(fn, maxRetries) {
        maxRetries = maxRetries || 2;
        var attempt = 0;

        function tryIt() {
            return fn().catch(function (e) {
                attempt++;
                if (attempt >= maxRetries) throw e;

                var delay = Math.min(500 * Math.pow(2, attempt), 4000);
                console.warn('⚠️ Retry ' + attempt + '/' + maxRetries + ' after ' + delay + 'ms');
                return sleep(delay).then(tryIt);
            });
        }

        return tryIt();
    }

    // ============================================================
    // 1. CONVERSATIONS
    // ============================================================

    function createConversation(title) {
        var uid = getUserId();
        if (!uid) return Promise.reject(new Error('مفيش مستخدم'));

        var payload = {
            user_id: uid,
            title: title || 'محادثة جديدة',
            is_archived: false
        };

        return SB.insert('agent_conversations', payload)
            .then(function (result) {
                var conv = Array.isArray(result) ? result[0] : result;
                log('✅ محادثة جديدة:', conv.id);
                cache.currentConversationId = conv.id;
                return conv;
            })
            .catch(function (e) {
                logErr('createConversation:', e);
                throw e;
            });
    }

    function loadConversations(options) {
        options = options || {};
        var uid = getUserId();
        if (!uid) return Promise.resolve([]);

        var query = 'user_id=eq.' + uid + '&order=updated_at.desc&limit=' + (options.limit || 50);
        if (!options.includeArchived) {
            query += '&is_archived=eq.false';
        }

        return SB.select('agent_conversations', query)
            .then(function (list) {
                cache.conversationsList = list || [];
                log('✅ جلبت', cache.conversationsList.length, 'محادثة');
                return cache.conversationsList;
            })
            .catch(function (e) {
                logErr('loadConversations:', e);
                return [];
            });
    }

    function getConversation(conversationId) {
        var uid = getUserId();
        if (!uid || !conversationId) return Promise.resolve(null);

        return SB.select('agent_conversations', 'id=eq.' + conversationId + '&user_id=eq.' + uid + '&limit=1')
            .then(function (list) {
                return (list && list[0]) || null;
            })
            .catch(function (e) {
                logErr('getConversation:', e);
                return null;
            });
    }

    function updateConversationTitle(conversationId, title) {
        if (!conversationId) return Promise.resolve(false);

        return SB.update('agent_conversations', 'id=eq.' + conversationId, {
            title: title,
            updated_at: nowISO()
        }).then(function () {
            log('✅ تم تحديث عنوان المحادثة');
            return true;
        }).catch(function (e) {
            logErr('updateConversationTitle:', e);
            return false;
        });
    }

    function touchConversation(conversationId) {
        if (!conversationId) return Promise.resolve(false);

        return SB.update('agent_conversations', 'id=eq.' + conversationId, {
            updated_at: nowISO()
        }).then(function () {
            return true;
        }).catch(function () {
            return false;
        });
    }

    function archiveConversation(conversationId) {
        if (!conversationId) return Promise.resolve(false);

        return SB.update('agent_conversations', 'id=eq.' + conversationId, {
            is_archived: true,
            updated_at: nowISO()
        }).then(function () {
            log('✅ تم أرشفة المحادثة');
            return true;
        }).catch(function (e) {
            logErr('archiveConversation:', e);
            return false;
        });
    }

    function deleteConversation(conversationId) {
        if (!conversationId) return Promise.resolve(false);

        return SB.remove('agent_conversations', 'id=eq.' + conversationId)
            .then(function () {
                log('✅ تم حذف المحادثة');
                delete cache.messagesCache[conversationId];
                if (cache.currentConversationId === conversationId) {
                    cache.currentConversationId = null;
                }
                return true;
            })
            .catch(function (e) {
                logErr('deleteConversation:', e);
                return false;
            });
    }

    // ============================================================
    // 2. MESSAGES
    // ============================================================

    function saveMessage(msg) {
        var uid = getUserId();
        if (!uid) return Promise.reject(new Error('مفيش مستخدم'));
        if (!msg.conversationId) return Promise.reject(new Error('مفيش محادثة'));
        if (!msg.content) return Promise.reject(new Error('مفيش محتوى'));

        var payload = {
            conversation_id: msg.conversationId,
            user_id: uid,
            role: msg.role || 'user',
            content: String(msg.content).trim(),
            metadata: msg.metadata || {}
        };

        // Retry مع upsert
        return withRetry(function () {
            return SB.insert('agent_messages', payload);
        }, 2)
            .then(function (result) {
                var saved = Array.isArray(result) ? result[0] : result;

                // حدّث الكاش
                if (!cache.messagesCache[msg.conversationId]) {
                    cache.messagesCache[msg.conversationId] = [];
                }
                cache.messagesCache[msg.conversationId].push(saved);

                // حدّث وقت المحادثة
                touchConversation(msg.conversationId);

                return saved;
            })
            .catch(function (e) {
                logErr('saveMessage:', e);
                throw e;
            });
    }

    function loadMessages(conversationId, options) {
        options = options || {};
        if (!conversationId) return Promise.resolve([]);

        // استخدم الكاش لو متاح
        if (options.useCache !== false && cache.messagesCache[conversationId]) {
            return Promise.resolve(cache.messagesCache[conversationId]);
        }

        var limit = options.limit || 200;

        return SB.select(
            'agent_messages',
            'conversation_id=eq.' + conversationId +
            '&order=created_at.asc&limit=' + limit
        ).then(function (list) {
            cache.messagesCache[conversationId] = list || [];
            log('✅ جلبت', cache.messagesCache[conversationId].length, 'رسالة');
            return cache.messagesCache[conversationId];
        }).catch(function (e) {
            logErr('loadMessages:', e);
            return [];
        });
    }

    function clearMessages(conversationId) {
        if (!conversationId) return Promise.resolve(false);

        return SB.remove('agent_messages', 'conversation_id=eq.' + conversationId)
            .then(function () {
                cache.messagesCache[conversationId] = [];
                return true;
            })
            .catch(function (e) {
                logErr('clearMessages:', e);
                return false;
            });
    }

    // ============================================================
    // 3. USER STATE (agent_state)
    // ============================================================

    function getUserState() {
        var uid = getUserId();
        if (!uid) return Promise.resolve(null);

        // ✅ لو فيه request شغال → ارجعه
        if (cache.pendingUserStateCreate) {
            return cache.pendingUserStateCreate;
        }

        var promise = SB.select('agent_state', 'user_id=eq.' + uid + '&limit=1')
            .then(function (list) {
                if (list && list[0]) {
                    cache.currentUserState = list[0];
                    return list[0];
                }
                // مفيش → اعمل واحدة جديدة
                return createUserStateInternal();
            })
            .catch(function (e) {
                logErr('getUserState:', e);
                // ارجع default
                return {
                    id: null,
                    persona: 'mentor',
                    tone: 'friendly',
                    language: 'ar',
                    is_proactive: true,
                    preferences: {}
                };
            })
            .finally(function () {
                cache.pendingUserStateCreate = null;
            });

        cache.pendingUserStateCreate = promise;
        return promise;
    }

    function createUserStateInternal(defaults) {
        var uid = getUserId();
        if (!uid) return Promise.reject(new Error('مفيش مستخدم'));

        var payload = {
            user_id: uid,
            persona: (defaults && defaults.persona) || 'mentor',
            tone: (defaults && defaults.tone) || 'friendly',
            language: 'ar',
            is_proactive: true,
            preferences: {}
        };

        // upsert عشان نتجنب duplicate
        return SB.upsert('agent_state', payload, 'user_id')
            .then(function (result) {
                var state = Array.isArray(result) ? result[0] : result;
                cache.currentUserState = state;
                log('✅ حالة مستخدم جديدة');
                return state;
            })
            .catch(function (e) {
                logErr('createUserState:', e);
                throw e;
            });
    }

    function createUserState(defaults) {
        return createUserStateInternal(defaults);
    }

    function saveUserState(patch) {
        var uid = getUserId();
        if (!uid) return Promise.resolve(false);

        patch = patch || {};
        patch.updated_at = nowISO();

        return getUserState().then(function (state) {
            if (!state || !state.id) {
                return createUserStateInternal(patch);
            }
            return SB.update('agent_state', 'id=eq.' + state.id, patch)
                .then(function () {
                    cache.currentUserState = Object.assign({}, state, patch);
                    log('✅ تم تحديث حالة المستخدم');
                    return cache.currentUserState;
                });
        }).catch(function (e) {
            logErr('saveUserState:', e);
            return false;
        });
    }

    function markBriefingSent() {
        return saveUserState({ last_briefing_at: nowISO() });
    }

    function markReviewSent() {
        return saveUserState({ last_review_at: nowISO() });
    }

    // ============================================================
    // 4. INSIGHTS
    // ============================================================

    function saveInsight(insight) {
        var uid = getUserId();
        if (!uid) return Promise.reject(new Error('مفيش مستخدم'));
        if (!insight.type || !insight.title || !insight.content) {
            return Promise.reject(new Error('insight ناقص'));
        }

        var payload = {
            user_id: uid,
            type: insight.type,
            title: insight.title,
            content: insight.content,
            severity: insight.severity || 'info',
            data: insight.data || {},
            is_read: false
        };

        return SB.insert('agent_insights', payload)
            .then(function (result) {
                var saved = Array.isArray(result) ? result[0] : result;
                log('✅ تحليل جديد:', saved.title);
                return saved;
            })
            .catch(function (e) {
                logErr('saveInsight:', e);
                throw e;
            });
    }

    function loadInsights(options) {
        options = options || {};
        var uid = getUserId();
        if (!uid) return Promise.resolve([]);

        var query = 'user_id=eq.' + uid + '&order=created_at.desc&limit=' + (options.limit || 20);
        if (options.unreadOnly) query += '&is_read=eq.false';

        return SB.select('agent_insights', query)
            .then(function (list) {
                cache.insightsCache = list || [];
                return cache.insightsCache;
            })
            .catch(function (e) {
                logErr('loadInsights:', e);
                return [];
            });
    }

    function markInsightRead(insightId) {
        if (!insightId) return Promise.resolve(false);

        return SB.update('agent_insights', 'id=eq.' + insightId, { is_read: true })
            .then(function () {
                var item = cache.insightsCache.find(function (i) { return i.id === insightId; });
                if (item) item.is_read = true;
                return true;
            })
            .catch(function (e) {
                logErr('markInsightRead:', e);
                return false;
            });
    }

    function markAllInsightsRead() {
        var uid = getUserId();
        if (!uid) return Promise.resolve(false);

        return SB.update('agent_insights', 'user_id=eq.' + uid + '&is_read=eq.false', { is_read: true })
            .then(function () {
                cache.insightsCache.forEach(function (i) { i.is_read = true; });
                return true;
            })
            .catch(function (e) {
                logErr('markAllInsightsRead:', e);
                return false;
            });
    }

    function deleteInsight(insightId) {
        if (!insightId) return Promise.resolve(false);

        return SB.remove('agent_insights', 'id=eq.' + insightId)
            .then(function () {
                cache.insightsCache = cache.insightsCache.filter(function (i) { return i.id !== insightId; });
                return true;
            })
            .catch(function (e) {
                logErr('deleteInsight:', e);
                return false;
            });
    }

    function getUnreadInsightsCount() {
        return cache.insightsCache.filter(function (i) { return !i.is_read; }).length;
    }

    // ============================================================
    // 5. SUGGESTIONS
    // ============================================================

    function saveSuggestion(sug) {
        var uid = getUserId();
        if (!uid) return Promise.reject(new Error('مفيش مستخدم'));
        if (!sug.type || !sug.title) {
            return Promise.reject(new Error('اقتراح ناقص'));
        }

        var payload = {
            user_id: uid,
            type: sug.type,
            title: sug.title,
            description: sug.description || null,
            priority: sug.priority || 'medium',
            action_url: sug.action_url || null,
            action_data: sug.action_data || {},
            is_dismissed: false,
            is_completed: false,
            expires_at: sug.expires_at || null
        };

        return SB.insert('agent_suggestions', payload)
            .then(function (result) {
                var saved = Array.isArray(result) ? result[0] : result;
                log('✅ اقتراح جديد:', saved.title);
                return saved;
            })
            .catch(function (e) {
                logErr('saveSuggestion:', e);
                throw e;
            });
    }

    function loadSuggestions(options) {
        options = options || {};
        var uid = getUserId();
        if (!uid) return Promise.resolve([]);

        var query = 'user_id=eq.' + uid + '&order=created_at.desc&limit=' + (options.limit || 20);

        if (options.activeOnly !== false) {
            query += '&is_dismissed=eq.false&is_completed=eq.false';
        }

        return SB.select('agent_suggestions', query)
            .then(function (list) {
                var now = Date.now();
                var filtered = (list || []).filter(function (s) {
                    if (!s.expires_at) return true;
                    return new Date(s.expires_at).getTime() > now;
                });
                cache.suggestionsCache = filtered;
                return filtered;
            })
            .catch(function (e) {
                logErr('loadSuggestions:', e);
                return [];
            });
    }

    function dismissSuggestion(sugId) {
        if (!sugId) return Promise.resolve(false);

        return SB.update('agent_suggestions', 'id=eq.' + sugId, { is_dismissed: true })
            .then(function () {
                cache.suggestionsCache = cache.suggestionsCache.filter(function (s) { return s.id !== sugId; });
                log('✅ تم إلغاء الاقتراح');
                return true;
            })
            .catch(function (e) {
                logErr('dismissSuggestion:', e);
                return false;
            });
    }

    function completeSuggestion(sugId) {
        if (!sugId) return Promise.resolve(false);

        return SB.update('agent_suggestions', 'id=eq.' + sugId, { is_completed: true })
            .then(function () {
                cache.suggestionsCache = cache.suggestionsCache.filter(function (s) { return s.id !== sugId; });
                log('✅ تم إنهاء الاقتراح');
                return true;
            })
            .catch(function (e) {
                logErr('completeSuggestion:', e);
                return false;
            });
    }

    function deleteSuggestion(sugId) {
        if (!sugId) return Promise.resolve(false);

        return SB.remove('agent_suggestions', 'id=eq.' + sugId)
            .then(function () {
                cache.suggestionsCache = cache.suggestionsCache.filter(function (s) { return s.id !== sugId; });
                return true;
            })
            .catch(function (e) {
                logErr('deleteSuggestion:', e);
                return false;
            });
    }

    // ============================================================
    // 6. CONVERSATION ORCHESTRATOR
    // ============================================================

    function ensureConversation() {
        var uid = getUserId();
        if (!uid) return Promise.reject(new Error('مفيش مستخدم'));

        if (cache.currentConversationId) {
            return Promise.resolve(cache.currentConversationId);
        }

        var cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

        return SB.select(
            'agent_conversations',
            'user_id=eq.' + uid +
            '&is_archived=eq.false' +
            '&updated_at=gte.' + cutoff +
            '&order=updated_at.desc&limit=1'
        ).then(function (list) {
            if (list && list[0]) {
                cache.currentConversationId = list[0].id;
                log('✅ كمّلنا محادثة موجودة:', list[0].id);
                return list[0].id;
            }
            return createConversation().then(function (conv) {
                return conv.id;
            });
        }).catch(function (e) {
            logErr('ensureConversation:', e);
            return createConversation().then(function (conv) {
                return conv.id;
            });
        });
    }

    function startNewConversation(title) {
        cache.currentConversationId = null;
        return createConversation(title).then(function (conv) {
            return conv.id;
        });
    }

    function switchConversation(conversationId) {
        if (!conversationId) return Promise.resolve(false);
        cache.currentConversationId = conversationId;
        return loadMessages(conversationId).then(function () {
            return true;
        });
    }

    function autoTitleFromMessage(message) {
        if (!message) return 'محادثة جديدة';
        var text = String(message).trim().replace(/\s+/g, ' ');
        if (text.length <= 40) return text;
        return text.slice(0, 40) + '...';
    }

    // ============================================================
    // 7. MAINTENANCE
    // ============================================================

    function pruneOldConversations(daysOld) {
        daysOld = daysOld || 90;
        var uid = getUserId();
        if (!uid) return Promise.resolve(0);

        var cutoff = new Date(Date.now() - daysOld * 24 * 60 * 60 * 1000).toISOString();

        return SB.select(
            'agent_conversations',
            'user_id=eq.' + uid + '&updated_at=lt.' + cutoff + '&is_archived=eq.false'
        ).then(function (list) {
            if (!list || list.length === 0) return 0;

            return Promise.all(list.map(function (c) {
                return archiveConversation(c.id);
            })).then(function () {
                log('✅ أرشفنا', list.length, 'محادثة قديمة');
                return list.length;
            });
        }).catch(function (e) {
            logErr('pruneOldConversations:', e);
            return 0;
        });
    }

    function clearCache() {
        cache = {
            currentUser: null,
            currentConversationId: null,
            currentUserState: null,
            conversationsList: [],
            messagesCache: {},
            insightsCache: [],
            suggestionsCache: [],
            pendingUserStateCreate: null
        };
        log('✅ تم مسح الكاش');
    }

    // ============================================================
    // 8. STATS & EXPORT (جديد)
    // ============================================================

    /**
     * إحصائيات الوكيل
     */
    function getStats() {
        return {
            conversationsCount: cache.conversationsList.length,
            messagesCached: Object.keys(cache.messagesCache).reduce(function (sum, key) {
                return sum + cache.messagesCache[key].length;
            }, 0),
            insightsCount: cache.insightsCache.length,
            suggestionsCount: cache.suggestionsCache.length,
            unreadInsights: getUnreadInsightsCount(),
            hasUserState: !!cache.currentUserState,
            currentConversationId: cache.currentConversationId
        };
    }

    /**
     * تصدير كل بيانات الوكيل (JSON)
     */
    function exportAllData() {
        var uid = getUserId();
        if (!uid) return Promise.reject(new Error('مفيش مستخدم'));

        return Promise.all([
            SB.select('agent_conversations', 'user_id=eq.' + uid + '&order=created_at.desc'),
            SB.select('agent_messages', 'user_id=eq.' + uid + '&order=created_at.asc'),
            SB.select('agent_insights', 'user_id=eq.' + uid + '&order=created_at.desc'),
            SB.select('agent_suggestions', 'user_id=eq.' + uid + '&order=created_at.desc'),
            SB.select('agent_state', 'user_id=eq.' + uid + '&limit=1')
        ]).then(function (results) {
            return {
                exported_at: nowISO(),
                user_id: uid,
                conversations: results[0] || [],
                messages: results[1] || [],
                insights: results[2] || [],
                suggestions: results[3] || [],
                state: (results[4] && results[4][0]) || null
            };
        });
    }

    /**
     * مسح كل بيانات الوكيل للمستخدم
     */
    function clearAllForUser() {
        var uid = getUserId();
        if (!uid) return Promise.reject(new Error('مفيش مستخدم'));

        return Promise.all([
            SB.remove('agent_conversations', 'user_id=eq.' + uid).catch(function () {}),
            SB.remove('agent_messages', 'user_id=eq.' + uid).catch(function () {}),
            SB.remove('agent_insights', 'user_id=eq.' + uid).catch(function () {}),
            SB.remove('agent_suggestions', 'user_id=eq.' + uid).catch(function () {}),
            SB.remove('agent_state', 'user_id=eq.' + uid).catch(function () {})
        ]).then(function () {
            clearCache();
            log('✅ تم مسح كل بيانات الوكيل');
            return true;
        });
    }

    // ============================================================
    // EXPORT
    // ============================================================
    Nezamko.AgentStorage = {
        // Conversations
        createConversation: createConversation,
        loadConversations: loadConversations,
        getConversation: getConversation,
        updateConversationTitle: updateConversationTitle,
        touchConversation: touchConversation,
        archiveConversation: archiveConversation,
        deleteConversation: deleteConversation,

        // Messages
        saveMessage: saveMessage,
        loadMessages: loadMessages,
        clearMessages: clearMessages,

        // User State
        getUserState: getUserState,
        createUserState: createUserState,
        saveUserState: saveUserState,
        markBriefingSent: markBriefingSent,
        markReviewSent: markReviewSent,

        // Insights
        saveInsight: saveInsight,
        loadInsights: loadInsights,
        markInsightRead: markInsightRead,
        markAllInsightsRead: markAllInsightsRead,
        deleteInsight: deleteInsight,
        getUnreadInsightsCount: getUnreadInsightsCount,

        // Suggestions
        saveSuggestion: saveSuggestion,
        loadSuggestions: loadSuggestions,
        dismissSuggestion: dismissSuggestion,
        completeSuggestion: completeSuggestion,
        deleteSuggestion: deleteSuggestion,

        // Orchestrator
        ensureConversation: ensureConversation,
        startNewConversation: startNewConversation,
        switchConversation: switchConversation,
        autoTitleFromMessage: autoTitleFromMessage,

        // Maintenance
        pruneOldConversations: pruneOldConversations,
        clearCache: clearCache,

        // Stats & Export
        getStats: getStats,
        exportAllData: exportAllData,
        clearAllForUser: clearAllForUser,

        // Debug
        getCache: function () { return cache; },
        getCurrentConversationId: function () { return cache.currentConversationId; }
    };

    console.log('✅ Agent Storage v2.0 loaded');

})();