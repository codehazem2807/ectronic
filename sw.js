/* ============================================================
   نظامكو — Service Worker v1.0
   sw.js
   ============================================================ */

'use strict';

// ============================================================
// CONFIG
// ============================================================
var CONFIG = {
    version: 'v1.1.5',
    cachePrefix: 'nezamko',
    staticCache: 'nezamko-static-v1.1.5',
    dynamicCache: 'nezamko-dynamic-v1.1.5',
    imageCache: 'nezamko-images-v1.1.5',
    apiCache: 'nezamko-api-v1.1.5',
    maxDynamicItems: 60,
    maxImageItems: 80,
    maxApiItems: 40,
    maxApiAgeMs: 5 * 60 * 1000, // 5 دقايق

    // صفحات الـ App Shell
    appShell: [
        './',
        './index.html',
        './dashboard.html',
        './tasks.html',
        './timer.html',
        './habits.html',
        './goals.html',
        './routines.html',
        './stats.html',
        './time-blocks.html',
        './journal.html',
        './daily-review.html',
        './achievements.html',
        './profile.html',
        './agent.html',
        './login.html',
        './register.html',
        './offline.html'
    ],

    // ملفات Static
    staticAssets: [
        './main.css',
        './components.css',
        './dashboard.css',
        './auth.css',

        './app.js',
        './timer.js',

        './agent-config.js',
        './agent-prompts.js',
        './agent-storage.js',
        './agent.js',

        './manifest.json',

        './icon-192.png',
        './icon-512.png',
        './apple-touch-icon.png'
    ],

    // ============================================================
    // استراتيجيات التخزين
    // ============================================================
    networkFirstPaths: [
        '/rest/v1/',
        '/auth/v1/',
        '/storage/v1/'
    ],

    // نطاقات مسموح بمعالجتها
    allowedOrigins: [
        self.location.origin,
        'https://fonts.googleapis.com',
        'https://fonts.gstatic.com',
        'https://cdn.jsdelivr.net',
        'https://pzbxjtlqbpzdohixscrl.supabase.co'
    ]
};

// ============================================================
// INSTALL
// ============================================================
self.addEventListener('install', function (event) {
    console.log('🔧 SW: Installing...', CONFIG.version);

    event.waitUntil(
        caches.open(CONFIG.staticCache)
            .then(function (cache) {
                console.log('📦 SW: Caching app shell + static assets');

                // بنستخدم Promise.allSettled عشان لو ملف واحد فشل، التانيين يكمّلوا
                var allUrls = CONFIG.appShell.concat(CONFIG.staticAssets);

                return Promise.allSettled(
                    allUrls.map(function (url) {
                        return cache.add(url).catch(function (err) {
                            console.warn('⚠️ SW: Failed to cache:', url, err.message);
                            return null;
                        });
                    })
                );
            })
            .then(function () {
                console.log('✅ SW: Installed successfully');
                // فعّل الـ SW الجديد فورًا
                return self.skipWaiting();
            })
            .catch(function (err) {
                console.error('❌ SW: Install failed:', err);
            })
    );
});

// ============================================================
// ACTIVATE
// ============================================================
self.addEventListener('activate', function (event) {
    console.log('🚀 SW: Activating...', CONFIG.version);

    event.waitUntil(
        caches.keys()
            .then(function (cacheNames) {
                // امسح الكاشات القديمة
                return Promise.all(
                    cacheNames.map(function (cacheName) {
                        if (cacheName.startsWith(CONFIG.cachePrefix) &&
                            cacheName.indexOf(CONFIG.version) === -1 &&
                            cacheName !== CONFIG.staticCache &&
                            cacheName !== CONFIG.dynamicCache &&
                            cacheName !== CONFIG.imageCache &&
                            cacheName !== CONFIG.apiCache) {
                            console.log('🗑️ SW: Deleting old cache:', cacheName);
                            return caches.delete(cacheName);
                        }
                        return null;
                    })
                );
            })
            .then(function () {
                console.log('✅ SW: Activated');
                // سيطر على كل التابات المفتوحة فورًا
                return self.clients.claim();
            })
            .then(function () {
                // ابعت رسالة لكل التابات عشان يحدّثوا
                return self.clients.matchAll({ type: 'window' }).then(function (clients) {
                    clients.forEach(function (client) {
                        client.postMessage({
                            type: 'SW_ACTIVATED',
                            version: CONFIG.version
                        });
                    });
                });
            })
    );
});

