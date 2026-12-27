/* ============================================================
   نظامكو - Core JavaScript v6.0 PRO
   app.js — Complete & Fixed
   ✅ إصلاح كل المشاكل + تحسينات أمنية + Debug tools
   ============================================================ */

(function () {
    'use strict';

    window.Nezamko = window.Nezamko || {};
    console.log('✅ Nezamko v6.0 PRO loading...');

    // ============================================================
    // 1. ENVIRONMENT DETECTION
    // ============================================================
    var ENV = {
        isFileProtocol: window.location.protocol === 'file:',
        isLocalhost: window.location.hostname === 'localhost' ||
                     window.location.hostname === '127.0.0.1',
        isHttps: window.location.protocol === 'https:',
        hasCryptoSubtle: !!(window.crypto && window.crypto.subtle && window.crypto.subtle.digest),
        hasTextEncoder: typeof TextEncoder !== 'undefined',
        hasCrypto: !!window.crypto,
        hasRandomValues: !!(window.crypto && window.crypto.getRandomValues)
    };

    console.log('═══════════════════════════════════════');
    console.log('🌐 Environment Detection');
    console.log('═══════════════════════════════════════');
    console.log('Protocol:', window.location.protocol);
    console.log('Hostname:', window.location.hostname);
    console.log('File:// mode:', ENV.isFileProtocol);
    console.log('Localhost mode:', ENV.isLocalhost);
    console.log('HTTPS mode:', ENV.isHttps);
    console.log('crypto available:', ENV.hasCrypto);
    console.log('crypto.subtle available:', ENV.hasCryptoSubtle);
    console.log('TextEncoder available:', ENV.hasTextEncoder);
    console.log('SHA-256 mode:', (ENV.hasCryptoSubtle && ENV.hasTextEncoder) ? 'AVAILABLE ✅' : 'FALLBACK ⚠️');
    console.log('═══════════════════════════════════════');

    // ============================================================
    // 2. CONFIG
    // ============================================================
    window.Nezamko.config = {
        SUPABASE_URL: 'https://pzbxjtlqbpzdohixscrl.supabase.co',
        SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InB6YnhqdGxxYnB6ZG9oaXhzY3JsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTE4NDQ3NDAsImV4cCI6MjEwNzQyMDc0MH0.kV1bSXedayMdlD4sEePsrXns9GbINHib7Y7tBOeewl0',
        SESSION_KEY: 'nezamko_session',
        USER_KEY: 'nezamko_user',
        THEME_KEY: 'nezamko_theme',
        REMEMBER_KEY: 'nezamko_remembered_user',
        SIDEBAR_KEY: 'nezamko_sidebar_collapsed',
        RATE_LIMIT_KEY: 'nezamko_rate_limit',
        LOCKOUT_KEY: 'nezamko_lockout',
        MAX_LOGIN_ATTEMPTS: 5,
        LOCKOUT_MINUTES: 15,
        SESSION_DAYS: 30
    };

    var cfg = window.Nezamko.config;

    // ============================================================
    // 3. HELPERS
    // ============================================================
    var Helpers = {
        $: function (sel, ctx) { return (ctx || document).querySelector(sel); },
        $$: function (sel, ctx) { return Array.prototype.slice.call((ctx || document).querySelectorAll(sel)); },

        escapeHtml: function (str) {
            if (str == null) return '';
            return String(str)
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;')
                .replace(/'/g, '&#039;');
        },

        todayISO: function () {
            var d = new Date();
            return d.getFullYear() + '-' +
                   String(d.getMonth() + 1).padStart(2, '0') + '-' +
                   String(d.getDate()).padStart(2, '0');
        },

        formatDate: function (date) {
            if (!date) return '';
            var d = new Date(date);
            if (isNaN(d.getTime())) return '';
            var m = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
                     'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
            return d.getDate() + ' ' + m[d.getMonth()] + ' ' + d.getFullYear();
        },

        formatDateShort: function (date) {
            if (!date) return '';
            var d = new Date(date);
            if (isNaN(d.getTime())) return '';
            return d.getDate() + '/' + (d.getMonth() + 1);
        },

        debounce: function (fn, wait) {
            wait = wait || 300;
            var t;
            return function () {
                var args = arguments, ctx = this;
                clearTimeout(t);
                t = setTimeout(function () { fn.apply(ctx, args); }, wait);
            };
        },

        throttle: function (fn, wait) {
            wait = wait || 200;
            var last = 0;
            return function () {
                var now = Date.now();
                if (now - last >= wait) {
                    last = now;
                    fn.apply(this, arguments);
                }
            };
        },

        // ✅ جديد: تنضيف شامل للنصوص
        clean: function (str) {
            if (str == null) return '';
            return String(str).trim().replace(/\s+/g, ' ');
        }
    };

    window.Nezamko.Helpers = Helpers;

    // ============================================================
    // 4. HASH PASSWORD — v3.0 (مع دعم كامل)
    // ============================================================

    /**
     * Fallback hash (لو crypto.subtle مش متاح)
     */
    function fallbackHash(str) {
        var h1 = 0xdeadbeef, h2 = 0x41c6ce57;
        for (var i = 0; i < str.length; i++) {
            var ch = str.charCodeAt(i);
            h1 = Math.imul(h1 ^ ch, 2654435761);
            h2 = Math.imul(h2 ^ ch, 1597334677);
        }
        h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
        h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
        h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
        h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
        var result = 4294967296 * (2097151 & h2) + (h1 >>> 0);
        return 'fb_' + result.toString(16).padStart(16, '0') + '_' + str.length.toString(16);
    }

    /**
     * SHA-256 hash
     */
    function sha256Hash(input) {
        if (!ENV.hasCryptoSubtle || !ENV.hasTextEncoder) {
            return Promise.reject(new Error('SHA-256 not available'));
        }
        var buf = new TextEncoder().encode(input);
        return window.crypto.subtle.digest('SHA-256', buf)
            .then(function (hashBuf) {
                return Array.from(new Uint8Array(hashBuf))
                    .map(function (b) { return b.toString(16).padStart(2, '0'); })
                    .join('');
            });
    }

    /**
     * hashPassword v3.0
     */
    function hashPassword(password) {
        if (password == null) {
            return Promise.reject(new Error('كلمة السر فاضية'));
        }

        var cleanPassword = String(password).trim();
        var input = 'nezamko::' + cleanPassword;

        // جرب SHA-256 الأول
        if (ENV.hasCryptoSubtle && ENV.hasTextEncoder) {
            return sha256Hash(input)
                .then(function (hash) {
                    return hash;
                })
                .catch(function () {
                    return fallbackHash(input);
                });
        }

        return Promise.resolve(fallbackHash(input));
    }

    /**
     * hashPasswordBoth — يولّد الاتنين
     */
    function hashPasswordBoth(password) {
        if (password == null) return Promise.resolve({ sha256: null, fallback: null });

        var cleanPassword = String(password).trim();
        var input = 'nezamko::' + cleanPassword;

        var fb = fallbackHash(input);
        var shaPromise = (ENV.hasCryptoSubtle && ENV.hasTextEncoder)
            ? sha256Hash(input).catch(function () { return null; })
            : Promise.resolve(null);

        return shaPromise.then(function (sha) {
            return { sha256: sha, fallback: fb };
        });
    }

    /**
     * comparePassword — يقارن باسورد مع hash محفوظ (محسّن)
     */
    function comparePassword(password, storedHash) {
        if (!password || !storedHash) {
            return Promise.resolve(false);
        }

        var cleanPassword = String(password).trim();
        var stored = String(storedHash).trim();

        // لو الـ stored مش hash صالح (باسورد plaintext قديم)
        if (stored.length < 20 && stored.indexOf('fb_') !== 0) {
            return Promise.resolve(stored === cleanPassword);
        }

        // لو الـ stored يبدأ بـ fb_ → fallbackHash
        if (stored.indexOf('fb_') === 0) {
            var input = 'nezamko::' + cleanPassword;
            var computed = fallbackHash(input);
            return Promise.resolve(computed === stored);
        }

        // لو الـ stored SHA-256 (64 حرف hex)
        if (stored.length === 64 && /^[a-f0-9]+$/i.test(stored)) {
            return hashPassword(cleanPassword).then(function (computed) {
                return computed === stored;
            });
        }

        // احتياطي: جرب الاتنين
        return hashPassword(cleanPassword).then(function (computed) {
            if (computed === stored) return true;
            var input = 'nezamko::' + cleanPassword;
            return fallbackHash(input) === stored;
        });
    }

    // ============================================================
    // 5. PASSWORD STRENGTH CHECKER — جديد
    // ============================================================
    var PasswordChecker = {
        check: function (password) {
            if (!password) {
                return { score: 0, label: 'فاضي', color: '#EF4444', valid: false };
            }

            var pwd = String(password);
            var score = 0;

            if (pwd.length >= 6) score++;
            if (pwd.length >= 10) score++;
            if (pwd.length >= 14) score++;

            if (/[a-z]/.test(pwd)) score++;
            if (/[A-Z]/.test(pwd)) score++;
            if (/[0-9]/.test(pwd)) score++;
            if (/[^a-zA-Z0-9]/.test(pwd)) score++;

            var label, color;
            if (score <= 2) { label = 'ضعيفة جدًا'; color = '#EF4444'; }
            else if (score <= 4) { label = 'ضعيفة'; color = '#F59E0B'; }
            else if (score <= 5) { label = 'متوسطة'; color = '#3B82F6'; }
            else if (score <= 6) { label = 'قوية'; color = '#10B981'; }
            else { label = 'قوية جدًا'; color = '#059669'; }

            return {
                score: score,
                label: label,
                color: color,
                valid: pwd.length >= 6,
                percent: Math.min(100, (score / 7) * 100)
            };
        }
    };

    window.Nezamko.PasswordChecker = PasswordChecker;

    // ============================================================
    // 6. SB (Supabase) — محسّن
    // ============================================================
    var SB = {
        baseUrl: cfg.SUPABASE_URL + '/rest/v1',
        headers: {
            'apikey': cfg.SUPABASE_ANON_KEY,
            'Authorization': 'Bearer ' + cfg.SUPABASE_ANON_KEY,
            'Content-Type': 'application/json',
            'Prefer': 'return=representation'
        },

        request: function (method, table, path, body, extraHeaders) {
            path = path || '';
            var url = this.baseUrl + '/' + table + (path ? '?' + path : '');
            var headers = Object.assign({}, this.headers, extraHeaders || {});
            var opts = { method: method, headers: headers };
            if (body) opts.body = JSON.stringify(body);

            return fetch(url, opts).then(function (res) {
                // ✅ معالجة 404 بشكل خاص
                if (res.status === 404) {
                    return null;
                }

                if (!res.ok) {
                    return res.text().then(function (errText) {
                        var err = new Error('[' + res.status + '] ' + (errText || res.statusText));
                        err.status = res.status;
                        err.body = errText;
                        throw err;
                    });
                }

                if (res.status === 204) return null;

                return res.text().then(function (text) {
                    if (!text) return null;
                    try {
                        return JSON.parse(text);
                    } catch (e) {
                        return text;
                    }
                });
            });
        },

        select: function (t, p) { return this.request('GET', t, p || ''); },
        insert: function (t, d) { return this.request('POST', t, '', d); },
        update: function (t, f, d) { return this.request('PATCH', t, f, d); },
        remove: function (t, f) {
            return this.request('DELETE', t, f, { 'Prefer': 'return=minimal' });
        },
        upsert: function (t, d, c) {
            return this.request('POST', t, c ? 'on_conflict=' + c : '', d,
                { 'Prefer': 'resolution=merge-duplicates,return=representation' });
        }
    };

    window.Nezamko.SB = SB;

    // ============================================================
    // 7. STORAGE — محسّن
    // ============================================================
    var Storage = {
        MAX_FILE_SIZE: 10 * 1024 * 1024, // 10 MB

        upload: function (bucket, path, file, options) {
            options = options || {};

            // ✅ تحقق من الحجم
            if (file && file.size && file.size > this.MAX_FILE_SIZE) {
                return Promise.reject(new Error(
                    'الملف كبير أوي — الحد الأقصى ' +
                    (this.MAX_FILE_SIZE / 1024 / 1024) + ' ميجا'
                ));
            }

            var url = cfg.SUPABASE_URL + '/storage/v1/object/' + bucket + '/' + path;
            return fetch(url, {
                method: 'POST',
                headers: {
                    'apikey': cfg.SUPABASE_ANON_KEY,
                    'Authorization': 'Bearer ' + cfg.SUPABASE_ANON_KEY,
                    'x-upsert': options.upsert === false ? 'false' : 'true',
                    'Content-Type': file.type || 'application/octet-stream'
                },
                body: file
            }).then(function (res) {
                if (!res.ok) {
                    return res.text().then(function (errText) {
                        throw new Error('Upload failed (' + res.status + '): ' + errText);
                    });
                }
                return {
                    publicUrl: cfg.SUPABASE_URL + '/storage/v1/object/public/' + bucket + '/' + path,
                    path: path
                };
            });
        },

        remove: function (bucket, path) {
            var url = cfg.SUPABASE_URL + '/storage/v1/object/' + bucket + '/' + path;
            return fetch(url, {
                method: 'DELETE',
                headers: {
                    'apikey': cfg.SUPABASE_ANON_KEY,
                    'Authorization': 'Bearer ' + cfg.SUPABASE_ANON_KEY
                }
            }).then(function (res) { return res.ok || res.status === 404; });
        },

        getPublicUrl: function (bucket, path) {
            return cfg.SUPABASE_URL + '/storage/v1/object/public/' + bucket + '/' + path;
        }
    };

    window.Nezamko.Storage = Storage;

    // ============================================================
    // 8. RATE LIMITER — جديد
    // ============================================================
    var RateLimiter = {
        check: function (key) {
            try {
                var raw = localStorage.getItem(cfg.RATE_LIMIT_KEY);
                var data = raw ? JSON.parse(raw) : {};
                var now = Date.now();

                if (!data[key]) {
                    data[key] = { attempts: [], lockout_until: 0 };
                }

                var entry = data[key];

                // لو في lockout
                if (entry.lockout_until && now < entry.lockout_until) {
                    var remaining = Math.ceil((entry.lockout_until - now) / 1000);
                    return {
                        allowed: false,
                        remaining: remaining,
                        message: 'الحساب مقفول مؤقتًا — استنى ' + Math.ceil(remaining / 60) + ' دقيقة'
                    };
                }

                // نضّف المحاولات القديمة (أكتر من 15 دقيقة)
                var cutoff = now - (cfg.LOCKOUT_MINUTES * 60 * 1000);
                entry.attempts = entry.attempts.filter(function (t) { return t > cutoff; });

                // تحقق من الحد
                if (entry.attempts.length >= cfg.MAX_LOGIN_ATTEMPTS) {
                    entry.lockout_until = now + (cfg.LOCKOUT_MINUTES * 60 * 1000);
                    localStorage.setItem(cfg.RATE_LIMIT_KEY, JSON.stringify(data));
                    return {
                        allowed: false,
                        remaining: cfg.LOCKOUT_MINUTES * 60,
                        message: 'عدد المحاولات كبير — الحساب مقفول ' + cfg.LOCKOUT_MINUTES + ' دقيقة'
                    };
                }

                return { allowed: true };
            } catch (e) {
                return { allowed: true };
            }
        },

        recordFailure: function (key) {
            try {
                var raw = localStorage.getItem(cfg.RATE_LIMIT_KEY);
                var data = raw ? JSON.parse(raw) : {};
                var now = Date.now();

                if (!data[key]) {
                    data[key] = { attempts: [], lockout_until: 0 };
                }

                data[key].attempts.push(now);
                localStorage.setItem(cfg.RATE_LIMIT_KEY, JSON.stringify(data));
            } catch (e) {}
        },

        reset: function (key) {
            try {
                var raw = localStorage.getItem(cfg.RATE_LIMIT_KEY);
                var data = raw ? JSON.parse(raw) : {};
                delete data[key];
                localStorage.setItem(cfg.RATE_LIMIT_KEY, JSON.stringify(data));
            } catch (e) {}
        }
    };

    window.Nezamko.RateLimiter = RateLimiter;

    // ============================================================
    // 9. AUTH v6.0 — مع إصلاح كل المشاكل
    // ============================================================
    var Auth = {
        _user: null,

        // --------------------------------------------------------
        // GET USER
        // --------------------------------------------------------
        getUser: function () {
            if (this._user) return this._user;
            try {
                var raw = localStorage.getItem(cfg.USER_KEY);
                if (raw) {
                    this._user = JSON.parse(raw);
                    return this._user;
                }
            } catch (e) {}
            return null;
        },

        setUser: function (user) {
            this._user = user;
            try {
                if (user) {
                    var safe = Object.assign({}, user);
                    delete safe.password_hash;
                    localStorage.setItem(cfg.USER_KEY, JSON.stringify(safe));
                } else {
                    localStorage.removeItem(cfg.USER_KEY);
                }
            } catch (e) {}
        },

        // --------------------------------------------------------
        // SESSION
        // --------------------------------------------------------
        getSession: function () {
            try {
                var raw = localStorage.getItem(cfg.SESSION_KEY);
                return raw ? JSON.parse(raw) : null;
            } catch (e) { return null; }
        },

        setSession: function (s) {
            try {
                if (s) localStorage.setItem(cfg.SESSION_KEY, JSON.stringify(s));
                else localStorage.removeItem(cfg.SESSION_KEY);
            } catch (e) {}
        },

        isLoggedIn: function () {
            var s = this.getSession();
            if (!s || !s.token || !s.user_id) return false;

            // ✅ تحقق من الانتهاء
            if (s.expires_at) {
                var expTime = new Date(s.expires_at).getTime();
                if (isNaN(expTime) || Date.now() >= expTime) {
                    this.logout();
                    return false;
                }
            }
            return true;
        },

        requireAuth: function () {
            if (!this.isLoggedIn()) {
                window.location.replace('login.html');
                return false;
            }
            return true;
        },

        // --------------------------------------------------------
        // TOKEN
        // --------------------------------------------------------
        _genToken: function () {
            var arr = new Uint8Array(32);
            if (ENV.hasRandomValues) {
                window.crypto.getRandomValues(arr);
            } else {
                for (var i = 0; i < arr.length; i++) {
                    arr[i] = Math.floor(Math.random() * 256);
                }
            }
            return Array.from(arr).map(function (b) {
                return b.toString(16).padStart(2, '0');
            }).join('');
        },

        // --------------------------------------------------------
        // LOGIN v6.0 — مع Rate Limiting
        // --------------------------------------------------------
        login: function (username, password, remember) {
            var self = this;

            if (!username || !password) {
                return Promise.reject(new Error('اكتب اسم المستخدم وكلمة السر'));
            }

            var cleanUsername = Helpers.clean(username);
            var cleanIdentifier = cleanUsername.toLowerCase();
            var cleanPassword = String(password).trim();

            // ✅ Rate Limiting
            var rateKey = 'login:' + cleanIdentifier;
            var rateCheck = RateLimiter.check(rateKey);
            if (!rateCheck.allowed) {
                return Promise.reject(new Error(rateCheck.message));
            }

            console.log('');
            console.log('═══════════════════════════════════════');
            console.log('🔐 LOGIN START');
            console.log('═══════════════════════════════════════');
            console.log('Username:', cleanUsername);
            console.log('Password length:', cleanPassword.length);
            console.log('Remember:', !!remember);
            console.log('');

            // 1) ولّد hash
            return hashPassword(cleanPassword).then(function (passwordHash) {
                console.log('🔑 Generated hash:', passwordHash.substring(0, 16) + '...');
                console.log('   Type:', passwordHash.indexOf('fb_') === 0 ? 'fallbackHash' : 'SHA-256');
                console.log('');

                // 2) جيب المستخدم (بالـ email أو username)
                var query = cleanIdentifier.indexOf('@') !== -1
                    ? 'email=ilike.' + encodeURIComponent(cleanIdentifier) + '&select=*&limit=1'
                    : 'username=ilike.' + encodeURIComponent(cleanIdentifier) + '&select=*&limit=1';

                return SB.select('users', query).then(function (users) {
                    if (!users || users.length === 0) {
                        RateLimiter.recordFailure(rateKey);
                        throw new Error('اسم المستخدم أو كلمة السر غلط');
                    }

                    var user = users[0];
                    var storedHash = user.password_hash || '';

                    console.log('✅ المستخدم موجود:');
                    console.log('   ID:', user.id);
                    console.log('   Email:', user.email);
                    console.log('   Username:', user.username);
                    console.log('   Stored hash type:', storedHash.indexOf('fb_') === 0 ? 'fallbackHash' : 'SHA-256');
                    console.log('');

                    // 3) قارن
                    return comparePassword(cleanPassword, storedHash).then(function (match) {
                        if (!match) {
                            RateLimiter.recordFailure(rateKey);
                            console.log('❌ Hash mismatch');

                            // 🔄 Migration
                            return hashPasswordBoth(cleanPassword).then(function (both) {
                                var trySha = both.sha256 && both.sha256 === storedHash;
                                var tryFb = both.fallback && both.fallback === storedHash;

                                if (trySha || tryFb) {
                                    console.log('✅ Migration: updating hash');
                                    return SB.update('users', 'id=eq.' + user.id, {
                                        password_hash: passwordHash,
                                        updated_at: new Date().toISOString()
                                    }).catch(function () {}).then(function () {
                                        RateLimiter.reset(rateKey);
                                        return proceedLogin(user);
                                    });
                                }

                                throw new Error('اسم المستخدم أو كلمة السر غلط');
                            });
                        }

                        console.log('✅ Password MATCH!');
                        RateLimiter.reset(rateKey);
                        return proceedLogin(user);
                    });
                });
            }).then(function (result) {
                console.log('');
                console.log('✅ LOGIN SUCCESS');
                console.log('═══════════════════════════════════════');
                console.log('');
                return result;
            }).catch(function (e) {
                console.log('');
                console.log('❌ LOGIN FAILED:', e.message);
                console.log('═══════════════════════════════════════');
                console.log('');
                throw e;
            });

            // ------------------------------------------------------
            function proceedLogin(user) {
                var token = self._genToken();
                var expiresAt = new Date(Date.now() + cfg.SESSION_DAYS * 24 * 60 * 60 * 1000).toISOString();
                var session = { user_id: user.id, token: token, expires_at: expiresAt };

                return SB.insert('sessions', session)
                    .catch(function () { return session; })
                    .then(function () {
                        self.setSession(session);

                        var safeUser = Object.assign({}, user);
                        delete safeUser.password_hash;
                        self.setUser(safeUser);

                        if (remember) {
                            localStorage.setItem(cfg.REMEMBER_KEY, cleanUsername);
                        } else {
                            localStorage.removeItem(cfg.REMEMBER_KEY);
                        }

                        return { user: safeUser, session: session };
                    });
            }
        },

        // --------------------------------------------------------
        // REGISTER v6.0
        // --------------------------------------------------------
        register: function (data) {
            var self = this;

            if (!data.username || !data.email || !data.password) {
                return Promise.reject(new Error('بيانات ناقصة'));
            }

            var cleanUsername = Helpers.clean(data.username);
            var cleanEmail = String(data.email).trim().toLowerCase();
            var cleanPassword = String(data.password).trim();

            console.log('');
            console.log('═══════════════════════════════════════');
            console.log('📝 REGISTER START');
            console.log('═══════════════════════════════════════');
            console.log('Username:', cleanUsername);
            console.log('Email:', cleanEmail);
            console.log('Password length:', cleanPassword.length);
            console.log('');

            // Validation
            if (cleanPassword.length < 6) {
                return Promise.reject(new Error('كلمة السر 6 حروف على الأقل'));
            }

            if (cleanUsername.length < 3) {
                return Promise.reject(new Error('اسم المستخدم 3 حروف على الأقل'));
            }

            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
                return Promise.reject(new Error('الإيميل مش صالح'));
            }

            // 1) Check duplicates
            return SB.select('users', 'username=eq.' + encodeURIComponent(cleanUsername) + '&limit=1')
                .then(function (existing) {
                    if (existing && existing.length > 0) {
                        throw new Error('اسم المستخدم ده مستخدم بالفعل');
                    }
                    return SB.select('users', 'email=eq.' + encodeURIComponent(cleanEmail) + '&limit=1');
                })
                .then(function (existing) {
                    if (existing && existing.length > 0) {
                        throw new Error('الإيميل ده مستخدم بالفعل');
                    }
                    return hashPassword(cleanPassword);
                })
                .then(function (passwordHash) {
                    var newUser = {
                        full_name: data.full_name || null,
                        username: cleanUsername,
                        email: cleanEmail,
                        password_hash: passwordHash,
                        avatar_url: data.avatar_url || null,
                        daily_goal_hours: 4,
                        weekly_goal_hours: 25,
                        xp: 0,
                        level: 1
                    };

                    return SB.insert('users', newUser);
                })
                .then(function (result) {
                    var user = Array.isArray(result) ? result[0] : result;
                    if (!user) throw new Error('فشل إنشاء الحساب');

                    var token = self._genToken();
                    var expiresAt = new Date(Date.now() + cfg.SESSION_DAYS * 24 * 60 * 60 * 1000).toISOString();
                    var session = { user_id: user.id, token: token, expires_at: expiresAt };

                    return SB.insert('sessions', session)
                        .catch(function () { return session; })
                        .then(function () {
                            self.setSession(session);

                            var safeUser = Object.assign({}, user);
                            delete safeUser.password_hash;
                            self.setUser(safeUser);

                            console.log('✅ REGISTER SUCCESS');
                            return { user: safeUser, session: session };
                        });
                })
                .catch(function (e) {
                    console.log('❌ REGISTER FAILED:', e.message);
                    throw e;
                });
        },

        // --------------------------------------------------------
        // REFRESH USER
        // --------------------------------------------------------
        refreshUser: function () {
            var self = this;
            var u = this.getUser();
            if (!u || !u.id) return Promise.resolve(null);

            return SB.select('users', 'id=eq.' + u.id + '&select=*&limit=1')
                .then(function (users) {
                    if (users && users[0]) {
                        var safeUser = Object.assign({}, users[0]);
                        delete safeUser.password_hash;
                        self.setUser(safeUser);
                        return safeUser;
                    }
                    return u;
                })
                .catch(function () { return u; });
        },

        // --------------------------------------------------------
        // LOGOUT
        // --------------------------------------------------------
        logout: function () {
            this._user = null;
            try {
                localStorage.removeItem(cfg.USER_KEY);
                localStorage.removeItem(cfg.SESSION_KEY);
            } catch (e) {}
        },

        // --------------------------------------------------------
        // CHANGE PASSWORD
        // --------------------------------------------------------
        changePassword: function (currentPassword, newPassword) {
            var user = this.getUser();
            if (!user || !user.id) {
                return Promise.reject(new Error('مفيش مستخدم مسجّل'));
            }

            if (!currentPassword || !newPassword) {
                return Promise.reject(new Error('اكتب كلمة السر الحالية والجديدة'));
            }

            if (String(newPassword).trim().length < 6) {
                return Promise.reject(new Error('كلمة السر الجديدة 6 حروف على الأقل'));
            }

            return SB.select('users', 'id=eq.' + user.id + '&select=id,password_hash&limit=1')
                .then(function (users) {
                    if (!users || !users[0]) {
                        throw new Error('المستخدم مش موجود');
                    }

                    return comparePassword(currentPassword, users[0].password_hash)
                        .then(function (match) {
                            if (!match) {
                                throw new Error('كلمة السر الحالية غلط');
                            }
                            return hashPassword(newPassword);
                        });
                })
                .then(function (newHash) {
                    return SB.update('users', 'id=eq.' + user.id, {
                        password_hash: newHash,
                        updated_at: new Date().toISOString()
                    });
                })
                .then(function () {
                    console.log('✅ Password changed successfully');
                    return true;
                });
        }
    };

    // ✅ تصدير كل الدوال
    Auth.hashPassword = hashPassword;
    Auth.fallbackHash = fallbackHash;
    Auth.comparePassword = comparePassword;
    Auth.hashPasswordBoth = hashPasswordBoth;
    Auth.ENV = ENV;

    window.Nezamko.Auth = Auth;

    // ============================================================
    // 10. TOAST
    // ============================================================
    var Toast = {
        container: null,

        _ensure: function () {
            if (this.container && document.body.contains(this.container)) return;
            this.container = document.createElement('div');
            this.container.style.cssText =
                'position:fixed;top:80px;inset-inline-end:20px;z-index:99999;' +
                'display:flex;flex-direction:column;gap:10px;pointer-events:none;';
            document.body.appendChild(this.container);
        },

        show: function (message, type, title, duration) {
            type = type || 'info';
            duration = duration || 3500;
            this._ensure();

            var colors = {
                success: '#10B981',
                error: '#EF4444',
                warning: '#F59E0B',
                info: '#3B82F6'
            };
            var icons = {
                success: '✅',
                error: '❌',
                warning: '⚠️',
                info: 'ℹ️'
            };
            var color = colors[type] || colors.info;

            var toast = document.createElement('div');
            toast.style.cssText =
                'display:flex;align-items:center;gap:12px;padding:14px 18px;' +
                'min-width:280px;max-width:380px;background:#1E293B;' +
                'border:1px solid ' + color + '40;' +
                'border-inline-start:4px solid ' + color + ';' +
                'border-radius:12px;' +
                'box-shadow:0 10px 30px rgba(0,0,0,0.3);' +
                'color:#F1F5F9;font-family:Cairo,sans-serif;font-size:14px;' +
                'pointer-events:auto;transform:translateX(120%);' +
                'transition:transform 0.4s cubic-bezier(0.68,-0.55,0.265,1.55);';

            var html = '<span style="font-size:20px;flex-shrink:0;">' + (icons[type] || 'ℹ️') + '</span>';
            html += '<div style="flex:1;min-width:0;">';
            if (title) {
                html += '<div style="font-weight:800;margin-bottom:2px;color:' + color + ';">' +
                        Helpers.escapeHtml(title) + '</div>';
            }
            html += '<div style="line-height:1.5;">' + Helpers.escapeHtml(message) + '</div></div>';
            toast.innerHTML = html;

            this.container.appendChild(toast);
            setTimeout(function () { toast.style.transform = 'translateX(0)'; }, 10);
            setTimeout(function () {
                toast.style.transform = 'translateX(120%)';
                setTimeout(function () {
                    if (toast.parentNode) toast.remove();
                }, 400);
            }, duration);
        },

        success: function (m, t) { this.show(m, 'success', t); },
        error: function (m, t) { this.show(m, 'error', t); },
        warning: function (m, t) { this.show(m, 'warning', t); },
        info: function (m, t) { this.show(m, 'info', t); }
    };

    window.Nezamko.Toast = Toast;

    // ============================================================
    // 11. THEME
    // ============================================================
    var Theme = {
        init: function () {
            this.apply(localStorage.getItem(cfg.THEME_KEY) || 'dark');
        },

        apply: function (theme) {
            var html = document.documentElement;
            if (theme === 'light') html.setAttribute('data-theme', 'light');
            else html.removeAttribute('data-theme');
            try {
                localStorage.setItem(cfg.THEME_KEY, theme);
            } catch (e) {}
        },

        toggle: function () {
            var current = document.documentElement.hasAttribute('data-theme') ? 'light' : 'dark';
            this.apply(current === 'light' ? 'dark' : 'light');
            return current === 'light' ? 'dark' : 'light';
        },

        get: function () {
            return localStorage.getItem(cfg.THEME_KEY) || 'dark';
        }
    };

    window.Nezamko.Theme = Theme;

    // ============================================================
    // 12. XP
    // ============================================================
    var XP = {
        REWARDS: {
            task_completed: 10,
            habit_completed: 5,
            goal_created: 5,
            goal_completed: 50,
            daily_review: 10,
            journal_entry: 5,
            pomodoro_completed: 15,
            routine_completed: 3,
            block_created: 2
        },

        progress: function (xp) {
            xp = xp || 0;
            var level = Math.floor(xp / 100) + 1;
            var current = xp % 100;
            return {
                level: level,
                percent: current,
                current: current,
                needed: 100,
                remaining: 100 - current
            };
        },

        add: function (amount, reason) {
            var user = Auth.getUser();
            if (!user) return Promise.resolve(null);

            var newXP = (user.xp || 0) + amount;
            var newLevel = Math.floor(newXP / 100) + 1;

            return SB.update('users', 'id=eq.' + user.id, {
                xp: newXP,
                level: newLevel,
                updated_at: new Date().toISOString()
            }).then(function () {
                user.xp = newXP;
                user.level = newLevel;
                Auth.setUser(user);
                return { xp: newXP, level: newLevel };
            }).catch(function () { return null; });
        },

        reward: function (key) {
            return this.add(this.REWARDS[key] || 5, key);
        }
    };

    window.Nezamko.XP = XP;

    // ============================================================
    // 13. MOTIVATION
    // ============================================================
    var Motivation = {
        quotes: {
            taskComplete: [
                'برافو عليك! خلصت مهمة. 🎉',
                'شغل جميل! كمّل كده. 💪',
                'إنجاز جديد في سجلك! 🏆',
                'خطوة في الاتجاه الصح. ✅'
            ],
            default: [
                'النجاح هو مجموع جهود صغيرة تتكرر يومياً',
                'متبصش للورا، بص قدام واستمر',
                'انت أقوى من اللي بتظن'
            ],
            taskStart: [
                'يلا نبدأ، أول خطوة أهم خطوة!',
                'التركيز دقيقتين بس، وبعدها هتكمل',
                'إنت أقوى من التسويف'
            ]
        },

        random: function (cat) {
            var list = this.quotes[cat] || this.quotes.default;
            return list[Math.floor(Math.random() * list.length)];
        },

        contextual: function (ctx) {
            ctx = ctx || {};
            if (ctx.completedToday >= 5) return 'ماشاء الله، يوم منتج جداً! 🌟';
            if (ctx.streak >= 7) return 'Streak ' + ctx.streak + ' يوم — رهيب! 🔥';
            return this.random('default');
        },

        celebrate: function (msg) {
            Toast.success(msg || 'برافو عليك! 🎉', '🎊');
        }
    };

    window.Nezamko.Motivation = Motivation;

    // ============================================================
    // 14. MODAL
    // ============================================================
    var Modal = {
        confirm: function (message, title, okText, cancelText) {
            return new Promise(function (resolve) {
                var backdrop = document.createElement('div');
                backdrop.className = 'modal-backdrop';
                backdrop.style.cssText =
                    'position:fixed;inset:0;background:rgba(15,23,42,0.75);' +
                    'backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);' +
                    'z-index:99999;display:flex;align-items:center;justify-content:center;' +
                    'padding:16px;animation:nz-fadeIn 0.2s ease;';

                var modal = document.createElement('div');
                modal.className = 'modal';
                modal.style.cssText =
                    'max-width:440px;width:100%;' +
                    'background:var(--bg-card,#1E293B);' +
                    'border:1px solid var(--border-color,#334155);' +
                    'border-radius:18px;overflow:hidden;' +
                    'box-shadow:0 30px 80px rgba(0,0,0,0.45);' +
                    'animation:nz-fadeInUp 0.3s cubic-bezier(0.4,0,0.2,1);';

                var header = document.createElement('div');
                header.style.cssText =
                    'padding:18px 22px;' +
                    'border-bottom:1px solid var(--border-color,#334155);' +
                    'background:var(--bg-secondary,#0F172A);';
                header.innerHTML = '<h3 style="font-size:17px;font-weight:800;' +
                    'color:var(--text-primary,#F1F5F9);margin:0;' +
                    'font-family:Cairo,sans-serif;">' +
                    Helpers.escapeHtml(title || 'تأكيد') + '</h3>';

                var body = document.createElement('div');
                body.style.cssText =
                    'padding:22px;font-size:14px;line-height:1.7;' +
                    'color:var(--text-secondary,#CBD5E1);' +
                    'font-family:Cairo,sans-serif;';
                body.textContent = message || '';

                var footer = document.createElement('div');
                footer.style.cssText =
                    'padding:14px 22px;' +
                    'border-top:1px solid var(--border-color,#334155);' +
                    'display:flex;gap:10px;justify-content:flex-end;' +
                    'flex-wrap:wrap;';

                var cancelBtn = document.createElement('button');
                cancelBtn.type = 'button';
                cancelBtn.textContent = cancelText || 'إلغاء';
                cancelBtn.style.cssText =
                    'padding:10px 20px;border-radius:10px;' +
                    'background:transparent;' +
                    'color:var(--text-muted,#94A3B8);' +
                    'border:1px solid var(--border-color,#334155);' +
                    'cursor:pointer;font-family:Cairo,sans-serif;' +
                    'font-size:14px;font-weight:700;' +
                    'transition:all 0.2s;';

                var okBtn = document.createElement('button');
                okBtn.type = 'button';
                okBtn.textContent = okText || 'تأكيد';
                okBtn.style.cssText =
                    'padding:10px 20px;border-radius:10px;' +
                    'background:linear-gradient(135deg,#6366F1,#8B5CF6);' +
                    'color:#FFFFFF;border:none;cursor:pointer;' +
                    'font-family:Cairo,sans-serif;font-size:14px;' +
                    'font-weight:800;' +
                    'box-shadow:0 6px 18px rgba(99,102,241,0.35);' +
                    'transition:all 0.2s;';

                if (cancelText !== '') footer.appendChild(cancelBtn);
                footer.appendChild(okBtn);

                modal.appendChild(header);
                modal.appendChild(body);
                modal.appendChild(footer);
                backdrop.appendChild(modal);
                document.body.appendChild(backdrop);

                var closed = false;
                function close(result) {
                    if (closed) return;
                    closed = true;
                    document.removeEventListener('keydown', escHandler);
                    backdrop.style.animation = 'nz-fadeOut 0.2s ease';
                    setTimeout(function () {
                        if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
                    }, 200);
                    resolve(result);
                }

                okBtn.addEventListener('click', function () { close(true); });
                cancelBtn.addEventListener('click', function () { close(false); });
                backdrop.addEventListener('click', function (e) {
                    if (e.target === backdrop) close(false);
                });

                var escHandler = function (e) {
                    if (e.key === 'Escape') close(false);
                };
                document.addEventListener('keydown', escHandler);

                setTimeout(function () { okBtn.focus(); }, 100);
            });
        },

        alert: function (message, title) {
            return this.confirm(message, title || 'تنبيه', 'تمام', '');
        },

        prompt: function (message, defaultValue, title, placeholder) {
            return new Promise(function (resolve) {
                var backdrop = document.createElement('div');
                backdrop.style.cssText =
                    'position:fixed;inset:0;background:rgba(15,23,42,0.75);' +
                    'backdrop-filter:blur(6px);z-index:99999;' +
                    'display:flex;align-items:center;justify-content:center;' +
                    'padding:16px;animation:nz-fadeIn 0.2s ease;';

                var modal = document.createElement('div');
                modal.style.cssText =
                    'max-width:440px;width:100%;' +
                    'background:var(--bg-card,#1E293B);' +
                    'border:1px solid var(--border-color,#334155);' +
                    'border-radius:18px;overflow:hidden;' +
                    'box-shadow:0 30px 80px rgba(0,0,0,0.45);' +
                    'animation:nz-fadeInUp 0.3s;';

                var header = document.createElement('div');
                header.style.cssText =
                    'padding:18px 22px;' +
                    'border-bottom:1px solid var(--border-color,#334155);' +
                    'background:var(--bg-secondary,#0F172A);';
                header.innerHTML = '<h3 style="font-size:17px;font-weight:800;' +
                    'color:var(--text-primary,#F1F5F9);margin:0;">' +
                    Helpers.escapeHtml(title || 'إدخال') + '</h3>';

                var body = document.createElement('div');
                body.style.cssText = 'padding:22px;';

                var label = document.createElement('div');
                label.style.cssText =
                    'font-size:14px;color:var(--text-secondary,#CBD5E1);' +
                    'margin-bottom:12px;line-height:1.6;';
                label.textContent = message || '';

                var input = document.createElement('input');
                input.type = 'text';
                input.value = defaultValue || '';
                input.placeholder = placeholder || '';
                input.style.cssText =
                    'width:100%;padding:12px 14px;border-radius:12px;' +
                    'background:var(--bg-input,#0F172A);' +
                    'border:1.5px solid var(--border-color,#334155);' +
                    'color:var(--text-primary,#F1F5F9);' +
                    'font-family:Cairo,sans-serif;font-size:14px;' +
                    'outline:none;transition:border 0.2s;';

                body.appendChild(label);
                body.appendChild(input);

                var footer = document.createElement('div');
                footer.style.cssText =
                    'padding:14px 22px;' +
                    'border-top:1px solid var(--border-color,#334155);' +
                    'display:flex;gap:10px;justify-content:flex-end;';

                var cancelBtn = document.createElement('button');
                cancelBtn.type = 'button';
                cancelBtn.textContent = 'إلغاء';
                cancelBtn.style.cssText =
                    'padding:10px 20px;border-radius:10px;background:transparent;' +
                    'color:var(--text-muted,#94A3B8);' +
                    'border:1px solid var(--border-color,#334155);' +
                    'cursor:pointer;font-family:Cairo,sans-serif;' +
                    'font-size:14px;font-weight:700;';

                var okBtn = document.createElement('button');
                okBtn.type = 'button';
                okBtn.textContent = 'حفظ';
                okBtn.style.cssText =
                    'padding:10px 20px;border-radius:10px;' +
                    'background:linear-gradient(135deg,#6366F1,#8B5CF6);' +
                    'color:#FFFFFF;border:none;cursor:pointer;' +
                    'font-family:Cairo,sans-serif;font-size:14px;' +
                    'font-weight:800;';

                footer.appendChild(cancelBtn);
                footer.appendChild(okBtn);

                modal.appendChild(header);
                modal.appendChild(body);
                modal.appendChild(footer);
                backdrop.appendChild(modal);
                document.body.appendChild(backdrop);

                var closed = false;
                function close(result) {
                    if (closed) return;
                    closed = true;
                    backdrop.style.animation = 'nz-fadeOut 0.2s';
                    setTimeout(function () {
                        if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
                    }, 200);
                    resolve(result);
                }

                okBtn.addEventListener('click', function () { close(input.value); });
                cancelBtn.addEventListener('click', function () { close(null); });
                input.addEventListener('keydown', function (e) {
                    if (e.key === 'Enter') { e.preventDefault(); close(input.value); }
                    if (e.key === 'Escape') { e.preventDefault(); close(null); }
                });
                backdrop.addEventListener('click', function (e) {
                    if (e.target === backdrop) close(null);
                });

                setTimeout(function () {
                    input.focus();
                    input.select();
                }, 150);
            });
        }
    };

    window.Nezamko.Modal = Modal;

    // ============================================================
    // 15. UI
    // ============================================================
    var UI = {
        renderSidebar: function () {
            var sidebarBody = Helpers.$('.sidebar-body');
            if (!sidebarBody) return;

            sidebarBody.innerHTML = '';

            var currentPage = window.location.pathname.split('/').pop() || 'dashboard.html';

            var menu = [
                {
                    title: 'الرئيسية',
                    items: [
                        { href: 'dashboard.html', icon: '🏠', text: 'لوحة التحكم' },
                        { href: 'agent.html',     icon: '🤝', text: 'سند' },
                        { href: 'tasks.html',     icon: '✅', text: 'المهام', badge: true },
                        { href: 'timer.html',     icon: '⏱️', text: 'المؤقت' }
                    ]
                },
                {
                    title: 'التطوير',
                    items: [
                        { href: 'habits.html',   icon: '🔥', text: 'العادات' },
                        { href: 'goals.html',    icon: '🎯', text: 'الأهداف' },
                        { href: 'routines.html', icon: '🔄', text: 'الروتين' }
                    ]
                },
                {
                    title: 'التحليلات',
                    items: [
                        { href: 'stats.html',        icon: '📊', text: 'الإحصائيات' },
                        { href: 'time-blocks.html',  icon: '📅', text: 'تخطيط اليوم' },
                        { href: 'distractions.html', icon: '🚫', text: 'المشتتات' }
                    ]
                },
                {
                    title: 'شخصي',
                    items: [
                        { href: 'journal.html',      icon: '📝', text: 'اليوميات' },
                        { href: 'daily-review.html', icon: '💭', text: 'المراجعة اليومية' },
                        { href: 'achievements.html', icon: '🏆', text: 'الإنجازات' },
                        { href: 'profile.html',      icon: '⚙️', text: 'الإعدادات' }
                    ]
                }
            ];

            var html = ''
                + '<a href="agent.html" class="sidebar-agent-card" style="display:block;padding:12px;margin:0 12px 12px;background:linear-gradient(135deg,rgba(99,102,241,0.15),rgba(139,92,246,0.05));border:1px solid rgba(99,102,241,0.25);border-radius:10px;text-decoration:none;color:inherit;">'
                + '  <div style="display:flex;align-items:center;gap:8px;">'
                + '    <div style="width:36px;height:36px;border-radius:50%;background:linear-gradient(135deg,#6366F1,#8B5CF6);display:flex;align-items:center;justify-content:center;font-size:18px;color:#FFF;">🤝</div>'
                + '    <div style="flex:1;">'
                + '      <div style="font-size:14px;font-weight:700;color:var(--text-primary,#F1F5F9);">سند</div>'
                + '      <div style="font-size:10px;color:var(--text-muted,#94A3B8);">مساعدك الذكي</div>'
                + '    </div>'
                + '  </div>'
                + '</a>';

            menu.forEach(function (group) {
                html += '<div class="sidebar-group">';
                html += '<div class="sidebar-group-title">' + group.title + '</div>';

                group.items.forEach(function (item) {
                    var isActive = currentPage === item.href;
                    var activeClass = isActive ? ' active' : '';
                    var badge = item.badge
                        ? '<span class="sidebar-link-badge" data-tasks-badge>0</span>'
                        : '';

                    html += '<a href="' + item.href + '" class="sidebar-link' + activeClass + '">'
                          +   '<span class="sidebar-link-icon">' + item.icon + '</span>'
                          +   '<span class="sidebar-link-text">' + item.text + '</span>'
                          +   badge
                          + '</a>';
                });

                html += '</div>';
            });

            sidebarBody.innerHTML = html;

            var isMobile = window.innerWidth <= 768;
            Helpers.$$('.sidebar-link').forEach(function (link) {
                link.addEventListener('click', function () {
                    if (isMobile) {
                        var app = document.getElementById('app');
                        var backdrop = document.getElementById('sidebarBackdrop');
                        if (app) app.classList.remove('sidebar-mobile-open');
                        if (backdrop) backdrop.classList.remove('active');
                        document.body.style.overflow = '';
                    }
                });
            });
        },

        initSidebar: function () {
            var app = document.getElementById('app');
            var toggle = document.getElementById('sidebarToggle');
            var expandBtn = document.getElementById('sidebarExpandBtn');
            var backdrop = document.getElementById('sidebarBackdrop');
            var mobileBtn = document.getElementById('mobileMenuBtn');
            var KEY = cfg.SIDEBAR_KEY;

            if (!app) return;

            function isMobile() { return window.innerWidth <= 768; }

            if (!isMobile() && localStorage.getItem(KEY) === 'true') {
                app.classList.add('sidebar-collapsed');
            }

            function updateExpandBtn() {
                if (expandBtn) {
                    expandBtn.style.display =
                        (app.classList.contains('sidebar-collapsed') && !isMobile())
                            ? 'flex'
                            : 'none';
                }
            }
            updateExpandBtn();

            function closeMobile() {
                app.classList.remove('sidebar-mobile-open');
                if (backdrop) backdrop.classList.remove('active');
                document.body.style.overflow = '';
            }
            function openMobile() {
                app.classList.add('sidebar-mobile-open');
                if (backdrop) backdrop.classList.add('active');
                document.body.style.overflow = 'hidden';
            }

            if (toggle) {
                toggle.addEventListener('click', function (e) {
                    e.preventDefault();
                    if (isMobile()) {
                        closeMobile();
                    } else {
                        app.classList.toggle('sidebar-collapsed');
                        localStorage.setItem(KEY, app.classList.contains('sidebar-collapsed'));
                        updateExpandBtn();
                    }
                });
            }

            if (expandBtn) {
                expandBtn.addEventListener('click', function (e) {
                    e.preventDefault();
                    app.classList.remove('sidebar-collapsed');
                    localStorage.setItem(KEY, 'false');
                    updateExpandBtn();
                });
            }

            if (mobileBtn) {
                mobileBtn.addEventListener('click', function (e) {
                    e.preventDefault();
                    openMobile();
                });
            }

            if (backdrop) backdrop.addEventListener('click', closeMobile);

            window.addEventListener('resize', function () {
                if (isMobile()) {
                    app.classList.remove('sidebar-collapsed');
                    closeMobile();
                } else {
                    closeMobile();
                    app.classList.toggle('sidebar-collapsed',
                        localStorage.getItem(KEY) === 'true');
                }
                updateExpandBtn();
            });
        },

        renderUser: function () {
            var user = Auth.getUser();
            if (!user) return;

            var initials = (user.full_name || user.username || 'U')
                .trim()
                .split(/\s+/)
                .map(function (w) { return w[0]; })
                .slice(0, 2)
                .join('')
                .toUpperCase();

            Helpers.$$('[data-user-avatar]').forEach(function (el) {
                if (user.avatar_url) {
                    el.innerHTML = '<img src="' + user.avatar_url +
                        '" alt="avatar" style="width:100%;height:100%;object-fit:cover;border-radius:50%;">';
                } else {
                    el.textContent = initials;
                }
            });

            Helpers.$$('[data-user-name]').forEach(function (el) {
                el.textContent = user.full_name || user.username || 'مستخدم';
            });

            var prog = XP.progress(user.xp || 0);
            Helpers.$$('[data-user-level]').forEach(function (el) {
                el.textContent = prog.level;
            });
            Helpers.$$('[data-user-xp]').forEach(function (el) {
                el.textContent = (user.xp || 0).toLocaleString('en-US');
            });
            Helpers.$$('[data-xp-fill]').forEach(function (el) {
                el.style.width = prog.percent + '%';
            });
        },

        initThemeToggle: function (selector) {
            var btn = Helpers.$(selector || '#themeToggle');
            if (!btn) return;

            var update = function () {
                btn.textContent = Theme.get() === 'light' ? '☀️' : '🌙';
            };
            update();

            btn.addEventListener('click', function () {
                Theme.toggle();
                update();
            });
        },

        highlightActiveLink: function () {
            var path = window.location.pathname.split('/').pop() || 'dashboard.html';
            Helpers.$$('.sidebar-link').forEach(function (link) {
                if (link.getAttribute('href') === path) link.classList.add('active');
                else link.classList.remove('active');
            });
        },

        initLogout: function () {
            Helpers.$$('[data-logout]').forEach(function (btn) {
                btn.addEventListener('click', function (e) {
                    e.preventDefault();
                    Auth.logout();
                    window.location.replace('login.html');
                });
            });
        },

        initNotifications: function () {
            var btn = Helpers.$('[data-notifications-btn]');
            if (!btn) return;
            btn.addEventListener('click', function () {
                Toast.info('الإشعارات هتكون متاحة قريباً', '🔔');
            });
        }
    };

    window.Nezamko.UI = UI;

    // ============================================================
    // 16. INJECT ANIMATIONS
    // ============================================================
    (function injectAnimations() {
        if (document.getElementById('nz-animations')) return;

        var style = document.createElement('style');
        style.id = 'nz-animations';
        style.textContent = [
            '@keyframes nz-fadeIn { from { opacity: 0; } to { opacity: 1; } }',
            '@keyframes nz-fadeOut { from { opacity: 1; } to { opacity: 0; } }',
            '@keyframes nz-fadeInUp {',
            '  from { opacity: 0; transform: translateY(20px) scale(0.95); }',
            '  to { opacity: 1; transform: translateY(0) scale(1); }',
            '}'
        ].join('\n');
        document.head.appendChild(style);
    })();

    // ============================================================
    // 17. DEBUG HELPERS — محسّن
    // ============================================================
    window.Nezamko.debug = {
        env: function () {
            console.log('═══════════════════════════════════════');
            console.log('🌐 Environment');
            console.log('═══════════════════════════════════════');
            console.log('URL:', window.location.href);
            console.log('Protocol:', window.location.protocol);
            console.log('Hostname:', window.location.hostname);
            console.log('File:// mode:', ENV.isFileProtocol);
            console.log('Localhost mode:', ENV.isLocalhost);
            console.log('crypto available:', ENV.hasCrypto);
            console.log('crypto.subtle:', ENV.hasCryptoSubtle);
            console.log('TextEncoder:', ENV.hasTextEncoder);
            console.log('RandomValues:', ENV.hasRandomValues);
            console.log('SHA-256:', (ENV.hasCryptoSubtle && ENV.hasTextEncoder) ? '✅' : '❌');
            console.log('═══════════════════════════════════════');
            return ENV;
        },

        hash: function (password) {
            return hashPassword(password).then(function (hash) {
                console.log('═══════════════════════════════════════');
                console.log('🔐 Hash Debug');
                console.log('═══════════════════════════════════════');
                console.log('Input:', '***' + String(password).slice(-2));
                console.log('Hash:', hash);
                console.log('Type:', hash.indexOf('fb_') === 0 ? 'fallbackHash' : 'SHA-256');
                console.log('Length:', hash.length);
                console.log('═══════════════════════════════════════');
                return hash;
            });
        },

        both: function (password) {
            return hashPasswordBoth(password).then(function (both) {
                console.log('═══════════════════════════════════════');
                console.log('🔐 Both Hashes');
                console.log('═══════════════════════════════════════');
                console.log('SHA-256:', both.sha256 || '(not available)');
                console.log('fallback:', both.fallback);
                console.log('═══════════════════════════════════════');
                return both;
            });
        },

        user: function (identifier) {
            var query = (identifier && identifier.indexOf('@') !== -1)
                ? 'email=eq.' + encodeURIComponent(identifier.toLowerCase())
                : 'username=eq.' + encodeURIComponent(identifier || '');

            return SB.select('users', query + '&select=id,email,username,full_name,password_hash,created_at&limit=1')
                .then(function (users) {
                    console.log('═══════════════════════════════════════');
                    console.log('👤 User Debug:', identifier);
                    console.log('═══════════════════════════════════════');

                    if (!users || !users[0]) {
                        console.log('❌ User not found');
                        console.log('═══════════════════════════════════════');
                        return null;
                    }

                    var u = users[0];
                    var hash = u.password_hash || '';
                    console.log('ID:', u.id);
                    console.log('Email:', u.email);
                    console.log('Username:', u.username);
                    console.log('Full name:', u.full_name);
                    console.log('Created:', u.created_at);
                    console.log('');
                    console.log('Hash:', hash);
                    console.log('Hash type:', hash.indexOf('fb_') === 0 ? 'fallbackHash' : 'SHA-256');
                    console.log('Hash length:', hash.length);
                    console.log('═══════════════════════════════════════');

                    return u;
                });
        },

        testLogin: function (username, password) {
            console.log('═══════════════════════════════════════');
            console.log('🧪 Test Login:', username);
            console.log('═══════════════════════════════════════');

            return hashPassword(password).then(function (computed) {
                console.log('Computed hash:', computed);
                console.log('Computed type:', computed.indexOf('fb_') === 0 ? 'fallbackHash' : 'SHA-256');
                console.log('');

                var query = username.indexOf('@') !== -1
                    ? 'email=eq.' + encodeURIComponent(username.toLowerCase())
                    : 'username=eq.' + encodeURIComponent(username);

                return SB.select('users', query + '&select=id,email,username,password_hash&limit=1');
            }).then(function (users) {
                if (!users || !users[0]) {
                    console.log('❌ User not found');
                    console.log('═══════════════════════════════════════');
                    return false;
                }

                var stored = users[0].password_hash || '';
                console.log('Stored hash:', stored);
                console.log('Stored type:', stored.indexOf('fb_') === 0 ? 'fallbackHash' : 'SHA-256');
                console.log('');

                return comparePassword(password, stored).then(function (match) {
                    console.log('Result:', match ? '✅ MATCH' : '❌ NO MATCH');
                    console.log('═══════════════════════════════════════');
                    return match;
                });
            });
        },

        fixUserHash: function (identifier, newPassword) {
            console.log('═══════════════════════════════════════');
            console.log('🔧 Fix User Hash:', identifier);
            console.log('═══════════════════════════════════════');

            return hashPassword(newPassword).then(function (newHash) {
                console.log('New hash:', newHash);
                console.log('New type:', newHash.indexOf('fb_') === 0 ? 'fallbackHash' : 'SHA-256');

                var query = identifier.indexOf('@') !== -1
                    ? 'email=eq.' + encodeURIComponent(identifier.toLowerCase())
                    : 'username=eq.' + encodeURIComponent(identifier);

                return SB.select('users', query + '&select=id,email,username&limit=1')
                    .then(function (users) {
                        if (!users || !users[0]) {
                            throw new Error('المستخدم مش موجود');
                        }

                        return SB.update('users', 'id=eq.' + users[0].id, {
                            password_hash: newHash,
                            updated_at: new Date().toISOString()
                        }).then(function () {
                            console.log('✅ Hash updated successfully');
                            console.log('   User:', users[0].email || users[0].username);
                            console.log('   New hash type:', newHash.indexOf('fb_') === 0 ? 'fallbackHash' : 'SHA-256');
                            console.log('═══════════════════════════════════════');
                            return true;
                        });
                    });
            }).catch(function (e) {
                console.error('❌ Fix error:', e.message);
                console.log('═══════════════════════════════════════');
                throw e;
            });
        },

        info: function () {
            console.log('');
            console.log('═══════════════════════════════════════');
            console.log('📚 Nezamko Debug Helpers');
            console.log('═══════════════════════════════════════');
            console.log('');
            console.log('Available commands:');
            console.log('');
            console.log('  Nezamko.debug.env()');
            console.log('    → عرض معلومات البيئة');
            console.log('');
            console.log('  Nezamko.debug.hash("password")');
            console.log('    → عرض الـ hash للباسورد');
            console.log('');
            console.log('  Nezamko.debug.both("password")');
            console.log('    → عرض SHA-256 + fallback');
            console.log('');
            console.log('  Nezamko.debug.user("email@example.com")');
            console.log('    → عرض بيانات المستخدم + نوع الـ hash');
            console.log('');
            console.log('  Nezamko.debug.testLogin("username", "password")');
            console.log('    → اختبار تسجيل الدخول بدون تنفيذ');
            console.log('');
            console.log('  Nezamko.debug.fixUserHash("username", "newPassword")');
            console.log('    → إصلاح الـ hash للمستخدم');
            console.log('');
            console.log('  Nezamko.debug.session()');
            console.log('    → عرض حالة الجلسة');
            console.log('');
            console.log('  Nezamko.debug.clearAll()');
            console.log('    → مسح كل الكاش (بحذر!)');
            console.log('');
            console.log('  Nezamko.debug.resetRateLimit()');
            console.log('    → إعادة تعيين Rate Limit');
            console.log('');
            console.log('═══════════════════════════════════════');
            console.log('');
        },

        clearAll: function () {
            if (!confirm('⚠️ هيتمسح كل حاجة (المستخدم + الجلسة + الإعدادات).\n\nمتأكد؟')) {
                return false;
            }

            try {
                var remembered = localStorage.getItem(cfg.REMEMBER_KEY);

                localStorage.clear();

                if (remembered) {
                    localStorage.setItem(cfg.REMEMBER_KEY, remembered);
                }

                console.log('✅ تم مسح كل الكاش');
                console.log('💡 اعمل Hard Refresh (Ctrl + Shift + R)');
                return true;
            } catch (e) {
                console.error('❌ Clear error:', e);
                return false;
            }
        },

        session: function () {
            console.log('═══════════════════════════════════════');
            console.log('🔑 Session Debug');
            console.log('═══════════════════════════════════════');

            var session = Auth.getSession();
            var user = Auth.getUser();

            if (!session) {
                console.log('❌ No session');
            } else {
                console.log('User ID:', session.user_id);
                console.log('Token:', session.token ? session.token.substring(0, 16) + '...' : '(none)');
                console.log('Expires at:', session.expires_at);
                console.log('Is valid:', Auth.isLoggedIn() ? '✅' : '❌');
            }

            console.log('');
            console.log('User:');

            if (!user) {
                console.log('❌ Not logged in');
            } else {
                console.log('  ID:', user.id);
                console.log('  Email:', user.email);
                console.log('  Username:', user.username);
                console.log('  Full name:', user.full_name);
                console.log('  XP:', user.xp);
                console.log('  Level:', user.level);
            }

            console.log('═══════════════════════════════════════');
            return { session: session, user: user };
        },

        resetRateLimit: function () {
            try {
                localStorage.removeItem(cfg.RATE_LIMIT_KEY);
                console.log('✅ Rate limit reset');
                return true;
            } catch (e) {
                console.error('❌ Error:', e);
                return false;
            }
        },

        checkPassword: function (password) {
            var result = PasswordChecker.check(password);
            console.log('═══════════════════════════════════════');
            console.log('🔒 Password Strength');
            console.log('═══════════════════════════════════════');
            console.log('Length:', password.length);
            console.log('Score:', result.score + '/7');
            console.log('Label:', result.label);
            console.log('Valid:', result.valid ? '✅' : '❌');
            console.log('═══════════════════════════════════════');
            return result;
        }
    };

    // ============================================================
    // 18. INIT
    // ============================================================
    function init() {
        Theme.init();

        if (window.location.hash === '#logout') {
            Auth.logout();
            history.replaceState(null, '', window.location.pathname);
        }

        console.log('');
        console.log('═══════════════════════════════════════');
        console.log('✅ Nezamko v6.0 PRO ready');
        console.log('═══════════════════════════════════════');
        console.log('');
        console.log('📚 Core:');
        console.log('   Auth.hashPassword:', typeof window.Nezamko.Auth.hashPassword);
        console.log('   Auth.comparePassword:', typeof window.Nezamko.Auth.comparePassword);
        console.log('   Auth.login:', typeof window.Nezamko.Auth.login);
        console.log('   Auth.register:', typeof window.Nezamko.Auth.register);
        console.log('   Auth.getUser:', typeof window.Nezamko.Auth.getUser);
        console.log('   Auth.setUser:', typeof window.Nezamko.Auth.setUser);
        console.log('   Storage.upload:', typeof window.Nezamko.Storage.upload);
        console.log('   UI.renderSidebar:', typeof window.Nezamko.UI.renderSidebar);
        console.log('   Modal.confirm:', typeof window.Nezamko.Modal.confirm);
        console.log('   Toast.success:', typeof window.Nezamko.Toast.success);
        console.log('   PasswordChecker.check:', typeof window.Nezamko.PasswordChecker.check);
        console.log('   RateLimiter.check:', typeof window.Nezamko.RateLimiter.check);
        console.log('');
        console.log('🔧 Debug:');
        console.log('   Nezamko.debug.info()       → عرض كل الأوامر');
        console.log('   Nezamko.debug.testLogin()  → اختبار تسجيل الدخول');
        console.log('   Nezamko.debug.fixUserHash() → إصلاح الـ hash');
        console.log('   Nezamko.debug.checkPassword() → فحص قوة الباسورد');
        console.log('');
        console.log('═══════════════════════════════════════');
        console.log('');
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

})();