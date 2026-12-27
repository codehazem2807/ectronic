/* ============================================================
   نظامكو — Timer Study Companion
   timer-study.js — v9.0 FINAL
   with Math Renderer + Markdown + Agent Protection
   ============================================================ */

(function () {
    'use strict';

    if (!window.Nezamko) {
        console.error('❌ Nezamko مش موجود');
        return;
    }

    var Auth = Nezamko.Auth;
    var SB = Nezamko.SB;
    var Toast = Nezamko.Toast;
    var Helpers = Nezamko.Helpers;
    var Config = Nezamko.AgentConfig;
    var Agent = Nezamko.Agent;

    if (!Auth.requireAuth()) return;

    var $ = Helpers.$;
    var $$ = Helpers.$$;

    // ============================================================
    // MARKDOWN RENDERER — يحول Markdown لـ HTML احترافي
    // ============================================================
    var MarkdownRenderer = {
        hasKatex: function () {
            return typeof window.katex !== 'undefined' && window.katex.renderToString;
        },

        render: function (text) {
            if (!text) return '';

            var s = String(text);

            // 1. escape HTML
            s = s.replace(/&/g, '&amp;')
                 .replace(/</g, '&lt;')
                 .replace(/>/g, '&gt;');

            // 2. code blocks
            var codeBlocks = [];
            s = s.replace(/```(\w*)\n?([\s\S]*?)```/g, function (m, lang, code) {
                var idx = codeBlocks.length;
                codeBlocks.push({
                    lang: lang || '',
                    code: code.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
                });
                return '__CODEBLOCK_' + idx + '__';
            });

            // 3. inline code
            var inlineCodes = [];
            s = s.replace(/`([^`\n]+)`/g, function (m, code) {
                var idx = inlineCodes.length;
                inlineCodes.push(code.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'));
                return '__INLINECODE_' + idx + '__';
            });

            // 4. LaTeX blocks
            var mathBlocks = [];
            s = s.replace(/\$\$([\s\S]+?)\$\$/g, function (m, math) {
                var idx = mathBlocks.length;
                mathBlocks.push({ math: math.trim(), display: true });
                return '__MATHBLOCK_' + idx + '__';
            });

            // 5. LaTeX inline
            s = s.replace(/\$([^$\n]+?)\$/g, function (m, math) {
                var idx = mathBlocks.length;
                mathBlocks.push({ math: math.trim(), display: false });
                return '__MATHINLINE_' + idx + '__';
            });

            // 6. Headings
            s = s.replace(/^######\s+(.+)$/gm, '<h6>$1</h6>');
            s = s.replace(/^#####\s+(.+)$/gm, '<h5>$1</h5>');
            s = s.replace(/^####\s+(.+)$/gm, '<h4>$1</h4>');
            s = s.replace(/^###\s+(.+)$/gm, '<h3>$1</h3>');
            s = s.replace(/^##\s+(.+)$/gm, '<h2>$1</h2>');
            s = s.replace(/^#\s+(.+)$/gm, '<h1>$1</h1>');

            // 7. Bold + Italic
            s = s.replace(/\*\*\*(.+?)\*\*\*/g, '<strong><em>$1</em></strong>');
            s = s.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
            s = s.replace(/\*(.+?)\*/g, '<em>$1</em>');
            s = s.replace(/__(.+?)__/g, '<strong>$1</strong>');
            s = s.replace(/_(.+?)_/g, '<em>$1</em>');

            // 8. Strikethrough
            s = s.replace(/~~(.+?)~~/g, '<del>$1</del>');

            // 9. Links
            s = s.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');

            // 10. Horizontal rule
            s = s.replace(/^---+$/gm, '<hr>');

            // 11. Blockquotes
            s = s.replace(/^&gt;\s+(.+)$/gm, '<blockquote>$1</blockquote>');

            // 12. Lists
            var lines = s.split('\n');
            var result = [];
            var inOl = false;
            var inUl = false;

            for (var i = 0; i < lines.length; i++) {
                var line = lines[i];
                var olMatch = line.match(/^(\d+)\.\s+(.+)$/);
                var ulMatch = line.match(/^[-*+]\s+(.+)$/);

                if (olMatch) {
                    if (!inOl) { result.push('<ol>'); inOl = true; }
                    if (inUl) { result.push('</ul>'); inUl = false; }
                    result.push('<li>' + olMatch[2] + '</li>');
                } else if (ulMatch) {
                    if (!inUl) { result.push('<ul>'); inUl = true; }
                    if (inOl) { result.push('</ol>'); inOl = false; }
                    result.push('<li>' + ulMatch[1] + '</li>');
                } else {
                    if (inOl) { result.push('</ol>'); inOl = false; }
                    if (inUl) { result.push('</ul>'); inUl = false; }
                    result.push(line);
                }
            }
            if (inOl) result.push('</ol>');
            if (inUl) result.push('</ul>');
            s = result.join('\n');

            // 13. Code blocks
            codeBlocks.forEach(function (cb, idx) {
                var langLabel = cb.lang ? '<div class="code-lang">' + cb.lang + '</div>' : '';
                var html = '<div class="code-block">' + langLabel +
                    '<button class="code-copy-btn" data-code="' + encodeURIComponent(cb.code) + '">📋 نسخ</button>' +
                    '<pre><code>' + cb.code + '</code></pre></div>';
                s = s.replace('__CODEBLOCK_' + idx + '__', html);
            });

            // 14. Inline code
            inlineCodes.forEach(function (code, idx) {
                s = s.replace('__INLINECODE_' + idx + '__', '<code class="inline-code">' + code + '</code>');
            });

            // 15. LaTeX
            mathBlocks.forEach(function (mb, idx) {
                var placeholder = mb.display ? '__MATHBLOCK_' + idx + '__' : '__MATHINLINE_' + idx + '__';
                var rendered;

                if (MarkdownRenderer.hasKatex()) {
                    try {
                        rendered = window.katex.renderToString(mb.math, {
                            displayMode: mb.display,
                            throwOnError: false,
                            output: 'html'
                        });
                    } catch (e) {
                        rendered = '<code class="math-fallback">' + mb.math + '</code>';
                    }
                } else {
                    var cleaned = cleanMathSymbols(mb.math);
                    rendered = mb.display
                        ? '<div class="math-display">' + cleaned + '</div>'
                        : '<span class="math-inline">' + cleaned + '</span>';
                }

                s = s.replace(placeholder, rendered);
            });

            // 16. Newlines
            s = s.replace(/\n/g, '<br>');

            // 17. Cleanup
            s = s.replace(/(<\/h[1-6]>|<\/ul>|<\/ol>|<\/blockquote>|<\/pre>|<\/div>)<br>/g, '$1');
            s = s.replace(/<br>(<\/h[1-6]>|<\/ul>|<\/ol>|<\/blockquote>|<\/pre>|<\/div>)/g, '$1');
            s = s.replace(/(<br>){3,}/g, '<br><br>');

            return s;
        }
    };

    // ============================================================
    // MATH SYMBOLS CLEANER — Fallback لو KaTeX مش موجود
    // ============================================================
    function cleanMathSymbols(text) {
        if (!text) return '';

        var s = String(text);

        var greekMap = {
            '\\alpha': 'α', '\\beta': 'β', '\\gamma': 'γ', '\\delta': 'δ',
            '\\epsilon': 'ε', '\\varepsilon': 'ε', '\\zeta': 'ζ', '\\eta': 'η',
            '\\theta': 'θ', '\\vartheta': 'ϑ', '\\iota': 'ι', '\\kappa': 'κ',
            '\\lambda': 'λ', '\\mu': 'μ', '\\nu': 'ν', '\\xi': 'ξ',
            '\\pi': 'π', '\\varpi': 'ϖ', '\\rho': 'ρ', '\\varrho': 'ϱ',
            '\\sigma': 'σ', '\\varsigma': 'ς', '\\tau': 'τ', '\\upsilon': 'υ',
            '\\phi': 'φ', '\\varphi': 'φ', '\\chi': 'χ', '\\psi': 'ψ', '\\omega': 'ω',
            '\\Delta': 'Δ', '\\Gamma': 'Γ', '\\Theta': 'Θ', '\\Lambda': 'Λ',
            '\\Xi': 'Ξ', '\\Pi': 'Π', '\\Sigma': 'Σ', '\\Upsilon': 'Υ',
            '\\Phi': 'Φ', '\\Psi': 'Ψ', '\\Omega': 'Ω'
        };

        Object.keys(greekMap).forEach(function (key) {
            var re = new RegExp(key + '(?![a-zA-Z])', 'g');
            s = s.replace(re, greekMap[key]);
        });

        var symbolMap = {
            '\\rightleftharpoons': '⇌', '\\leftrightharpoons': '⇌',
            '\\rightarrow': '→', '\\to': '→', '\\leftarrow': '←', '\\gets': '←',
            '\\leftrightarrow': '↔', '\\Rightarrow': '⇒', '\\Leftarrow': '⇐',
            '\\Leftrightarrow': '⇔', '\\uparrow': '↑', '\\downarrow': '↓',
            '\\times': '×', '\\div': '÷', '\\pm': '±', '\\mp': '∓',
            '\\cdot': '·', '\\ast': '*', '\\star': '⋆',
            '\\approx': '≈', '\\neq': '≠', '\\ne': '≠',
            '\\leq': '≤', '\\le': '≤', '\\geq': '≥', '\\ge': '≥',
            '\\ll': '≪', '\\gg': '≫', '\\sim': '~', '\\simeq': '≃',
            '\\cong': '≅', '\\equiv': '≡', '\\propto': '∝',
            '\\infty': '∞', '\\partial': '∂', '\\nabla': '∇',
            '\\sum': 'Σ', '\\prod': '∏', '\\int': '∫',
            '\\oint': '∮', '\\iint': '∬', '\\iiint': '∭',
            '\\sqrt': '√', '\\cbrt': '∛',
            '\\degree': '°', '\\circ': '°', '\\angle': '∠',
            '\\perp': '⊥', '\\parallel': '∥',
            '\\subset': '⊂', '\\supset': '⊃',
            '\\subseteq': '⊆', '\\supseteq': '⊇',
            '\\in': '∈', '\\notin': '∉', '\\ni': '∋',
            '\\cup': '∪', '\\cap': '∩', '\\emptyset': '∅',
            '\\forall': '∀', '\\exists': '∃', '\\nexists': '∄',
            '\\neg': '¬', '\\land': '∧', '\\lor': '∨',
            '\\ln': 'ln', '\\log': 'log', '\\lg': 'lg',
            '\\exp': 'exp', '\\sin': 'sin', '\\cos': 'cos',
            '\\tan': 'tan', '\\cot': 'cot', '\\sec': 'sec', '\\csc': 'csc',
            '\\arcsin': 'arcsin', '\\arccos': 'arccos', '\\arctan': 'arctan',
            '\\sinh': 'sinh', '\\cosh': 'cosh', '\\tanh': 'tanh',
            '\\lim': 'lim', '\\max': 'max', '\\min': 'min',
            '\\sup': 'sup', '\\inf': 'inf',
            '\\cdots': '···', '\\ldots': '…', '\\dots': '…',
            '\\vdots': '⋮', '\\ddots': '⋱'
        };

        Object.keys(symbolMap).forEach(function (key) {
            var re = new RegExp(key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g');
            s = s.replace(re, symbolMap[key]);
        });

        s = s.replace(/\\text\{([^}]*)\}/g, '$1');
        s = s.replace(/\\mathrm\{([^}]*)\}/g, '$1');
        s = s.replace(/\\mathbf\{([^}]*)\}/g, '$1');
        s = s.replace(/\\mathit\{([^}]*)\}/g, '$1');
        s = s.replace(/\\textbf\{([^}]*)\}/g, '$1');
        s = s.replace(/\\textit\{([^}]*)\}/g, '$1');
        s = s.replace(/\\mathcal\{([^}]*)\}/g, '$1');
        s = s.replace(/\\mathbb\{([^}]*)\}/g, '$1');

        s = s.replace(/\^\{([^}]*)\}/g, '^$1');
        s = s.replace(/_\{([^}]*)\}/g, '_$1');

        s = s.replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, '($1)/($2)');
        s = s.replace(/\\dfrac\{([^}]*)\}\{([^}]*)\}/g, '($1)/($2)');
        s = s.replace(/\\tfrac\{([^}]*)\}\{([^}]*)\}/g, '($1)/($2)');
        s = s.replace(/\\sqrt\{([^}]*)\}/g, '√($1)');
        s = s.replace(/\\sqrt\[([^\]]*)\]\{([^}]*)\}/g, '($1)√($2)');

        s = s.replace(/\\left\(/g, '(');
        s = s.replace(/\\right\)/g, ')');
        s = s.replace(/\\left\[/g, '[');
        s = s.replace(/\\right\]/g, ']');
        s = s.replace(/\\left\{/g, '{');
        s = s.replace(/\\right\}/g, '}');
        s = s.replace(/\\left\|/g, '|');
        s = s.replace(/\\right\|/g, '|');
        s = s.replace(/\\left\./g, '');
        s = s.replace(/\\right\./g, '');
        s = s.replace(/\\langle/g, '⟨');
        s = s.replace(/\\rangle/g, '⟩');

        s = s.replace(/\\quad/g, '   ');
        s = s.replace(/\\qquad/g, '      ');
        s = s.replace(/\\space/g, ' ');
        s = s.replace(/\\,/g, ' ');
        s = s.replace(/\\;/g, ' ');
        s = s.replace(/\\:/g, ' ');
        s = s.replace(/\\!/g, '');

        s = s.replace(/\\\\/g, '\n');
        s = s.replace(/\\\[([^\]]+)\\\]/g, '\n\n$1\n\n');
        s = s.replace(/\\\(([^)]+)\\\)/g, '$1');

        s = s.replace(/\$\$([^$]+)\$\$/g, function (m, c) { return '\n\n' + c.trim() + '\n\n'; });
        s = s.replace(/\$([^$\n]+)\$/g, function (m, c) { return c.trim(); });

        s = s.replace(/\\([a-zA-Z]+)/g, '$1');

        s = s.replace(/[ \t]+/g, ' ');
        s = s.replace(/\n{3,}/g, '\n\n');

        return s.trim();
    }    // ============================================================
    // STATE
    // ============================================================
    var StudyState = {
        user: null,
        agentReady: false,
        wisdom: {
            current: null,
            intervalId: null,
            lastUpdate: 0,
        },
        chat: {
            conversationId: null,
            messages: [],
            isSending: false,
            useVoice: false
        },
        ticking: {
            enabled: false,
            intervalId: null,
            soundType: 'soft'
        },
        milestones: {
            lastCelebrated: 0
        },
        streak: {
            count: 0,
            lastDate: null
        },
        focusAnimations: {
            starsIntervalId: null,
            particlesIntervalId: null,
            waveformIntervalId: null,
            wisdomShowTimeout: null,
            isRunning: false
        },
        speaking: {
            enabled: false,
            currentUtterance: null
        }
    };

    // ============================================================
    // AGENT READY CHECK
    // ============================================================
    function isAgentReady() {
        if (!Agent || !Agent.getUserState) return false;
        try {
            var st = Agent.getUserState();
            return !!(st && st.id);
        } catch (e) {
            return false;
        }
    }

    function isUserLoggedIn() {
        try {
            var u = Auth.getUser();
            return !!(u && u.id);
        } catch (e) {
            return false;
        }
    }

    // ============================================================
    // STUDY CONTEXT — المادة والمستوى
    // ============================================================
    var StudyContext = {
        subject: 'chemistry',
        level: 'university',
        language: 'ar',

        subjects: {
            chemistry: 'كيمياء',
            physics: 'فيزياء',
            math: 'رياضيات',
            biology: 'أحياء',
            science: 'علوم',
            general: 'عام'
        },

        levels: {
            middle: 'إعدادي',
            high: 'ثانوي',
            university: 'جامعة'
        },

        load: function () {
            try {
                var saved = JSON.parse(localStorage.getItem('nezamko_study_context') || '{}');
                if (saved.subject) this.subject = saved.subject;
                if (saved.level) this.level = saved.level;
                if (saved.language) this.language = saved.language;
            } catch (e) {}
            return this;
        },

        save: function () {
            try {
                localStorage.setItem('nezamko_study_context', JSON.stringify({
                    subject: this.subject,
                    level: this.level,
                    language: this.language
                }));
            } catch (e) {}
        },

        setSubject: function (s) { this.subject = s; this.save(); },
        setLevel: function (l) { this.level = l; this.save(); }
    };

    // ============================================================
    // 1. WISDOM ENGINE
    // ============================================================
    var WisdomEngine = {
        fetchFromAI: function (context) {
            if (!isUserLoggedIn()) {
                return Promise.reject(new Error('سجّل الدخول أولاً لاستخدام مساعد Gemini.'));
            }

            if (!isAgentReady() || !Agent.aiReply) {
                return Promise.reject(new Error('مساعد Gemini غير جاهز حالياً.'));
            }

            return Agent.aiReply(
                'اكتب عبارة تحفيزية قصيرة ومخصصة للمستخدم، سطر واحد فقط، باللهجة المصرية، اعتماداً على بياناته وسياق المذاكرة أو التركيز التالي: ' +
                (context || 'مذاكرة وتركيز'),
                { studyMode: true }
            ).then(function (result) {
                var text = (result.response || '').trim();
                text = text.replace(/^["'«»""]|["'«»""]$/g, '');
                return {
                    text: text,
                    source: 'AI'
                };
            });
        },

        getAI: function (context) {
            return this.fetchFromAI(context || 'مذاكرة وتركيز');
        }
    };

    // ============================================================
    // 2. TICKING SOUND
    // ============================================================
    var TickingSound = {
        ctx: null,
        intervalId: null,
        isPlaying: false,
        type: 'soft',

        _getCtx: function () {
            if (window.Nezamko.TimerSound && Nezamko.TimerSound.ensure) {
                return Nezamko.TimerSound.ensure();
            }
            if (!this.ctx) {
                try {
                    this.ctx = new (window.AudioContext || window.webkitAudioContext)();
                } catch (e) {
                    return null;
                }
            }
            if (this.ctx.state === 'suspended') {
                this.ctx.resume();
            }
            return this.ctx;
        },

        _getDest: function (ctx) {
            return (Nezamko.TimerSound && Nezamko.TimerSound.masterGain)
                ? Nezamko.TimerSound.masterGain
                : ctx.destination;
        },

        start: function (type) {
            if (this.isPlaying) this.stop();
            this.type = type || 'soft';
            this.isPlaying = true;

            var self = this;
            this._tick();
            this.intervalId = setInterval(function () { self._tick(); }, 1000);
            console.log('⏰ Ticking started:', this.type);
        },

        stop: function () {
            if (this.intervalId) {
                clearInterval(this.intervalId);
                this.intervalId = null;
            }
            this.isPlaying = false;
            console.log('⏰ Ticking stopped');
        },

        setType: function (type) {
            this.type = type;
        },

        _tick: function () {
            var ctx = this._getCtx();
            if (!ctx) return;
            try {
                switch (this.type) {
                    case 'soft':    this._soft(ctx); break;
                    case 'medium':  this._medium(ctx); break;
                    case 'loud':    this._loud(ctx); break;
                    case 'clock':   this._clock(ctx); break;
                    case 'digital': this._digital(ctx); break;
                    default:        this._soft(ctx);
                }
            } catch (e) {}
        },

        _soft: function (ctx) {
            var osc = ctx.createOscillator();
            var gain = ctx.createGain();
            var filter = ctx.createBiquadFilter();
            osc.type = 'sine';
            osc.frequency.value = 900;
            filter.type = 'lowpass';
            filter.frequency.value = 1200;
            var now = ctx.currentTime;
            gain.gain.setValueAtTime(0.0001, now);
            gain.gain.exponentialRampToValueAtTime(0.04, now + 0.002);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.04);
            osc.connect(filter);
            filter.connect(gain);
            gain.connect(this._getDest(ctx));
            osc.start(now);
            osc.stop(now + 0.05);
        },

        _medium: function (ctx) {
            var osc = ctx.createOscillator();
            var gain = ctx.createGain();
            osc.type = 'triangle';
            osc.frequency.value = 1200;
            var now = ctx.currentTime;
            gain.gain.setValueAtTime(0.0001, now);
            gain.gain.exponentialRampToValueAtTime(0.08, now + 0.003);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);
            osc.connect(gain);
            gain.connect(this._getDest(ctx));
            osc.start(now);
            osc.stop(now + 0.06);
        },

        _loud: function (ctx) {
            var now = ctx.currentTime;
            var dest = this._getDest(ctx);
            [1400, 1800].forEach(function (freq, i) {
                var osc = ctx.createOscillator();
                var gain = ctx.createGain();
                osc.type = 'square';
                osc.frequency.value = freq;
                var t = now + i * 0.01;
                gain.gain.setValueAtTime(0.0001, t);
                gain.gain.exponentialRampToValueAtTime(0.09, t + 0.002);
                gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);
                osc.connect(gain);
                gain.connect(dest);
                osc.start(t);
                osc.stop(t + 0.05);
            });
        },

        _clock: function (ctx) {
            var osc = ctx.createOscillator();
            var gain = ctx.createGain();
            var filter = ctx.createBiquadFilter();
            osc.type = 'sine';
            osc.frequency.value = 200;
            filter.type = 'bandpass';
            filter.frequency.value = 400;
            filter.Q.value = 8;
            var now = ctx.currentTime;
            gain.gain.setValueAtTime(0.0001, now);
            gain.gain.exponentialRampToValueAtTime(0.12, now + 0.005);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
            osc.connect(filter);
            filter.connect(gain);
            gain.connect(this._getDest(ctx));
            osc.start(now);
            osc.stop(now + 0.07);
        },

        _digital: function (ctx) {
            var osc = ctx.createOscillator();
            var gain = ctx.createGain();
            osc.type = 'square';
            osc.frequency.value = 2200;
            var now = ctx.currentTime;
            gain.gain.setValueAtTime(0.03, now);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.015);
            osc.connect(gain);
            gain.connect(this._getDest(ctx));
            osc.start(now);
            osc.stop(now + 0.02);
        }
    };

    // ============================================================
    // 3. STUDY CHAT
    // ============================================================
    var StudyChat = {
        init: function () {
            StudyContext.load();
            console.log('💬 Study Chat initialized. Subject:', StudyContext.subject, '| Level:', StudyContext.level);
        },

        // ⭐ System Prompt متخصص لكل مادة
        getSubjectPrompt: function (subject) {
            var prompts = {
                chemistry: {
                    role: 'أنت أستاذ كيمياء جامعي خبير (Professor of Chemistry).',
                    focus: 'الكيمياء العضوية، غير العضوية، الفيزيائية، التحليلية',
                    style: 'بتشرح بالمعادلات والآليات (Mechanisms) والتفاعلات'
                },
                physics: {
                    role: 'أنت أستاذ فيزياء جامعي خبير (Professor of Physics).',
                    focus: 'الميكانيكا، الكهرومغناطيسية، الديناميكا الحرارية، الكم',
                    style: 'بتشرح بالقوانين والوحدات والاشتقاقات'
                },
                math: {
                    role: 'أنت أستاذ رياضيات جامعي خبير (Professor of Mathematics).',
                    focus: 'التفاضل، التكامل، الجبر الخطي، التحليل',
                    style: 'بتشرح بالبراهين والخطوات المنطقية'
                },
                biology: {
                    role: 'أنت أستاذ أحياء جامعي خبير (Professor of Biology).',
                    focus: 'الخلية، الوراثة، التطور، الفسيولوجيا',
                    style: 'بتشرح بالرسومات التوضيحية والعمليات الحيوية'
                },
                science: {
                    role: 'أنت أستاذ علوم جامعي خبير.',
                    focus: 'مفاهيم علمية متنوعة',
                    style: 'بتشرح بمنهجية علمية دقيقة'
                },
                general: {
                    role: 'أنت مساعد دراسي متخصص بمستوى جامعي.',
                    focus: 'مواضيع أكاديمية متنوعة',
                    style: 'بتشرح بعمق أكاديمي'
                }
            };
            return prompts[subject] || prompts.general;
        },

        // ⭐ بناء System Prompt متخصص
        buildStudyPrompt: function (userMessage, context, extraPrompt) {
            context = context || 'normal';
            extraPrompt = extraPrompt || '';

            var subject = StudyContext.subjects[StudyContext.subject] || 'عام';
            var level = StudyContext.levels[StudyContext.level] || 'جامعة';
            var subjData = this.getSubjectPrompt(StudyContext.subject);

            var rules = [
                '🎯 **دورك**: ' + subjData.role,
                '- التخصص: ' + subjData.focus,
                '- أسلوب الشرح: ' + subjData.style,
                '',
                '🎓 **الطالب**:',
                '- المادة: **' + subject + '**',
                '- المستوى: **' + level + '**',
                '- عايز شرح **عميق ومفصّل** بمستوى محاضرة جامعية',
                ''
            ];

            if (context === 'focus') {
                rules.push(
                    '🔴 **وضع التركيز العميق** — المستخدم في جلسة تركيز نشطة!',
                    '',
                    '📊 **الهيكل المطلوب (إجابة مفصّلة احترافية)**:',
                    '',
                    '1️⃣ **الجواب المباشر** — سطر واحد يلخّص الإجابة',
                    '',
                    '2️⃣ **الشرح التفصيلي** — 5-10 نقاط مرقمة بجودة محاضرة جامعية',
                    '',
                    '3️⃣ **الآلية (Mechanism)** — لو فيه تفاعل أو عملية، اشرحها بالخطوات',
                    '',
                    '4️⃣ **المعادلات/القوانين** — كل واحدة في سطر منفصل',
                    '',
                    '5️⃣ **مثال تطبيقي كامل** — مع الحل خطوة بخطوة بالأرقام',
                    '',
                    '6️⃣ **ملخص شامل** — أهم 3-4 نقاط',
                    '',
                    '⚡ **قواعد مهمة**:',
                    '- **مفيش حشو** ولا كلام مكرر أو تمهيدات',
                    '- **الإجابة مفصّلة** — مش مختصرة',
                    '- استخدم **المصطلحات العلمية بالإنجليزي بين قوسين**',
                    '- اذكر **الوحدات دائماً**: mol، g، L، J، K، etc.',
                    '- ✅ اكتب المعادلات **بنص عادي**: H2SO4',
                    '- ✅ استخدم **Markdown**: **عريض**، *مائل*، `كود`، قوائم',
                    ''
                );
            } else {
                rules.push(
                    '📚 **قواعد الشرح العامة**:',
                    '1. ابدأ بالجواب المباشر',
                    '2. اشرح بوضوح — أمثلة عملية',
                    '3. خطوات مرقمة للعمليات',
                    '4. المعادلات في سطر منفصل',
                    '5. اذكر الوحدات دائماً',
                    '6. بالعربي المصري مع المصطلحات الإنجليزية بين قوسين',
                    ''
                );
            }

            rules.push(
                '⚠️ **مهم جداً**:',
                '- متديش إجابة غلط — لو مش متأكد قول "محتاج أتأكد"',
                '- خليك أكاديمي مش تحفيزي',
                '- في الأسئلة الأكاديمية ركّز على المحتوى العلمي، ولا تحوّل الشرح لنصائح إنتاجية',
                '- لو المستخدم طلب إجراءً في المنصة أو تحكماً صريحاً بالمؤقت، نفّذه من خلال أوامر سند ثم أكّد النتيجة الفعلية فقط'
            );

            if (extraPrompt) {
                rules.push('');
                rules.push('📌 **تعليمات إضافية**:');
                rules.push(extraPrompt);
            }

            return rules.join('\n');
        },

        buildPlatformContext: function () {
            var userState = Agent && Agent.getUserState ? Agent.getUserState() || {} : {};
            var timer = Nezamko.TimerControl && Nezamko.TimerControl.getState
                ? Nezamko.TimerControl.getState()
                : null;
            var modeNames = { stopwatch: 'ساعة إيقاف', pomodoro: 'بومودورو', custom: 'مؤقت مخصص' };
            var statusNames = { idle: 'متوقف', running: 'يعمل', paused: 'متوقف مؤقتاً' };
            var priorityTask = (userState.todayTasks || []).slice().sort(function (a, b) {
                var rank = { urgent: 4, high: 3, medium: 2, low: 1 };
                return (rank[b.priority] || 1) - (rank[a.priority] || 1);
            })[0];
            var sections = [
                'السياق الحالي من المنصة:',
                '- وقت المذاكرة اليوم: ' + (userState.hoursToday || 0) + ' ساعة من هدف ' + (userState.dailyGoal || 4) + ' ساعات.',
                '- المهمة الحالية ذات الأولوية: ' +
                    (priorityTask ? priorityTask.title : 'لا توجد مهمة محددة لليوم.')
            ];

            if (timer) {
                sections.push(
                    '- حالة المؤقت: ' + (statusNames[timer.status] || timer.status) +
                    '؛ النمط: ' + (modeNames[timer.mode] || timer.mode) +
                    '؛ الوقت المعروض: ' + timer.clock
                );
                sections.push('- المهمة المرتبطة بجلسة المؤقت: ' + (timer.item ? timer.item.title : 'لا توجد.'));
            }
            if (userState.timeBlocks && userState.timeBlocks.length) {
                sections.push('- بلوكات اليوم: ' + userState.timeBlocks.slice(0, 8).map(function (block) {
                    return block.start_time + '-' + block.end_time + ' ' + block.title;
                }).join('؛ '));
            }
            if (userState.habits && userState.habits.length) {
                var todayHabitLogs = {};
                (userState.habitLogs || []).forEach(function (log) {
                    if (log.completed) todayHabitLogs[String(log.habit_id)] = true;
                });
                sections.push('- عادات نشطة: ' + userState.habits.filter(function (habit) {
                    return habit.is_active !== false;
                }).slice(0, 6).map(function (habit) {
                    return habit.name + (todayHabitLogs[String(habit.id)] ? ' (تمت اليوم)' : ' (لم تسجل اليوم)');
                }).join('، '));
            }
            if (userState.routines && userState.routines.length) {
                sections.push('- روتين نشط: ' + userState.routines.filter(function (routine) {
                    return routine.is_active !== false;
                }).slice(0, 5).map(function (routine) { return routine.title; }).join('، '));
            }
            if (userState.distractions && userState.distractions.length) {
                sections.push('- مشتتات مسجلة اليوم: ' + userState.distractions.slice(0, 5).map(function (item) {
                    return item.name + ' (' + (item.duration_minutes || 0) + ' دقيقة)';
                }).join('، '));
            }
            if (userState.reviews && userState.reviews.length) {
                var review = userState.reviews[0];
                sections.push('- آخر مراجعة: إنتاجية ' + (review.productivity_score || 'غير مسجلة') +
                    '/10، طاقة ' + (review.energy_level || 'غير مسجلة') + '/10، والتحسين المقترح: ' +
                    (review.what_to_improve || 'غير مسجل'));
            }
            return sections.join('\n');
        },

        send: function (message, options) {
            options = options || {};
            var context = options.context || 'normal';
            var extraPrompt = options.extraPrompt || '';

            if (!message || !message.trim()) {
                return Promise.reject(new Error('رسالة فاضية'));
            }

            if (!isUserLoggedIn()) {
                return Promise.reject(new Error('سجّل الدخول أولاً لاستخدام مساعد Gemini.'));
            }

            if (!isAgentReady()) {
                return Promise.reject(new Error('مساعد Gemini غير جاهز حالياً.'));
            }

            var text = message.trim();
            StudyState.chat.isSending = true;

            return Agent.refreshUserState().then(function () {
                var platformContext = StudyChat.buildPlatformContext();
                var combinedPrompt = [extraPrompt, platformContext].filter(function (part) {
                    return !!part;
                }).join('\n\n');
                var studyPrompt = StudyChat.buildStudyPrompt(text, context, combinedPrompt);

                console.log('📚 Study:', StudyContext.subject, '| Level:', StudyContext.level, '| Context:', context);
                return Agent.sendMessage(text, {
                    systemPromptOverride: studyPrompt,
                    studyMode: true
                });
            }).then(function (result) {
                StudyState.chat.isSending = false;

                var cleaned = cleanMathSymbols(result.response);

                return {
                    response: cleaned,
                    rawResponse: result.response,
                    source: result.source,
                    subject: StudyContext.subject,
                    context: context
                };
            }).catch(function (e) {
                StudyState.chat.isSending = false;
                console.error('StudyChat send error:', e);
                throw e;
            });
        },

        // الصوت (TTS)
        speak: function (text, onEnd) {
            if (!('speechSynthesis' in window)) {
                console.warn('⚠️ Speech Synthesis مش مدعوم');
                return false;
            }
            try {
                window.speechSynthesis.cancel();

                var cleanText = String(text)
                    .replace(/[#*_`~\[\]()]/g, ' ')
                    .replace(/\s+/g, ' ')
                    .trim();

                var utterance = new SpeechSynthesisUtterance(cleanText);
                utterance.lang = 'ar-EG';
                utterance.rate = 0.95;
                utterance.pitch = 1.0;
                utterance.volume = 1.0;

                var voices = window.speechSynthesis.getVoices();
                var arabicVoice = voices.find(function (v) {
                    return v.lang.indexOf('ar') === 0;
                });
                if (arabicVoice) utterance.voice = arabicVoice;

                if (onEnd) utterance.onend = onEnd;

                StudyState.speaking.currentUtterance = utterance;
                window.speechSynthesis.speak(utterance);
                return true;
            } catch (e) {
                return false;
            }
        },

        stopSpeaking: function () {
            if ('speechSynthesis' in window) {
                window.speechSynthesis.cancel();
                StudyState.speaking.currentUtterance = null;
            }
        },

        // الصوت (STT)
        startListening: function (onResult, onError) {
            var SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
            if (!SpeechRecognition) {
                if (onError) onError(new Error('الصوت مش مدعوم في المتصفح ده'));
                return null;
            }

            var recognition = new SpeechRecognition();
            recognition.lang = 'ar-EG';
            recognition.continuous = false;
            recognition.interimResults = false;
            recognition.maxAlternatives = 1;

            recognition.onresult = function (event) {
                var transcript = event.results[0][0].transcript;
                if (onResult) onResult(transcript);
            };

            recognition.onerror = function (event) {
                if (onError) onError(new Error(event.error || 'حصل خطأ في الصوت'));
            };

            try {
                recognition.start();
                return recognition;
            } catch (e) {
                if (onError) onError(e);
                return null;
            }
        },

        cleanMath: cleanMathSymbols,
        renderMarkdown: MarkdownRenderer.render
    };    // ============================================================
    // 4. WISDOM DISPLAY — Netflix Style
    // ============================================================
    var WisdomDisplay = {
        containerEl: null,
        intervalMs: 300000,

        init: function (containerSelector) {
            this.containerEl = $(containerSelector);
            if (!this.containerEl) {
                console.warn('⚠️ Wisdom container مش موجود');
                return;
            }
            this._fetchAndShowAI();
        },

        start: function () {
            if (StudyState.wisdom.intervalId) return;
            var self = this;
            StudyState.wisdom.intervalId = setInterval(function () {
                self._fetchAndShowAI();
            }, this.intervalMs);
            console.log('✨ Wisdom display started');
        },

        stop: function () {
            if (StudyState.wisdom.intervalId) {
                clearInterval(StudyState.wisdom.intervalId);
                StudyState.wisdom.intervalId = null;
            }
            console.log('✨ Wisdom display stopped');
        },

        show: function (wisdom) {
            if (!this.containerEl || !wisdom) return;
            var el = this.containerEl;
            var text = wisdom.text || '';
            var source = wisdom.source || '';

            var html = '<div class="wisdom-icon-wrap">💡</div>' +
                '<div class="wisdom-content">' +
                    '<div class="wisdom-text">' + Helpers.escapeHtml(text) + '</div>' +
                    (source ? '<div class="wisdom-source">— ' + Helpers.escapeHtml(source) + '</div>' : '') +
                '</div>';

            el.style.opacity = '0';
            el.style.transform = 'translateY(10px)';

            setTimeout(function () {
                el.innerHTML = html;
                el.style.transition = 'opacity 0.6s ease, transform 0.6s ease';
                el.style.opacity = '1';
                el.style.transform = 'translateY(0)';
            }, 50);

            StudyState.wisdom.current = wisdom;
        },

        _fetchAndShowAI: function () {
            var self = this;
            WisdomEngine.getAI('مذاكرة وتركيز').then(function (wisdom) {
                self.show(wisdom);
            }).catch(function (error) {
                console.warn('تعذر توليد عبارة المذاكرة من Gemini:', error);
            });
        }
    };

    // ============================================================
    // 5. MILESTONES
    // ============================================================
    var Milestones = {
        checkpoints: [5, 10, 15, 20, 25, 30, 45, 60, 90, 120],

        check: function (elapsedMinutes) {
            var last = StudyState.milestones.lastCelebrated;
            var current = null;

            for (var i = 0; i < this.checkpoints.length; i++) {
                var cp = this.checkpoints[i];
                if (elapsedMinutes >= cp && cp > last) {
                    current = cp;
                }
            }

            if (current && current > last) {
                StudyState.milestones.lastCelebrated = current;
                this.celebrate(current);
            }
        },

        celebrate: function (minutes) {
            var msgs = [
                '🎉 ' + minutes + ' دقيقة تركيز! إنت رهيب!',
                '🔥 ' + minutes + ' دقيقة! كمّل كده!',
                '⭐ ' + minutes + ' دقيقة — إنجاز!',
                '💪 ' + minutes + ' دقيقة — فخور بيك!'
            ];
            var msg = msgs[Math.floor(Math.random() * msgs.length)];
            if (Toast) Toast.success(msg);

            if (window.Nezamko.TimerStudy && window.Nezamko.TimerStudy.celebrate) {
                window.Nezamko.TimerStudy.celebrate();
            }
        },

        reset: function () {
            StudyState.milestones.lastCelebrated = 0;
        }
    };

    // ============================================================
    // 6. STUDY STREAK
    // ============================================================
    var StudyStreak = {
        STORAGE_KEY: 'nezamko_study_streak',

        load: function () {
            try {
                var data = JSON.parse(localStorage.getItem(this.STORAGE_KEY) || '{}');
                StudyState.streak = data;
                return data;
            } catch (e) {
                return { count: 0, lastDate: null };
            }
        },

        save: function () {
            try {
                localStorage.setItem(this.STORAGE_KEY, JSON.stringify(StudyState.streak));
            } catch (e) {}
        },

        recordSession: function () {
            var today = Helpers.todayISO();
            var data = this.load();

            if (data.lastDate === today) return data.count;

            var yesterday = new Date(Date.now() - 86400000).toISOString().split('T')[0];

            if (data.lastDate === yesterday) {
                data.count = (data.count || 0) + 1;
            } else {
                data.count = 1;
            }

            data.lastDate = today;
            StudyState.streak = data;
            this.save();
            return data.count;
        },

        get: function () {
            return StudyState.streak.count || 0;
        }
    };

    // ============================================================
    // 7. STUDY TIMER
    // ============================================================
    var StudyTimer = {
        start: function () {
            console.log('📚 Study session started');
            StudyStreak.recordSession();
            WisdomDisplay.start();

            if (StudyState.ticking.enabled) {
                TickingSound.start(StudyState.ticking.soundType);
            }

            Milestones.reset();

            if (FocusEnhancements && StudyState.focusAnimations.isRunning === false) {
                if (document.getElementById('focusOverlay') &&
                    document.getElementById('focusOverlay').classList.contains('show')) {
                    FocusEnhancements.start();
                }
            }
        },

        stop: function (elapsedMinutes) {
            console.log('📚 Study session stopped after', elapsedMinutes, 'minutes');
            WisdomDisplay.stop();
            TickingSound.stop();

            if (elapsedMinutes >= 25) {
                if (Toast) Toast.success('🎉 جلسة ' + elapsedMinutes + ' دقيقة — إنت بطل!');
            }
        },

        tick: function (elapsedSeconds) {
            var minutes = Math.floor(elapsedSeconds / 60);
            Milestones.check(minutes);
        }
    };

    // ============================================================
    // 8. FOCUS ENHANCEMENTS
    // ⚠️ كل الميثودز جوّا الـ object ده
    // ============================================================
    var FocusEnhancements = {
        starsEl: null,
        particlesEl: null,
        waveformEl: null,
        wisdomFloatEl: null,
        focusChatPanel: null,
        focusChatFab: null,
        initialized: false,

        // ---------- INIT ----------
        init: function () {
            if (this.initialized) return;
            var focusOverlay = document.getElementById('focusOverlay');
            if (!focusOverlay) {
                console.warn('⚠️ Focus overlay مش موجود');
                return;
            }

            this.starsEl = document.createElement('div');
            this.starsEl.className = 'focus-stars-bg';
            focusOverlay.insertBefore(this.starsEl, focusOverlay.firstChild);

            this.particlesEl = document.createElement('div');
            this.particlesEl.className = 'focus-particles-bg';
            focusOverlay.insertBefore(this.particlesEl, focusOverlay.firstChild);

            this.waveformEl = document.createElement('div');
            this.waveformEl.className = 'focus-waveform-bg';
            focusOverlay.insertBefore(this.waveformEl, focusOverlay.firstChild);

            this.wisdomFloatEl = document.createElement('div');
            this.wisdomFloatEl.className = 'focus-wisdom-float';
            focusOverlay.appendChild(this.wisdomFloatEl);

            this._buildFocusChat(focusOverlay);
            this._enhanceStyleSwitcher(focusOverlay);
            this._bindCopyAndSpeakButtons();

            this.initialized = true;
            console.log('✨ Focus Enhancements initialized');
        },

        // ---------- BIND COPY AND SPEAK BUTTONS ----------
        _bindCopyAndSpeakButtons: function () {
            document.addEventListener('click', function (e) {
                var copyBtn = e.target.closest('.code-copy-btn');
                if (copyBtn) {
                    var code = decodeURIComponent(copyBtn.dataset.code || '');
                    if (navigator.clipboard) {
                        navigator.clipboard.writeText(code).then(function () {
                            if (Toast) Toast.success('تم النسخ ✅');
                            copyBtn.textContent = '✅ تم';
                            setTimeout(function () { copyBtn.textContent = '📋 نسخ'; }, 1500);
                        }).catch(function () {
                            if (Toast) Toast.error('مش قادر أنسخ');
                        });
                    }
                    return;
                }

                var speakBtn = e.target.closest('.msg-speak-btn');
                if (speakBtn) {
                    var text = speakBtn.dataset.text || '';
                    if (StudyState.speaking.currentUtterance) {
                        StudyChat.stopSpeaking();
                        speakBtn.textContent = '🔊';
                    } else {
                        StudyChat.speak(decodeURIComponent(text));
                        speakBtn.textContent = '🔇';
                        setTimeout(function () { speakBtn.textContent = '🔊'; }, 100);
                    }
                    return;
                }

                var msgCopyBtn = e.target.closest('.msg-copy-btn');
                if (msgCopyBtn) {
                    var msgText = decodeURIComponent(msgCopyBtn.dataset.text || '');
                    if (navigator.clipboard) {
                        navigator.clipboard.writeText(msgText).then(function () {
                            if (Toast) Toast.success('تم النسخ ✅');
                            msgCopyBtn.textContent = '✅';
                            setTimeout(function () { msgCopyBtn.textContent = '📋'; }, 1500);
                        }).catch(function () {});
                    }
                }
            });
        },

        // ---------- BUILD FOCUS CHAT ----------
        _buildFocusChat: function (focusOverlay) {
            var self = this;

            var fab = document.createElement('button');
            fab.className = 'focus-chat-fab';
            fab.type = 'button';
            fab.id = 'focusChatFab';
            fab.innerHTML = '💬';
            fab.title = 'اسأل سند';

            var panel = document.createElement('div');
            panel.className = 'focus-chat-panel';
            panel.id = 'focusChatPanel';
            panel.innerHTML =
                '<div class="focus-chat-header">' +
                    '<div class="focus-chat-avatar">🤝</div>' +
                    '<div class="focus-chat-info">' +
                        '<div class="focus-chat-name">سند</div>' +
                        '<div class="focus-chat-status">مساعدك في المذاكرة</div>' +
                    '</div>' +
                    '<button class="focus-chat-close" id="focusChatClose" type="button">✕</button>' +
                '</div>' +
                '<div class="focus-chat-messages" id="focusChatMessages">' +
                    '<div class="focus-chat-empty">' +
                        '<div class="focus-chat-empty-icon">💬</div>' +
                        '<div>اسألني أي حاجة</div>' +
                        '<div class="focus-chat-empty-hint">مثال: "اشرحلي Pythagoras" أو "نصيحة للتركيز"</div>' +
                    '</div>' +
                '</div>' +
                '<div class="focus-chat-input-wrap">' +
                    '<div class="focus-chat-input-row">' +
                        '<textarea class="focus-chat-input" id="focusChatInput" placeholder="اكتب سؤالك..." rows="1"></textarea>' +
                        '<button class="focus-chat-action" id="focusChatMic" type="button" title="تكلّم">🎤</button>' +
                        '<button class="focus-chat-action send" id="focusChatSend" type="button" title="ابعت">➤</button>' +
                    '</div>' +
                '</div>';

            focusOverlay.appendChild(fab);
            focusOverlay.appendChild(panel);

            this.focusChatFab = fab;
            this.focusChatPanel = panel;

            fab.addEventListener('click', function () {
                var isOpen = panel.classList.contains('show');
                panel.classList.toggle('show', !isOpen);
                fab.classList.toggle('active', !isOpen);
                if (!isOpen) {
                    setTimeout(function () {
                        var input = document.getElementById('focusChatInput');
                        if (input) input.focus();
                    }, 300);
                }
            });

            document.getElementById('focusChatClose').addEventListener('click', function () {
                panel.classList.remove('show');
                fab.classList.remove('active');
            });

            document.getElementById('focusChatSend').addEventListener('click', function () {
                self._sendFocusMessage();
            });

            document.getElementById('focusChatInput').addEventListener('keydown', function (e) {
                if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    self._sendFocusMessage();
                }
            });

            var micBtn = document.getElementById('focusChatMic');
            micBtn.addEventListener('click', function () {
                micBtn.classList.add('listening');
                micBtn.textContent = '🔴';

                StudyChat.startListening(
                    function (transcript) {
                        micBtn.classList.remove('listening');
                        micBtn.textContent = '🎤';
                        var input = document.getElementById('focusChatInput');
                        if (input) input.value = transcript;
                        self._sendFocusMessage();
                    },
                    function () {
                        micBtn.classList.remove('listening');
                        micBtn.textContent = '🎤';
                        if (Toast) Toast.error('الصوت مش شغال');
                    }
                );
            });
        },

        // ---------- SEND FOCUS MESSAGE ----------
        _sendFocusMessage: function () {
            var self = this;
            var input = document.getElementById('focusChatInput');
            var sendBtn = document.getElementById('focusChatSend');
            if (!input) return;

            var text = input.value.trim();
            if (!text) return;

            input.value = '';
            if (sendBtn) sendBtn.disabled = true;

            this._appendFocusMessage('user', text);
            this._appendFocusTyping();

            StudyChat.send(text, {
                context: 'focus',
                extraPrompt: 'المستخدم في **وضع التركيز العميق** — عايز إجابة **مفصّلة بمستوى جامعي**. ' +
                             'اشرح بعمق أكاديمي كامل: مصطلحات دقيقة، معادلات، آلية، أسباب، أمثلة تطبيقية. ' +
                             'مفيش حشو — بس الإجابة لازم تكون مفصّلة. ' +
                             'الهيكل: جواب مباشر → شرح تفصيلي → آلية → معادلات → مثال → ملخص.'
            }).then(function (result) {
                self._removeFocusTyping();
                self._appendFocusMessage('assistant', result.response, result.rawResponse);
            }).catch(function (error) {
                self._removeFocusTyping();
                Toast.error(error.message || 'تعذر توليد الرد من Gemini.');
            }).finally(function () {
                if (sendBtn) sendBtn.disabled = false;
                input.focus();
            });
        },

        // ---------- APPEND MESSAGE (Markdown + Copy + Speak) ----------
        _appendFocusMessage: function (role, text, rawText) {
            var container = document.getElementById('focusChatMessages');
            if (!container) return;

            var isUser = role === 'user';
            var avatarEmoji = isUser ? '👤' : '🤝';
            var contentHtml;

            if (isUser) {
                contentHtml = Helpers.escapeHtml(text).replace(/\n/g, '<br>');
            } else {
                contentHtml = MarkdownRenderer.render(text);
            }

            var actionsHtml = '';
            if (!isUser) {
                var encodedText = encodeURIComponent(text.substring(0, 500));
                actionsHtml =
                    '<div class="msg-actions">' +
                        '<button class="msg-action-btn msg-copy-btn" data-text="' + encodedText + '" title="نسخ">📋</button>' +
                        '<button class="msg-action-btn msg-speak-btn" data-text="' + encodedText + '" title="اقرأ">🔊</button>' +
                    '</div>';
            }

            var div = document.createElement('div');
            div.className = 'focus-chat-msg ' + (isUser ? 'user' : 'assistant');
            div.innerHTML =
                '<div class="focus-chat-msg-avatar">' + avatarEmoji + '</div>' +
                '<div class="focus-chat-msg-content">' +
                    '<div class="focus-chat-msg-bubble">' + contentHtml + '</div>' +
                    actionsHtml +
                '</div>';

            var empty = container.querySelector('.focus-chat-empty');
            if (empty) empty.remove();

            container.appendChild(div);
            setTimeout(function () { container.scrollTop = container.scrollHeight; }, 50);
        },

        _appendFocusTyping: function () {
            var container = document.getElementById('focusChatMessages');
            if (!container) return;

            var div = document.createElement('div');
            div.id = 'focusChatTyping';
            div.className = 'focus-chat-msg assistant';
            div.innerHTML =
                '<div class="focus-chat-msg-avatar">🤝</div>' +
                '<div class="focus-chat-msg-bubble"><div class="msg-typing">' +
                    '<div class="msg-typing-dot"></div>' +
                    '<div class="msg-typing-dot"></div>' +
                    '<div class="msg-typing-dot"></div>' +
                '</div></div>';
            container.appendChild(div);
            setTimeout(function () { container.scrollTop = container.scrollHeight; }, 50);
        },

        _removeFocusTyping: function () {
            var el = document.getElementById('focusChatTyping');
            if (el) el.remove();
        },

        // ---------- STYLE SWITCHER ----------
        _enhanceStyleSwitcher: function (focusOverlay) {
            var switcher = focusOverlay.querySelector('.focus-style-switcher');
            if (!switcher) return;

            var styles = [
                { key: 'bigClock', icon: '🕐', title: 'ساعة كبيرة' },
                { key: 'analog',   icon: '⏱️', title: 'ساعة عقارب' },
                { key: 'flip',     icon: '🔢', title: 'أرقام' },
                { key: 'pulse',    icon: '💫', title: 'موجة' },
                { key: 'galaxy',   icon: '🌌', title: 'مجرة' },
                { key: 'aurora',   icon: '🌠', title: 'شفق' },
                { key: 'orbit',    icon: '🪐', title: 'مدارات' },
                { key: 'zen',      icon: '🧘', title: 'زين' },
                { key: 'wave',     icon: '🌊', title: 'موجات' },
                { key: 'minimal',  icon: '✨', title: 'بسيط' }
            ];

            switcher.innerHTML = styles.map(function (s) {
                return '<button class="focus-style-btn" data-focus-style="' + s.key + '" type="button" title="' + s.title + '">' + s.icon + '</button>';
            }).join('');

            this._createMissingStyleContainers(focusOverlay);
        },

        _createMissingStyleContainers: function (focusOverlay) {
            var newStyles = [
                {
                    key: 'galaxy',
                    html: '<div class="focus-galaxy-wrap">' +
                        '<div class="focus-galaxy-ring r1"></div>' +
                        '<div class="focus-galaxy-ring r2"></div>' +
                        '<div class="focus-galaxy-ring r3"></div>' +
                        '<div class="focus-galaxy-core">' +
                            '<div class="focus-big-clock" data-galaxy-clock>00:00:00</div>' +
                        '</div></div>'
                },
                {
                    key: 'aurora',
                    html: '<div class="focus-aurora-wrap">' +
                        '<div class="focus-aurora-blob b1"></div>' +
                        '<div class="focus-aurora-blob b2"></div>' +
                        '<div class="focus-aurora-blob b3"></div>' +
                        '<div class="focus-aurora-content">' +
                            '<div class="focus-big-clock" data-aurora-clock>00:00:00</div>' +
                        '</div></div>'
                },
                {
                    key: 'orbit',
                    html: '<div class="focus-orbit-wrap">' +
                        '<div class="focus-orbit-planet p1"></div>' +
                        '<div class="focus-orbit-planet p2"></div>' +
                        '<div class="focus-orbit-planet p3"></div>' +
                        '<div class="focus-orbit-core">' +
                            '<div class="focus-big-clock" data-orbit-clock>00:00:00</div>' +
                        '</div></div>'
                },
                {
                    key: 'zen',
                    html: '<div class="focus-zen-wrap">' +
                        '<div class="focus-zen-circle c1"></div>' +
                        '<div class="focus-zen-circle c2"></div>' +
                        '<div class="focus-zen-circle c3"></div>' +
                        '<div class="focus-zen-content">' +
                            '<div class="focus-big-clock" data-zen-clock>00:00:00</div>' +
                        '</div></div>'
                },
                {
                    key: 'wave',
                    html: '<div class="focus-wave-wrap">' +
                        '<div class="focus-wave-ring wr1"></div>' +
                        '<div class="focus-wave-ring wr2"></div>' +
                        '<div class="focus-wave-ring wr3"></div>' +
                        '<div class="focus-wave-core">' +
                            '<div class="focus-big-clock" data-wave-clock>00:00:00</div>' +
                        '</div></div>'
                },
                {
                    key: 'minimal',
                    html: '<div class="focus-minimal-wrap">' +
                        '<div class="focus-big-clock" data-minimal-clock>00:00:00</div>' +
                        '<div class="focus-minimal-line"></div>' +
                        '</div>'
                }
            ];

            newStyles.forEach(function (s) {
                if (!focusOverlay.querySelector('[data-focus-show="' + s.key + '"]')) {
                    var div = document.createElement('div');
                    div.className = 'focus-style';
                    div.setAttribute('data-focus-show', s.key);
                    div.innerHTML = s.html;
                    var controls = focusOverlay.querySelector('.focus-controls');
                    if (controls) {
                        focusOverlay.insertBefore(div, controls);
                    } else {
                        focusOverlay.appendChild(div);
                    }
                }
            });
        },

        // ---------- STARS ----------
        _spawnStars: function () {
            if (!this.starsEl) return;
            this.starsEl.innerHTML = '';

            var starCount = 80;
            for (var i = 0; i < starCount; i++) {
                var star = document.createElement('div');
                star.className = 'focus-star';
                var size = Math.random() * 2 + 1;
                star.style.width = size + 'px';
                star.style.height = size + 'px';
                star.style.left = Math.random() * 100 + '%';
                star.style.top = Math.random() * 100 + '%';
                star.style.opacity = (Math.random() * 0.6 + 0.3).toString();
                star.style.animationDelay = (Math.random() * 3) + 's';
                star.style.animationDuration = (Math.random() * 2 + 2) + 's';
                this.starsEl.appendChild(star);
            }

            var shootCount = 3;
            for (var j = 0; j < shootCount; j++) {
                var shoot = document.createElement('div');
                shoot.className = 'focus-shooting-star';
                shoot.style.left = (Math.random() * 60) + '%';
                shoot.style.top = (Math.random() * 40) + '%';
                shoot.style.animationDelay = (Math.random() * 10) + 's';
                this.starsEl.appendChild(shoot);
            }
        },

        // ---------- PARTICLES ----------
        _spawnParticles: function () {
            if (!this.particlesEl) return;
            this.particlesEl.innerHTML = '';

            var count = 30;
            var colors = ['#6366F1', '#8B5CF6', '#EC4899', '#06B6D4', '#F59E0B'];

            for (var i = 0; i < count; i++) {
                var p = document.createElement('div');
                p.className = 'focus-particle';
                var size = Math.random() * 4 + 2;
                p.style.width = size + 'px';
                p.style.height = size + 'px';
                p.style.background = colors[i % colors.length];
                p.style.left = Math.random() * 100 + '%';
                p.style.top = (Math.random() * 100 + 100) + '%';
                p.style.animationDuration = (Math.random() * 15 + 10) + 's';
                p.style.animationDelay = (Math.random() * 10) + 's';
                p.style.opacity = (Math.random() * 0.5 + 0.3).toString();
                this.particlesEl.appendChild(p);
            }
        },

        // ---------- WISDOM FLOAT ----------
        _startWisdomFloat: function () {
            if (!this.wisdomFloatEl) return;
            var self = this;

            setTimeout(function () {
                if (!StudyState.focusAnimations.isRunning) return;
                WisdomEngine.getAI('جلسة تركيز نشطة').then(function (wisdom) {
                    if (!StudyState.focusAnimations.isRunning) return;
                    self.wisdomFloatEl.textContent = wisdom.text;
                    self.wisdomFloatEl.classList.add('show');
                    StudyState.focusAnimations.wisdomShowTimeout = setTimeout(function () {
                        self.wisdomFloatEl.classList.remove('show');
                    }, 8000);
                }).catch(function (error) {
                    console.warn('تعذر توليد عبارة التركيز من Gemini:', error);
                });
            }, 3000);
        },

        // ---------- WAVEFORM ----------
        _startWaveform: function () {
            if (!this.waveformEl) return;
            this.waveformEl.innerHTML = '';

            for (var i = 0; i < 5; i++) {
                var bar = document.createElement('div');
                bar.className = 'focus-waveform-bar';
                bar.style.animationDelay = (i * 0.15) + 's';
                this.waveformEl.appendChild(bar);
            }
        },

        // ---------- SWITCH FOCUS STYLE ----------
        switchFocusStyle: function (styleKey) {
            var focusOverlay = document.getElementById('focusOverlay');
            if (!focusOverlay) return;

            var styles = focusOverlay.querySelectorAll('.focus-style');
            styles.forEach(function (el) {
                el.classList.toggle('show', el.dataset.focusShow === styleKey);
            });

            var buttons = focusOverlay.querySelectorAll('.focus-style-btn');
            buttons.forEach(function (b) {
                b.classList.toggle('active', b.dataset.focusStyle === styleKey);
            });

            console.log('🎨 Focus style →', styleKey);
        },

        // ---------- START ----------
        start: function () {
            StudyState.focusAnimations.isRunning = true;
            this._spawnStars();
            this._spawnParticles();
            this._startWaveform();
            this._startWisdomFloat();
            console.log('✨ Focus animations started');
        },

        // ---------- STOP ----------
        stop: function () {
            StudyState.focusAnimations.isRunning = false;

            if (this.starsEl) this.starsEl.innerHTML = '';
            if (this.particlesEl) this.particlesEl.innerHTML = '';
            if (this.waveformEl) this.waveformEl.innerHTML = '';
            if (this.wisdomFloatEl) {
                this.wisdomFloatEl.classList.remove('show');
                this.wisdomFloatEl.textContent = '';
            }

            if (StudyState.focusAnimations.wisdomShowTimeout) {
                clearTimeout(StudyState.focusAnimations.wisdomShowTimeout);
                StudyState.focusAnimations.wisdomShowTimeout = null;
            }

            if (this.focusChatPanel) {
                this.focusChatPanel.classList.remove('show');
                this.focusChatFab.classList.remove('active');
            }

            StudyChat.stopSpeaking();

            console.log('✨ Focus animations stopped');
        },

        // ---------- UPDATE CLOCK ----------
        updateClock: function (clockText) {
            if (!StudyState.focusAnimations.isRunning) return;

            var selectors = [
                '[data-galaxy-clock]',
                '[data-aurora-clock]',
                '[data-orbit-clock]',
                '[data-zen-clock]',
                '[data-wave-clock]',
                '[data-minimal-clock]'
            ];

            selectors.forEach(function (sel) {
                var els = document.querySelectorAll(sel);
                els.forEach(function (el) {
                    if (el.textContent !== clockText) el.textContent = clockText;
                });
            });
        }
    };    // ============================================================
    // PUBLIC API
    // ============================================================
    window.Nezamko.TimerStudy = {
        // ⭐ StudyContext — متاح للـ timer.js
        StudyContext: StudyContext,

        // ⭐ MarkdownRenderer — متاح خارجيًا
        Markdown: MarkdownRenderer,

        // ⭐ Math Cleaner — متاح خارجيًا
        cleanMath: cleanMathSymbols,

        init: function () {
            StudyState.user = Auth.getUser();
            StudyStreak.load();

            if (!StudyState.user || !StudyState.user.id) {
                console.warn('⚠️ TimerStudy: مفيش مستخدم مسجّل');
                return;
            }

            // ⚠️ init الـ Agent لو لسه ما اتعملش
            if (Agent && Agent.init && !isAgentReady()) {
                Agent.init().then(function () {
                    console.log('✅ TimerStudy: Agent ready');
                    StudyState.agentReady = true;
                }).catch(function (e) {
                    console.warn('⚠️ TimerStudy: Agent init failed:', e.message);
                });
            }

            // Init Study Context + Chat
            StudyContext.load();
            StudyChat.init();

            // Init Focus Enhancements
            FocusEnhancements.init();

            // حاول تحمّل KaTeX
            this._tryLoadKatex();

            console.log('✅ TimerStudy initialized');
        },

        // ⭐ محاولة تحميل KaTeX تلقائيًا
        _tryLoadKatex: function () {
            if (typeof window.katex !== 'undefined') {
                console.log('✅ KaTeX already loaded');
                return;
            }

            // حمّل CSS
            if (!document.querySelector('link[href*="katex"]')) {
                var link = document.createElement('link');
                link.rel = 'stylesheet';
                link.href = 'https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/katex.min.css';
                link.crossOrigin = 'anonymous';
                document.head.appendChild(link);
            }

            // حمّل JS
            if (!document.querySelector('script[src*="katex"]')) {
                var script = document.createElement('script');
                script.src = 'https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/katex.min.js';
                script.crossOrigin = 'anonymous';
                script.defer = true;
                script.onload = function () {
                    console.log('✅ KaTeX loaded');
                };
                script.onerror = function () {
                    console.warn('⚠️ KaTeX failed to load — fallback mode');
                };
                document.head.appendChild(script);
            }
        },

        // Wisdom
        Wisdom: WisdomDisplay,
        WisdomEngine: WisdomEngine,

        // Ticking
        Ticking: TickingSound,

        // Chat
        Chat: StudyChat,

        // Study
        Timer: StudyTimer,
        Streak: StudyStreak,
        Milestones: Milestones,

        // Focus
        Focus: FocusEnhancements,

        // State
        getState: function () { return StudyState; },

        // Helpers
        setTickingEnabled: function (enabled, type) {
            StudyState.ticking.enabled = enabled;
            if (type) StudyState.ticking.soundType = type;
            try {
                localStorage.setItem('nezamko_ticking_enabled', enabled ? '1' : '0');
                localStorage.setItem('nezamko_ticking_type', StudyState.ticking.soundType);
            } catch (e) {}
        },

        loadTickingPreference: function () {
            try {
                StudyState.ticking.enabled = localStorage.getItem('nezamko_ticking_enabled') === '1';
                StudyState.ticking.soundType = localStorage.getItem('nezamko_ticking_type') || 'soft';
            } catch (e) {}
            return StudyState.ticking;
        },

        speak: function (text) { return StudyChat.speak(text); },
        stopSpeaking: function () { StudyChat.stopSpeaking(); },

        // Celebration
        celebrate: function () {
            var overlay = document.getElementById('focusOverlay');
            if (!overlay || !overlay.classList.contains('show')) return;

            for (var i = 0; i < 30; i++) {
                var p = document.createElement('div');
                p.className = 'focus-celebrate-particle';
                var angle = Math.random() * Math.PI * 2;
                var dist = Math.random() * 300 + 100;
                p.style.setProperty('--tx', Math.cos(angle) * dist + 'px');
                p.style.setProperty('--ty', Math.sin(angle) * dist + 'px');
                p.style.background = ['#6366F1', '#8B5CF6', '#EC4899', '#F59E0B', '#10B981'][i % 5];
                overlay.appendChild(p);
                setTimeout((function (el) {
                    return function () { if (el.parentNode) el.parentNode.removeChild(el); };
                })(p), 1500);
            }
        },

        // Keep alive
        keepAlive: function () {
            var lastAlive = Date.now();
            setInterval(function () {
                if (Date.now() - lastAlive < 30000) return;
                lastAlive = Date.now();
                if (Nezamko.TimerSound && Nezamko.TimerSound.isAlphaPlaying &&
                    Nezamko.TimerSound.isAlphaPlaying()) {
                    if (Nezamko.TimerSound.ctx && Nezamko.TimerSound.ctx.state === 'suspended') {
                        Nezamko.TimerSound.ctx.resume();
                        console.log('🔄 Kept audio context alive');
                    }
                }
            }, 30000);
        }
    };

    window.Nezamko.TimerStudy.keepAlive();

    console.log('✅ Timer Study Companion v9.0 FINAL loaded');

})();