// ============================================================
// FETCH STRATEGY
// ============================================================
self.addEventListener('fetch', function (event) {
    var request = event.request;

    // تجاهل الطلبات اللي مش GET
    if (request.method !== 'GET') return;

    // تجاهل chrome-extension وغيرها
    if (!request.url.startsWith('http')) return;

    var url = new URL(request.url);

    // تجاهل الـ origins المسموح بيها
    if (!CONFIG.allowedOrigins.some(function (origin) {
        return request.url.startsWith(origin);
    })) {
        return;
    }

    // ============================================================
    // 1. Supabase API — Network First (مع API cache احتياطي)
    // ============================================================
    if (CONFIG.networkFirstPaths.some(function (path) {
        return url.pathname.indexOf(path) !== -1;
    })) {
        event.respondWith(networkFirstAPI(request));
        return;
    }

    // ============================================================
    // 2. الخطوط (Google Fonts) — Cache First (نادرًا ما تتغير)
    // ============================================================
    if (url.hostname === 'fonts.googleapis.com' ||
        url.hostname === 'fonts.gstatic.com') {
        event.respondWith(cacheFirst(request, CONFIG.staticCache, true));
        return;
    }

    // ============================================================
    // 3. CDN (jsdelivr) — Cache First (نادرًا ما تتغير)
    // ============================================================
    if (url.hostname === 'cdn.jsdelivr.net') {
        event.respondWith(cacheFirst(request, CONFIG.staticCache, true));
        return;
    }

    // ============================================================
    // 4. الصور — Stale While Revalidate
    // ============================================================
    if (request.destination === 'image' ||
        /\.(png|jpg|jpeg|gif|svg|webp|ico|avif)$/i.test(url.pathname)) {
        event.respondWith(staleWhileRevalidate(request, CONFIG.imageCache, CONFIG.maxImageItems));
        return;
    }

    // ============================================================
    // 5. HTML — Network First (محتوى ديناميكي)
    // ============================================================
    if (request.mode === 'navigate' ||
        request.destination === 'document' ||
        request.headers.get('accept') && request.headers.get('accept').indexOf('text/html') !== -1) {
        event.respondWith(networkFirstHTML(request));
        return;
    }

    // ============================================================
    // 6. الملفات الثابتة (JS/CSS) — Cache First
    // ============================================================
    if (request.destination === 'script' ||
        request.destination === 'style' ||
        /\.(js|css)$/i.test(url.pathname)) {
        event.respondWith(cacheFirst(request, CONFIG.staticCache, true));
        return;
    }

    // ============================================================
    // 7. أي حاجة تانية — Stale While Revalidate
    // ============================================================
    event.respondWith(staleWhileRevalidate(request, CONFIG.dynamicCache, CONFIG.maxDynamicItems));
});

// ============================================================
// STRATEGIES
// ============================================================

/**
 * Cache First — الكاش الأول، لو مش موجود → Network
 */
function cacheFirst(request, cacheName, isStatic) {
    return caches.match(request).then(function (cached) {
        if (cached) {
            // حدّث الكاش في الخلفية
            if (!isStatic) {
                fetchAndCache(request, cacheName);
            }
            return cached;
        }

        // مفيش في الكاش → هات من الشبكة
        return fetch(request).then(function (response) {
            if (response && response.status === 200) {
                var responseClone = response.clone();
                caches.open(cacheName).then(function (cache) {
                    cache.put(request, responseClone);
                });
            }
            return response;
        }).catch(function (err) {
            console.warn('⚠️ SW: Fetch failed for:', request.url);
            throw err;
        });
    });
}

/**
 * Network First (HTML) — الشبكة الأول، لو فشلت → الكاش → offline.html
 */
function networkFirstHTML(request) {
    return fetch(request)
        .then(function (response) {
            if (response && response.status === 200) {
                var responseClone = response.clone();
                caches.open(CONFIG.dynamicCache).then(function (cache) {
                    cache.put(request, responseClone);
                });
            }
            return response;
        })
        .catch(function () {
            // جرب الكاش
            return caches.match(request).then(function (cached) {
                if (cached) return cached;

                // لو مفيش، هات offline.html
                return caches.match('./offline.html').then(function (offline) {
                    if (offline) return offline;

                    // آخر حل
                    return new Response(
                        '<!DOCTYPE html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>Offline</title></head><body style="font-family: sans-serif; text-align: center; padding: 50px;"><h1>📡 مفيش إنترنت</h1><p>اتأكد إنك متصل بالنت وحاول تاني.</p></body></html>',
                        {
                            status: 200,
                            headers: { 'Content-Type': 'text/html; charset=utf-8' }
                        }
                    );
                });
            });
        });
}

