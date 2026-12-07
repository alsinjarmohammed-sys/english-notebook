/* Android app bridge for دفتر الإنجليزية (loaded only in the APK, before the app script).
   Android's WebView has no speechSynthesis or SpeechRecognition, and no web push.
   This file provides those three on top of Capacitor plugins, so index.html runs unchanged:
   - window.speechSynthesis / SpeechSynthesisUtterance  -> @capacitor-community/text-to-speech
   - window.SpeechRecognition                          -> @capacitor-community/speech-recognition
   - window.NATIVE_REM (lesson reminders)              -> @capacitor/local-notifications (on-device, weekly) */
(function () {
  var C = window.Capacitor;
  if (!C || !C.isNativePlatform || !C.isNativePlatform()) return;
  window.NATIVE = true;
  var P = C.Plugins || {};

  /* ---------- text to speech ---------- */
  var TTS = P.TextToSpeech;
  if (TTS) {
    var queue = [], current = null, speaking = false;
    var fire = function (u, k, e) { try { if (typeof u[k] === "function") u[k](e || { utterance: u }); } catch (x) {} };
    var next = function () {
      current = queue.shift() || null;
      if (!current) { speaking = false; return; }
      var u = current; speaking = true; fire(u, "onstart");
      TTS.speak({ text: String(u.text || ""), lang: u.lang || "en-US", rate: u.rate || 1, pitch: u.pitch || 1, volume: u.volume == null ? 1 : u.volume, category: "playback" })
        .then(function () { if (u !== current) return; fire(u, "onend"); next(); })
        .catch(function () { if (u !== current) return; fire(u, "onerror", { error: "synthesis-failed", utterance: u }); next(); });
    };
    var def = function (k, v) { try { Object.defineProperty(window, k, { value: v, configurable: true, writable: true }); } catch (x) { window[k] = v; } };
    def("SpeechSynthesisUtterance", function (text) { this.text = text || ""; this.lang = "en-US"; this.rate = 1; this.pitch = 1; this.volume = 1; this.voice = null; });
    var voices = [{ name: "Android English", lang: "en-US", voiceURI: "android-en-US", localService: true, default: true }];
    def("speechSynthesis", {
      speak: function (u) { queue.push(u); if (!speaking) next(); },
      cancel: function () {
        var u = current; queue = []; current = null; speaking = false;
        TTS.stop().catch(function () {});
        if (u) fire(u, "onerror", { error: "interrupted", utterance: u });
      },
      getVoices: function () { return voices; },
      pause: function () {}, resume: function () {},
      get speaking() { return speaking; }, get pending() { return queue.length > 0; },
      onvoiceschanged: null
    });
  }

  /* ---------- speech recognition ---------- */
  var REC = P.SpeechRecognition;
  if (REC) {
    var active = null;
    REC.addListener("partialResults", function (d) { if (active) active._partial(d && d.matches && d.matches[0] || ""); });
    REC.addListener("listeningState", function (d) { if (active && d && d.status === "stopped") active._finish(); });
    var SR = function () { this.lang = "en-US"; this.interimResults = true; this.continuous = false; this._text = ""; this._done = true; };
    SR.prototype._emit = function (k, e) { try { if (typeof this[k] === "function") this[k](e || {}); } catch (x) {} };
    SR.prototype._result = function (text, isFinal) {
      var alt = { transcript: text, confidence: 1 }, r = [alt]; r.isFinal = isFinal; r.length = 1;
      this._emit("onresult", { resultIndex: 0, results: [r] });
    };
    SR.prototype._partial = function (t) { if (this._done) return; this._text = t; this._result(t, false); };
    SR.prototype._finish = function () {
      var self = this; if (self._done || self._ending) return; self._ending = true;
      clearInterval(self._poll);
      setTimeout(function () { // the final words arrive just after "stopped"
        self._done = true; self._ending = false; if (active === self) active = null;
        if (self._text) self._result(self._text, true);
        self._emit("onend");
      }, 700);
    };
    SR.prototype.start = function () {
      var self = this;
      if (active && active !== self) active.abort();
      self._text = ""; self._done = false; self._ending = false; active = self;
      REC.requestPermissions().then(function (p) {
        if (!p || p.speechRecognition !== "granted") throw { error: "not-allowed" };
        return REC.start({ language: self.lang || "en-US", maxResults: 1, partialResults: true, popup: false });
      }).then(function () {
        self._emit("onstart");
        // Errors such as "no speech" end the session without an event, so watch the listening flag too.
        self._poll = setInterval(function () { REC.isListening().then(function (r) { if (r && r.listening === false) self._finish(); }).catch(function () {}); }, 600);
      }).catch(function (e) {
        self._done = true; if (active === self) active = null;
        self._emit("onerror", { error: e && e.error === "not-allowed" ? "not-allowed" : "audio-capture" });
        self._emit("onend");
      });
    };
    SR.prototype.stop = function () { if (this._done) return; REC.stop().catch(function () {}); this._finish(); };
    SR.prototype.abort = function () { if (this._done) return; this._text = ""; REC.stop().catch(function () {}); this._finish(); };
    window.SpeechRecognition = window.webkitSpeechRecognition = SR;
  }

  /* ---------- lesson reminders (on-device, repeat weekly) ---------- */
  var LN = P.LocalNotifications;
  if (LN) {
    var MSG = ["حان وقت درس الإنجليزية. افتح الدفتر وراجع بطاقاتك.", "دقائق قليلة اليوم تصنع فرقًا كبيرًا. هيا إلى درسك.", "موعد درسك الآن. أكمل خطوة جديدة في المسار."];
    var clearAll = function () {
      return LN.getPending().then(function (r) {
        var ids = (r && r.notifications || []).map(function (n) { return { id: n.id }; });
        return ids.length ? LN.cancel({ notifications: ids }) : null;
      });
    };
    var channel = LN.createChannel ? LN.createChannel({ id: "lesson", name: "تذكير الدرس", description: "تذكير في مواعيد الدرس التي اخترتها", importance: 4, visibility: 1 }).catch(function () {}) : Promise.resolve();
    window.NATIVE_REM = {
      permit: function () { return LN.requestPermissions().then(function (p) { return p && p.display === "granted"; }); },
      save: function (r) {
        return channel.then(clearAll).then(function () {
          var list = [], k = 0;
          r.days.forEach(function (d) {
            r.times.forEach(function (t, i) {
              list.push({ id: 1000 + d * 10 + i, title: "دفتر الإنجليزية", body: MSG[k++ % MSG.length], channelId: "lesson", smallIcon: "ic_stat_notify",
                schedule: { on: { weekday: d + 1, hour: +t.slice(0, 2), minute: +t.slice(3, 5) }, allowWhileIdle: true } });
            });
          });
          return LN.schedule({ notifications: list });
        });
      },
      off: function () { return clearAll(); },
      test: function () {
        return channel.then(function () {
          return LN.schedule({ notifications: [{ id: 999, title: "دفتر الإنجليزية", body: "هكذا يبدو تذكير الدرس.", channelId: "lesson", smallIcon: "ic_stat_notify", schedule: { at: new Date(Date.now() + 1500), allowWhileIdle: true } }] });
        });
      }
    };
  }
})();
