(() => {
  const SPEED_PRESETS = [0.75, 1.0, 1.15, 1.25, 1.5, 1.75, 2.0, 2.5, 3.0];
  const SHELF_KEY = "audiobook_speed_shelf_v1";
  let hasTrackedInteraction = false;

  function trackEvent(eventName, params = {}) {
    if (typeof window.gtag === "function") {
      window.gtag("event", eventName, params);
    }
  }

  function initMobileNav() {
    const headerInner = document.querySelector(".header-inner");
    const nav = document.querySelector(".main-nav");
    if (!headerInner || !nav || headerInner.querySelector(".nav-toggle")) return;

    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "nav-toggle";
    toggle.setAttribute("aria-expanded", "false");
    toggle.setAttribute("aria-label", "Toggle navigation menu");
    toggle.innerHTML = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M2 4h12M2 8h12M2 12h12" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg><span>Menu</span>';

    toggle.addEventListener("click", () => {
      const isOpen = nav.classList.toggle("open");
      toggle.setAttribute("aria-expanded", String(isOpen));
    });

    nav.querySelectorAll("a").forEach((a) => {
      a.addEventListener("click", () => {
        nav.classList.remove("open");
        toggle.setAttribute("aria-expanded", "false");
      });
    });

    headerInner.insertBefore(toggle, nav);
  }

  function bindGlobalAnalyticsAndCopy(mode) {
    // 1. 首次真实交互埋点（区分"4秒跳出"与"真用了工具"）
    document.querySelectorAll("main input, main textarea, main select, .pill-btn").forEach((el) => {
      const evt = el.tagName === "BUTTON" ? "click" : "input";
      el.addEventListener(evt, () => {
        if (hasTrackedInteraction) return;
        hasTrackedInteraction = true;
        trackEvent("tool_interact", { page_mode: mode });
      }, { passive: true });
    });

    // 2. 书架保存 & 联盟点击埋点
    const saveBtn = document.getElementById("save-book-btn");
    if (saveBtn) {
      saveBtn.addEventListener("click", () => trackEvent("save_shelf", { page_mode: mode }));
    }
    document.querySelectorAll('[data-affiliate-slot] a').forEach((a) => {
      a.addEventListener("click", () => trackEvent("affiliate_click", { page_mode: mode, slot: a.closest('[data-affiliate-slot]')?.getAttribute('data-affiliate-slot') || 'default' }));
    });

    // 3. 结果卡片一键复制摘要（全站自动注入）
    const primaryCard = document.querySelector(".result-primary");
    if (primaryCard && !primaryCard.querySelector(".copy-summary-btn")) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "copy-summary-btn";
      btn.textContent = "Copy";
      btn.setAttribute("aria-label", "Copy calculation summary");
      btn.addEventListener("click", async () => {
        const kicker = primaryCard.querySelector(".result-kicker")?.textContent?.trim() || "Result";
        const val = primaryCard.querySelector(".result-value")?.textContent?.trim() || "";
        const extra = primaryCard.querySelector(".hint")?.textContent?.trim() || "";
        const speed = document.getElementById("speed-display")?.textContent?.trim();
        const summary = [speed ? `${speed} |` : "", `${kicker}: ${val}`, extra ? `(${extra})` : "", "— audiobookcalc.com"].filter(Boolean).join(" ");
        try {
          await navigator.clipboard.writeText(summary);
          btn.textContent = "Copied!";
          btn.classList.add("copied");
          trackEvent("copy_summary", { page_mode: mode });
          setTimeout(() => {
            btn.textContent = "Copy";
            btn.classList.remove("copied");
          }, 1800);
        } catch {
          btn.textContent = "Failed";
          setTimeout(() => { btn.textContent = "Copy"; }, 1500);
        }
      });
      primaryCard.appendChild(btn);
    }
  }

  function clampNonNegative(num) {
    const parsed = Number(num);
    if (!Number.isFinite(parsed) || parsed < 0) return 0;
    return parsed;
  }

  function toSeconds(hours, minutes, seconds) {
    return Math.round(
      clampNonNegative(hours) * 3600 +
      clampNonNegative(minutes) * 60 +
      clampNonNegative(seconds)
    );
  }

  function formatDuration(totalSeconds, includeSeconds = true) {
    const safe = Math.max(0, Math.round(totalSeconds));
    const h = Math.floor(safe / 3600);
    const m = Math.floor((safe % 3600) / 60);
    const s = safe % 60;
    const parts = [];
    if (h > 0) parts.push(`${h}h`);
    if (m > 0 || h > 0) parts.push(`${m}m`);
    if (includeSeconds || parts.length === 0) {
      parts.push(`${s}s`);
    }
    return parts.join(" ");
  }

  function calculateListeningMetrics(totalSeconds, speed, dailyMinutes = 45) {
    const validSpeed = Math.max(0.25, Number(speed) || 1);
    const adjustedSeconds = Math.round(totalSeconds / validSpeed);
    const savedSeconds = totalSeconds - adjustedSeconds;
    const percentSaved = totalSeconds > 0 ? (savedSeconds / totalSeconds) * 100 : 0;
    const validDailyMinutes = Math.max(1, clampNonNegative(dailyMinutes));
    const daysToFinish = adjustedSeconds / (validDailyMinutes * 60);
    return {
      adjustedSeconds,
      savedSeconds,
      percentSaved,
      daysToFinish
    };
  }

  function calculateDeadlineSpeed(totalSeconds, daysLeft, dailyMinutes) {
    const safeDays = Math.max(1, clampNonNegative(daysLeft));
    const safeDaily = Math.max(1, clampNonNegative(dailyMinutes));
    const totalAvailableSeconds = safeDays * safeDaily * 60;
    const rawRequiredSpeed = totalSeconds > 0 ? totalSeconds / totalAvailableSeconds : 1;
    return {
      totalAvailableSeconds,
      rawRequiredSpeed,
      recommendedSpeed: Math.max(0.5, Math.ceil(rawRequiredSpeed * 20) / 20),
      comfortStatus: rawRequiredSpeed <= 1.25
        ? "Comfortable"
        : rawRequiredSpeed <= 1.85
          ? "Brisk but clear"
          : rawRequiredSpeed <= 2.5
            ? "Fast — consider extra daily minutes"
            : "Very tight — likely needs more daily listening time"
    };
  }

  function addDaysFormatted(days) {
    const date = new Date();
    const wholeDays = Math.max(1, Math.ceil(days));
    date.setDate(date.getDate() + wholeDays - 1);
    return date.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric"
    });
  }

  function readShelf() {
    try {
      const raw = localStorage.getItem(SHELF_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function writeShelf(items) {
    try {
      localStorage.setItem(SHELF_KEY, JSON.stringify(items.slice(0, 12)));
    } catch {
      // Ignore storage quota or private browsing errors
    }
  }

  function renderComparisonTable(tbody, totalSeconds, activeSpeed) {
    if (!tbody) return;
    tbody.innerHTML = "";
    SPEED_PRESETS.forEach((preset) => {
      const metrics = calculateListeningMetrics(totalSeconds, preset);
      const tr = document.createElement("tr");
      if (Math.abs(preset - activeSpeed) < 0.03) {
        tr.classList.add("highlight-row");
      }
      const savedText = metrics.savedSeconds >= 0
        ? `Save ${formatDuration(metrics.savedSeconds, false)} (${metrics.percentSaved.toFixed(1)}%)`
        : `+${formatDuration(Math.abs(metrics.savedSeconds), false)} slower`;

      tr.innerHTML = `
        <td>${preset.toFixed(2).replace(/\.00$/, ".0")}x</td>
        <td>${formatDuration(metrics.adjustedSeconds)}</td>
        <td>${savedText}</td>
      `;
      tbody.appendChild(tr);
    });
  }

  function initStandardSpeedCalculator() {
    const hoursEl = document.getElementById("hours");
    const minsEl = document.getElementById("minutes");
    const secsEl = document.getElementById("seconds");
    const speedSlider = document.getElementById("speed-slider");
    const speedDisplay = document.getElementById("speed-display");
    const dailyEl = document.getElementById("daily-minutes");
    const resultTimeEl = document.getElementById("result-time");
    const resultSavedEl = document.getElementById("result-saved");
    const resultPctEl = document.getElementById("result-percent");
    const resultDaysEl = document.getElementById("result-days");
    const resultDateEl = document.getElementById("result-date");
    const tableBody = document.getElementById("comparison-body");
    const presetButtons = document.querySelectorAll("[data-speed-preset]");

    if (!hoursEl || !speedSlider) return;

    function update() {
      const totalSeconds = toSeconds(hoursEl.value, minsEl.value, secsEl ? secsEl.value : 0);
      const speed = Number(speedSlider.value) || 1;
      const dailyMinutes = dailyEl ? Number(dailyEl.value) || 45 : 45;
      const metrics = calculateListeningMetrics(totalSeconds, speed, dailyMinutes);

      if (speedDisplay) speedDisplay.textContent = `${speed.toFixed(2).replace(/0$/, "")}x`;
      if (resultTimeEl) resultTimeEl.textContent = formatDuration(metrics.adjustedSeconds);
      if (resultSavedEl) {
        resultSavedEl.textContent = metrics.savedSeconds >= 0
          ? formatDuration(metrics.savedSeconds)
          : `-${formatDuration(Math.abs(metrics.savedSeconds))}`;
      }
      if (resultPctEl) resultPctEl.textContent = `${metrics.percentSaved.toFixed(1)}%`;
      if (resultDaysEl) {
        resultDaysEl.textContent = totalSeconds > 0
          ? `${metrics.daysToFinish.toFixed(1)} days`
          : "0 days";
      }
      if (resultDateEl) {
        resultDateEl.textContent = totalSeconds > 0
          ? addDaysFormatted(metrics.daysToFinish)
          : "—";
      }

      presetButtons.forEach((btn) => {
        const val = Number(btn.getAttribute("data-speed-preset"));
        btn.classList.toggle("active", Math.abs(val - speed) < 0.01);
      });

      renderComparisonTable(tableBody, totalSeconds, speed);
    }

    [hoursEl, minsEl, secsEl, speedSlider, dailyEl].forEach((el) => {
      if (el) el.addEventListener("input", update);
    });

    presetButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        speedSlider.value = btn.getAttribute("data-speed-preset");
        update();
      });
    });

    initShelfTracker(hoursEl, minsEl, secsEl, speedSlider, update);
    update();
  }

  function initShelfTracker(hoursEl, minsEl, secsEl, speedSlider, onRestore) {
    const saveBtn = document.getElementById("save-book-btn");
    const titleInput = document.getElementById("book-title");
    const shelfList = document.getElementById("shelf-list");
    if (!saveBtn || !titleInput || !shelfList) return;

    function renderShelf() {
      const items = readShelf();
      shelfList.innerHTML = "";
      if (items.length === 0) {
        const empty = document.createElement("li");
        empty.className = "hint";
        empty.textContent = "No saved audiobooks yet. Save your current book so you can reopen your exact remaining time later.";
        shelfList.appendChild(empty);
        return;
      }

      items.forEach((item, index) => {
        const li = document.createElement("li");
        li.className = "shelf-item";
        const metrics = calculateListeningMetrics(item.totalSeconds, item.speed);

        const info = document.createElement("div");
        const strong = document.createElement("strong");
        strong.textContent = item.title;
        const meta = document.createElement("div");
        meta.className = "shelf-meta";
        meta.textContent = `Remaining: ${formatDuration(item.totalSeconds, false)} at ${item.speed}x -> ${formatDuration(metrics.adjustedSeconds, false)}`;
        info.appendChild(strong);
        info.appendChild(meta);

        const actions = document.createElement("div");
        actions.className = "shelf-actions";

        const loadBtn = document.createElement("button");
        loadBtn.type = "button";
        loadBtn.className = "small-btn";
        loadBtn.textContent = "Load";
        loadBtn.addEventListener("click", () => {
          const h = Math.floor(item.totalSeconds / 3600);
          const m = Math.floor((item.totalSeconds % 3600) / 60);
          const s = item.totalSeconds % 60;
          hoursEl.value = h;
          minsEl.value = m;
          if (secsEl) secsEl.value = s;
          speedSlider.value = item.speed;
          titleInput.value = item.title;
          onRestore();
        });

        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "small-btn";
        delBtn.textContent = "Remove";
        delBtn.addEventListener("click", () => {
          const updated = readShelf().filter((_, i) => i !== index);
          writeShelf(updated);
          renderShelf();
        });

        actions.appendChild(loadBtn);
        actions.appendChild(delBtn);
        li.appendChild(info);
        li.appendChild(actions);
        shelfList.appendChild(li);
      });
    }

    saveBtn.addEventListener("click", () => {
      const totalSeconds = toSeconds(hoursEl.value, minsEl.value, secsEl ? secsEl.value : 0);
      if (totalSeconds <= 0) return;
      const title = titleInput.value.trim() || `Audiobook (${formatDuration(totalSeconds, false)})`;
      const speed = Number(speedSlider.value) || 1;
      const current = readShelf().filter((entry) => entry.title !== title);
      current.unshift({ title, totalSeconds, speed, updatedAt: Date.now() });
      writeShelf(current);
      renderShelf();
    });

    renderShelf();
  }

  function initLibbyDeadlineCalculator() {
    const hoursEl = document.getElementById("libby-hours");
    const minsEl = document.getElementById("libby-minutes");
    const daysEl = document.getElementById("libby-days");
    const dailyEl = document.getElementById("libby-daily-minutes");
    const reqSpeedEl = document.getElementById("libby-required-speed");
    const availEl = document.getElementById("libby-available-time");
    const statusEl = document.getElementById("libby-status");
    const extraMinsEl = document.getElementById("libby-extra-minutes");
    const tableBody = document.getElementById("libby-comparison-body");

    if (!hoursEl || !daysEl || !dailyEl) return;

    function update() {
      const totalSeconds = toSeconds(hoursEl.value, minsEl.value, 0);
      const daysLeft = Number(daysEl.value) || 1;
      const dailyMinutes = Number(dailyEl.value) || 1;
      const res = calculateDeadlineSpeed(totalSeconds, daysLeft, dailyMinutes);

      if (reqSpeedEl) reqSpeedEl.textContent = `${res.recommendedSpeed.toFixed(2)}x`;
      if (availEl) availEl.textContent = formatDuration(res.totalAvailableSeconds, false);
      if (statusEl) statusEl.textContent = res.comfortStatus;

      const at15xNeededDaily = totalSeconds / 1.5 / 60 / Math.max(1, daysLeft);
      if (extraMinsEl) {
        extraMinsEl.textContent = `${Math.ceil(at15xNeededDaily)} min/day`;
      }

      renderComparisonTable(tableBody, totalSeconds, res.recommendedSpeed);
    }

    [hoursEl, minsEl, daysEl, dailyEl].forEach((el) => {
      el.addEventListener("input", update);
    });
    update();
  }

  function initPodcastQueueCalculator() {
    const listEl = document.getElementById("episode-list");
    const addBtn = document.getElementById("add-episode-btn");
    const speedSlider = document.getElementById("podcast-speed");
    const speedDisplay = document.getElementById("podcast-speed-display");
    const origEl = document.getElementById("podcast-original-total");
    const adjEl = document.getElementById("podcast-adjusted-total");
    const savedEl = document.getElementById("podcast-saved-total");
    const presetButtons = document.querySelectorAll("[data-queue-preset]");

    if (!listEl || !addBtn || !speedSlider) return;

    function createRow(label = "", mins = 45, secs = 0) {
      const row = document.createElement("div");
      row.className = "episode-row";
      row.innerHTML = `
        <input type="text" placeholder="Video, podcast, or lecture title" value="${label}" aria-label="Track title">
        <input type="number" min="0" value="${mins}" data-ep-min aria-label="Minutes">
        <input type="number" min="0" max="59" value="${secs}" data-ep-sec aria-label="Seconds">
        <button type="button" class="small-btn" data-remove-ep>Remove</button>
      `;
      row.querySelectorAll("input").forEach((inp) => inp.addEventListener("input", update));
      row.querySelector("[data-remove-ep]").addEventListener("click", () => {
        if (listEl.children.length > 1) {
          row.remove();
          update();
        }
      });
      listEl.appendChild(row);
    }

    function update() {
      let totalSeconds = 0;
      listEl.querySelectorAll(".episode-row").forEach((row) => {
        const m = row.querySelector("[data-ep-min]").value;
        const s = row.querySelector("[data-ep-sec]").value;
        totalSeconds += toSeconds(0, m, s);
      });
      const speed = Number(speedSlider.value) || 1;
      const metrics = calculateListeningMetrics(totalSeconds, speed);
      if (speedDisplay) speedDisplay.textContent = `${speed.toFixed(2).replace(/0$/, "")}x`;
      if (origEl) origEl.textContent = formatDuration(totalSeconds);
      if (adjEl) adjEl.textContent = formatDuration(metrics.adjustedSeconds);
      if (savedEl) savedEl.textContent = formatDuration(metrics.savedSeconds);

      presetButtons.forEach((btn) => {
        const val = Number(btn.getAttribute("data-queue-preset"));
        btn.classList.toggle("active", Math.abs(val - speed) < 0.01);
      });
    }

    addBtn.addEventListener("click", () => {
      createRow(`Item ${listEl.children.length + 1}`, 35, 0);
      update();
    });
    speedSlider.addEventListener("input", update);
    presetButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        speedSlider.value = btn.getAttribute("data-queue-preset");
        update();
      });
    });

    createRow("Video / Lecture 1", 52, 30);
    createRow("Video / Lecture 2", 41, 0);
    createRow("Podcast Episode 3", 68, 15);
    update();
  }

  function initPercentageCalculator() {
    const totalHoursEl = document.getElementById("pct-total-hours");
    const totalMinsEl = document.getElementById("pct-total-minutes");
    const doneHoursEl = document.getElementById("pct-done-hours");
    const doneMinsEl = document.getElementById("pct-done-minutes");
    const speedSlider = document.getElementById("pct-speed");
    const speedDisplay = document.getElementById("pct-speed-display");
    const doneOutEl = document.getElementById("pct-done-out");
    const leftPctEl = document.getElementById("pct-left-out");
    const leftRawEl = document.getElementById("pct-left-raw");
    const leftSpedEl = document.getElementById("pct-left-sped");

    if (!totalHoursEl || !doneHoursEl || !speedSlider) return;

    function update() {
      const totalSecs = toSeconds(totalHoursEl.value, totalMinsEl.value, 0);
      const rawDoneSecs = toSeconds(doneHoursEl.value, doneMinsEl.value, 0);
      const doneSecs = Math.min(totalSecs, rawDoneSecs);
      const leftSecs = Math.max(0, totalSecs - doneSecs);
      const pctDone = totalSecs > 0 ? (doneSecs / totalSecs) * 100 : 0;
      const pctLeft = Math.max(0, 100 - pctDone);
      const speed = Number(speedSlider.value) || 1;
      const metrics = calculateListeningMetrics(leftSecs, speed);

      if (speedDisplay) speedDisplay.textContent = `${speed.toFixed(2).replace(/0$/, "")}x`;
      if (doneOutEl) doneOutEl.textContent = `${pctDone.toFixed(1)}%`;
      if (leftPctEl) leftPctEl.textContent = `${pctLeft.toFixed(1)}%`;
      if (leftRawEl) leftRawEl.textContent = formatDuration(leftSecs, false);
      if (leftSpedEl) leftSpedEl.textContent = formatDuration(metrics.adjustedSeconds, false);
    }

    [totalHoursEl, totalMinsEl, doneHoursEl, doneMinsEl, speedSlider].forEach((el) => {
      el.addEventListener("input", update);
    });
    update();
  }

  function initReadingTimeCalculator() {
    const wordsEl = document.getElementById("rt-words");
    const textEl = document.getElementById("rt-text");
    const wpmSlider = document.getElementById("rt-wpm");
    const wpmDisplay = document.getElementById("rt-wpm-display");
    const resTimeEl = document.getElementById("rt-result-time");
    const pagesEl = document.getElementById("rt-pages");
    const aloudEl = document.getElementById("rt-aloud-time");
    const audio15xEl = document.getElementById("rt-audio-15x");
    const presetButtons = document.querySelectorAll("[data-wpm-preset]");

    if (!wordsEl || !wpmSlider) return;

    function update() {
      const words = clampNonNegative(wordsEl.value);
      const wpm = Math.max(40, Number(wpmSlider.value) || 238);
      const readSeconds = Math.round((words / wpm) * 60);
      const aloudSeconds = Math.round((words / 130) * 60);
      const audio15xSeconds = Math.round((words / 240) * 60);

      if (wpmDisplay) wpmDisplay.textContent = `${wpm} WPM`;
      if (resTimeEl) resTimeEl.textContent = formatDuration(readSeconds);
      if (pagesEl) pagesEl.textContent = `${(words / 275).toFixed(1)} pages`;
      if (aloudEl) aloudEl.textContent = formatDuration(aloudSeconds);
      if (audio15xEl) audio15xEl.textContent = formatDuration(audio15xSeconds);

      presetButtons.forEach((btn) => {
        const val = Number(btn.getAttribute("data-wpm-preset"));
        btn.classList.toggle("active", val === wpm);
      });
    }

    if (textEl) {
      textEl.addEventListener("input", () => {
        const trimmed = textEl.value.trim();
        const count = trimmed ? trimmed.split(/\s+/).length : 0;
        wordsEl.value = count;
        update();
      });
    }
    wordsEl.addEventListener("input", update);
    wpmSlider.addEventListener("input", update);
    presetButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        wpmSlider.value = btn.getAttribute("data-wpm-preset");
        update();
      });
    });

    update();
  }

  function initSpotifyHoursCalculator() {
    const qHoursEl = document.getElementById("sp-quota-left");
    const qMinsEl = document.getElementById("sp-quota-mins");
    const bHoursEl = document.getElementById("sp-book-hours");
    const bMinsEl = document.getElementById("sp-book-mins");
    const speedSlider = document.getElementById("sp-speed");
    const speedDisplay = document.getElementById("sp-speed-display");
    const shortfallEl = document.getElementById("sp-shortfall");
    const noteEl = document.getElementById("sp-note");
    const deductedEl = document.getElementById("sp-deducted");
    const realTimeEl = document.getElementById("sp-real-time");

    if (!qHoursEl || !bHoursEl || !speedSlider) return;

    function update() {
      const quotaSecs = toSeconds(qHoursEl.value, qMinsEl.value, 0);
      const bookSecs = toSeconds(bHoursEl.value, bMinsEl.value, 0);
      const speed = Number(speedSlider.value) || 1;
      const realSecs = Math.round(bookSecs / Math.max(0.25, speed));
      const diff = quotaSecs - bookSecs;

      if (speedDisplay) speedDisplay.textContent = `${speed.toFixed(2).replace(/0$/, "")}x`;
      if (deductedEl) deductedEl.textContent = formatDuration(bookSecs, false);
      if (realTimeEl) realTimeEl.textContent = formatDuration(realSecs, false);

      if (diff >= 0) {
        if (shortfallEl) shortfallEl.textContent = `${formatDuration(diff, false)} left`;
        if (noteEl) noteEl.textContent = "This book fits completely inside your remaining Spotify monthly quota.";
      } else {
        if (shortfallEl) shortfallEl.textContent = `${formatDuration(Math.abs(diff), false)} short`;
        if (noteEl) noteEl.textContent = "You will hit your 15h cap before finishing this book (speeding up does not save Spotify quota).";
      }
    }

    [qHoursEl, qMinsEl, bHoursEl, bMinsEl, speedSlider].forEach((el) => {
      el.addEventListener("input", update);
    });
    update();
  }

  document.addEventListener("DOMContentLoaded", () => {
    const mode = document.body.getAttribute("data-page-mode") || "speed";
    if (mode === "libby") {
      initLibbyDeadlineCalculator();
    } else if (mode === "podcast") {
      initPodcastQueueCalculator();
    } else if (mode === "percentage") {
      initPercentageCalculator();
    } else if (mode === "reading") {
      initReadingTimeCalculator();
    } else if (mode === "spotify") {
      initSpotifyHoursCalculator();
    } else {
      initStandardSpeedCalculator();
    }
    initMobileNav();
    bindGlobalAnalyticsAndCopy(mode);
  });
})();