/**
 * Network First (API) — الشبكة الأول، لو فشلت → الكاش (لو مش قديم)
 */
function networkFirstAPI(request) {
    return fetch(request)
        .then(function (response) {
            // خزّن في الكاش لو ناجح
            if (response && response.status === 200) {
                var responseClone = response.clone();
                var headers = new Headers(responseClone.headers);
                headers.set('X-Cached-At', String(Date.now()));

                var cachedResponse = new Response(responseClone.body, {
                    status: responseClone.status,
                    statusText: responseClone.statusText,
                    headers: headers
                });

                caches.open(CONFIG.apiCache).then(function (cache) {
                    cache.put(request, cachedResponse).then(function () {
                        trimCache(CONFIG.apiCache, CONFIG.maxApiItems);
                    });
                });
            }
            return response;
        })
        .catch(function () {
            // جرب الكاش
            return caches.match(request).then(function (cached) {
                if (!cached) throw new Error('مفيش كاش متاح');

                // اتأكد إن الكاش مش قديم جدًا
                var cachedAt = parseInt(cached.headers.get('X-Cached-At') || '0');
                var age = Date.now() - cachedAt;

                if (age > CONFIG.maxApiAgeMs) {
                    console.warn('⚠️ SW: Cached API response too old:', Math.round(age / 1000) + 's');
                }

                return cached;
            });
        });
}

/**
 * Stale While Revalidate — الكاش فورًا + تحديث في الخلفية
 */
function staleWhileRevalidate(request, cacheName, maxItems) {
    return caches.match(request).then(function (cached) {
        var fetchPromise = fetch(request).then(function (response) {
            if (response && response.status === 200) {
                var responseClone = response.clone();
                caches.open(cacheName).then(function (cache) {
                    cache.put(request, responseClone).then(function () {
                        if (maxItems) trimCache(cacheName, maxItems);
                    });
                });
            }
            return response;
        }).catch(function () {
            return cached;
        });

        return cached || fetchPromise;
    });
}

/**
 * Helper — جيب من الشبكة وخزّن
 */
function fetchAndCache(request, cacheName) {
    return fetch(request).then(function (response) {
        if (response && response.status === 200) {
            var responseClone = response.clone();
            caches.open(cacheName).then(function (cache) {
                cache.put(request, responseClone);
            });
        }
        return response;
    }).catch(function () {
        return null;
    });
}

/**
 * Helper — حدّد حجم الكاش
 */
function trimCache(cacheName, maxItems) {
    caches.open(cacheName).then(function (cache) {
        cache.keys().then(function (keys) {
            if (keys.length > maxItems) {
                var toDelete = keys.slice(0, keys.length - maxItems);
                toDelete.forEach(function (key) {
                    cache.delete(key);
                });
                console.log('🗑️ SW: Trimmed', toDelete.length, 'items from', cacheName);
            }
        });
    });
}

// ============================================================
// MESSAGES (from clients)
// ============================================================
self.addEventListener('message', function (event) {
    var data = event.data || {};

    // ============================================================
    // SKIP WAITING (Update now)
    // ============================================================
    if (data.type === 'SKIP_WAITING') {
        console.log('⏭️ SW: Skipping waiting, activating new SW');
        self.skipWaiting();
        return;
    }

    // ============================================================
    // CLEAR CACHE
    // ============================================================
    if (data.type === 'CLEAR_CACHE') {
        console.log('🧹 SW: Clearing all caches...');
        event.waitUntil(
            caches.keys().then(function (cacheNames) {
                return Promise.all(
                    cacheNames
                        .filter(function (name) { return name.startsWith(CONFIG.cachePrefix); })
                        .map(function (name) { return caches.delete(name); })
                );
            }).then(function () {
                if (event.ports && event.ports[0]) {
                    event.ports[0].postMessage({ type: 'CACHE_CLEARED' });
                }
            })
        );
        return;
    }

    // ============================================================
    // GET VERSION
    // ============================================================
    if (data.type === 'GET_VERSION') {
        if (event.ports && event.ports[0]) {
            event.ports[0].postMessage({
                type: 'VERSION',
                version: CONFIG.version,
                caches: [CONFIG.staticCache, CONFIG.dynamicCache, CONFIG.imageCache, CONFIG.apiCache]
            });
        }
        return;
    }

    // ============================================================
    // PRECACHE URLS (dynamic)
    // ============================================================
    if (data.type === 'PRECACHE_URLS' && data.urls) {
        event.waitUntil(
            caches.open(CONFIG.dynamicCache).then(function (cache) {
                return Promise.all(
                    data.urls.map(function (url) {
                        return fetch(url).then(function (response) {
                            if (response && response.status === 200) {
                                return cache.put(url, response);
                            }
                        }).catch(function () {});
                    })
                );
            })
        );
        return;
    }

    // ============================================================
    // PING
    // ============================================================
    if (data.type === 'PING') {
        if (event.ports && event.ports[0]) {
            event.ports[0].postMessage({ type: 'PONG', version: CONFIG.version });
        }
    }
});

