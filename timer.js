/* ============================================================
   نظامكو — Timer v10.0 PRO
   timer.js — with Study Context + Focus Enhancements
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
    var UI = Nezamko.UI;
    var XP = Nezamko.XP;
    var Motivation = Nezamko.Motivation;

    if (!Auth.requireAuth()) return;

    var $ = Helpers.$;
    var $$ = Helpers.$$;

    // ============================================================
    // SOUND ENGINE v10.0
    // ============================================================
    var SoundEngine = {
        ctx: null,
        masterGain: null,
        ambientGain: null,
        ambientNodes: null,
        ambientType: null,
        ambientVolume: 0.3,
        masterVolume: 1,
        enabled: true,
        unlocked: false,

        alphaLoop: {
            audioA: null,
            audioB: null,
            activeA: true,
            gainA: null,
            gainB: null,
            crossfadeMs: 2000,
            intervalId: null,
            isRunning: false,
            source: 'alpha.mp3',
            volume: 0.3,
            _crossfading: false
        },

        init: function () {
            if (this.ctx) return;
            try {
                this.ctx = new (window.AudioContext || window.webkitAudioContext)();
                this.masterGain = this.ctx.createGain();
                this.masterGain.gain.value = this.masterVolume;
                this.masterGain.connect(this.ctx.destination);
                console.log('🎵 SoundEngine v10.0 ready. State:', this.ctx.state);
            } catch (e) {
                console.error('❌ AudioContext failed:', e);
                this.enabled = false;
            }
        },

        ensure: function () {
            if (!this.ctx) this.init();
            if (this.ctx && this.ctx.state === 'suspended') {
                this.ctx.resume().then(function () {
                    console.log('🎵 AudioContext resumed');
                }).catch(function (e) {
                    console.warn('⚠️ Resume failed:', e);
                });
            }
            return this.ctx;
        },

        unlock: function () {
            var self = this;
            var handler = function () {
                self.ensure();
                self.unlocked = true;
                document.removeEventListener('click', handler);
                document.removeEventListener('touchstart', handler);
                document.removeEventListener('keydown', handler);
                console.log('🔓 Audio unlocked');
            };
            document.addEventListener('click', handler, { once: true });
            document.addEventListener('touchstart', handler, { once: true });
            document.addEventListener('keydown', handler, { once: true });
        },

        setMasterVolume: function (vol) {
            this.masterVolume = Math.max(0, Math.min(1, vol));
            if (this.masterGain) this.masterGain.gain.value = this.masterVolume;
        },

        // ---------- DUCKING ----------
        duckAmbient: function (duration, factor) {
            factor = factor || 0.15;
            if (this.alphaLoop.isRunning) this._duckAlpha(duration, factor);
            if (!this.ambientGain) return;

            var now = this.ctx.currentTime;
            var originalVol = this.ambientVolume;
            try {
                this.ambientGain.gain.cancelScheduledValues(now);
                this.ambientGain.gain.setValueAtTime(this.ambientGain.gain.value, now);
                this.ambientGain.gain.linearRampToValueAtTime(originalVol * factor, now + 0.05);
                this.ambientGain.gain.linearRampToValueAtTime(originalVol, now + duration);
            } catch (e) {}
        },

        _duckAlpha: function (duration, factor) {
            var loop = this.alphaLoop;
            var activeGain = loop.activeA ? loop.gainA : loop.gainB;
            if (!activeGain) return;

            var now = this.ctx.currentTime;
            var originalVol = loop.volume;
            try {
                activeGain.gain.cancelScheduledValues(now);
                activeGain.gain.setValueAtTime(activeGain.gain.value, now);
                activeGain.gain.linearRampToValueAtTime(originalVol * factor, now + 0.05);
                activeGain.gain.linearRampToValueAtTime(originalVol, now + duration);
            } catch (e) {}
        },

        // ============================================================
        // ALPHA LOOP
        // ============================================================
        startAlphaLoop: function (sourceFile, volume) {
            var self = this;
            var ctx = this.ensure();
            if (!ctx) return;

            if (this.alphaLoop.isRunning) this.stopAlphaLoop();

            this.alphaLoop.source = sourceFile || 'alpha.mp3';
            this.alphaLoop.volume = (volume != null) ? volume : this.ambientVolume;
            this.alphaLoop.isRunning = true;
            this.alphaLoop._crossfading = false;

            var loop = this.alphaLoop;

            try {
                loop.audioA = new Audio(loop.source);
                loop.audioB = new Audio(loop.source);
                loop.audioA.loop = false;
                loop.audioB.loop = false;
                loop.audioA.preload = 'auto';
                loop.audioB.preload = 'auto';
                loop.audioA.crossOrigin = 'anonymous';
                loop.audioB.crossOrigin = 'anonymous';

                loop.gainA = ctx.createGain();
                loop.gainB = ctx.createGain();
                loop.gainA.gain.value = loop.volume;
                loop.gainB.gain.value = 0;

                var srcA = ctx.createMediaElementSource(loop.audioA);
                var srcB = ctx.createMediaElementSource(loop.audioB);

                srcA.connect(loop.gainA);
                srcB.connect(loop.gainB);

                loop.gainA.connect(this.masterGain);
                loop.gainB.connect(this.masterGain);

                loop.activeA = true;
                loop.audioA.play().catch(function (e) {
                    console.warn('⚠️ alpha.mp3 playback failed:', e);
                    loop.audioA.loop = true;
                });

                loop.intervalId = setInterval(function () {
                    self._checkAlphaLoop();
                }, 200);

                console.log('🎵 Alpha loop started:', loop.source);
            } catch (e) {
                console.error('❌ Alpha loop error:', e);
                this.alphaLoop.isRunning = false;
            }
        },

        _checkAlphaLoop: function () {
            var loop = this.alphaLoop;
            if (!loop.isRunning) return;

            var current = loop.activeA ? loop.audioA : loop.audioB;
            if (!current || !current.duration || current.paused) return;

            var timeLeft = current.duration - current.currentTime;

            if (timeLeft <= (loop.crossfadeMs / 1000) && !loop._crossfading) {
                loop._crossfading = true;
                this._crossfadeAlpha();
            }

            if (current.ended && !loop._crossfading) {
                current.currentTime = 0;
                current.play().catch(function () {});
            }
        },

        _crossfadeAlpha: function () {
            var loop = this.alphaLoop;
            var ctx = this.ctx;
            var now = ctx.currentTime;
            var fadeSec = loop.crossfadeMs / 1000;

            var fromGain, toGain, fromAudio, toAudio;

            if (loop.activeA) {
                fromGain = loop.gainA;
                toGain = loop.gainB;
                fromAudio = loop.audioA;
                toAudio = loop.audioB;
            } else {
                fromGain = loop.gainB;
                toGain = loop.gainA;
                fromAudio = loop.audioB;
                toAudio = loop.audioA;
            }

            try { toAudio.currentTime = 0; } catch (e) {}
            toAudio.play().catch(function () {});

            try {
                fromGain.gain.cancelScheduledValues(now);
                toGain.gain.cancelScheduledValues(now);
                fromGain.gain.setValueAtTime(fromGain.gain.value, now);
                toGain.gain.setValueAtTime(0, now);
                fromGain.gain.linearRampToValueAtTime(0, now + fadeSec);
                toGain.gain.linearRampToValueAtTime(loop.volume, now + fadeSec);
            } catch (e) {
                console.warn('Crossfade error:', e);
            }

            setTimeout(function () {
                try { fromAudio.pause(); } catch (e) {}
                loop.activeA = !loop.activeA;
                loop._crossfading = false;
                console.log('🔄 Alpha crossfaded. Now playing:', loop.activeA ? 'A' : 'B');
            }, loop.crossfadeMs + 100);
        },

        stopAlphaLoop: function () {
            var loop = this.alphaLoop;
            if (!loop.isRunning) return;

            loop.isRunning = false;

            if (loop.intervalId) {
                clearInterval(loop.intervalId);
                loop.intervalId = null;
            }

            try {
                if (loop.audioA) { loop.audioA.pause(); loop.audioA.currentTime = 0; loop.audioA = null; }
                if (loop.audioB) { loop.audioB.pause(); loop.audioB.currentTime = 0; loop.audioB = null; }
                if (loop.gainA) { loop.gainA.disconnect(); loop.gainA = null; }
                if (loop.gainB) { loop.gainB.disconnect(); loop.gainB = null; }
            } catch (e) {}

            loop._crossfading = false;
            console.log('🎵 Alpha loop stopped');
        },

        setAlphaVolume: function (vol) {
            var loop = this.alphaLoop;
            loop.volume = Math.max(0, Math.min(1, vol));
            if (!loop.isRunning) return;

            try {
                var activeGain = loop.activeA ? loop.gainA : loop.gainB;
                if (activeGain) {
                    var now = this.ctx.currentTime;
                    activeGain.gain.cancelScheduledValues(now);
                    activeGain.gain.setValueAtTime(activeGain.gain.value, now);
                    activeGain.gain.linearRampToValueAtTime(loop.volume, now + 0.3);
                }
            } catch (e) {}
        },

        isAlphaPlaying: function () {
            return this.alphaLoop.isRunning;
        },

        // ============================================================
        // TICK SOUNDS
        // ============================================================
        playTick: function (secondsLeft) {
            if (!this.enabled) return;
            var ctx = this.ensure();
            if (!ctx) return;

            var baseFreq = 600;
            var freq = baseFreq + (10 - secondsLeft) * 30;
            var duration = 0.06;

            try {
                var osc = ctx.createOscillator();
                var gain = ctx.createGain();
                osc.type = 'sine';
                osc.frequency.value = freq;
                var now = ctx.currentTime;
                gain.gain.setValueAtTime(0.0001, now);
                gain.gain.exponentialRampToValueAtTime(0.18, now + 0.005);
                gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
                osc.connect(gain);
                gain.connect(this.masterGain);
                osc.start(now);
                osc.stop(now + duration + 0.02);
            } catch (e) {}
        },

        playTickUrgent: function (secondsLeft) {
            if (!this.enabled) return;
            var ctx = this.ensure();
            if (!ctx) return;

            var freq = 1400 + (3 - secondsLeft) * 150;
            var duration = 0.12;

            try {
                var now = ctx.currentTime;
                var osc = ctx.createOscillator();
                var gain = ctx.createGain();
                osc.type = 'square';
                osc.frequency.value = freq;
                gain.gain.setValueAtTime(0.0001, now);
                gain.gain.exponentialRampToValueAtTime(0.25, now + 0.008);
                gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
                osc.connect(gain);
                gain.connect(this.masterGain);
                osc.start(now);
                osc.stop(now + duration + 0.02);

                var osc2 = ctx.createOscillator();
                var gain2 = ctx.createGain();
                osc2.type = 'sine';
                osc2.frequency.value = freq * 1.5;
                gain2.gain.setValueAtTime(0.0001, now);
                gain2.gain.exponentialRampToValueAtTime(0.15, now + 0.008);
                gain2.gain.exponentialRampToValueAtTime(0.0001, now + duration);
                osc2.connect(gain2);
                gain2.connect(this.masterGain);
                osc2.start(now);
                osc2.stop(now + duration + 0.02);
            } catch (e) {}
        },

        playTickFinal: function () {
            if (!this.enabled) return;
            var ctx = this.ensure();
            if (!ctx) return;

            var now = ctx.currentTime;
            var masterGain = this.masterGain;
            try {
                [1800, 2200, 1800].forEach(function (freq, i) {
                    var t = now + i * 0.08;
                    var osc = ctx.createOscillator();
                    var gain = ctx.createGain();
                    osc.type = 'square';
                    osc.frequency.value = freq;
                    gain.gain.setValueAtTime(0.0001, t);
                    gain.gain.exponentialRampToValueAtTime(0.22, t + 0.008);
                    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
                    osc.connect(gain);
                    gain.connect(masterGain);
                    osc.start(t);
                    osc.stop(t + 0.08);
                });
            } catch (e) {}
        },

        // ============================================================
        // ALERT SOUNDS
        // ============================================================
        playAlert: function (type) {
            if (type === 'none' || !this.enabled) return;
            var ctx = this.ensure();
            if (!ctx) return;

            this.duckAmbient(2.5, 0.2);

            try {
                switch (type) {
                    case 'beep':    this._beep(ctx); break;
                    case 'bell':    this._bell(ctx); break;
                    case 'chime':   this._chime(ctx); break;
                    case 'digital': this._digital(ctx); break;
                    case 'nature':  this._nature(ctx); break;
                    case 'alarm':   this._alarm(ctx); break;
                    case 'soft':    this._soft(ctx); break;
                    case 'cosmic':  this._cosmic(ctx); break;
                    case 'marimba': this._marimba(ctx); break;
                    case 'ding':    this._ding(ctx); break;
                    default:        this._beep(ctx);
                }
            } catch (e) {}
        },

        _beep: function (ctx) {
            var osc = ctx.createOscillator();
            var gain = ctx.createGain();
            osc.connect(gain);
            gain.connect(this.masterGain);
            osc.type = 'sine';
            osc.frequency.value = 880;
            var now = ctx.currentTime;
            gain.gain.setValueAtTime(0.0001, now);
            gain.gain.exponentialRampToValueAtTime(0.35, now + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.5);
            osc.start(now);
            osc.stop(now + 0.55);
        },

        _bell: function (ctx) {
            var self = this;
            [523.25, 659.25, 783.99].forEach(function (freq, i) {
                var t = ctx.currentTime + i * 0.15;
                var osc = ctx.createOscillator();
                var gain = ctx.createGain();
                osc.connect(gain);
                gain.connect(self.masterGain);
                osc.type = 'sine';
                osc.frequency.value = freq;
                gain.gain.setValueAtTime(0.0001, t);
                gain.gain.exponentialRampToValueAtTime(0.3, t + 0.02);
                gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
                osc.start(t);
                osc.stop(t + 1.65);
            });
        },

        _chime: function (ctx) {
            var self = this;
            [523.25, 587.33, 659.25, 783.99].forEach(function (freq, i) {
                var t = ctx.currentTime + i * 0.22;
                var osc = ctx.createOscillator();
                var gain = ctx.createGain();
                osc.connect(gain);
                gain.connect(self.masterGain);
                osc.type = 'triangle';
                osc.frequency.value = freq;
                gain.gain.setValueAtTime(0.0001, t);
                gain.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
                gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
                osc.start(t);
                osc.stop(t + 0.95);
            });
        },

        _digital: function (ctx) {
            var self = this;
            [1200, 1200, 1600, 1600].forEach(function (freq, i) {
                var t = ctx.currentTime + i * 0.13;
                var osc = ctx.createOscillator();
                var gain = ctx.createGain();
                osc.connect(gain);
                gain.connect(self.masterGain);
                osc.type = 'square';
                osc.frequency.value = freq;
                gain.gain.setValueAtTime(0.2, t);
                gain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
                osc.start(t);
                osc.stop(t + 0.11);
            });
        },

        _nature: function (ctx) {
            var bufferSize = ctx.sampleRate * 0.8;
            var buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
            var data = buffer.getChannelData(0);
            for (var i = 0; i < bufferSize; i++) {
                data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufferSize, 2);
            }
            var source = ctx.createBufferSource();
            source.buffer = buffer;
            var filter = ctx.createBiquadFilter();
            filter.type = 'bandpass';
            filter.frequency.value = 900;
            filter.Q.value = 1.5;
            var gain = ctx.createGain();
            gain.gain.value = 0.55;
            source.connect(filter);
            filter.connect(gain);
            gain.connect(this.masterGain);
            source.start();
        },

        _alarm: function (ctx) {
            var self = this;
            for (var burst = 0; burst < 4; burst++) {
                var baseT = ctx.currentTime + burst * 0.32;
                [880, 1100].forEach(function (freq, i) {
                    var t = baseT + i * 0.14;
                    var osc = ctx.createOscillator();
                    var gain = ctx.createGain();
                    osc.connect(gain);
                    gain.connect(self.masterGain);
                    osc.type = 'square';
                    osc.frequency.value = freq;
                    gain.gain.setValueAtTime(0.25, t);
                    gain.gain.setValueAtTime(0.25, t + 0.09);
                    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
                    osc.start(t);
                    osc.stop(t + 0.14);
                });
            }
        },

        _soft: function (ctx) {
            var osc = ctx.createOscillator();
            var gain = ctx.createGain();
            osc.connect(gain);
            gain.connect(this.masterGain);
            osc.type = 'sine';
            var now = ctx.currentTime;
            osc.frequency.setValueAtTime(660, now);
            osc.frequency.exponentialRampToValueAtTime(440, now + 1.4);
            gain.gain.setValueAtTime(0.0001, now);
            gain.gain.exponentialRampToValueAtTime(0.3, now + 0.1);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.6);
            osc.start(now);
            osc.stop(now + 1.65);
        },

        _cosmic: function (ctx) {
            var self = this;
            [220, 330, 440, 550, 660, 880].forEach(function (freq, i) {
                var t = ctx.currentTime + i * 0.09;
                var osc = ctx.createOscillator();
                var gain = ctx.createGain();
                osc.connect(gain);
                gain.connect(self.masterGain);
                osc.type = 'sine';
                osc.frequency.value = freq;
                gain.gain.setValueAtTime(0.0001, t);
                gain.gain.exponentialRampToValueAtTime(0.15, t + 0.05);
                gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.3);
                osc.start(t);
                osc.stop(t + 1.35);
            });
        },

        _marimba: function (ctx) {
            var self = this;
            [523.25, 659.25, 783.99, 1046.5, 1318.51].forEach(function (freq, i) {
                var t = ctx.currentTime + i * 0.1;
                var osc = ctx.createOscillator();
                var gain = ctx.createGain();
                osc.connect(gain);
                gain.connect(self.masterGain);
                osc.type = 'triangle';
                osc.frequency.value = freq;
                gain.gain.setValueAtTime(0.0001, t);
                gain.gain.exponentialRampToValueAtTime(0.25, t + 0.01);
                gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
                osc.start(t);
                osc.stop(t + 0.6);
            });
        },

        _ding: function (ctx) {
            var osc = ctx.createOscillator();
            var gain = ctx.createGain();
            osc.connect(gain);
            gain.connect(this.masterGain);
            osc.type = 'sine';
            osc.frequency.value = 1320;
            var now = ctx.currentTime;
            gain.gain.setValueAtTime(0.0001, now);
            gain.gain.exponentialRampToValueAtTime(0.35, now + 0.01);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.9);
            osc.start(now);
            osc.stop(now + 0.95);
        },

        // ============================================================
        // AMBIENT SOUNDS
        // ============================================================
        startAmbient: function (type) {
            var self = this;

            if (type === 'alpha') {
                this.startAlphaLoop('alpha.mp3', this.ambientVolume);
                return;
            }

            if (this.ambientNodes) this.stopAmbient();
            if (type === 'none' || !this.enabled) return;

            var ctx = this.ensure();
            if (!ctx) return;

            this.ambientType = type;

            this.ambientGain = ctx.createGain();
            this.ambientGain.gain.value = 0;
            this.ambientGain.connect(this.masterGain);

            try {
                switch (type) {
                    case 'white':  this._white(ctx); break;
                    case 'pink':   this._pink(ctx); break;
                    case 'rain':   this._rain(ctx); break;
                    case 'ocean':  this._ocean(ctx); break;
                    case 'forest': this._forest(ctx); break;
                    case 'fire':   this._fire(ctx); break;
                    case 'cafe':   this._cafe(ctx); break;
                    case 'wind':   this._wind(ctx); break;
                }

                var now = ctx.currentTime;
                this.ambientGain.gain.cancelScheduledValues(now);
                this.ambientGain.gain.setValueAtTime(0, now);
                this.ambientGain.gain.linearRampToValueAtTime(this.ambientVolume, now + 1.5);

                console.log('🎵 Ambient started:', type);
            } catch (e) {
                console.warn('Ambient error:', e);
            }
        },

        stopAmbient: function () {
            if (this.alphaLoop.isRunning) this.stopAlphaLoop();
            if (!this.ambientNodes) return;

            var self = this;
            var ctx = this.ctx;

            try {
                if (this.ambientGain) {
                    var now = ctx.currentTime;
                    this.ambientGain.gain.cancelScheduledValues(now);
                    this.ambientGain.gain.setValueAtTime(this.ambientGain.gain.value, now);
                    this.ambientGain.gain.linearRampToValueAtTime(0, now + 0.8);
                }

                setTimeout(function () {
                    if (self.ambientNodes) {
                        self.ambientNodes.forEach(function (n) {
                            try { n.stop(); } catch (e) {}
                        });
                        self.ambientNodes = null;
                    }
                    if (self.ambientGain) {
                        try { self.ambientGain.disconnect(); } catch (e) {}
                        self.ambientGain = null;
                    }
                }, 900);
            } catch (e) {
                this.ambientNodes = null;
                this.ambientGain = null;
            }

            this.ambientType = null;
            console.log('🎵 Ambient stopped');
        },

        setAmbientVolume: function (vol) {
            this.ambientVolume = Math.max(0, Math.min(1, vol));
            if (this.alphaLoop.isRunning) this.setAlphaVolume(this.ambientVolume);
            if (this.ambientGain) {
                var now = this.ctx.currentTime;
                this.ambientGain.gain.cancelScheduledValues(now);
                this.ambientGain.gain.setValueAtTime(this.ambientGain.gain.value, now);
                this.ambientGain.gain.linearRampToValueAtTime(this.ambientVolume, now + 0.3);
            }
        },

        _noiseBuffer: function (ctx, seconds, color) {
            var size = ctx.sampleRate * seconds;
            var buffer = ctx.createBuffer(1, size, ctx.sampleRate);
            var data = buffer.getChannelData(0);

            if (color === 'white') {
                for (var i = 0; i < size; i++) data[i] = Math.random() * 2 - 1;
            } else if (color === 'pink') {
                var b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
                for (var j = 0; j < size; j++) {
                    var white = Math.random() * 2 - 1;
                    b0 = 0.99886 * b0 + white * 0.0555179;
                    b1 = 0.99332 * b1 + white * 0.0750759;
                    b2 = 0.96900 * b2 + white * 0.1538520;
                    b3 = 0.86650 * b3 + white * 0.3104856;
                    b4 = 0.55000 * b4 + white * 0.5329522;
                    b5 = -0.7616 * b5 - white * 0.0168980;
                    data[j] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
                    b6 = white * 0.115926;
                }
            } else if (color === 'brown') {
                var lastOut = 0;
                for (var k = 0; k < size; k++) {
                    var w = Math.random() * 2 - 1;
                    data[k] = (lastOut + 0.02 * w) / 1.02;
                    lastOut = data[k];
                    data[k] *= 3.5;
                }
            }
            return buffer;
        },

        _white: function (ctx) {
            var source = ctx.createBufferSource();
            source.buffer = this._noiseBuffer(ctx, 4, 'white');
            source.loop = true;
            var filter = ctx.createBiquadFilter();
            filter.type = 'lowpass';
            filter.frequency.value = 5000;
            source.connect(filter);
            filter.connect(this.ambientGain);
            source.start();
            this.ambientNodes = [source];
        },

        _pink: function (ctx) {
            var source = ctx.createBufferSource();
            source.buffer = this._noiseBuffer(ctx, 4, 'pink');
            source.loop = true;
            source.connect(this.ambientGain);
            source.start();
            this.ambientNodes = [source];
        },

        _rain: function (ctx) {
            var source = ctx.createBufferSource();
            source.buffer = this._noiseBuffer(ctx, 4, 'white');
            source.loop = true;
            var hp = ctx.createBiquadFilter();
            hp.type = 'highpass';
            hp.frequency.value = 300;
            var bp = ctx.createBiquadFilter();
            bp.type = 'bandpass';
            bp.frequency.value = 1200;
            bp.Q.value = 0.7;
            source.connect(hp);
            hp.connect(bp);
            bp.connect(this.ambientGain);
            source.start();
            this.ambientNodes = [source];
        },

        _ocean: function (ctx) {
            var source = ctx.createBufferSource();
            source.buffer = this._noiseBuffer(ctx, 6, 'brown');
            source.loop = true;
            var filter = ctx.createBiquadFilter();
            filter.type = 'lowpass';
            filter.frequency.value = 500;

            var lfo = ctx.createOscillator();
            lfo.frequency.value = 0.12;
            var lfoGain = ctx.createGain();
            lfoGain.gain.value = 0.3;
            lfo.connect(lfoGain);
            lfoGain.connect(filter.frequency);
            lfo.start();

            source.connect(filter);
            filter.connect(this.ambientGain);
            source.start();
            this.ambientNodes = [source, lfo];
        },

        _forest: function (ctx) {
            var source = ctx.createBufferSource();
            source.buffer = this._noiseBuffer(ctx, 4, 'pink');
            source.loop = true;
            var filter = ctx.createBiquadFilter();
            filter.type = 'bandpass';
            filter.frequency.value = 2000;
            filter.Q.value = 0.5;
            source.connect(filter);
            filter.connect(this.ambientGain);
            source.start();
            this.ambientNodes = [source];
        },

        _fire: function (ctx) {
            var source = ctx.createBufferSource();
            source.buffer = this._noiseBuffer(ctx, 4, 'brown');
            source.loop = true;
            var filter = ctx.createBiquadFilter();
            filter.type = 'lowpass';
            filter.frequency.value = 900;

            var lfo = ctx.createOscillator();
            lfo.type = 'sawtooth';
            lfo.frequency.value = 8;
            var lfoGain = ctx.createGain();
            lfoGain.gain.value = 0.15;
            lfo.connect(lfoGain);
            lfoGain.connect(filter.frequency);
            lfo.start();

            source.connect(filter);
            filter.connect(this.ambientGain);
            source.start();
            this.ambientNodes = [source, lfo];
        },

        _cafe: function (ctx) {
            var source = ctx.createBufferSource();
            source.buffer = this._noiseBuffer(ctx, 4, 'pink');
            source.loop = true;
            var filter = ctx.createBiquadFilter();
            filter.type = 'bandpass';
            filter.frequency.value = 800;
            filter.Q.value = 0.4;
            source.connect(filter);
            filter.connect(this.ambientGain);
            source.start();
            this.ambientNodes = [source];
        },

        _wind: function (ctx) {
            var source = ctx.createBufferSource();
            source.buffer = this._noiseBuffer(ctx, 6, 'brown');
            source.loop = true;
            var filter = ctx.createBiquadFilter();
            filter.type = 'lowpass';
            filter.frequency.value = 400;

            var lfo = ctx.createOscillator();
            lfo.frequency.value = 0.2;
            var lfoGain = ctx.createGain();
            lfoGain.gain.value = 150;
            lfo.connect(lfoGain);
            lfoGain.connect(filter.frequency);
            lfo.start();

            source.connect(filter);
            filter.connect(this.ambientGain);
            source.start();
            this.ambientNodes = [source, lfo];
        }
    };

    // عرّض SoundEngine لـ timer-study.js
    window.Nezamko.TimerSound = SoundEngine;
        // ============================================================
    // STATE
    // ============================================================
    var state = {
        user: null,
        mode: 'stopwatch',
        status: 'idle',
        seconds: 0,
        targetSeconds: 0,
        intervalId: null,
        activeSession: null,
        customMinutes: 45,

        lastTickSecond: -1,
        urgentStarted: false,

        item: null,
        itemTypeTab: 'task',
        itemList: [],
        itemCache: {},
        searchQuery: '',

        pomodoroPhase: 'work',
        pomodoroCompleted: 0,
        pomodoroCycleInSet: 0,
        pomodoroSettings: {
            work: 25,
            short: 5,
            long: 15,
            cycles: 4,
            autoStart: true
        },

        settings: {
            theme: 'classic',
            style: 'circle',
            focusStyle: 'bigClock',
            alertSound: 'beep',
            ambient: 'none'
        },
        ambientVolume: 0.3,

        focusOpen: false,
        agentReady: false
    };

    var StudyVoiceEnabled = false;

    // ============================================================
    // INIT
    // ============================================================
    document.addEventListener('DOMContentLoaded', function () {
        state.user = Auth.getUser();

        UI.renderSidebar();
        UI.renderUser();
        UI.initThemeToggle('#themeToggle');
        UI.highlightActiveLink();
        UI.initLogout();
        UI.initSidebar();

        SoundEngine.unlock();

        loadSettings();
        bindEvents();
        renderTimer();
        checkActiveSession();
        loadStats();

        // ⚡ AGENT INIT — الأولوية القصوى
        initAgent().then(function () {
            if (Nezamko.TimerStudy) {
                Nezamko.TimerStudy.init();
                Nezamko.TimerStudy.loadTickingPreference();
                initStudyUI();
                Nezamko.TimerStudy.Wisdom.init('#wisdomContainer');
            }
        });

        var params = new URLSearchParams(window.location.search);
        var taskId = params.get('task');
        if (taskId) {
            fetchItem('task', taskId).then(function (item) {
                if (item) setItem(item);
            });
        }

        console.log('✅ Timer v10.0 PRO ready');
    });

    // ============================================================
    // AGENT INIT HELPER
    // ============================================================
    function initAgent() {
        var Agent = Nezamko.Agent;
        if (!Agent) {
            console.warn('⚠️ Agent مش موجود');
            return Promise.resolve(false);
        }

        if (!state.user || !state.user.id) {
            console.warn('⚠️ مفيش مستخدم — Agent init skipped');
            return Promise.resolve(false);
        }

        return Agent.init().then(function () {
            state.agentReady = true;
            console.log('✅ Agent ready for Timer');
            return true;
        }).catch(function (e) {
            console.warn('⚠️ Agent init failed:', e.message);
            state.agentReady = false;
            return false;
        });
    }

    // ============================================================
    // STUDY UI
    // ============================================================
    function initStudyUI() {
        if (!Nezamko.TimerStudy) {
            console.warn('⚠️ TimerStudy مش موجود — Study UI متخطي');
            return;
        }

        // ============================================
        // Study Context — Subject + Level
        // ============================================
        var subjectSelect = $('#studyChatSubject');
        var levelSelect = $('#studyChatLevel');

        if (subjectSelect && levelSelect && Nezamko.TimerStudy.StudyContext) {
            var StudyContext = Nezamko.TimerStudy.StudyContext;

            StudyContext.load();

            subjectSelect.value = StudyContext.subject;
            levelSelect.value = StudyContext.level;

            subjectSelect.addEventListener('change', function () {
                StudyContext.setSubject(subjectSelect.value);
                if (Toast) Toast.info('المادة: ' + StudyContext.subjects[subjectSelect.value]);
            });

            levelSelect.addEventListener('change', function () {
                StudyContext.setLevel(levelSelect.value);
                if (Toast) Toast.info('المستوى: ' + StudyContext.levels[levelSelect.value]);
            });
        }

        // Wisdom display
        var wisdomEl = $('#wisdomContainer');
        if (wisdomEl) wisdomEl.style.display = 'block';

        // Chat toggle (خارج Focus)
        var chatToggle = $('#studyChatToggle');
        var chatPanel = $('#studyChatPanel');
        if (chatToggle && chatPanel) {
            chatToggle.addEventListener('click', function () {
                var isOpen = chatPanel.classList.contains('show');
                chatPanel.classList.toggle('show', !isOpen);
                chatToggle.classList.toggle('active', !isOpen);

                if (!isOpen) {
                    setTimeout(function () {
                        var input = $('#studyChatInput');
                        if (input) input.focus();
                    }, 300);
                }
            });
        }

        // Chat send (خارج Focus)
        var chatSend = $('#studyChatSend');
        var chatInput = $('#studyChatInput');
        if (chatSend && chatInput) {
            chatSend.addEventListener('click', handleStudyChatSend);
            chatInput.addEventListener('keydown', function (e) {
                if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleStudyChatSend();
                }
            });
        }

        // Voice input (خارج Focus)
        var micBtn = $('#studyChatMic');
        if (micBtn) {
            micBtn.addEventListener('click', function () {
                micBtn.classList.add('listening');
                micBtn.textContent = '🔴';

                Nezamko.TimerStudy.Chat.startListening(
                    function (transcript) {
                        micBtn.classList.remove('listening');
                        micBtn.textContent = '🎤';
                        if (chatInput) chatInput.value = transcript;
                        handleStudyChatSend();
                    },
                    function (err) {
                        micBtn.classList.remove('listening');
                        micBtn.textContent = '🎤';
                        if (Toast) Toast.error('الصوت مش شغال: ' + err.message);
                    }
                );
            });
        }

        // Ticking toggle
        var tickingToggle = $('#tickingToggle');
        if (tickingToggle) {
            var pref = Nezamko.TimerStudy.loadTickingPreference();
            tickingToggle.checked = pref.enabled;

            tickingToggle.addEventListener('change', function () {
                var enabled = tickingToggle.checked;
                Nezamko.TimerStudy.setTickingEnabled(enabled, Nezamko.TimerStudy.getState().ticking.soundType);
                if (enabled && state.status === 'running') {
                    Nezamko.TimerStudy.Ticking.start(Nezamko.TimerStudy.getState().ticking.soundType);
                } else {
                    Nezamko.TimerStudy.Ticking.stop();
                }
            });
        }

        // Ticking type picker
        var tickingPicker = $('#tickingPicker');
        if (tickingPicker) {
            var tickingTypes = [
                { key: 'soft', name: 'هادي', icon: '🔇' },
                { key: 'medium', name: 'متوسط', icon: '🔉' },
                { key: 'loud', name: 'عالي', icon: '🔊' },
                { key: 'clock', name: 'ساعة خشبية', icon: '🕰️' },
                { key: 'digital', name: 'ديجيتال', icon: '📟' }
            ];

            var currentPref = Nezamko.TimerStudy.loadTickingPreference();

            tickingPicker.innerHTML = tickingTypes.map(function (t) {
                var selected = t.key === currentPref.soundType;
                return '<button class="ticking-type-btn ' + (selected ? 'selected' : '') + '" data-type="' + t.key + '" type="button">' +
                    '<span>' + t.icon + '</span>' +
                    '<span>' + t.name + '</span>' +
                    '</button>';
            }).join('');

            $$('.ticking-type-btn').forEach(function (btn) {
                btn.addEventListener('click', function () {
                    $$('.ticking-type-btn').forEach(function (b) { b.classList.remove('selected'); });
                    btn.classList.add('selected');
                    var type = btn.dataset.type;
                    var isEnabled = $('#tickingToggle').checked;
                    Nezamko.TimerStudy.setTickingEnabled(isEnabled, type);
                    if (isEnabled && state.status === 'running') {
                        Nezamko.TimerStudy.Ticking.start(type);
                    }
                });
            });
        }

        // Streak display
        var streakEl = $('#streakDisplay');
        if (streakEl) {
            streakEl.textContent = Nezamko.TimerStudy.Streak.get();
        }

        // ⭐ اربط أزرار النسخ والقراءة في الشات العادي
        _bindStudyChatActions();
    }

    // ============================================================
    // BIND STUDY CHAT ACTIONS (Copy + Speak)
    // ============================================================
    function _bindStudyChatActions() {
        document.addEventListener('click', function (e) {
            // نسخ الرد
            var msgCopyBtn = e.target.closest('.study-chat-bubble .msg-action-btn.msg-copy-btn');
            if (msgCopyBtn) {
                var msgText = decodeURIComponent(msgCopyBtn.dataset.text || '');
                if (navigator.clipboard) {
                    navigator.clipboard.writeText(msgText).then(function () {
                        if (Toast) Toast.success('تم النسخ ✅');
                        msgCopyBtn.textContent = '✅';
                        setTimeout(function () { msgCopyBtn.textContent = '📋'; }, 1500);
                    }).catch(function () {
                        if (Toast) Toast.error('مش قادر أنسخ');
                    });
                }
                return;
            }

            // قراءة الرد
            var speakBtn = e.target.closest('.study-chat-bubble .msg-action-btn.msg-speak-btn');
            if (speakBtn) {
                var speakText = decodeURIComponent(speakBtn.dataset.text || '');
                if (Nezamko.TimerStudy && Nezamko.TimerStudy.Chat) {
                    var wasSpeaking = Nezamko.TimerStudy.Chat.speak ? speakBtn.classList.contains('speaking') : false;
                    if (wasSpeaking) {
                        Nezamko.TimerStudy.Chat.stopSpeaking();
                        speakBtn.classList.remove('speaking');
                        speakBtn.textContent = '🔊';
                    } else {
                        Nezamko.TimerStudy.Chat.speak(speakText, function () {
                            speakBtn.classList.remove('speaking');
                            speakBtn.textContent = '🔊';
                        });
                        speakBtn.classList.add('speaking');
                        speakBtn.textContent = '🔇';
                    }
                }
                return;
            }
        });
    }

    // ============================================================
    // STUDY CHAT SEND (عادي)
    // ============================================================
    function handleStudyChatSend() {
        if (!Nezamko.TimerStudy) return;

        var input = $('#studyChatInput');
        var send = $('#studyChatSend');
        if (!input) return;

        var text = input.value.trim();
        if (!text) return;

        input.value = '';
        if (send) send.disabled = true;

        appendStudyChatMessage('user', text);
        appendStudyChatTyping();

        // ⭐ نبعت مع سياق normal
        Nezamko.TimerStudy.Chat.send(text, { context: 'normal' }).then(function (result) {
            removeStudyChatTyping();
            appendStudyChatMessage('assistant', result.response, result.rawResponse);

            if (StudyVoiceEnabled && Nezamko.TimerStudy.speak) {
                Nezamko.TimerStudy.speak(result.response);
            }
        }).catch(function (e) {
            removeStudyChatTyping();
            appendStudyChatMessage('assistant', 'حصل خطأ، حاول تاني 🙏');
            console.error('Study chat send error:', e);
        }).finally(function () {
            if (send) send.disabled = false;
            input.focus();
        });
    }

    // ============================================================
    // APPEND STUDY CHAT MESSAGE (مع Markdown + Copy + Speak)
    // ============================================================
    function appendStudyChatMessage(role, text, rawText) {
        var container = $('#studyChatMessages');
        if (!container) return;

        var isUser = role === 'user';
        var avatarEmoji = isUser ? '👤' : '🤝';
        var contentHtml;

        if (isUser) {
            contentHtml = Helpers.escapeHtml(text).replace(/\n/g, '<br>');
        } else {
            // ⭐ استخدم MarkdownRenderer من TimerStudy
            if (Nezamko.TimerStudy && Nezamko.TimerStudy.Markdown && Nezamko.TimerStudy.Markdown.render) {
                contentHtml = Nezamko.TimerStudy.Markdown.render(text);
            } else {
                // Fallback: bold + newlines
                contentHtml = Helpers.escapeHtml(text);
                contentHtml = contentHtml.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
                contentHtml = contentHtml.replace(/\n/g, '<br>');
            }
        }

        // زراير للـ assistant
        var actionsHtml = '';
        if (!isUser) {
            var encodedText = encodeURIComponent((text || '').substring(0, 500));
            actionsHtml =
                '<div class="msg-actions">' +
                    '<button class="msg-action-btn msg-copy-btn" data-text="' + encodedText + '" title="نسخ">📋</button>' +
                    '<button class="msg-action-btn msg-speak-btn" data-text="' + encodedText + '" title="اقرأ">🔊</button>' +
                '</div>';
        }

        var div = document.createElement('div');
        div.className = 'study-chat-msg ' + (isUser ? 'user' : 'assistant');
        div.innerHTML =
            '<div class="study-chat-avatar">' + avatarEmoji + '</div>' +
            '<div class="study-chat-msg-content">' +
                '<div class="study-chat-bubble">' + contentHtml + '</div>' +
                actionsHtml +
            '</div>';

        var empty = container.querySelector('.study-chat-empty');
        if (empty) empty.remove();

        container.appendChild(div);
        setTimeout(function () { container.scrollTop = container.scrollHeight; }, 50);
    }

    function appendStudyChatTyping() {
        var container = $('#studyChatMessages');
        if (!container) return;

        var div = document.createElement('div');
        div.id = 'studyChatTyping';
        div.className = 'study-chat-msg assistant';
        div.innerHTML =
            '<div class="study-chat-avatar">🤝</div>' +
            '<div class="study-chat-bubble"><div class="msg-typing">' +
            '<div class="msg-typing-dot"></div>' +
            '<div class="msg-typing-dot"></div>' +
            '<div class="msg-typing-dot"></div>' +
            '</div></div>';

        container.appendChild(div);
        setTimeout(function () { container.scrollTop = container.scrollHeight; }, 50);
    }

    function removeStudyChatTyping() {
        var el = document.getElementById('studyChatTyping');
        if (el) el.remove();
    }
        // ============================================================
    // SETTINGS
    // ============================================================
    function loadSettings() {
        try {
            var saved = JSON.parse(localStorage.getItem('nezamko_timer_settings') || '{}');
            if (saved.theme) state.settings.theme = saved.theme;
            if (saved.style) state.settings.style = saved.style;
            if (saved.focusStyle) state.settings.focusStyle = saved.focusStyle;
            if (saved.alertSound) state.settings.alertSound = saved.alertSound;
            if (saved.ambient) state.settings.ambient = saved.ambient;
            if (saved.ambientVolume != null) state.ambientVolume = saved.ambientVolume;
            if (saved.pomodoro) state.pomodoroSettings = Object.assign(state.pomodoroSettings, saved.pomodoro);
        } catch (e) {}

        applyTheme(state.settings.theme);
        applyFocusTheme(state.settings.theme);
        SoundEngine.setAmbientVolume(state.ambientVolume);
        updateSettingsUI();
    }

    function saveSettings() {
        try {
            localStorage.setItem('nezamko_timer_settings', JSON.stringify({
                theme: state.settings.theme,
                style: state.settings.style,
                focusStyle: state.settings.focusStyle,
                alertSound: state.settings.alertSound,
                ambient: state.settings.ambient,
                ambientVolume: state.ambientVolume,
                pomodoro: state.pomodoroSettings
            }));
        } catch (e) {}
    }

    function applyTheme(theme) {
        var main = $('#timerMain');
        if (main) main.setAttribute('data-theme', theme);

        var colors = {
            classic: ['#6366F1', '#8B5CF6'],
            ocean:   ['#06B6D4', '#3B82F6'],
            sunset:  ['#F59E0B', '#EC4899'],
            forest:  ['#10B981', '#14B8A6'],
            rose:    ['#EC4899', '#F43F5E'],
            mono:    ['#64748B', '#334155']
        };
        var c = colors[theme] || colors.classic;

        var s1 = document.querySelector('#tGradient stop:first-child');
        var s2 = document.querySelector('#tGradient stop:last-child');
        if (s1) s1.setAttribute('stop-color', c[0]);
        if (s2) s2.setAttribute('stop-color', c[1]);
    }

    function applyFocusTheme(theme) {
        var overlay = $('#focusOverlay');
        if (overlay) overlay.setAttribute('data-theme', theme);
    }

    // ============================================================
    // UI UPDATES
    // ============================================================
    function updateSettingsUI() {
        $$('#themePicker .theme-option').forEach(function (o) {
            o.classList.toggle('selected', o.dataset.theme === state.settings.theme);
        });

        $$('#stylePicker .style-option').forEach(function (o) {
            o.classList.toggle('selected', o.dataset.style === state.settings.style);
        });

        $$('#focusStylePicker .style-option').forEach(function (o) {
            o.classList.toggle('selected', o.dataset.style === state.settings.focusStyle);
        });

        // Alert sounds
        var soundGrid = $('#alertSoundGrid');
        if (soundGrid) {
            var sounds = [
                { key: 'beep', name: 'Beep', icon: '🔔' },
                { key: 'bell', name: 'Bell', icon: '🛎️' },
                { key: 'chime', name: 'Chime', icon: '🎵' },
                { key: 'digital', name: 'Digital', icon: '📱' },
                { key: 'nature', name: 'Nature', icon: '🌿' },
                { key: 'alarm', name: 'Alarm', icon: '🚨' },
                { key: 'soft', name: 'Soft', icon: '🌙' },
                { key: 'cosmic', name: 'Cosmic', icon: '✨' },
                { key: 'marimba', name: 'Marimba', icon: '🎹' },
                { key: 'ding', name: 'Ding', icon: '🔕' },
                { key: 'none', name: 'بدون صوت', icon: '🔇' }
            ];
            soundGrid.innerHTML = sounds.map(function (s) {
                return '<div class="sound-option ' + (state.settings.alertSound === s.key ? 'selected' : '') + '" data-sound="' + s.key + '">' +
                    '<div class="sound-info">' +
                        '<span class="sound-icon">' + s.icon + '</span>' +
                        '<span class="sound-name">' + s.name + '</span>' +
                    '</div>' +
                    (s.key !== 'none' ? '<button class="sound-preview-btn" data-preview="' + s.key + '" type="button">▶</button>' : '') +
                '</div>';
            }).join('');

            $$('#alertSoundGrid .sound-option').forEach(function (o) {
                o.addEventListener('click', function (e) {
                    if (e.target.closest('.sound-preview-btn')) return;
                    state.settings.alertSound = o.dataset.sound;
                    updateSettingsUI();
                    if (o.dataset.sound !== 'none') SoundEngine.playAlert(o.dataset.sound);
                    saveSettings();
                });
            });

            $$('#alertSoundGrid .sound-preview-btn').forEach(function (b) {
                b.addEventListener('click', function (e) {
                    e.stopPropagation();
                    SoundEngine.playAlert(b.dataset.preview);
                });
            });
        }

        // Ambient
        var ambientMixer = $('#ambientMixer');
        if (ambientMixer) {
            var ambients = [
                { key: 'none',    name: 'بدون', icon: '🔇' },
                { key: 'alpha',   name: 'Alpha Waves', icon: '🧠' },
                { key: 'white',   name: 'ضوضاء بيضاء', icon: '📻' },
                { key: 'pink',    name: 'ضوضاء وردية', icon: '🌸' },
                { key: 'rain',    name: 'مطر', icon: '🌧️' },
                { key: 'ocean',   name: 'بحر', icon: '🌊' },
                { key: 'forest',  name: 'غابة', icon: '🌲' },
                { key: 'fire',    name: 'مدفأة', icon: '🔥' },
                { key: 'cafe',    name: 'مقهى', icon: '☕' },
                { key: 'wind',    name: 'ريح', icon: '💨' }
            ];
            ambientMixer.innerHTML = ambients.map(function (a) {
                return '<div class="ambient-sound ' + (state.settings.ambient === a.key ? 'selected' : '') + '" data-ambient="' + a.key + '">' +
                    '<span class="ambient-sound-icon">' + a.icon + '</span>' +
                    '<div class="ambient-sound-name">' + a.name + '</div>' +
                '</div>';
            }).join('');

            $$('#ambientMixer .ambient-sound').forEach(function (o) {
                o.addEventListener('click', function () {
                    state.settings.ambient = o.dataset.ambient;
                    updateSettingsUI();
                    if (o.dataset.ambient !== 'none') {
                        SoundEngine.startAmbient(o.dataset.ambient);
                    } else {
                        SoundEngine.stopAmbient();
                    }
                    saveSettings();
                });
            });
        }

        // Volume
        var vol = $('#ambientVolume');
        var volVal = $('#ambientVolumeValue');
        if (vol) {
            vol.value = Math.round(state.ambientVolume * 100);
            if (volVal) volVal.textContent = Math.round(state.ambientVolume * 100) + '%';
        }

        // Pomodoro
        var pw = $('#pomoWork');
        var ps = $('#pomoShort');
        var pl = $('#pomoLong');
        var pc = $('#pomoCycles');
        var pa = $('#pomoAutoStart');
        if (pw) pw.value = state.pomodoroSettings.work;
        if (ps) ps.value = state.pomodoroSettings.short;
        if (pl) pl.value = state.pomodoroSettings.long;
        if (pc) pc.value = state.pomodoroSettings.cycles;
        if (pa) pa.checked = state.pomodoroSettings.autoStart;
    }

    // ============================================================
    // BIND EVENTS
    // ============================================================
    function bindEvents() {
        // Tabs
        $$('.timer-tab').forEach(function (tab) {
            tab.addEventListener('click', function () { switchMode(tab.dataset.mode); });
        });

        // Main controls
        var startBtn = $('#startBtn');
        var stopBtn = $('#stopBtn');
        var resetBtn = $('#resetBtn');
        if (startBtn) startBtn.addEventListener('click', handleStartPause);
        if (stopBtn) stopBtn.addEventListener('click', handleStop);
        if (resetBtn) resetBtn.addEventListener('click', handleReset);

        // Presets
        $$('.preset-btn').forEach(function (btn) {
            btn.addEventListener('click', function () {
                $$('.preset-btn').forEach(function (b) { b.classList.remove('active'); });
                btn.classList.add('active');
                state.customMinutes = parseInt(btn.dataset.minutes);
                if (state.mode === 'custom' || state.mode === 'pomodoro') handleReset();
            });
        });

        // Item selector
        var itemDisplay = $('#itemDisplay');
        if (itemDisplay) itemDisplay.addEventListener('click', openItemPicker);
        $$('[data-close-item-picker]').forEach(function (b) {
            b.addEventListener('click', closeItemPicker);
        });
        var clearItemBtn = $('#clearItemBtn');
        if (clearItemBtn) clearItemBtn.addEventListener('click', function () {
            setItem(null);
            closeItemPicker();
        });
        var itemPickerSearch = $('#itemPickerSearch');
        if (itemPickerSearch) itemPickerSearch.addEventListener('input', Helpers.debounce(function () {
            state.searchQuery = $('#itemPickerSearch').value.trim().toLowerCase();
            renderItemList();
        }, 250));

        $$('.item-type-tab').forEach(function (tab) {
            tab.addEventListener('click', function () {
                $$('.item-type-tab').forEach(function (t) { t.classList.remove('active'); });
                tab.classList.add('active');
                state.itemTypeTab = tab.dataset.type;
                state.searchQuery = '';
                var s = $('#itemPickerSearch');
                if (s) s.value = '';
                loadItemList(tab.dataset.type);
            });
        });

        var customItemSave = $('#customItemSave');
        if (customItemSave) customItemSave.addEventListener('click', function () {
            var txt = $('#customItemInput').value.trim();
            if (!txt) { Toast.error('اكتب اسم الحاجة'); return; }
            setItem({ type: 'custom', id: null, title: txt, icon: '✏️' });
            closeItemPicker();
        });
        var customItemInput = $('#customItemInput');
        if (customItemInput) customItemInput.addEventListener('keydown', function (e) {
            if (e.key === 'Enter') {
                e.preventDefault();
                $('#customItemSave').click();
            }
        });

        // Toolbar
        var settingsBtn = $('#settingsBtn');
        if (settingsBtn) settingsBtn.addEventListener('click', openSettings);
        var styleBtn = $('#styleBtn');
        if (styleBtn) styleBtn.addEventListener('click', quickStyleCycle);
        var soundBtn = $('#soundBtn');
        if (soundBtn) soundBtn.addEventListener('click', quickSoundToggle);
        var ambientBtn = $('#ambientBtn');
        if (ambientBtn) ambientBtn.addEventListener('click', openAmbientQuick);
        var fullscreenBtn = $('#fullscreenBtn');
        if (fullscreenBtn) fullscreenBtn.addEventListener('click', toggleFullscreen);

        // Settings modal
        $$('[data-close-settings]').forEach(function (b) {
            b.addEventListener('click', closeSettings);
        });
        var saveSettingsBtn = $('#saveSettingsBtn');
        if (saveSettingsBtn) saveSettingsBtn.addEventListener('click', saveSettingsFromModal);

        $$('.settings-tab').forEach(function (tab) {
            tab.addEventListener('click', function () {
                $$('.settings-tab').forEach(function (t) { t.classList.remove('active'); });
                tab.classList.add('active');
                $$('.settings-panel').forEach(function (p) { p.classList.remove('show'); });
                var panel = document.querySelector('.settings-panel[data-panel="' + tab.dataset.tab + '"]');
                if (panel) panel.classList.add('show');
            });
        });

        // Theme picker
        $$('#themePicker .theme-option').forEach(function (o) {
            o.addEventListener('click', function () {
                state.settings.theme = o.dataset.theme;
                applyTheme(o.dataset.theme);
                applyFocusTheme(o.dataset.theme);
                updateSettingsUI();
                saveSettings();
            });
        });

        // Style picker
        $$('#stylePicker .style-option').forEach(function (o) {
            o.addEventListener('click', function () {
                state.settings.style = o.dataset.style;
                updateSettingsUI();
                renderTimer(true);
                saveSettings();
            });
        });

        // Focus style picker
        $$('#focusStylePicker .style-option').forEach(function (o) {
            o.addEventListener('click', function () {
                state.settings.focusStyle = o.dataset.style;
                updateSettingsUI();
                applyFocusStyle();
                saveSettings();
            });
        });

        // Volume
        var vol = $('#ambientVolume');
        if (vol) {
            vol.addEventListener('input', function (e) {
                var v = parseInt(e.target.value) / 100;
                state.ambientVolume = v;
                SoundEngine.setAmbientVolume(v);
                var volValueEl = $('#ambientVolumeValue');
                if (volValueEl) volValueEl.textContent = Math.round(v * 100) + '%';
            });
        }

        // Focus Mode
        var focusModeBtn = $('#focusModeBtn');
        if (focusModeBtn) focusModeBtn.addEventListener('click', enterFocusMode);
        var focusCloseBtn = $('#focusCloseBtn');
        if (focusCloseBtn) focusCloseBtn.addEventListener('click', exitFocusMode);
        var focusStartBtn = $('#focusStartBtn');
        if (focusStartBtn) focusStartBtn.addEventListener('click', handleStartPause);
        var focusStopBtn = $('#focusStopBtn');
        if (focusStopBtn) focusStopBtn.addEventListener('click', handleStop);
        var focusResetBtn = $('#focusResetBtn');
        if (focusResetBtn) focusResetBtn.addEventListener('click', handleReset);

        // ✅ Focus Style Switcher
        document.addEventListener('click', function (e) {
            var btn = e.target.closest('.focus-style-btn');
            if (!btn) return;

            var styleKey = btn.dataset.focusStyle;
            if (!styleKey) return;

            state.settings.focusStyle = styleKey;
            applyFocusStyle();

            if (Nezamko.TimerStudy && Nezamko.TimerStudy.Focus) {
                Nezamko.TimerStudy.Focus.switchFocusStyle(styleKey);
            }

            saveSettings();
        });

        // Keyboard shortcuts
        document.addEventListener('keydown', function (e) {
            var tag = (e.target.tagName || '').toLowerCase();
            if (tag === 'input' || tag === 'textarea') return;

            if (e.code === 'Space') {
                e.preventDefault();
                handleStartPause();
            }
            if (e.key === 'Escape') {
                if (state.focusOpen) exitFocusMode();
                else if ($('#settingsModal') && !$('#settingsModal').classList.contains('hidden')) closeSettings();
                else if ($('#itemPickerModal') && !$('#itemPickerModal').classList.contains('hidden')) closeItemPicker();
            }
            if (e.key.toLowerCase() === 'f' && !e.ctrlKey && !e.metaKey) {
                e.preventDefault();
                toggleFullscreen();
            }
        });
    }

    // ============================================================
    // MODE SWITCH
    // ============================================================
    function switchMode(mode) {
        if (state.status === 'running' || state.status === 'paused') {
            if (!confirm('المؤقت شغال، تحب توقفه؟')) return;
            stopAndSave();
        }

        state.mode = mode;
        $$('.timer-tab').forEach(function (t) {
            t.classList.toggle('active', t.dataset.mode === mode);
        });

        var pomoInfo = $('#pomodoroInfo');
        var presets = $('#presetsRow');

        if (mode === 'pomodoro') {
            if (pomoInfo) pomoInfo.classList.add('show');
            if (presets) presets.style.display = 'none';
            state.pomodoroPhase = 'work';
            state.pomodoroCycleInSet = 0;
            state.seconds = state.pomodoroSettings.work * 60;
            state.targetSeconds = state.seconds;
            updatePomodoroDots();
            updatePomodoroPhaseUI();
        } else if (mode === 'custom') {
            if (pomoInfo) pomoInfo.classList.remove('show');
            if (presets) presets.style.display = 'flex';
            state.seconds = state.customMinutes * 60;
            state.targetSeconds = state.seconds;
        } else {
            if (pomoInfo) pomoInfo.classList.remove('show');
            if (presets) presets.style.display = 'flex';
            state.seconds = 0;
            state.targetSeconds = 0;
        }

        state.status = 'idle';
        state.lastTickSecond = -1;
        state.urgentStarted = false;

        renderTimer(true);
        updateControlsUI();
    }

    // ============================================================
    // TIMER CORE
    // ============================================================
    function handleStartPause() {
        SoundEngine.ensure();
        if (state.status === 'running') pauseTimer();
        else startTimer();
    }

    function startTimer() {
        SoundEngine.ensure();

        if (!state.activeSession && state.mode === 'stopwatch') {
            createSession();
        }

        state.status = 'running';
        updateControlsUI();

        if (state.intervalId) clearInterval(state.intervalId);
        state.intervalId = setInterval(tick, 1000);

        if (state.settings.ambient && state.settings.ambient !== 'none') {
            SoundEngine.startAmbient(state.settings.ambient);
        }

        // ⚡ Study Companion
        if (Nezamko.TimerStudy) {
            Nezamko.TimerStudy.Timer.start();
        }

        Toast.info('بدأ المؤقت ⏱️');
    }

    function pauseTimer() {
        state.status = 'paused';
        if (state.intervalId) {
            clearInterval(state.intervalId);
            state.intervalId = null;
        }

        if (Nezamko.TimerStudy) {
            Nezamko.TimerStudy.Ticking.stop();
        }

        updateControlsUI();
    }

    function handleStop() {
        if (state.status === 'running' || state.status === 'paused') {
            stopAndSave();
        }
    }

    function stopAndSave() {
        if (state.intervalId) {
            clearInterval(state.intervalId);
            state.intervalId = null;
        }

        var elapsed = state.mode === 'stopwatch'
            ? state.seconds
            : state.targetSeconds - state.seconds;

        var elapsedMinutes = Math.floor(elapsed / 60);

        if (state.activeSession) {
            var minutes = Math.max(1, elapsedMinutes);
            SB.update('time_sessions', 'id=eq.' + state.activeSession.id, {
                ended_at: new Date().toISOString(),
                duration_minutes: minutes,
                is_active: false
            }).then(function () {
                if (state.item && state.item.id && state.item.type === 'task') {
                    SB.select('tasks', 'id=eq.' + state.item.id + '&select=actual_minutes&limit=1')
                        .then(function (tasks) {
                            if (tasks && tasks[0]) {
                                var newActual = (tasks[0].actual_minutes || 0) + minutes;
                                return SB.update('tasks', 'id=eq.' + state.item.id, {
                                    actual_minutes: newActual,
                                    status: 'in_progress'
                                });
                            }
                        }).catch(function () {});
                }
            }).then(function () {
                if (minutes >= 5) {
                    XP.add(Math.min(20, Math.floor(minutes / 5) * 3));
                }
                Toast.success('تم حفظ ' + minutes + ' دقيقة');
            }).catch(function (e) {
                console.error('Save session error:', e);
            });

            state.activeSession = null;
        }

        // ⚡ Study Companion
        if (Nezamko.TimerStudy) {
            Nezamko.TimerStudy.Timer.stop(elapsedMinutes);
        }

        SoundEngine.stopAmbient();
        state.status = 'idle';
        state.lastTickSecond = -1;
        state.urgentStarted = false;
        handleReset();
        loadStats();
    }

    function handleReset() {
        if (state.intervalId) {
            clearInterval(state.intervalId);
            state.intervalId = null;
        }
        state.status = 'idle';
        state.lastTickSecond = -1;
        state.urgentStarted = false;

        if (state.mode === 'pomodoro') {
            if (state.pomodoroPhase === 'work') {
                state.seconds = state.pomodoroSettings.work * 60;
            } else if (state.pomodoroPhase === 'short_break') {
                state.seconds = state.pomodoroSettings.short * 60;
            } else {
                state.seconds = state.pomodoroSettings.long * 60;
            }
            state.targetSeconds = state.seconds;
        } else if (state.mode === 'custom') {
            state.seconds = state.customMinutes * 60;
            state.targetSeconds = state.seconds;
        } else {
            state.seconds = 0;
        }

        renderTimer(true);
        updateControlsUI();
        updateUrgentState(false);
    }

    // ============================================================
    // TICK
    // ============================================================
    function tick() {
        if (state.mode === 'stopwatch') {
            state.seconds++;
        } else {
            state.seconds--;

            handleCountdownSounds();

            if (state.seconds <= 0) {
                state.seconds = 0;
                renderTimer();
                onTimerComplete();
                return;
            }
        }
        renderTimer();

        // ⚡ Study Companion
        if (Nezamko.TimerStudy) {
            var elapsed = state.mode === 'stopwatch'
                ? state.seconds
                : state.targetSeconds - state.seconds;
            Nezamko.TimerStudy.Timer.tick(elapsed);
        }

        // ⚡ Focus Enhancements — clock update
        if (state.focusOpen && Nezamko.TimerStudy && Nezamko.TimerStudy.Focus) {
            var clockText = formatClock(state.seconds);
            Nezamko.TimerStudy.Focus.updateClock(clockText);
        }

        var clockEl = document.querySelector('.timer-clock, .focus-big-clock');
        if (clockEl) {
            clockEl.classList.remove('ticking');
            void clockEl.offsetWidth;
            clockEl.classList.add('ticking');
        }
    }

    function handleCountdownSounds() {
        var sec = state.seconds;

        if (state.mode === 'stopwatch') return;
        if (sec <= 0) return;

        if (sec <= 10 && sec !== state.lastTickSecond) {
            state.lastTickSecond = sec;

            if (sec >= 4) {
                SoundEngine.playTick(sec);
                updateUrgentState(false);
            } else if (sec >= 2) {
                SoundEngine.playTickUrgent(sec);
                updateUrgentState(true);
            } else if (sec === 1) {
                SoundEngine.playTickFinal();
                updateUrgentState(true);
            }
        }
    }

    function updateUrgentState(urgent) {
        var main = $('#timerMain');
        if (!main) return;

        if (urgent && state.status === 'running') {
            main.classList.add('urgent');
        } else {
            main.classList.remove('urgent');
        }

        var clock = document.querySelector('.timer-clock');
        if (clock) clock.classList.toggle('urgent', urgent && state.status === 'running');

        var focusClock = document.querySelector('.focus-big-clock');
        if (focusClock) focusClock.classList.toggle('urgent', urgent && state.status === 'running');
    }

    function onTimerComplete() {
        if (state.intervalId) {
            clearInterval(state.intervalId);
            state.intervalId = null;
        }

        SoundEngine.playAlert(state.settings.alertSound);
        notify('⏰ انتهى الوقت!', state.mode === 'pomodoro' ? 'خذ بريك' : 'خلصت الجلسة');

        createParticleBurst();

        if (state.mode === 'pomodoro') {
            handlePomodoroComplete();
        } else {
            state.status = 'idle';
            updateUrgentState(false);
            if (Motivation) Motivation.celebrate('خلصت الجلسة! 🎉');
            stopAndSave();
        }
    }
        // ============================================================
    // POMODORO
    // ============================================================
    function handlePomodoroComplete() {
        SB.insert('pomodoro_sessions', {
            user_id: state.user.id,
            task_id: state.item && state.item.type === 'task' ? state.item.id : null,
            type: state.pomodoroPhase,
            duration_minutes: state.pomodoroPhase === 'work'
                ? state.pomodoroSettings.work
                : (state.pomodoroPhase === 'short_break' ? state.pomodoroSettings.short : state.pomodoroSettings.long),
            completed: true,
            ended_at: new Date().toISOString()
        }).catch(function () {});

        if (state.pomodoroPhase === 'work') {
            state.pomodoroCompleted++;
            state.pomodoroCycleInSet++;
            updatePomodoroDots();
            XP.reward('pomodoro_completed');
            if (Motivation) Motivation.celebrate('خلصت بومودورو! 🍅');

            if (state.pomodoroCycleInSet >= state.pomodoroSettings.cycles) {
                state.pomodoroPhase = 'long_break';
                state.seconds = state.pomodoroSettings.long * 60;
                state.pomodoroCycleInSet = 0;
                Toast.info('راحة طويلة ' + state.pomodoroSettings.long + ' دقيقة ☕');
            } else {
                state.pomodoroPhase = 'short_break';
                state.seconds = state.pomodoroSettings.short * 60;
                Toast.info('راحة قصيرة ' + state.pomodoroSettings.short + ' دقايق ☕');
            }
        } else {
            state.pomodoroPhase = 'work';
            state.seconds = state.pomodoroSettings.work * 60;
            Toast.success('يالا نرجع نركز! 💪');
        }

        state.targetSeconds = state.seconds;
        state.status = 'idle';
        state.lastTickSecond = -1;
        state.urgentStarted = false;

        renderTimer(true);
        updateControlsUI();
        updatePomodoroPhaseUI();
        updateUrgentState(false);
        loadStats();

        if (state.pomodoroSettings.autoStart) {
            setTimeout(function () {
                SoundEngine.playAlert('soft');
                Toast.info('الدورة الجاية هتبدأ...');
                setTimeout(function () { startTimer(); }, 1000);
            }, 2000);
        }
    }

    function updatePomodoroDots() {
        var current = state.pomodoroCycleInSet;
        $$('.pomodoro-dot').forEach(function (dot) {
            var n = parseInt(dot.dataset.dot);
            dot.classList.toggle('done', n <= current);
            dot.classList.toggle('current', n === current + 1);
        });
    }

    function updatePomodoroPhaseUI() {
        var el = $('#pomodoroPhase');
        if (!el) return;
        if (state.pomodoroPhase === 'work') {
            el.textContent = '🍅 جلسة عمل';
        } else if (state.pomodoroPhase === 'short_break') {
            el.textContent = '☕ راحة قصيرة';
        } else {
            el.textContent = '🛋️ راحة طويلة';
        }
    }

    // ============================================================
    // PARTICLE BURST
    // ============================================================
    function createParticleBurst() {
        var stage = $('#timerStage');
        if (!stage) return;

        var burst = document.createElement('div');
        burst.className = 'particle-burst';
        stage.appendChild(burst);

        var colors = ['#6366F1', '#8B5CF6', '#EC4899', '#F59E0B', '#10B981'];
        var count = 24;

        for (var i = 0; i < count; i++) {
            var p = document.createElement('div');
            p.className = 'particle';
            var angle = (Math.PI * 2 * i) / count;
            var distance = 120 + Math.random() * 100;
            p.style.setProperty('--tx', Math.cos(angle) * distance + 'px');
            p.style.setProperty('--ty', Math.sin(angle) * distance + 'px');
            p.style.background = colors[i % colors.length];
            p.style.animationDelay = (Math.random() * 0.15) + 's';
            burst.appendChild(p);
        }

        setTimeout(function () {
            if (burst.parentNode) burst.parentNode.removeChild(burst);
        }, 1500);
    }

    // ============================================================
    // SESSION
    // ============================================================
    function createSession() {
        var payload = {
            user_id: state.user.id,
            task_id: state.item && state.item.type === 'task' ? state.item.id : null,
            started_at: new Date().toISOString(),
            is_active: true,
            is_pomodoro: false,
            item_type: state.item ? state.item.type : null,
            item_id: state.item ? state.item.id : null,
            timer_style: state.settings.style,
            ambient_sound: state.settings.ambient
        };

        return SB.insert('time_sessions', payload)
            .then(function (result) {
                state.activeSession = Array.isArray(result) ? result[0] : result;
            }).catch(function (e) {
                console.error('Session create error:', e);
            });
    }

    function checkActiveSession() {
        SB.select('time_sessions', 'user_id=eq.' + state.user.id + '&is_active=eq.true&order=started_at.desc&limit=1')
            .then(function (sessions) {
                if (sessions && sessions[0]) {
                    var s = sessions[0];
                    state.activeSession = s;
                    var elapsed = Math.floor((Date.now() - new Date(s.started_at).getTime()) / 1000);
                    state.seconds = elapsed;
                    state.status = 'running';
                    state.intervalId = setInterval(tick, 1000);
                    updateControlsUI();
                    Toast.info('لقينا جلسة شغالة، استكملنا');
                }
            }).catch(function () {});
    }

    // ============================================================
    // ITEM PICKER
    // ============================================================
    function fetchItem(type, id) {
        if (!type || !id) return Promise.resolve(null);

        var tableMap = {
            task: { table: 'tasks', field: 'title', icon: '📋' },
            habit: { table: 'habits', field: 'name', icon: '🔥' },
            goal: { table: 'goals', field: 'title', icon: '🎯' },
            routine: { table: 'routines', field: 'title', icon: '🔄' },
            block: { table: 'time_blocks', field: 'title', icon: '📅' }
        };

        var cfg = tableMap[type];
        if (!cfg) return Promise.resolve(null);

        return SB.select(cfg.table, 'id=eq.' + id + '&limit=1')
            .then(function (list) {
                if (!list || !list[0]) return null;
                var row = list[0];
                return {
                    type: type,
                    id: id,
                    title: row[cfg.field] || 'بدون عنوان',
                    icon: row.icon || cfg.icon
                };
            }).catch(function () { return null; });
    }

    function openItemPicker() {
        var modal = $('#itemPickerModal');
        if (!modal) return;
        modal.classList.remove('hidden');
        document.body.style.overflow = 'hidden';

        $$('.item-type-tab').forEach(function (t) {
            t.classList.toggle('active', t.dataset.type === state.itemTypeTab);
        });

        loadItemList(state.itemTypeTab);
    }

    function closeItemPicker() {
        var modal = $('#itemPickerModal');
        if (!modal) return;
        modal.classList.add('hidden');
        document.body.style.overflow = '';
        var searchInput = $('#itemPickerSearch');
        if (searchInput) searchInput.value = '';
        state.searchQuery = '';
    }

    function loadItemList(type) {
        var listEl = $('#itemPickerList');
        var customRow = $('#customInputRow');
        if (!listEl || !customRow) return;

        if (type === 'custom') {
            listEl.innerHTML = '';
            customRow.style.display = 'flex';
            setTimeout(function () {
                var inp = $('#customItemInput');
                if (inp) inp.focus();
            }, 100);
            return;
        }

        customRow.style.display = 'none';
        listEl.innerHTML = '<div style="text-align:center;padding:32px;color:var(--text-muted);">' +
            '<div style="font-size:32px;margin-bottom:8px;">⏳</div>' +
            '<div>جاري التحميل...</div>' +
        '</div>';

        var query = 'user_id=eq.' + state.user.id + '&limit=100';

        if (type === 'task') {
            query = 'user_id=eq.' + state.user.id + '&status=neq.completed&status=neq.cancelled&order=priority.desc&limit=100';
        } else if (type === 'habit') {
            query = 'user_id=eq.' + state.user.id + '&is_active=eq.true&order=streak.desc&limit=100';
        } else if (type === 'goal') {
            query = 'user_id=eq.' + state.user.id + '&status=eq.active&limit=100';
        } else if (type === 'routine') {
            query = 'user_id=eq.' + state.user.id + '&is_active=eq.true&limit=100';
        } else if (type === 'block') {
            var today = Helpers.todayISO();
            query = 'user_id=eq.' + state.user.id + '&block_date=eq.' + today + '&order=start_time.asc&limit=100';
        }

        var tableMap = {
            task: 'tasks',
            habit: 'habits',
            goal: 'goals',
            routine: 'routines',
            block: 'time_blocks'
        };

        var table = tableMap[type];
        if (!table) return;

        SB.select(table, query).then(function (list) {
            state.itemList = list || [];
            state.itemCache[type] = state.itemList;
            renderItemList();
        }).catch(function (e) {
            console.error('Load items error:', e);
            listEl.innerHTML = '<div style="text-align:center;padding:32px;color:var(--text-muted);">' +
                '<div style="font-size:32px;margin-bottom:8px;opacity:0.5;">❌</div>' +
                '<div>مش قادرين نجيب البيانات</div>' +
            '</div>';
        });
    }

    function renderItemList() {
        var listEl = $('#itemPickerList');
        if (!listEl) return;

        var type = state.itemTypeTab;
        var items = state.itemCache[type] || [];

        if (state.searchQuery) {
            items = items.filter(function (it) {
                var t = (it.title || it.name || '').toLowerCase();
                return t.indexOf(state.searchQuery) !== -1;
            });
        }

        if (items.length === 0) {
            listEl.innerHTML = '<div style="text-align:center;padding:48px 24px;color:var(--text-muted);">' +
                '<div style="font-size:52px;margin-bottom:12px;opacity:0.5;">📭</div>' +
                '<div style="font-size:15px;font-weight:600;">مفيش حاجة متاحة</div>' +
                '<div style="font-size:12px;margin-top:6px;">جرب تختار نوع تاني أو أضف جديد</div>' +
            '</div>';
            return;
        }

        var iconMap = { task: '📋', habit: '🔥', goal: '🎯', routine: '🔄', block: '📅' };

        listEl.innerHTML = items.map(function (it) {
            var title = it.title || it.name || 'بدون عنوان';
            var icon = it.icon || iconMap[type];
            var selected = state.item && state.item.id === it.id && state.item.type === type;

            var meta = '';
            if (type === 'task') {
                var pMap = { low: '🟢 منخفضة', medium: '🔵 متوسطة', high: '🟠 عالية', urgent: '🔴 عاجلة' };
                meta = pMap[it.priority] || '🔵 متوسطة';
                if (it.is_frog) meta += ' 🐸';
            } else if (type === 'habit') {
                meta = '🔥 ' + (it.streak || 0) + ' يوم';
            } else if (type === 'goal') {
                meta = '📊 ' + (it.progress || 0) + '%';
            } else if (type === 'routine') {
                var fMap = { daily: '☀️ يومي', weekly: '📅 أسبوعي', monthly: '🗓️ شهري' };
                meta = fMap[it.frequency] || '';
            } else if (type === 'block') {
                var st = (it.start_time || '').slice(0, 5);
                var en = (it.end_time || '').slice(0, 5);
                meta = '🕐 ' + st + ' - ' + en;
            }

            var iconBg = it.color ? it.color + '20' : 'rgba(99,102,241,0.15)';
            var iconColor = it.color || '#6366F1';

            return '<div class="item-pick-row ' + (selected ? 'selected' : '') + '" data-item-id="' + it.id + '">' +
                '<div class="item-pick-icon" style="background:' + iconBg + ';color:' + iconColor + ';">' + icon + '</div>' +
                '<div class="item-pick-body">' +
                    '<div class="item-pick-title">' + Helpers.escapeHtml(title) + '</div>' +
                    (meta ? '<div class="item-pick-meta">' + meta + '</div>' : '') +
                '</div>' +
            '</div>';
        }).join('');

        $$('.item-pick-row').forEach(function (row) {
            row.addEventListener('click', function () {
                var id = row.dataset.itemId;
                var it = items.find(function (x) { return x.id === id; });
                if (!it) return;

                var title = it.title || it.name || 'بدون عنوان';
                var icon = it.icon || iconMap[type];

                setItem({
                    type: type,
                    id: id,
                    title: title,
                    icon: icon
                });
                closeItemPicker();
                Toast.success('اخترت: ' + title);
            });
        });
    }

    function setItem(item) {
        state.item = item;
        var iconEl = $('#itemIcon');
        var textEl = $('#itemText');
        var metaEl = $('#itemMeta');
        var displayEl = $('#itemDisplay');
        if (!displayEl) return;

        if (!item) {
            if (iconEl) iconEl.textContent = '📋';
            if (textEl) {
                textEl.textContent = 'اختار حاجة (اختياري)';
                textEl.classList.add('empty');
            }
            if (metaEl) metaEl.textContent = '';
            displayEl.classList.remove('has-item');
        } else {
            if (iconEl) iconEl.textContent = item.icon || '📋';
            if (textEl) {
                textEl.textContent = item.title;
                textEl.classList.remove('empty');
            }
            var typeMap = { task: 'مهمة', habit: 'عادة', goal: 'هدف', routine: 'روتين', block: 'بلوك', custom: 'مخصص' };
            if (metaEl) metaEl.textContent = typeMap[item.type] || '';
            displayEl.classList.add('has-item');
        }

        var focusLabel = $('#focusTaskLabel');
        if (focusLabel) {
            focusLabel.textContent = item ? (item.icon + ' ' + item.title) : 'بدون حاجة';
        }
    }    // ============================================================
    // SETTINGS MODAL
    // ============================================================
    function openSettings() {
        updateSettingsUI();
        var modal = $('#settingsModal');
        if (modal) {
            modal.classList.remove('hidden');
            document.body.style.overflow = 'hidden';
        }
    }

    function closeSettings() {
        var modal = $('#settingsModal');
        if (modal) {
            modal.classList.add('hidden');
            document.body.style.overflow = '';
        }
    }

    function saveSettingsFromModal() {
        state.pomodoroSettings.work = Math.max(1, parseInt($('#pomoWork').value) || 25);
        state.pomodoroSettings.short = Math.max(1, parseInt($('#pomoShort').value) || 5);
        state.pomodoroSettings.long = Math.max(1, parseInt($('#pomoLong').value) || 15);
        state.pomodoroSettings.cycles = Math.max(1, parseInt($('#pomoCycles').value) || 4);
        state.pomodoroSettings.autoStart = $('#pomoAutoStart').checked;

        saveSettings();
        Toast.success('تم حفظ الإعدادات ✅');
        closeSettings();

        if (state.mode === 'pomodoro' && state.status === 'idle') {
            handleReset();
            updatePomodoroPhaseUI();
        }
    }

    // ============================================================
    // TOOLBAR
    // ============================================================
    function quickStyleCycle() {
        var styles = ['circle', 'analog', 'flip', 'bar', 'wave', 'galaxy', 'aurora', 'orbit', 'minimal', 'zen'];
        var labels = ['دائرة', 'ساعة', 'أرقام', 'شريط', 'موجة', 'مجرة', 'شفق', 'مدارات', 'بسيط', 'زين'];
        var idx = styles.indexOf(state.settings.style);
        var next = (idx + 1) % styles.length;
        state.settings.style = styles[next];
        renderTimer(true);
        saveSettings();
        Toast.info('الشكل: ' + labels[next]);
    }

    function quickSoundToggle() {
        if (state.settings.alertSound === 'none') {
            state.settings.alertSound = 'beep';
            Toast.info('الصوت مفعّل 🔔');
        } else {
            state.settings.alertSound = 'none';
            Toast.info('الصوت متوقف 🔇');
        }
        saveSettings();

        var btn = $('#soundBtn');
        if (btn) btn.classList.toggle('active', state.settings.alertSound !== 'none');
    }

    function openAmbientQuick() {
        if (state.settings.ambient && state.settings.ambient !== 'none') {
            SoundEngine.stopAmbient();
            state.settings.ambient = 'none';
            var btn = $('#ambientBtn');
            if (btn) btn.classList.remove('active');
            Toast.info('الصوت الخلفي متوقف');
        } else {
            state.settings.ambient = 'alpha';
            SoundEngine.startAmbient('alpha');
            var btn2 = $('#ambientBtn');
            if (btn2) btn2.classList.add('active');
            Toast.success('Alpha Waves شغال 🧠');
        }
        saveSettings();
    }

    function toggleFullscreen() {
        if (!document.fullscreenElement) {
            document.documentElement.requestFullscreen().catch(function () {});
        } else {
            document.exitFullscreen();
        }
    }

    // ============================================================
    // FOCUS MODE
    // ============================================================
    function enterFocusMode() {
        state.focusOpen = true;
        var overlay = $('#focusOverlay');
        if (overlay) overlay.classList.add('show');
        document.body.style.overflow = 'hidden';

        applyFocusStyle();
        applyFocusTheme(state.settings.theme);

        // ⚡ Focus Enhancements — ابدأ الأنيميشن
        if (Nezamko.TimerStudy && Nezamko.TimerStudy.Focus) {
            Nezamko.TimerStudy.Focus.start();
        }

        if (Motivation) {
            try {
                var msg = Motivation.random('taskComplete') || 'التركيز هو المفتاح';
                var motivationEl = $('#focusMotivation');
                if (motivationEl) motivationEl.textContent = '"' + msg + '"';
            } catch (e) {}
        }

        var focusLabel = $('#focusTaskLabel');
        if (focusLabel) {
            focusLabel.textContent = state.item ? (state.item.icon + ' ' + state.item.title) : 'بدون حاجة';
        }

        renderTimer(true);
        updateControlsUI();
    }

    function exitFocusMode() {
        state.focusOpen = false;
        var overlay = $('#focusOverlay');
        if (overlay) overlay.classList.remove('show');
        document.body.style.overflow = '';

        // ⚡ Focus Enhancements — أوقف الأنيميشن
        if (Nezamko.TimerStudy && Nezamko.TimerStudy.Focus) {
            Nezamko.TimerStudy.Focus.stop();
        }
    }

    function applyFocusStyle() {
        var style = state.settings.focusStyle;
        $$('.focus-style').forEach(function (el) {
            el.classList.toggle('show', el.dataset.focusShow === style);
        });
        $$('.focus-style-btn').forEach(function (b) {
            b.classList.toggle('active', b.dataset.focusStyle === style);
        });

        if (style === 'analog') {
            buildFocusAnalogMarks();
        }
    }

    function buildFocusAnalogMarks() {
        var marksEl = $('#focusAnalogMarks');
        if (!marksEl || marksEl.dataset.built === '1') return;

        var html = '';
        for (var i = 0; i < 60; i++) {
            var isMajor = i % 5 === 0;
            html += '<div class="t-analog-mark ' + (isMajor ? 'major' : '') + '" style="transform: rotate(' + (i * 6) + 'deg);"></div>';
        }
        marksEl.innerHTML = html;
        marksEl.dataset.built = '1';
    }

    // ============================================================
    // RENDERING — 10 Styles
    // ============================================================
    function renderTimer(forceRebuild) {
        var stage = $('#timerStage');
        if (!stage) return;

        var clock = formatClock(state.seconds);
        var modeLabel = getModeLabel();
        var statusText = getStatusText();
        var statusCls = state.status === 'running' ? 'running' : '';
        var style = state.settings.style;

        if (forceRebuild) stage.innerHTML = '';

        switch (style) {
            case 'circle':  renderCircle(stage, clock, modeLabel, statusText, statusCls, forceRebuild); break;
            case 'analog':  renderAnalog(stage, clock, modeLabel, statusText, statusCls, forceRebuild); break;
            case 'flip':    renderFlip(stage, clock, modeLabel, statusText, statusCls, forceRebuild); break;
            case 'bar':     renderBar(stage, clock, modeLabel, statusText, statusCls, forceRebuild); break;
            case 'wave':    renderWave(stage, clock, modeLabel, statusText, statusCls, forceRebuild); break;
            case 'galaxy':  renderGalaxy(stage, clock, modeLabel, statusText, statusCls, forceRebuild); break;
            case 'aurora':  renderAurora(stage, clock, modeLabel, statusText, statusCls, forceRebuild); break;
            case 'orbit':   renderOrbit(stage, clock, modeLabel, statusText, statusCls, forceRebuild); break;
            case 'minimal': renderMinimal(stage, clock, modeLabel, statusText, statusCls, forceRebuild); break;
            case 'zen':     renderZen(stage, clock, modeLabel, statusText, statusCls, forceRebuild); break;
        }

        updateFocusDisplay(clock);

        if (state.status === 'running') {
            document.title = clock + ' - نظامكو';
        } else {
            document.title = 'المؤقت - نظامكو';
        }
    }

    function renderCircle(stage, clock, modeLabel, statusText, statusCls, forceRebuild) {
        var circumference = 2 * Math.PI * 90;
        var progress = state.targetSeconds > 0 ? 1 - (state.seconds / state.targetSeconds) : 0;
        var offset = circumference - (progress * circumference);

        var existing = stage.querySelector('.t-circle-wrap');
        if (existing && !forceRebuild) {
            var prog = existing.querySelector('#timerProgress');
            if (prog) prog.style.strokeDashoffset = offset;
            var clockEl = existing.querySelector('.timer-clock');
            if (clockEl) clockEl.textContent = clock;
            var modeEl = existing.querySelector('.timer-mode-label');
            if (modeEl) { modeEl.textContent = modeLabel; modeEl.className = 'timer-mode-label ' + getModeClass(); }
            var statusEl = existing.querySelector('.timer-status-text');
            if (statusEl) { statusEl.textContent = statusText; statusEl.className = 'timer-status-text ' + statusCls; }
            return;
        }

        stage.innerHTML =
            '<div class="t-circle-wrap">' +
                '<svg class="t-circle-svg" viewBox="0 0 200 200">' +
                    '<defs>' +
                        '<linearGradient id="tGradient" x1="0%" y1="0%" x2="100%" y2="100%">' +
                            '<stop offset="0%" stop-color="#6366F1"/>' +
                            '<stop offset="100%" stop-color="#8B5CF6"/>' +
                        '</linearGradient>' +
                    '</defs>' +
                    '<circle class="t-circle-bg" cx="100" cy="100" r="90"></circle>' +
                    '<circle class="t-circle-progress" cx="100" cy="100" r="90" id="timerProgress"' +
                        ' stroke-dasharray="' + circumference + '"' +
                        ' stroke-dashoffset="' + offset + '"></circle>' +
                '</svg>' +
                '<div class="t-circle-content">' +
                    '<div class="timer-mode-label ' + getModeClass() + '">' + modeLabel + '</div>' +
                    '<div class="timer-clock">' + clock + '</div>' +
                    '<div class="timer-status-text ' + statusCls + '">' + statusText + '</div>' +
                '</div>' +
            '</div>';

        applyTheme(state.settings.theme);
    }

    function renderAnalog(stage, clock, modeLabel, statusText, statusCls, forceRebuild) {
        var existing = stage.querySelector('.t-analog-wrap');
        if (!existing || forceRebuild) {
            var marksHtml = '';
            for (var i = 0; i < 60; i++) {
                var isMajor = i % 5 === 0;
                marksHtml += '<div class="t-analog-mark ' + (isMajor ? 'major' : '') + '" style="transform: rotate(' + (i * 6) + 'deg);"></div>';
            }
            stage.innerHTML =
                '<div class="t-analog-wrap">' +
                    '<div class="t-analog-face"></div>' +
                    '<div class="t-analog-marks">' + marksHtml + '</div>' +
                    '<div class="t-analog-hand hour" id="analogHour"></div>' +
                    '<div class="t-analog-hand min" id="analogMin"></div>' +
                    '<div class="t-analog-hand sec" id="analogSec"></div>' +
                    '<div class="t-analog-center"></div>' +
                    '<div class="t-analog-digital" id="analogDigital">' + clock.slice(3) + '</div>' +
                '</div>';
        }

        var totalSec = state.mode === 'stopwatch' ? state.seconds : Math.max(0, state.targetSeconds - state.seconds);
        var hours = (totalSec / 3600) % 12;
        var minutes = (totalSec / 60) % 60;
        var seconds = totalSec % 60;

        var hEl = stage.querySelector('#analogHour');
        var mEl = stage.querySelector('#analogMin');
        var sEl = stage.querySelector('#analogSec');
        var dEl = stage.querySelector('#analogDigital');

        if (hEl) hEl.style.transform = 'rotate(' + ((hours + minutes / 60) * 30) + 'deg)';
        if (mEl) mEl.style.transform = 'rotate(' + ((minutes + seconds / 60) * 6) + 'deg)';
        if (sEl) sEl.style.transform = 'rotate(' + (seconds * 6) + 'deg)';
        if (dEl) dEl.textContent = clock.slice(3);
    }

    function renderFlip(stage, clock, modeLabel, statusText, statusCls, forceRebuild) {
        var parts = clock.split(':');
        var existing = stage.querySelector('.t-flip-wrap');

        if (!existing || forceRebuild) {
            var html = '<div class="t-flip-wrap">';
            parts.forEach(function (group, gi) {
                html += '<div class="t-flip-group">';
                for (var i = 0; i < group.length; i++) {
                    html += '<div class="t-flip-digit" data-pos="' + gi + '-' + i + '"><span class="t-flip-inner">' + group[i] + '</span></div>';
                }
                html += '</div>';
                if (gi < parts.length - 1) html += '<div class="t-flip-sep">:</div>';
            });
            html += '</div>';
            html += '<div style="text-align:center;margin-top:24px;">' +
                '<div class="timer-mode-label ' + getModeClass() + '" style="display:inline-block;">' + modeLabel + '</div>' +
                '<div class="timer-status-text ' + statusCls + '" style="margin-top:8px;">' + statusText + '</div></div>';
            stage.innerHTML = html;
        } else {
            parts.forEach(function (group, gi) {
                for (var i = 0; i < group.length; i++) {
                    var el = stage.querySelector('[data-pos="' + gi + '-' + i + '"] .t-flip-inner');
                    if (el && el.textContent !== group[i]) el.textContent = group[i];
                }
            });
        }
    }

    function renderBar(stage, clock, modeLabel, statusText, statusCls, forceRebuild) {
        var percent = state.targetSeconds > 0 ? Math.round((1 - state.seconds / state.targetSeconds) * 100) : 0;
        var existing = stage.querySelector('.t-bar-wrap');

        if (existing && !forceRebuild) {
            existing.querySelector('.t-bar-time').textContent = clock;
            existing.querySelector('.t-bar-fill').style.width = percent + '%';
            existing.querySelector('.t-bar-percent').textContent = percent + '%';
            existing.querySelector('.t-bar-left').textContent = clock;
            return;
        }

        stage.innerHTML =
            '<div class="t-bar-wrap">' +
                '<div class="t-bar-time">' + clock + '</div>' +
                '<div class="t-bar-rail">' +
                    '<div class="t-bar-fill" style="width: ' + percent + '%"></div>' +
                '</div>' +
                '<div class="t-bar-meta">' +
                    '<span class="t-bar-left">' + clock + '</span>' +
                    '<span class="t-bar-percent">' + percent + '%</span>' +
                '</div>' +
                '<div style="text-align:center;margin-top:24px;">' +
                    '<div class="timer-mode-label ' + getModeClass() + '" style="display:inline-block;">' + modeLabel + '</div>' +
                    '<div class="timer-status-text ' + statusCls + '" style="margin-top:8px;">' + statusText + '</div>' +
                '</div>' +
            '</div>';
    }

    function renderWave(stage, clock, modeLabel, statusText, statusCls, forceRebuild) {
        var existing = stage.querySelector('.t-wave-wrap');
        if (existing && !forceRebuild) {
            var clockEl = existing.querySelector('.timer-clock');
            if (clockEl) clockEl.textContent = clock;
            var statusEl = existing.querySelector('.timer-status-text');
            if (statusEl) { statusEl.textContent = statusText; statusEl.className = 'timer-status-text ' + statusCls; }
            return;
        }

        stage.innerHTML =
            '<div class="t-wave-wrap">' +
                '<div class="t-wave-ring"></div><div class="t-wave-ring"></div><div class="t-wave-ring"></div>' +
                '<div class="t-wave-core">' +
                    '<div style="text-align:center;">' +
                        '<div class="timer-mode-label ' + getModeClass() + '">' + modeLabel + '</div>' +
                        '<div class="timer-clock" style="font-size:2.8rem;">' + clock + '</div>' +
                        '<div class="timer-status-text ' + statusCls + '">' + statusText + '</div>' +
                    '</div>' +
                '</div>' +
            '</div>';
    }

    function renderGalaxy(stage, clock, modeLabel, statusText, statusCls, forceRebuild) {
        var existing = stage.querySelector('.t-galaxy-wrap');
        if (existing && !forceRebuild) {
            var clockEl = existing.querySelector('.timer-clock');
            if (clockEl) clockEl.textContent = clock;
            return;
        }

        stage.innerHTML =
            '<div class="t-galaxy-wrap">' +
                '<div class="t-galaxy-sun"></div>' +
                '<div class="t-galaxy-ring ring-1"></div>' +
                '<div class="t-galaxy-ring ring-2"></div>' +
                '<div class="t-galaxy-ring ring-3"></div>' +
                '<div class="t-galaxy-core">' +
                    '<div style="text-align:center;">' +
                        '<div class="timer-mode-label ' + getModeClass() + '">' + modeLabel + '</div>' +
                        '<div class="timer-clock" style="font-size:3rem;background: linear-gradient(135deg, #FFFFFF, #C4B5FD); -webkit-background-clip: text; -webkit-text-fill-color: transparent; background-clip: text;">' + clock + '</div>' +
                        '<div class="timer-status-text ' + statusCls + '">' + statusText + '</div>' +
                    '</div>' +
                '</div>' +
            '</div>';
    }

    function renderAurora(stage, clock, modeLabel, statusText, statusCls, forceRebuild) {
        var existing = stage.querySelector('.t-aurora-wrap');
        if (existing && !forceRebuild) {
            var clockEl = existing.querySelector('.timer-clock');
            if (clockEl) clockEl.textContent = clock;
            return;
        }

        stage.innerHTML =
            '<div class="t-aurora-wrap">' +
                '<div class="t-aurora-blob blob-1"></div>' +
                '<div class="t-aurora-blob blob-2"></div>' +
                '<div class="t-aurora-blob blob-3"></div>' +
                '<div class="t-aurora-content">' +
                    '<div class="timer-mode-label ' + getModeClass() + '">' + modeLabel + '</div>' +
                    '<div class="timer-clock" style="font-size:4rem;">' + clock + '</div>' +
                    '<div class="timer-status-text ' + statusCls + '">' + statusText + '</div>' +
                '</div>' +
            '</div>';
    }

    function renderOrbit(stage, clock, modeLabel, statusText, statusCls, forceRebuild) {
        var existing = stage.querySelector('.t-orbit-wrap');
        if (existing && !forceRebuild) {
            var clockEl = existing.querySelector('.timer-clock');
            if (clockEl) clockEl.textContent = clock;
            return;
        }

        stage.innerHTML =
            '<div class="t-orbit-wrap">' +
                '<div class="t-orbit-planet"></div>' +
                '<div class="t-orbit-core">' +
                    '<div style="text-align:center;">' +
                        '<div class="timer-mode-label ' + getModeClass() + '">' + modeLabel + '</div>' +
                        '<div class="timer-clock" style="font-size:3rem;">' + clock + '</div>' +
                        '<div class="timer-status-text ' + statusCls + '">' + statusText + '</div>' +
                    '</div>' +
                '</div>' +
            '</div>';
    }

    function renderMinimal(stage, clock, modeLabel, statusText, statusCls, forceRebuild) {
        stage.innerHTML =
            '<div style="text-align:center;padding:40px 20px;">' +
                '<div class="timer-mode-label ' + getModeClass() + '" style="font-size:13px;letter-spacing:3px;margin-bottom:20px;">' + modeLabel + '</div>' +
                '<div class="timer-clock" style="font-size:7rem;letter-spacing:-6px;background:linear-gradient(135deg, var(--t-c1), var(--t-c2));-webkit-background-clip:text;-webkit-text-fill-color:transparent;background-clip:text;">' + clock + '</div>' +
                '<div style="width:60px;height:2px;background:var(--t-c1);margin:20px auto;border-radius:2px;transition:width 0.4s;"></div>' +
                '<div class="timer-status-text ' + statusCls + '" style="font-size:14px;">' + statusText + '</div>' +
            '</div>';
    }

    function renderZen(stage, clock, modeLabel, statusText, statusCls, forceRebuild) {
        var existing = stage.querySelector('.t-zen-wrap');
        if (existing && !forceRebuild) {
            var clockEl = existing.querySelector('.timer-clock');
            if (clockEl) clockEl.textContent = clock;
            return;
        }

        stage.innerHTML =
            '<div class="t-zen-wrap">' +
                '<div class="t-zen-circle"></div>' +
                '<div class="t-zen-circle-2"></div>' +
                '<div class="t-zen-content">' +
                    '<div class="timer-mode-label ' + getModeClass() + '" style="opacity:0.6;">' + modeLabel + '</div>' +
                    '<div class="timer-clock" style="font-size:3.2rem;">' + clock + '</div>' +
                    '<div class="timer-status-text ' + statusCls + '" style="opacity:0.7;">' + statusText + '</div>' +
                '</div>' +
            '</div>';
    }

    // --- Helpers ---
    function getModeLabel() {
        if (state.mode === 'pomodoro') {
            if (state.pomodoroPhase === 'work') return '🍅 جلسة عمل';
            if (state.pomodoroPhase === 'short_break') return '☕ راحة قصيرة';
            return '🛋️ راحة طويلة';
        } else if (state.mode === 'custom') {
            return '⏳ ' + state.customMinutes + ' دقيقة';
        }
        return '⏱️ Timer';
    }

    function getModeClass() {
        if (state.mode === 'pomodoro') {
            if (state.pomodoroPhase === 'short_break') return 'short_break';
            if (state.pomodoroPhase === 'long_break') return 'long_break';
        }
        return 'work';
    }

    function getStatusText() {
        if (state.status === 'running') return 'شغال دلوقتي';
        if (state.status === 'paused') return 'متوقف مؤقتاً';
        return 'جاهز للبدء';
    }

    function formatClock(sec) {
        var s = Math.max(0, Math.floor(sec));
        var h = Math.floor(s / 3600);
        var m = Math.floor((s % 3600) / 60);
        var ss = s % 60;
        return [h, m, ss].map(function (n) { return String(n).padStart(2, '0'); }).join(':');
    }

    // ============================================================
    // FOCUS DISPLAY
    // ============================================================
    function updateFocusDisplay(clock) {
        if (!state.focusOpen) return;

        var big = $('#focusBigClock');
        if (big) big.textContent = clock;

        var pulse = $('#focusPulseClock');
        if (pulse) pulse.textContent = clock;

        var totalSec = state.mode === 'stopwatch' ? state.seconds : Math.max(0, state.targetSeconds - state.seconds);
        var hours = (totalSec / 3600) % 12;
        var minutes = (totalSec / 60) % 60;
        var seconds = totalSec % 60;

        var fh = $('#focusHourHand');
        var fm = $('#focusMinHand');
        var fs = $('#focusSecHand');
        var fd = $('#focusAnalogDigital');

        if (fh) fh.style.transform = 'rotate(' + ((hours + minutes / 60) * 30) + 'deg)';
        if (fm) fm.style.transform = 'rotate(' + ((minutes + seconds / 60) * 6) + 'deg)';
        if (fs) fs.style.transform = 'rotate(' + (seconds * 6) + 'deg)';
        if (fd) fd.textContent = clock.slice(3);

        var flipWrap = $('#focusFlipWrap');
        if (flipWrap) {
            var parts = clock.split(':');
            if (!flipWrap.dataset.built) {
                var html = '';
                parts.forEach(function (group, gi) {
                    html += '<div class="t-flip-group">';
                    for (var i = 0; i < group.length; i++) {
                        html += '<div class="t-flip-digit" data-fpos="' + gi + '-' + i + '"><span class="t-flip-inner">' + group[i] + '</span></div>';
                    }
                    html += '</div>';
                    if (gi < parts.length - 1) html += '<div class="t-flip-sep">:</div>';
                });
                flipWrap.innerHTML = html;
                flipWrap.dataset.built = '1';
            } else {
                parts.forEach(function (group, gi) {
                    for (var i = 0; i < group.length; i++) {
                        var el = flipWrap.querySelector('[data-fpos="' + gi + '-' + i + '"] .t-flip-inner');
                        if (el && el.textContent !== group[i]) el.textContent = group[i];
                    }
                });
            }
        }
    }

    // ============================================================
    // CONTROLS UI
    // ============================================================
    function updateControlsUI() {
        var startBtn = $('#startBtn');
        var stopBtn = $('#stopBtn');
        var resetBtn = $('#resetBtn');

        if (startBtn) {
            if (state.status === 'running') {
                startBtn.textContent = '⏸️';
                startBtn.classList.add('paused');
            } else {
                startBtn.textContent = '▶️';
                startBtn.classList.remove('paused');
            }
        }

        if (stopBtn) stopBtn.disabled = state.status === 'idle';
        if (resetBtn) resetBtn.disabled = state.status === 'idle';

        var fStart = $('#focusStartBtn');
        var fStop = $('#focusStopBtn');
        var fReset = $('#focusResetBtn');

        if (fStart) fStart.textContent = state.status === 'running' ? '⏸️' : '▶️';
        if (fStop) fStop.disabled = state.status === 'idle';
        if (fReset) fReset.disabled = state.status === 'idle';
    }

    // ============================================================
    // STATS
    // ============================================================
    function loadStats() {
        var uid = state.user.id;
        var today = Helpers.todayISO();
        var weekAgo = new Date(Date.now() - 7 * 86400000).toISOString();

        Promise.all([
            SB.select('time_sessions', 'user_id=eq.' + uid + '&started_at=gte.' + today + 'T00:00:00&select=duration_minutes'),
            SB.select('pomodoro_sessions', 'user_id=eq.' + uid + '&started_at=gte.' + today + 'T00:00:00&type=eq.work&completed=eq.true&select=id'),
            SB.select('time_sessions', 'user_id=eq.' + uid + '&started_at=gte.' + weekAgo + '&select=duration_minutes')
        ]).then(function (results) {
            var todaySessions = results[0] || [];
            var pomos = results[1] || [];
            var weekSessions = results[2] || [];

            var todayMinutes = todaySessions.reduce(function (s, x) { return s + (x.duration_minutes || 0); }, 0);
            var weekMinutes = weekSessions.reduce(function (s, x) { return s + (x.duration_minutes || 0); }, 0);

            setText('#statTodayMinutes', todayMinutes);
            setText('#statTodaySessions', todaySessions.length);
            setText('#statPomodoros', pomos.length);
            setText('#statWeekMinutes', weekMinutes);
        }).catch(function (e) {
            console.warn('Stats load error:', e);
        });
    }

    function setText(sel, val) {
        var el = $(sel);
        if (el) el.textContent = val;
    }

    // ============================================================
    // NOTIFICATIONS
    // ============================================================
    function notify(title, body) {
        try {
            if ('Notification' in window && Notification.permission === 'granted') {
                new Notification(title, { body: body, icon: 'icon-192.png', badge: 'icon-192.png' });
            } else if ('Notification' in window && Notification.permission === 'default') {
                Notification.requestPermission();
            }
        } catch (e) {}
    }

    // ============================================================
    // VISIBILITY
    // ============================================================
    document.addEventListener('visibilitychange', function () {
        if (!document.hidden && state.status === 'running') {
            if (state.activeSession && state.activeSession.started_at) {
                var elapsed = Math.floor((Date.now() - new Date(state.activeSession.started_at).getTime()) / 1000);
                if (state.mode === 'stopwatch' && Math.abs(elapsed - state.seconds) > 2) {
                    state.seconds = elapsed;
                    renderTimer();
                }
            }
        }
    });

    // ============================================================
    // CLEANUP
    // ============================================================
    window.addEventListener('beforeunload', function () {
        if (state.intervalId) clearInterval(state.intervalId);
        SoundEngine.stopAmbient();
        if (Nezamko.TimerStudy) {
            Nezamko.TimerStudy.Ticking.stop();
            Nezamko.TimerStudy.Wisdom.stop();
            if (Nezamko.TimerStudy.Focus) Nezamko.TimerStudy.Focus.stop();
        }
    });

    // ============================================================
    // INIT TOOLBAR STATES
    // ============================================================
    (function initToolbarStates() {
        setTimeout(function () {
            var soundBtn = $('#soundBtn');
            if (soundBtn) soundBtn.classList.toggle('active', state.settings.alertSound !== 'none');

            var ambientBtn = $('#ambientBtn');
            if (ambientBtn) ambientBtn.classList.toggle('active', state.settings.ambient && state.settings.ambient !== 'none');
        }, 100);
    })();

    Nezamko.TimerControl = {
        getState: function () {
            return {
                mode: state.mode,
                status: state.status,
                seconds: state.seconds,
                clock: formatClock(state.seconds),
                item: state.item ? {
                    type: state.item.type,
                    id: state.item.id,
                    title: state.item.title
                } : null,
                pomodoroPhase: state.pomodoroPhase
            };
        },
        start: function () {
            if (state.status === 'running') return Promise.reject(new Error('المؤقت يعمل بالفعل.'));
            startTimer();
            return Promise.resolve('بدأ المؤقت.');
        },
        pause: function () {
            if (state.status !== 'running') return Promise.reject(new Error('المؤقت لا يعمل حالياً.'));
            pauseTimer();
            return Promise.resolve('تم إيقاف المؤقت مؤقتاً.');
        },
        stop: function () {
            if (state.status === 'idle') return Promise.reject(new Error('المؤقت متوقف بالفعل.'));
            stopAndSave();
            return Promise.resolve('تم إيقاف المؤقت.');
        },
        setMode: function (mode) {
            if (['stopwatch', 'pomodoro', 'custom'].indexOf(mode) === -1) {
                return Promise.reject(new Error('نمط المؤقت المطلوب غير مدعوم.'));
            }
            if (state.status !== 'idle') {
                return Promise.reject(new Error('أوقف المؤقت قبل تغيير نمطه.'));
            }
            switchMode(mode);
            return Promise.resolve('تم تغيير نمط المؤقت إلى ' + mode + '.');
        },
        setDuration: function (minutes) {
            if (state.status !== 'idle') {
                return Promise.reject(new Error('أوقف المؤقت قبل تغيير مدته.'));
            }
            if (state.mode !== 'custom') {
                return Promise.reject(new Error('غيّر نمط المؤقت إلى "مخصص" أولاً.'));
            }
            if (!Number.isInteger(minutes) || minutes < 1 || minutes > 240) {
                return Promise.reject(new Error('مدة المؤقت يجب أن تكون من دقيقة إلى 240 دقيقة.'));
            }
            state.customMinutes = minutes;
            state.seconds = minutes * 60;
            state.targetSeconds = state.seconds;
            renderTimer(true);
            updateControlsUI();
            return Promise.resolve('تم ضبط المؤقت المخصص على ' + minutes + ' دقيقة.');
        },
        selectTask: function (title) {
            if (state.status !== 'idle') {
                return Promise.reject(new Error('أوقف المؤقت قبل تغيير المهمة المرتبطة.'));
            }
            var needle = String(title || '').trim().toLowerCase();
            if (!needle) return Promise.reject(new Error('اكتب اسم المهمة التي تريد ربطها بالمؤقت.'));
            return SB.select('tasks',
                'user_id=eq.' + encodeURIComponent(state.user.id) +
                '&status=neq.completed&status=neq.cancelled' +
                '&select=id,title&limit=100'
            ).then(function (tasks) {
                var matches = (tasks || []).filter(function (task) {
                    var candidate = String(task.title || '').trim().toLowerCase();
                    return candidate === needle || candidate.indexOf(needle) !== -1 ||
                        needle.indexOf(candidate) !== -1;
                });
                if (!matches.length) throw new Error('لم أجد مهمة مفتوحة بهذا الاسم في حسابك.');
                if (matches.length > 1) throw new Error('وجدت أكثر من مهمة مطابقة؛ اذكر اسم المهمة بشكل أدق.');
                setItem({
                    type: 'task',
                    id: matches[0].id,
                    title: matches[0].title,
                    icon: '📋'
                });
                return 'تم ربط المؤقت بالمهمة: ' + matches[0].title + '.';
            });
        }
    };

    console.log('✅ Timer v10.0 PRO loaded');

})();