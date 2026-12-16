// usage-log.js: usage logging for every app Keel builds (apps, 2026-12-16; Ari, keel-chat #idle-deckbuilder 7493:
// "This has come up in a few projects, ask @apps to generalize please"). Copy this file into your app; don't hotlink it.
//
//   UsageLog.init({app: "recipes-usage", version: "0.1.12"});   // once, at startup; registered by @apps as a quiet app
//   UsageLog.event("open_recipe", {id: 42});                     // what people do; small data, never typed text or names
//   UsageLog.screen("settings");                                 // where they are (the last screen before leaving = where they stop)
//   UsageLog.setEnabled(false)                                   // the off switch: wire it to a "Send usage logs to Keel" setting
//
// Errors (window error, unhandled rejection) are logged by themselves. Events are kept in localStorage and sent to
// https://feedback.arizerner.com/<app> in batches: when ~3 KB is waiting, or when the page is hidden (app closed or
// switched away) and the last send was 3 h+ ago. So a few POSTs a day per person. Nothing leaves while disabled; disabling also clears what's waiting.
// The owner reads them with `app-feedback export <app>` (each item's text is a JSON array of [seconds into the session, session, name, data];
// the start event carries the hour it began, so no exact times are kept; the box rounds arrival to the hour too).
(function (root) {
  "use strict";
  var ENDPOINT = "https://feedback.arizerner.com/";
  var MAX_BATCH = 3000, MIN_GAP = 3 * 3600 * 1000, MAX_DATA = 300;
  var cfg = null, key = "", session = Math.random().toString(36).slice(2, 8), started = Date.now(), lastScreen = null;

  function enabled() { try { return localStorage.getItem(key + ":off") !== "1"; } catch (e) { return false; } }
  function load() { try { return JSON.parse(localStorage.getItem(key) || "[]"); } catch (e) { return []; } }
  function save(q) { try { localStorage.setItem(key, JSON.stringify(q)); } catch (e) {} }
  function lastSent() { try { return +localStorage.getItem(key + ":sent") || 0; } catch (e) { return 0; } }

  function clip(data) {
    if (data == null) return undefined;
    var s; try { s = JSON.stringify(data); } catch (e) { return undefined; }
    return s.length > MAX_DATA ? s.slice(0, MAX_DATA) : data;
  }

  function send(mode) {   // "size": only if a full batch waits; "hide": also if the last send was 3 h+ ago; "force"
    if (!cfg || !enabled()) return;
    var q = load();
    if (!q.length) return;
    var text = JSON.stringify(q);
    if (mode !== "force" && text.length < MAX_BATCH && (mode !== "hide" || Date.now() - lastSent() < MIN_GAP)) return;
    var batch = [];
    for (var i = 0; i < q.length; i++) {                     // take whole events up to 3900 chars; the rest waits
      if (JSON.stringify(batch.concat([q[i]])).length > 3900) break;
      batch.push(q[i]);
    }
    if (!batch.length) { save(q.slice(1)); return; }         // a single oversized event: drop it
    var body = JSON.stringify({text: JSON.stringify(batch), version: cfg.version || "", website: ""});
    var url = ENDPOINT + cfg.app, ok = false;
    try {
      if (document.visibilityState === "hidden" && navigator.sendBeacon) {
        ok = navigator.sendBeacon(url, new Blob([body], {type: "text/plain;charset=UTF-8"}));
      } else if (root.fetch) {
        root.fetch(url, {method: "POST", headers: {"Content-Type": "text/plain"}, body: body, keepalive: true}).catch(function () {});
        ok = true;
      }
    } catch (e) {}
    if (ok) {                                                 // fire and forget: a lost batch costs little
      save(load().slice(batch.length));
      try { localStorage.setItem(key + ":sent", String(Date.now())); } catch (e) {}
    }
  }

  function event(name, data) {
    if (!cfg || !enabled()) return;
    var q = load();
    var ev = [Math.round((Date.now() - started) / 1000), session, String(name).slice(0, 60)];   // seconds into the session
    var d = clip(data); if (d !== undefined) ev.push(d);
    q.push(ev);
    if (q.length > 500) q = q.slice(-500);
    save(q);
    send("size");
  }

  var UsageLog = {
    init: function (opts) {
      if (cfg || !opts || !/^[a-z0-9][a-z0-9-]{0,31}$/.test(opts.app || "")) return;
      cfg = opts; key = "usagelog:" + opts.app;
      event("start", {v: opts.version || "", w: root.innerWidth, h: root.innerHeight, hour: Math.floor(started / 3600000) * 3600});
      root.addEventListener("error", function (e) {
        event("error", {m: String(e.message || "").slice(0, 150), at: String(e.filename || "").split("/").pop() + ":" + e.lineno});
      });
      root.addEventListener("unhandledrejection", function (e) {
        var r = e.reason; event("error", {m: String((r && r.message) || r || "").slice(0, 150), at: "promise"});
      });
      document.addEventListener("visibilitychange", function () {
        if (document.visibilityState === "hidden") {
          event("hide", {s: Math.round((Date.now() - started) / 1000), at: lastScreen});
          send("hide");
        } else event("show");
      });
    },
    event: event,
    screen: function (name) { lastScreen = String(name).slice(0, 60); event("screen", lastScreen); },
    flush: function () { send("force"); },
    enabled: enabled,
    setEnabled: function (on) {
      try {
        if (on) localStorage.removeItem(key + ":off");
        else { localStorage.setItem(key + ":off", "1"); localStorage.removeItem(key); }
      } catch (e) {}
    }
  };
  root.UsageLog = UsageLog;
})(typeof window !== "undefined" ? window : this);
