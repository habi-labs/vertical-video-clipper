(() => {
  'use strict';

  const { CANVAS_W, CANVAS_H, state, el, utils, audioEngine, renderer, exporter } = window.ClipperApp;
  const { clamp, formatTime, formatBytes, setStatus, showAlert, hideAlert, seekTo } = utils;

  function validateTrim() {
    const start = parseFloat(el.trimStartInput.value);
    const end = parseFloat(el.trimEndInput.value);
    const dur = state.duration;

    let err = '';
    if (!state.videoLoaded) {
      state.trimValid = false;
      el.clipDurationBadge.textContent = 'Durasi Clip: 0.0s';
      el.trimErrorText.classList.add('hidden');
      updateActionAvailability();
      return false;
    }

    if (Number.isNaN(start) || Number.isNaN(end)) {
      err = 'Waktu mulai dan selesai harus berupa angka yang valid.';
    } else if (start < 0) {
      err = 'Waktu mulai tidak boleh negatif.';
    } else if (end > dur + 0.01) {
      err = `Waktu selesai tidak boleh melebihi durasi video (${dur.toFixed(1)}s).`;
    } else if (end <= start) {
      err = 'Waktu selesai harus lebih besar daripada waktu mulai.';
    }

    if (err) {
      state.trimValid = false;
      el.trimErrorText.textContent = err;
      el.trimErrorText.classList.remove('hidden');
      el.clipDurationBadge.textContent = 'Durasi Clip: —';
    } else {
      state.trimStart = clamp(start, 0, dur);
      state.trimEnd = clamp(end, 0, dur);
      state.trimValid = true;
      el.trimErrorText.classList.add('hidden');
      el.clipDurationBadge.textContent = `Durasi Clip: ${(state.trimEnd - state.trimStart).toFixed(1)}s`;
    }

    updateTrimHighlight();
    updateActionAvailability();
    return state.trimValid;
  }

  function updateTrimHighlight() {
    if (!state.videoLoaded || !state.trimValid || state.duration <= 0) {
      el.trimHighlightBar.classList.add('hidden');
      return;
    }
    const leftPct = (state.trimStart / state.duration) * 100;
    const widthPct = ((state.trimEnd - state.trimStart) / state.duration) * 100;
    el.trimHighlightBar.style.left = `${leftPct}%`;
    el.trimHighlightBar.style.width = `${Math.max(widthPct, 0.5)}%`;
    el.trimHighlightBar.classList.remove('hidden');
  }

  function updatePlaybackUI() {
    const playing = !el.video.paused && !el.video.ended;
    el.playPauseIcon.innerHTML = playing
      ? '<svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>'
      : '<svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><polygon points="6 4 20 12 6 20 6 4"/></svg>';
    el.playPauseLabel.textContent = playing ? 'Pause' : 'Play';
    el.currentTimeLabel.textContent = formatTime(el.video.currentTime);
    el.durationLabel.textContent = formatTime(state.duration);
    if (state.duration > 0) {
      el.seekBar.value = el.video.currentTime;
    }
  }

  function updateActionAvailability() {
    const canControl = state.videoLoaded && !state.isExporting;
    const canClipOrExport = canControl && state.trimValid;

    el.seekBar.disabled = !canControl;
    el.playPauseBtn.disabled = !canControl;
    el.previewClipBtn.disabled = !canClipOrExport;
    el.previewClipQuickBtn.disabled = !canClipOrExport;
    el.exportBtn.disabled = !canClipOrExport;
  }

  let rafId = null;

  function startRenderLoop() {
    if (rafId !== null) return;
    const tick = () => {
      if (state.videoLoaded) {
        if (state.isPreviewingClip && el.video.currentTime >= state.trimEnd) {
          el.video.pause();
          el.video.currentTime = state.trimEnd;
          stopPreviewClipState();
        }
        updatePlaybackUI();
      }
      renderer.renderFrame();

      if (!el.video.paused && !el.video.ended) {
        rafId = requestAnimationFrame(tick);
      } else {
        rafId = null;
      }
    };
    rafId = requestAnimationFrame(tick);
  }

  function stopPreviewClipState() {
    state.isPreviewingClip = false;
    el.clipPreviewIndicator.classList.add('hidden');
  }

  function handleVideoFile(file) {
    if (!file) return;
    hideAlert();

    const isVideoMime = file.type.startsWith('video/');
    const hasKnownExt = /\.(mp4|webm|mov|mkv)$/i.test(file.name);
    if (!isVideoMime && !hasKnownExt) {
      showAlert(
        'error',
        'Format file tidak didukung',
        `File "${file.name}" bukan file video yang dikenali. Gunakan MP4, WebM, MOV, atau MKV.`
      );
      return;
    }

    if (state.objectUrl) {
      URL.revokeObjectURL(state.objectUrl);
      state.objectUrl = null;
    }

    el.video.pause();
    stopPreviewClipState();
    state.videoLoaded = false;
    el.videoLoadingOverlay.classList.remove('hidden');
    setStatus('busy', 'Memuat video...');

    const url = URL.createObjectURL(file);
    state.objectUrl = url;

    const cleanupLoadListeners = () => {
      el.video.removeEventListener('loadedmetadata', onLoadedMetadata);
      el.video.removeEventListener('error', onError);
    };

    const onLoadedMetadata = async () => {
      cleanupLoadListeners();
      const dur = el.video.duration;
      if (!Number.isFinite(dur) || dur <= 0) {
        el.videoLoadingOverlay.classList.add('hidden');
        setStatus('error', 'Durasi video tidak valid');
        showAlert('error', 'Durasi tidak valid', 'Browser tidak dapat membaca durasi video ini.');
        return;
      }

      state.duration = dur;
      state.videoWidth = el.video.videoWidth;
      state.videoHeight = el.video.videoHeight;

      try {
        await seekTo(el.video, 0);
      } catch (_) {}

      state.videoLoaded = true;
      el.videoLoadingOverlay.classList.add('hidden');

      el.videoMetaBox.classList.remove('hidden');
      el.metaFileName.textContent = file.name;
      el.metaDuration.textContent = `${dur.toFixed(2)}s (${formatTime(dur)})`;
      el.metaResolution.textContent =
        state.videoWidth && state.videoHeight
          ? `${state.videoWidth} × ${state.videoHeight}`
          : 'Tidak terdeteksi';
      el.metaFileSize.textContent = formatBytes(file.size);

      const isWider = state.videoWidth / (state.videoHeight || 1) > CANVAS_W / CANVAS_H;
      el.cropAspectHint.classList.toggle('hidden', isWider);

      el.trimStartInput.value = '0';
      el.trimEndInput.value = (Math.floor(dur * 10) / 10 || dur).toFixed(1);
      el.seekBar.max = dur;
      el.seekBar.value = 0;

      validateTrim();
      updatePlaybackUI();
      renderer.renderFrame();
      setStatus('ready', 'Video siap diedit');
    };

    const onError = () => {
      cleanupLoadListeners();
      el.videoLoadingOverlay.classList.add('hidden');
      state.videoLoaded = false;
      updateActionAvailability();
      setStatus('error', 'Gagal memuat video');
      showAlert(
        'error',
        'Video gagal dimuat',
        `Browser tidak dapat memutar "${file.name}". Codec/kontainer mungkin tidak didukung (coba MP4 H.264 atau WebM).`
      );
      renderer.renderFrame();
    };

    el.video.addEventListener('loadedmetadata', onLoadedMetadata);
    el.video.addEventListener('error', onError);
    el.video.src = url;
    el.video.load();
  }

  function highlightActiveButton(nodeList, matchAttr, activeVal) {
    const activeClasses = [
      'border-zinc-900',
      'dark:border-zinc-100',
      'bg-zinc-900',
      'dark:bg-zinc-100',
      'text-zinc-50',
      'dark:text-zinc-950',
    ];
    const idleClasses = [
      'border-zinc-200',
      'dark:border-zinc-800',
      'bg-white',
      'dark:bg-zinc-950',
      'hover:bg-zinc-100',
      'dark:hover:bg-zinc-800',
      'text-zinc-700',
      'dark:text-zinc-300',
    ];
    nodeList.forEach((btn) => {
      const isMatch = btn.dataset[matchAttr] === String(activeVal);
      btn.classList.remove(...activeClasses, ...idleClasses);
      btn.classList.add(...(isMatch ? activeClasses : idleClasses));
    });
  }

  // Theme toggle (Light / Dark)
  el.themeToggleBtn.addEventListener('click', () => {
    const isDark = document.documentElement.classList.toggle('dark');
    try {
      localStorage.setItem('clipper-theme', isDark ? 'dark' : 'light');
    } catch (_) {}
    renderer.renderFrame();
  });

  // Alert close
  el.alertCloseBtn.addEventListener('click', hideAlert);

  // File upload & drag/drop
  el.videoFileInput.addEventListener('change', (e) => {
    if (e.target.files && e.target.files[0]) handleVideoFile(e.target.files[0]);
  });

  ['dragenter', 'dragover'].forEach((evt) => {
    el.dropZone.addEventListener(evt, (e) => {
      e.preventDefault();
      el.dropZone.classList.add('border-zinc-900', 'dark:border-zinc-400', 'bg-zinc-100', 'dark:bg-zinc-900');
    });
  });

  ['dragleave', 'drop'].forEach((evt) => {
    el.dropZone.addEventListener(evt, (e) => {
      e.preventDefault();
      el.dropZone.classList.remove('border-zinc-900', 'dark:border-zinc-400', 'bg-zinc-100', 'dark:bg-zinc-900');
    });
  });

  el.dropZone.addEventListener('drop', (e) => {
    const file = e.dataTransfer?.files?.[0];
    if (file) handleVideoFile(file);
  });

  // Trimmer controls
  el.trimStartInput.addEventListener('input', validateTrim);
  el.trimEndInput.addEventListener('input', validateTrim);

  el.setStartFromPlayheadBtn.addEventListener('click', () => {
    if (!state.videoLoaded) return;
    el.trimStartInput.value = el.video.currentTime.toFixed(1);
    validateTrim();
  });

  el.setEndFromPlayheadBtn.addEventListener('click', () => {
    if (!state.videoLoaded) return;
    el.trimEndInput.value = el.video.currentTime.toFixed(1);
    validateTrim();
  });

  // Crop slider & presets
  function setCropX(val) {
    state.cropX = clamp(Number(val), 0, 100);
    el.cropSlider.value = state.cropX;
    el.cropValueLabel.textContent = `${state.cropX}%`;
    highlightActiveButton(el.cropPresetBtns, 'cropPreset', state.cropX);
    renderer.renderFrame();
  }

  el.cropSlider.addEventListener('input', (e) => setCropX(e.target.value));
  el.cropPresetBtns.forEach((btn) => {
    btn.addEventListener('click', () => setCropX(btn.dataset.cropPreset));
  });

  // Caption mode switcher (Static vs Auto Subtitle)
  function setCaptionMode(mode) {
    state.captionMode = mode;
    highlightActiveButton(el.captionModeBtns, 'captionMode', mode);
    el.staticCaptionPanel.classList.toggle('hidden', mode !== 'static');
    el.subtitleTranscriptPanel.classList.toggle('hidden', mode !== 'subtitle');
    renderer.renderFrame();
  }

  el.captionModeBtns.forEach((btn) => {
    btn.addEventListener('click', () => setCaptionMode(btn.dataset.captionMode));
  });

  // Parse mm:ss(.d) or ss(.d) into seconds
  function parseTimestampSec(str) {
    const parts = str.trim().split(':').map(Number);
    if (parts.some(Number.isNaN)) return null;
    if (parts.length === 1) return parts[0];
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    return null;
  }

  let nextSubId = 1;

  function renderSubtitleList() {
    el.subtitleCountBadge.textContent = `${state.subtitles.length} segmen`;
    if (state.subtitles.length === 0) {
      el.subtitleList.innerHTML =
        '<p class="text-xs text-zinc-500 dark:text-zinc-400 py-2">Belum ada subtitle. Tempel transkrip lalu klik Generate Subtitle.</p>';
      return;
    }

    el.subtitleList.innerHTML = '';
    state.subtitles.forEach((seg, idx) => {
      const row = document.createElement('div');
      row.className =
        'p-2 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 space-y-1.5';

      const topBar = document.createElement('div');
      topBar.className = 'flex items-center gap-1.5 text-[11px]';

      const numLabel = document.createElement('span');
      numLabel.className = 'font-mono text-zinc-400 w-5 shrink-0';
      numLabel.textContent = `#${idx + 1}`;

      const startInput = document.createElement('input');
      startInput.type = 'number';
      startInput.step = '0.1';
      startInput.min = '0';
      startInput.value = seg.start.toFixed(1);
      startInput.title = 'Mulai (detik)';
      startInput.className =
        'w-16 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded px-1.5 py-0.5 font-mono text-zinc-900 dark:text-zinc-100 outline-none';
      startInput.addEventListener('input', (e) => {
        const val = parseFloat(e.target.value);
        if (!Number.isNaN(val) && val >= 0) {
          seg.start = val;
          renderer.renderFrame();
        }
      });

      const sep = document.createElement('span');
      sep.className = 'text-zinc-400';
      sep.textContent = '→';

      const endInput = document.createElement('input');
      endInput.type = 'number';
      endInput.step = '0.1';
      endInput.min = '0';
      endInput.value = seg.end.toFixed(1);
      endInput.title = 'Selesai (detik)';
      endInput.className =
        'w-16 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded px-1.5 py-0.5 font-mono text-zinc-900 dark:text-zinc-100 outline-none';
      endInput.addEventListener('input', (e) => {
        const val = parseFloat(e.target.value);
        if (!Number.isNaN(val) && val >= 0) {
          seg.end = val;
          renderer.renderFrame();
        }
      });

      const secUnit = document.createElement('span');
      secUnit.className = 'text-zinc-400 mr-auto';
      secUnit.textContent = 'dtk';

      const jumpBtn = document.createElement('button');
      jumpBtn.type = 'button';
      jumpBtn.title = 'Lihat posisi di preview';
      jumpBtn.className =
        'px-1.5 py-0.5 rounded text-[11px] text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200 dark:hover:bg-zinc-800 transition';
      jumpBtn.textContent = 'Lihat';
      jumpBtn.addEventListener('click', () => {
        if (state.videoLoaded) {
          el.video.currentTime = clamp(seg.start + 0.05, 0, state.duration);
          updatePlaybackUI();
        }
        renderer.renderFrame();
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.title = 'Hapus baris';
      delBtn.className =
        'p-1 rounded text-zinc-400 hover:text-red-500 hover:bg-zinc-200 dark:hover:bg-zinc-800 transition';
      delBtn.innerHTML =
        '<svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" d="M18 6L6 18M6 6l12 12"/></svg>';
      delBtn.addEventListener('click', () => {
        state.subtitles = state.subtitles.filter((item) => item.id !== seg.id);
        renderSubtitleList();
        renderer.renderFrame();
      });

      topBar.append(numLabel, startInput, sep, endInput, secUnit, jumpBtn, delBtn);

      const textInput = document.createElement('input');
      textInput.type = 'text';
      textInput.value = seg.text;
      textInput.placeholder = 'Teks subtitle...';
      textInput.className =
        'w-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 focus:border-zinc-900 dark:focus:border-zinc-400 rounded px-2 py-1 text-xs text-zinc-900 dark:text-zinc-100 outline-none';
      textInput.addEventListener('input', (e) => {
        seg.text = e.target.value;
        renderer.renderFrame();
      });

      row.append(topBar, textInput);
      el.subtitleList.appendChild(row);
    });
  }

  function generateSubtitlesFromTranscript() {
    const raw = el.transcriptInput.value.trim();
    if (!raw) {
      showAlert('warning', 'Transkrip kosong', 'Masukkan teks transkrip terlebih dahulu sebelum membuat subtitle.');
      return;
    }
    hideAlert();

    const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const timeRegex = /^(\d{1,2}:?\d{0,2}(?::\d{1,2})?(?:[.,]\d+)?)\s*(?:-|-->|–|to)\s*(\d{1,2}:?\d{0,2}(?::\d{1,2})?(?:[.,]\d+)?)\s+(.+)$/i;
    const hasTimedLines = lines.some((l) => timeRegex.test(l));

    if (hasTimedLines) {
      const parsed = [];
      for (const line of lines) {
        const m = line.match(timeRegex);
        if (m) {
          const s = parseTimestampSec(m[1].replace(',', '.'));
          const e = parseTimestampSec(m[2].replace(',', '.'));
          if (s !== null && e !== null && e > s) {
            parsed.push({ id: nextSubId++, start: s, end: e, text: m[3].trim() });
          }
        }
      }
      if (parsed.length > 0) {
        state.subtitles = parsed;
        renderSubtitleList();
        renderer.renderFrame();
        return;
      }
    }

    // Auto-split plain transcript into chunks and distribute proportionally across clip duration
    const mode = el.wordsPerCueSelect.value;
    const chunks = [];
    if (mode === 'line') {
      chunks.push(...lines);
    } else {
      const maxWords = parseInt(mode, 10) || 5;
      for (const line of lines) {
        const words = line.split(/\s+/).filter(Boolean);
        for (let i = 0; i < words.length; i += maxWords) {
          chunks.push(words.slice(i, i + maxWords).join(' '));
        }
      }
    }

    const baseStart = state.videoLoaded && state.trimValid ? state.trimStart : 0;
    const baseEnd = state.videoLoaded && state.trimValid ? state.trimEnd : Math.max(chunks.length * 2.5, 10);
    const totalSpan = Math.max(0.5, baseEnd - baseStart);
    const totalChars = chunks.reduce((sum, c) => sum + Math.max(c.length, 4), 0);

    let cursor = baseStart;
    state.subtitles = chunks.map((text, idx) => {
      const weight = Math.max(text.length, 4) / totalChars;
      const segDur = idx === chunks.length - 1 ? baseEnd - cursor : totalSpan * weight;
      const seg = {
        id: nextSubId++,
        start: Number(cursor.toFixed(2)),
        end: Number((cursor + segDur).toFixed(2)),
        text,
      };
      cursor += segDur;
      return seg;
    });

    renderSubtitleList();
    renderer.renderFrame();
  }

  el.generateSubtitlesBtn.addEventListener('click', generateSubtitlesFromTranscript);

  el.addSubtitleRowBtn.addEventListener('click', () => {
    const lastEnd = state.subtitles.length > 0 ? state.subtitles[state.subtitles.length - 1].end : state.trimStart;
    const newStart = Number(lastEnd.toFixed(1));
    const newEnd = Number((newStart + 2.0).toFixed(1));
    state.subtitles.push({ id: nextSubId++, start: newStart, end: newEnd, text: 'Teks subtitle baru' });
    renderSubtitleList();
    renderer.renderFrame();
  });

  // Caption text & clear
  el.captionTextInput.addEventListener('input', (e) => {
    state.caption.text = e.target.value;
    renderer.renderFrame();
  });

  el.clearCaptionBtn.addEventListener('click', () => {
    if (state.captionMode === 'subtitle') {
      el.transcriptInput.value = '';
      state.subtitles = [];
      renderSubtitleList();
    } else {
      el.captionTextInput.value = '';
      state.caption.text = '';
    }
    renderer.renderFrame();
  });

  // Font family, size, color
  el.fontFamilySelect.addEventListener('change', (e) => {
    state.caption.fontFamily = e.target.value;
    if (document.fonts && document.fonts.load) {
      document.fonts.load(`${state.caption.fontSize}px "${state.caption.fontFamily}"`).then(renderer.renderFrame).catch(() => {});
    }
    renderer.renderFrame();
  });

  el.fontSizeSlider.addEventListener('input', (e) => {
    state.caption.fontSize = Number(e.target.value);
    el.fontSizeValue.textContent = `${state.caption.fontSize}px`;
    renderer.renderFrame();
  });

  el.fontColorPicker.addEventListener('input', (e) => {
    state.caption.color = e.target.value.toUpperCase();
    el.fontColorHex.textContent = state.caption.color;
    renderer.renderFrame();
  });

  // Outline size & color
  el.outlineSizeSlider.addEventListener('input', (e) => {
    state.caption.outlineSize = Number(e.target.value);
    el.outlineSizeValue.textContent = `${state.caption.outlineSize}px`;
    renderer.renderFrame();
  });

  el.outlineColorPicker.addEventListener('input', (e) => {
    state.caption.outlineColor = e.target.value.toUpperCase();
    el.outlineColorHex.textContent = state.caption.outlineColor;
    renderer.renderFrame();
  });

  // Caption background
  function setBgMode(mode) {
    state.caption.bgMode = mode;
    highlightActiveButton(el.bgModeBtns, 'bgMode', mode);
    el.bgControlsGroup.classList.toggle('hidden', mode === 'none');
    el.bgOpacityWrap.classList.toggle('hidden', mode !== 'semi');
    renderer.renderFrame();
  }

  el.bgModeBtns.forEach((btn) => {
    btn.addEventListener('click', () => setBgMode(btn.dataset.bgMode));
  });

  el.bgColorPicker.addEventListener('input', (e) => {
    state.caption.bgColor = e.target.value.toUpperCase();
    el.bgColorHex.textContent = state.caption.bgColor;
    renderer.renderFrame();
  });

  el.bgOpacitySlider.addEventListener('input', (e) => {
    state.caption.bgOpacity = Number(e.target.value);
    el.bgOpacityValue.textContent = `${state.caption.bgOpacity}%`;
    renderer.renderFrame();
  });

  // Alignment & width
  el.alignBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      state.caption.align = btn.dataset.align;
      highlightActiveButton(el.alignBtns, 'align', state.caption.align);
      renderer.renderFrame();
    });
  });

  el.captionWidthSlider.addEventListener('input', (e) => {
    state.caption.widthPct = Number(e.target.value);
    el.captionWidthValue.textContent = `${state.caption.widthPct}%`;
    renderer.renderFrame();
  });

  // Caption position presets & sliders
  function setCaptionPos(x, y, activePreset = '') {
    state.caption.posX = clamp(Number(x), 0, 100);
    state.caption.posY = clamp(Number(y), 0, 100);
    el.posXSlider.value = state.caption.posX;
    el.posYSlider.value = state.caption.posY;
    el.posXValue.textContent = `${state.caption.posX}%`;
    el.posYValue.textContent = `${state.caption.posY}%`;
    highlightActiveButton(el.posPresetBtns, 'posPreset', activePreset);
    renderer.renderFrame();
  }

  el.posPresetBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const preset = btn.dataset.posPreset;
      if (preset === 'top') setCaptionPos(50, 16, 'top');
      else if (preset === 'middle') setCaptionPos(50, 50, 'middle');
      else setCaptionPos(50, 76, 'bottom');
    });
  });

  el.posXSlider.addEventListener('input', (e) => setCaptionPos(e.target.value, state.caption.posY));
  el.posYSlider.addEventListener('input', (e) => setCaptionPos(state.caption.posX, e.target.value));

  // Playback controls
  async function togglePlayPause() {
    if (!state.videoLoaded || state.isExporting) return;
    stopPreviewClipState();
    if (el.video.paused || el.video.ended) {
      await audioEngine.resumeIfNeeded();
      if (el.video.ended) el.video.currentTime = 0;
      await el.video.play();
      startRenderLoop();
    } else {
      el.video.pause();
    }
    updatePlaybackUI();
    renderer.renderFrame();
  }

  async function startPreviewClip() {
    if (!state.videoLoaded || !validateTrim() || state.isExporting) return;
    hideAlert();
    await audioEngine.resumeIfNeeded();
    el.video.pause();
    await seekTo(el.video, state.trimStart);
    state.isPreviewingClip = true;
    el.clipPreviewIndicator.classList.remove('hidden');
    await el.video.play();
    startRenderLoop();
    updatePlaybackUI();
  }

  el.playPauseBtn.addEventListener('click', togglePlayPause);
  el.previewClipBtn.addEventListener('click', startPreviewClip);
  el.previewClipQuickBtn.addEventListener('click', startPreviewClip);

  el.seekBar.addEventListener('input', (e) => {
    if (!state.videoLoaded || state.isExporting) return;
    stopPreviewClipState();
    el.video.currentTime = parseFloat(e.target.value);
    updatePlaybackUI();
    renderer.renderFrame();
  });

  el.video.addEventListener('seeked', renderer.renderFrame);
  el.video.addEventListener('ended', () => {
    stopPreviewClipState();
    updatePlaybackUI();
    renderer.renderFrame();
  });
  el.video.addEventListener('pause', () => {
    updatePlaybackUI();
    renderer.renderFrame();
  });

  // Export & cancel
  el.exportBtn.addEventListener('click', exporter.exportClip);
  el.cancelExportBtn.addEventListener('click', () => {
    if (state.isExporting) {
      state.exportCancelled = true;
      el.exportStageLabel.textContent = 'Membatalkan...';
    }
  });

  window.ClipperApp.app = {
    validateTrim,
    updatePlaybackUI,
    updateActionAvailability,
    stopPreviewClipState,
  };

  // Initial render
  renderer.renderFrame();
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(renderer.renderFrame);
  }
})();