// ============================================================
// PUSH NOTIFICATIONS
// ============================================================
self.addEventListener('push', function (event) {
    console.log('📬 SW: Push received');

    var data = {
        title: 'نظامكو',
        body: 'عندك إشعار جديد',
        icon: './icon-192.png',
        badge: './icon-192.png',
        tag: 'nezamko-notif',
        data: { url: './dashboard.html' }
    };

    try {
        if (event.data) {
            var payload = event.data.json();
            data = Object.assign(data, payload);
        }
    } catch (e) {
        if (event.data) {
            data.body = event.data.text();
        }
    }

    var options = {
        body: data.body,
        icon: data.icon,
        badge: data.badge,
        tag: data.tag || 'nezamko-notif',
        renotify: true,
        requireInteraction: false,
        vibrate: [200, 100, 200],
        data: data.data || { url: './dashboard.html' },
        actions: [
            { action: 'open', title: 'افتح' },
            { action: 'close', title: 'إغلاق' }
        ],
        dir: 'rtl',
        lang: 'ar'
    };

    event.waitUntil(
        self.registration.showNotification(data.title, options)
    );
});

// ============================================================
// NOTIFICATION CLICK
// ============================================================
self.addEventListener('notificationclick', function (event) {
    console.log('👆 SW: Notification clicked');
    event.notification.close();

    var action = event.action;
    var targetUrl = (event.notification.data && event.notification.data.url) || './dashboard.html';

    if (action === 'close') {
        return;
    }

    // افتح التطبيق أو ركّز على تاب موجود
    event.waitUntil(
        clients.matchAll({ type: 'window', includeUncontrolled: true })
            .then(function (clientList) {
                // لو فيه تاب مفتوح، ركّز عليه
                for (var i = 0; i < clientList.length; i++) {
                    var client = clientList[i];
                    if (client.url.indexOf(self.location.origin) !== -1 && 'focus' in client) {
                        return client.focus().then(function () {
                            // وجّه للصفحة المطلوبة
                            if ('navigate' in client) {
                                return client.navigate(targetUrl);
                            }
                        });
                    }
                }

                // لو مفيش، افتح تاب جديد
                if (clients.openWindow) {
                    return clients.openWindow(targetUrl);
                }
            })
    );
});

// ============================================================
// NOTIFICATION CLOSE
// ============================================================
self.addEventListener('notificationclose', function (event) {
    console.log('❌ SW: Notification closed');
});

// ============================================================
// BACKGROUND SYNC
// ============================================================
self.addEventListener('sync', function (event) {
    console.log('🔄 SW: Background sync:', event.tag);

    if (event.tag === 'sync-pending-data') {
        event.waitUntil(syncPendingData());
    }
});

function syncPendingData() {
    // TODO: لو عندك بيانات محفوظة offline، ابعتهم للسيرفر
    return Promise.resolve();
}

// ============================================================
// PERIODIC BACKGROUND SYNC (Chrome فقط)
// ============================================================
self.addEventListener('periodicsync', function (event) {
    if (event.tag === 'daily-reminder') {
        event.waitUntil(sendDailyReminder());
    }
});

function sendDailyReminder() {
    return self.registration.showNotification('نظامكو — تذكير يومي', {
        body: 'شيك على مهامك النهاردة 💪',
        icon: './icon-192.png',
        badge: './icon-192.png',
        tag: 'daily-reminder',
        dir: 'rtl',
        lang: 'ar',
        data: { url: './dashboard.html' }
    });
}

// ============================================================
// LOG
// ============================================================
console.log('✅ Nezamko Service Worker loaded:', CONFIG.version);