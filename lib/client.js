window.__ModuleLoader__.load({
  id: "dsh-fenggu-time",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
    const React = require("react");
    const reactDom = require("react-dom");

    // ---------------------------------------------------------------------
    // Holiday table
    //
    // The host half serves the authoritative table (bundled copy, or a newer
    // one written by the host's yearly check). This inline copy is the
    // offline fallback: it must stay identical to data/holidays.json, which a
    // test enforces.
    // ---------------------------------------------------------------------
    const BUNDLED_VERSION = "2026.11.1";
    const BUNDLED_RANGES = [
      ["2026-01-01", "2026-01-03"], // 元旦
      ["2026-02-15", "2026-02-23"], // 春节
      ["2026-04-04", "2026-04-06"], // 清明
      ["2026-05-01", "2026-05-05"], // 劳动节
      ["2026-06-19", "2026-06-21"], // 端午
      ["2026-09-25", "2026-09-27"], // 中秋
      ["2026-10-01", "2026-10-07"], // 国庆
      ["2027-01-01", "2027-01-03"], // 元旦
      ["2027-02-05", "2027-02-13"], // 春节
      ["2027-04-03", "2027-04-05"], // 清明
      ["2027-05-01", "2027-05-05"], // 劳动节
      ["2027-06-09", "2027-06-09"], // 端午
      ["2027-09-15", "2027-09-15"], // 中秋
      ["2027-10-01", "2027-10-07"], // 国庆
    ];

    const DAY = 86400000;

    function daysOf(ranges) {
      const days = new Set();
      for (const pair of ranges) {
        if (!Array.isArray(pair) || pair.length !== 2) continue;
        const end = Date.parse(pair[1] + "T00:00:00Z");
        for (let t = Date.parse(pair[0] + "T00:00:00Z"); t <= end; t += DAY) {
          days.add(new Date(t).toISOString().slice(0, 10));
        }
      }
      return days;
    }

    // ---- table store (owned by the badge; the host is the source of truth) --
    const table = {
      version: BUNDLED_VERSION,
      updated: null,
      origin: "bundled",
      days: daysOf(BUNDLED_RANGES),
      listeners: new Set(),
    };

    function tableSnapshot() {
      return { version: table.version, updated: table.updated, origin: table.origin };
    }

    function publishToTable(doc) {
      if (doc === null || typeof doc !== "object" || !Array.isArray(doc.ranges)) return false;
      if (typeof doc.version !== "string") return false;
      table.version = doc.version;
      table.updated = typeof doc.updated === "string" ? doc.updated : null;
      table.origin = doc.origin === "updated" ? "updated" : "bundled";
      table.days = daysOf(doc.ranges);
      for (const listener of [...table.listeners]) {
        try {
          listener();
        } catch (error) {
          console.error("[dsh-fenggu-time] table listener failed:", error);
        }
      }
      return true;
    }

    function subscribeTable(listener) {
      table.listeners.add(listener);
      return () => table.listeners.delete(listener);
    }

    let refreshInFlight = null;
    function refreshTable() {
      if (refreshInFlight !== null) return refreshInFlight;
      refreshInFlight = fetch("/dsh-fenggu-time/holidays")
        .then((response) => (response.ok ? response.json() : null))
        .then((doc) => {
          publishToTable(doc);
        })
        .catch(() => {
          // No host route (plugin not mounted, or a page without the host):
          // the bundled table stays in force.
        })
        .then(() => {
          refreshInFlight = null;
        });
      return refreshInFlight;
    }

    function useHolidayTable() {
      const [snapshot, setSnapshot] = React.useState(tableSnapshot);
      React.useEffect(() => {
        const off = subscribeTable(() => setSnapshot(tableSnapshot()));
        refreshTable();
        return off;
      }, []);
      return snapshot;
    }

    // ---------------------------------------------------------------------
    // Peak/off-peak classification, in Beijing time.
    // Peak = Mon-Fri, not a statutory holiday, 09:00-12:00 or 14:00-18:00.
    // Everything else (weekends, holidays, evenings) is off-peak.
    // ---------------------------------------------------------------------
    const BEIJING = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Shanghai",
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      weekday: "short",
    });

    const PEAK_TEXT = "梁文峰时间";
    const IDLE_TEXT = "梁文谷时间";

    // ---- theming ---------------------------------------------------------
    // DSH flips the whole palette by putting `data-ds-dark-theme` on <body> and
    // setting `color-scheme` on <html> (see ui-layout's ThemePresenter). The two
    // signal colours therefore need one variant per scheme: the dark-theme
    // #ffd60a / #55ff55 are unreadable on a light background, so the light
    // palette uses darker tints of the same hue family.
    const DARK_THEME_ATTRIBUTE = "data-ds-dark-theme";
    const PALETTES = Object.freeze({
      dark: Object.freeze({ peak: "#ffd60a", idle: "#55ff55" }),
      light: Object.freeze({ peak: "#92400e", idle: "#166534" }),
    });

    // The 12px label reads thin on a bright background even with the darker
    // light palette, so the light scheme gets one step of extra weight. Dark
    // needs none: bright glyphs on dark already look heavy. Mapped through a
    // helper so both halves of the badge styling stay declarative.
    const LABEL_WEIGHTS = Object.freeze({ dark: "400", light: "600" });

    /** Relative luminance of `#rgb` / `#rrggbb` / `rgb()` / `rgba()`, or null when unparsable. */
    function luminanceOf(color) {
      if (typeof color !== "string") return null;
      const text = color.trim().toLowerCase();
      let r = null;
      let g = null;
      let b = null;
      const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(text);
      if (hex !== null) {
        const digits = hex[1].length === 3 ? hex[1].replace(/./g, "$&$&") : hex[1];
        r = parseInt(digits.slice(0, 2), 16);
        g = parseInt(digits.slice(2, 4), 16);
        b = parseInt(digits.slice(4, 6), 16);
      } else {
        const rgb = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/.exec(text);
        if (rgb !== null) {
          r = Number(rgb[1]);
          g = Number(rgb[2]);
          b = Number(rgb[3]);
        }
      }
      if (r === null || !Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) return null;
      return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    }

    /** The scheme the app is painting right now: 'dark' or 'light'. */
    function currentScheme() {
      try {
        const body = typeof document === "undefined" ? undefined : document.body;
        if (body !== undefined && body !== null && typeof body.hasAttribute === "function") {
          // Present, or absent because the presenter stripped it: the attribute is
          // the authoritative signal once the theme has been applied.
          if (body.hasAttribute(DARK_THEME_ATTRIBUTE)) return "dark";
        }
        const html = typeof document === "undefined" ? undefined : document.documentElement;
        if (html !== undefined && html !== null) {
          const declared = String(getComputedStyle(html).colorScheme || "").toLowerCase();
          if (declared.includes("light")) return "light";
          if (declared.includes("dark")) return "dark";
          const source = typeof html.getAttribute === "function" ? html.getAttribute("data-ds-theme-source") : null;
          if (source === "light" || source === "dark") return source;
        }
      } catch (error) {
        // fall through to the media query
      }
      try {
        if (typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: light)").matches) return "light";
      } catch (error) {
        // ignore
      }
      return "dark";
    }

    function colorFor(peak, scheme) {
      const palette = PALETTES[scheme === "light" ? "light" : "dark"];
      return peak ? palette.peak : palette.idle;
    }

    function weightFor(scheme) {
      return LABEL_WEIGHTS[scheme === "light" ? "light" : "dark"];
    }

    function readBeijing(date) {
      const parts = BEIJING.formatToParts(date);
      const read = (type) => {
        const hit = parts.find((part) => part.type === type);
        return hit === undefined ? "" : hit.value;
      };
      return {
        date: read("year") + "-" + read("month") + "-" + read("day"),
        weekday: read("weekday"),
        minutes: Number(read("hour")) * 60 + Number(read("minute")),
      };
    }

    /** @returns {{ label: string, peak: boolean }} */
    function classify(date) {
      let now;
      try {
        now = readBeijing(date);
      } catch (error) {
        return { label: IDLE_TEXT, peak: false };
      }
      const weekend = now.weekday === "Sat" || now.weekday === "Sun";
      const holiday = table.days.has(now.date);
      const officeHour =
        (now.minutes >= 9 * 60 && now.minutes < 12 * 60) ||
        (now.minutes >= 14 * 60 && now.minutes < 18 * 60);
      const peak = !weekend && !holiday && officeHour;
      return { label: peak ? PEAK_TEXT : IDLE_TEXT, peak: peak };
    }

    // ---- scheduling ------------------------------------------------------
    // The label can only change at five instants of a Beijing day: 00:00 (the
    // date, so weekend/holiday) and the four office-hour edges. Sleep until the
    // next one instead of re-reading the clock on a timer.
    const BEIJING_OFFSET_MS = 8 * 60 * 60 * 1000;
    const BOUNDARY_MINUTES = [0, 9 * 60, 12 * 60, 14 * 60, 18 * 60];
    const FALLBACK_DELAY_MS = 6 * 60 * 60 * 1000;
    const MAX_LOOKAHEAD_MS = 8 * DAY;

    /** First instant after `from` at which the peak flag flips, or a fallback re-check. */
    function nextChangeAt(from) {
      const peak = classify(new Date(from)).peak;
      // Beijing has no DST, so a fixed offset turns wall-clock minutes into instants.
      const dayStart = Math.floor((from + BEIJING_OFFSET_MS) / DAY) * DAY - BEIJING_OFFSET_MS;
      for (let day = 0; day <= 8; day++) {
        for (const minutes of BOUNDARY_MINUTES) {
          const at = dayStart + day * DAY + minutes * 60000;
          if (at <= from) continue;
          if (at - from > MAX_LOOKAHEAD_MS) return from + FALLBACK_DELAY_MS;
          if (classify(new Date(at)).peak !== peak) return at;
        }
      }
      return from + FALLBACK_DELAY_MS;
    }

    // ---------------------------------------------------------------------
    // Geometry. The badge sits in the Windows titlebar row, centred on the
    // caption buttons rather than on the bar: those are 32px tall and begin at
    // the window's top edge, while the 40px overlay only reserves the drag area.
    // ---------------------------------------------------------------------
    const BADGE_HEIGHT = 22;
    const CAPTION_BUTTON_HEIGHT = 32;
    const BADGE_TOP =
      "calc(min(var(--dsh-windows-titlebar-height, 40px), " +
      CAPTION_BUTTON_HEIGHT +
      "px) / 2 - " +
      BADGE_HEIGHT / 2 +
      "px)";
    const BADGE_RIGHT = 131;
    // Above every in-app layer (the largest built-in z-index is 1250), so page
    // overlays cannot cover it. The slot host itself is capped at z-index 20,
    // which is why this renders through a portal on document.body.
    const PORTAL_Z = 1300;

    function FengguBadge() {
      const [now, setNow] = React.useState(() => Date.now());
      const [scheme, setScheme] = React.useState(currentScheme);
      const meta = useHolidayTable();

      // Follow live theme switches: DSH rewrites the marker attribute on <body>
      // whenever the palette changes, including the `system` preference flopping
      // with the OS.
      React.useEffect(() => {
        const sync = () => {
          const next = currentScheme();
          setScheme((previous) => (previous === next ? previous : next));
        };
        sync();
        let observer;
        try {
          observer = new MutationObserver(sync);
          observer.observe(document.documentElement, { attributes: true, attributeFilter: ["style", "data-ds-theme-source"] });
          if (document.body !== null) {
            observer.observe(document.body, { attributes: true, attributeFilter: [DARK_THEME_ATTRIBUTE] });
          }
        } catch (error) {
          observer = undefined;
        }
        let media;
        try {
          media = typeof matchMedia === "function" ? matchMedia("(prefers-color-scheme: light)") : undefined;
          media?.addEventListener?.("change", sync);
        } catch (error) {
          media = undefined;
        }
        return () => {
          observer?.disconnect();
          media?.removeEventListener?.("change", sync);
        };
      }, []);

      React.useEffect(() => {
        let alive = true;
        let timer = 0;
        const schedule = () => {
          if (!alive) return;
          const delay = Math.max(1000, nextChangeAt(Date.now()) - Date.now());
          timer = setTimeout(() => {
            if (!alive) return;
            setNow(Date.now());
            schedule();
          }, delay);
        };
        // Timers can fire late after a sleep or a stalled renderer, so re-read
        // the clock on focus/visibility and reschedule from there.
        const resync = () => {
          if (!alive) return;
          clearTimeout(timer);
          setNow(Date.now());
          schedule();
        };
        schedule();
        document.addEventListener("visibilitychange", resync);
        window.addEventListener("focus", resync);
        return () => {
          alive = false;
          clearTimeout(timer);
          document.removeEventListener("visibilitychange", resync);
          window.removeEventListener("focus", resync);
        };
        // `meta.version` re-arms the alarm after the table changes.
      }, [meta.version]);
      const state = React.useMemo(() => classify(new Date(now)), [now, meta.version]);
      const node = React.createElement(
        "div",
        {
          "data-fenggu-time": state.peak ? "peak" : "idle",
          style: {
            position: "fixed",
            top: BADGE_TOP,
            right: BADGE_RIGHT + "px",
            zIndex: PORTAL_Z,
            pointerEvents: "none",
          },
        },
        React.createElement(
          "span",
          {
            style: {
              borderRadius: "var(--dsw-radius-xs)",
              background: "var(--dsw-alias-fill-tsp-secondary)",
              color: colorFor(state.peak, scheme),
              fontSize: "12px",
              fontWeight: weightFor(scheme),
              lineHeight: "22px",
              height: "22px",
              whiteSpace: "nowrap",
              display: "inline-flex",
              alignItems: "center",
              gap: "4px",
              padding: "0 8px",
              userSelect: "none",
            },
          },
          // 4px = a third of the 12px label. currentColor keeps the dot on the
          // same colour as the text, so peak/idle needs no second decision.
          React.createElement("span", {
            "aria-hidden": "true",
            style: {
              width: "4px",
              height: "4px",
              borderRadius: "50%",
              background: "currentColor",
              flex: "none",
            },
          }),
          state.label,
        ),
      );
      return reactDom.createPortal(node, document.body);
    }
    const inject = ["slots"];

    function apply(ctx) {
      ctx.slots.inject("shell.overlay", () => {
        try {
          ctx.slots.register({ name: "shell.overlay", id: "fenggu-time", order: 0 }, FengguBadge);
        } catch (error) {
          console.error("[dsh-fenggu-time] badge registration failed:", error);
        }
      });
    }

    exports.apply = apply;
    exports.inject = inject;
    exports.classify = classify;
    exports.nextChangeAt = nextChangeAt;
    exports.colorFor = colorFor;
    exports.weightFor = weightFor;
    exports.LABEL_WEIGHTS = LABEL_WEIGHTS;
    exports.currentScheme = currentScheme;
    exports.luminanceOf = luminanceOf;
    exports.PALETTES = PALETTES;
    exports.bundledVersion = BUNDLED_VERSION;
    exports.holidayRanges = BUNDLED_RANGES;
    return module.exports;
  },
});
