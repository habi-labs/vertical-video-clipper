(() => {
  'use strict';

  const CANVAS_W = 1080;
  const CANVAS_H = 1920;
  const SAFE_MARGIN = 48;

  const state = {
    videoLoaded: false,
    objectUrl: null,
    duration: 0,
    videoWidth: 0,
    videoHeight: 0,

    trimStart: 0,
    trimEnd: 0,
    trimValid: false,

    cropX: 50, // 0..100%

    caption: {
      text: 'Ini alasan kenapa fitur ini sangat berguna untuk content creator.',
      fontFamily: 'Poppins',
      fontSize: 54,
      color: '#FFFFFF',
      outlineSize: 6,
      outlineColor: '#000000',
      bgMode: 'semi', // 'none' | 'solid' | 'semi'
      bgColor: '#000000',
      bgOpacity: 65, // 10..95%
      align: 'center', // 'left' | 'center' | 'right'
      widthPct: 84, // 40..95%
      posX: 50, // 0..100%
      posY: 76, // 0..100%
    },

    captionMode: 'static', // 'static' | 'subtitle'
    subtitles: [], // [{ id, start, end, text }]
    isPreviewingClip: false,
    isExporting: false,
    exportCancelled: false,
    exportDownloadUrl: null,
  };

  const el = {
    video: document.getElementById('sourceVideo'),
    canvas: document.getElementById('renderCanvas'),
    videoLoadingOverlay: document.getElementById('videoLoadingOverlay'),

    statusDot: document.getElementById('statusDot'),
    statusText: document.getElementById('statusText'),
    themeToggleBtn: document.getElementById('themeToggleBtn'),
    alertBanner: document.getElementById('alertBanner'),
    alertBox: document.getElementById('alertBox'),
    alertIcon: document.getElementById('alertIcon'),
    alertTitle: document.getElementById('alertTitle'),
    alertMessage: document.getElementById('alertMessage'),
    alertCloseBtn: document.getElementById('alertCloseBtn'),

    dropZone: document.getElementById('dropZone'),
    videoFileInput: document.getElementById('videoFileInput'),
    videoMetaBox: document.getElementById('videoMetaBox'),
    metaFileName: document.getElementById('metaFileName'),
    metaDuration: document.getElementById('metaDuration'),
    metaResolution: document.getElementById('metaResolution'),
    metaFileSize: document.getElementById('metaFileSize'),

    trimStartInput: document.getElementById('trimStartInput'),
    trimEndInput: document.getElementById('trimEndInput'),
    setStartFromPlayheadBtn: document.getElementById('setStartFromPlayheadBtn'),
    setEndFromPlayheadBtn: document.getElementById('setEndFromPlayheadBtn'),
    clipDurationBadge: document.getElementById('clipDurationBadge'),
    trimErrorText: document.getElementById('trimErrorText'),

    cropSlider: document.getElementById('cropSlider'),
    cropValueLabel: document.getElementById('cropValueLabel'),
    cropPresetBtns: document.querySelectorAll('.crop-preset-btn'),
    cropAspectHint: document.getElementById('cropAspectHint'),

    captionModeBtns: document.querySelectorAll('.caption-mode-btn'),
    staticCaptionPanel: document.getElementById('staticCaptionPanel'),
    subtitleTranscriptPanel: document.getElementById('subtitleTranscriptPanel'),
    transcriptInput: document.getElementById('transcriptInput'),
    wordsPerCueSelect: document.getElementById('wordsPerCueSelect'),
    generateSubtitlesBtn: document.getElementById('generateSubtitlesBtn'),
    addSubtitleRowBtn: document.getElementById('addSubtitleRowBtn'),
    subtitleList: document.getElementById('subtitleList'),
    subtitleCountBadge: document.getElementById('subtitleCountBadge'),
    captionTextInput: document.getElementById('captionTextInput'),
    clearCaptionBtn: document.getElementById('clearCaptionBtn'),
    fontFamilySelect: document.getElementById('fontFamilySelect'),
    fontSizeSlider: document.getElementById('fontSizeSlider'),
    fontSizeValue: document.getElementById('fontSizeValue'),
    fontColorPicker: document.getElementById('fontColorPicker'),
    fontColorHex: document.getElementById('fontColorHex'),
    outlineSizeSlider: document.getElementById('outlineSizeSlider'),
    outlineSizeValue: document.getElementById('outlineSizeValue'),
    outlineColorPicker: document.getElementById('outlineColorPicker'),
    outlineColorHex: document.getElementById('outlineColorHex'),

    bgModeBtns: document.querySelectorAll('.bg-mode-btn'),
    bgControlsGroup: document.getElementById('bgControlsGroup'),
    bgColorPicker: document.getElementById('bgColorPicker'),
    bgColorHex: document.getElementById('bgColorHex'),
    bgOpacityWrap: document.getElementById('bgOpacityWrap'),
    bgOpacitySlider: document.getElementById('bgOpacitySlider'),
    bgOpacityValue: document.getElementById('bgOpacityValue'),

    alignBtns: document.querySelectorAll('.align-btn'),
    captionWidthSlider: document.getElementById('captionWidthSlider'),
    captionWidthValue: document.getElementById('captionWidthValue'),
    posPresetBtns: document.querySelectorAll('.pos-preset-btn'),
    posXSlider: document.getElementById('posXSlider'),
    posXValue: document.getElementById('posXValue'),
    posYSlider: document.getElementById('posYSlider'),
    posYValue: document.getElementById('posYValue'),

    previewClipBtn: document.getElementById('previewClipBtn'),
    previewClipQuickBtn: document.getElementById('previewClipQuickBtn'),
    clipPreviewIndicator: document.getElementById('clipPreviewIndicator'),

    seekBar: document.getElementById('seekBar'),
    trimHighlightBar: document.getElementById('trimHighlightBar'),
    playPauseBtn: document.getElementById('playPauseBtn'),
    playPauseIcon: document.getElementById('playPauseIcon'),
    playPauseLabel: document.getElementById('playPauseLabel'),
    currentTimeLabel: document.getElementById('currentTimeLabel'),
    durationLabel: document.getElementById('durationLabel'),

    exportBtn: document.getElementById('exportBtn'),
    cancelExportBtn: document.getElementById('cancelExportBtn'),
    exportProgressWrap: document.getElementById('exportProgressWrap'),
    exportStageLabel: document.getElementById('exportStageLabel'),
    exportPercentLabel: document.getElementById('exportPercentLabel'),
    exportProgressBar: document.getElementById('exportProgressBar'),
    exportSuccessBox: document.getElementById('exportSuccessBox'),
    exportOutputMeta: document.getElementById('exportOutputMeta'),
    manualDownloadLink: document.getElementById('manualDownloadLink'),
  };

  const ctx = el.canvas.getContext('2d', { alpha: false });

  const clamp = (val, min, max) => Math.min(Math.max(val, min), max);

  function formatTime(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return '00:00.0';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    const tenths = Math.floor((seconds % 1) * 10);
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
  }

  function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB'];
    const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
    return `${(bytes / 1024 ** i).toFixed(i === 0 ? 0 : 2)} ${units[i]}`;
  }

  function hexToRgba(hex, alpha) {
    const clean = hex.replace('#', '');
    const r = parseInt(clean.slice(0, 2), 16) || 0;
    const g = parseInt(clean.slice(2, 4), 16) || 0;
    const b = parseInt(clean.slice(4, 6), 16) || 0;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  function setStatus(type, text) {
    const dotColors = {
      idle: 'bg-zinc-400 dark:bg-zinc-500',
      ready: 'bg-emerald-500',
      busy: 'bg-zinc-900 dark:bg-zinc-100 animate-pulse',
      error: 'bg-red-500',
    };
    el.statusDot.className = `w-1.5 h-1.5 rounded-full ${dotColors[type] || dotColors.idle}`;
    el.statusText.textContent = text;
  }

  function showAlert(kind, title, message) {
    const styles = {
      error: 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900 text-red-900 dark:text-red-200',
      warning: 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-900 text-amber-900 dark:text-amber-200',
      info: 'bg-zinc-100 dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100',
    };
    const icons = {
      error: '<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.75" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path stroke-linecap="round" d="M15 9l-6 6M9 9l6 6"/></svg>',
      warning: '<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.75" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/></svg>',
      info: '<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.75" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path stroke-linecap="round" d="M12 16v-4M12 8h.01"/></svg>',
    };
    el.alertBox.className = `rounded-lg border px-4 py-3 text-sm flex items-start justify-between gap-3 ${styles[kind] || styles.info}`;
    el.alertIcon.innerHTML = icons[kind] || icons.info;
    el.alertTitle.textContent = title;
    el.alertMessage.textContent = message;
    el.alertBanner.classList.remove('hidden');
  }

  function hideAlert() {
    el.alertBanner.classList.add('hidden');
  }

  function seekTo(videoEl, time) {
    return new Promise((resolve, reject) => {
      const target = clamp(time, 0, videoEl.duration || 0);
      if (Math.abs(videoEl.currentTime - target) < 0.01 && videoEl.readyState >= 2) {
        resolve();
        return;
      }
      const onSeeked = () => {
        cleanup();
        resolve();
      };
      const onError = () => {
        cleanup();
        reject(new Error('Gagal memindahkan posisi video (seek).'));
      };
      const cleanup = () => {
        videoEl.removeEventListener('seeked', onSeeked);
        videoEl.removeEventListener('error', onError);
      };
      videoEl.addEventListener('seeked', onSeeked, { once: true });
      videoEl.addEventListener('error', onError, { once: true });
      videoEl.currentTime = target;
    });
  }

  window.ClipperApp = {
    CANVAS_W,
    CANVAS_H,
    SAFE_MARGIN,
    state,
    el,
    ctx,
    utils: {
      clamp,
      formatTime,
      formatBytes,
      hexToRgba,
      setStatus,
      showAlert,
      hideAlert,
      seekTo,
    },
  };
})();
