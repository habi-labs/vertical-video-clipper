(() => {
  'use strict';

  const { state, el, utils, audioEngine, renderer } = window.ClipperApp;
  const { clamp, formatBytes, setStatus, showAlert, hideAlert, seekTo } = utils;

  function pickSupportedMimeType(hasAudioTrack) {
    if (typeof MediaRecorder === 'undefined') return null;
    const candidates = hasAudioTrack
      ? [
          'video/webm;codecs=vp9,opus',
          'video/webm;codecs=vp8,opus',
          'video/webm;codecs=h264,opus',
          'video/webm;codecs=vp9',
          'video/webm;codecs=vp8',
          'video/webm',
        ]
      : ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];

    for (const mime of candidates) {
      if (MediaRecorder.isTypeSupported(mime)) return mime;
    }
    return MediaRecorder.isTypeSupported('video/webm') ? 'video/webm' : '';
  }

  function setControlsLocked(locked) {
    const formControls = document.querySelectorAll(
      '#controlsPanel input, #controlsPanel select, #controlsPanel textarea, #controlsPanel button, #seekBar, #playPauseBtn, #previewClipQuickBtn, #exportBtn'
    );
    formControls.forEach((ctrl) => {
      ctrl.disabled = locked;
    });
    if (!locked && window.ClipperApp.app) {
      window.ClipperApp.app.updateActionAvailability();
    }
  }

  async function exportClip() {
    if (state.isExporting) return;
    hideAlert();

    const app = window.ClipperApp.app;
    if (!state.videoLoaded || !app.validateTrim()) {
      showAlert('error', 'Tidak dapat export', 'Pastikan video sudah dimuat dan durasi trim valid.');
      return;
    }

    if (typeof MediaRecorder === 'undefined' || typeof el.canvas.captureStream !== 'function') {
      showAlert(
        'error',
        'Browser tidak mendukung export',
        'Browser Anda tidak mendukung MediaRecorder API atau Canvas captureStream(). Gunakan Chrome, Edge, atau Firefox versi terbaru.'
      );
      return;
    }

    state.isExporting = true;
    state.exportCancelled = false;
    app.stopPreviewClipState();
    el.video.pause();
    setControlsLocked(true);

    el.exportSuccessBox.classList.add('hidden');
    el.exportProgressWrap.classList.remove('hidden');
    el.cancelExportBtn.classList.remove('hidden');
    el.exportProgressBar.style.width = '0%';
    el.exportPercentLabel.textContent = '0%';
    el.exportStageLabel.textContent = 'Menyiapkan stream & audio...';
    setStatus('busy', 'Sedang mengexport video...');

    let canvasStream = null;
    let recorder = null;
    let exportTimer = null;

    const cleanupExportState = () => {
      if (exportTimer) clearInterval(exportTimer);
      audioEngine.setMonitorMuted(false);
      if (canvasStream) {
        canvasStream.getTracks().forEach((t) => t.stop());
      }
      state.isExporting = false;
      el.cancelExportBtn.classList.add('hidden');
      setControlsLocked(false);
    };

    let audioReady = false;
    try {
      audioReady = await audioEngine.resumeIfNeeded();
    } catch (err) {
      console.warn('AudioContext resume failed during export:', err);
      audioReady = false;
    }

    const audioTracks = audioReady ? audioEngine.getAudioTracks() : [];
    const hasAudio = audioTracks.length > 0;
    const mimeType = pickSupportedMimeType(hasAudio);

    if (mimeType === null) {
      cleanupExportState();
      el.exportProgressWrap.classList.add('hidden');
      setStatus('error', 'Codec tidak didukung');
      showAlert('error', 'Codec tidak didukung', 'MediaRecorder tidak tersedia di browser ini.');
      return;
    }

    if (!hasAudio) {
      showAlert(
        'warning',
        'Audio tidak dapat direkam di browser ini',
        'Web Audio capture tidak tersedia, sehingga hasil export hanya akan berisi video tanpa trek audio.'
      );
    }

    try {
      audioEngine.setMonitorMuted(true);

      await seekTo(el.video, state.trimStart);
      renderer.renderFrame();

      canvasStream = el.canvas.captureStream(30);
      const combinedTracks = [...canvasStream.getVideoTracks(), ...audioTracks];
      const combinedStream = new MediaStream(combinedTracks);

      const recorderOptions = { videoBitsPerSecond: 6_000_000 };
      if (mimeType) recorderOptions.mimeType = mimeType;

      recorder = new MediaRecorder(combinedStream, recorderOptions);
      const chunks = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      const recordingFinished = new Promise((resolve, reject) => {
        recorder.onstop = () => resolve();
        recorder.onerror = (ev) => reject(ev.error || new Error('MediaRecorder gagal merekam.'));
      });

      const clipDuration = state.trimEnd - state.trimStart;
      el.exportStageLabel.textContent = 'Merekam clip 9:16 secara real-time...';

      recorder.start(250);
      el.video.playbackRate = 1.0;
      await el.video.play();

      await new Promise((resolveLoop) => {
        let finished = false;
        const finishLoop = () => {
          if (finished) return;
          finished = true;
          el.video.pause();
          resolveLoop();
        };

        const step = () => {
          if (finished) return;
          if (state.exportCancelled) {
            finishLoop();
            return;
          }
          renderer.renderFrame();
          const elapsed = clamp(el.video.currentTime - state.trimStart, 0, clipDuration);
          const pct = clamp(Math.round((elapsed / clipDuration) * 100), 0, 99);
          el.exportProgressBar.style.width = `${pct}%`;
          el.exportPercentLabel.textContent = `${pct}%`;
          app.updatePlaybackUI();

          if (el.video.currentTime >= state.trimEnd || el.video.ended) {
            finishLoop();
            return;
          }
          requestAnimationFrame(step);
        };

        exportTimer = setInterval(() => {
          if (!finished && (state.exportCancelled || el.video.currentTime >= state.trimEnd || el.video.ended)) {
            renderer.renderFrame();
            finishLoop();
          }
        }, 80);

        requestAnimationFrame(step);
      });

      if (state.exportCancelled) {
        if (recorder.state !== 'inactive') recorder.stop();
        await recordingFinished.catch(() => {});
        cleanupExportState();
        el.exportProgressWrap.classList.add('hidden');
        setStatus('ready', 'Export dibatalkan');
        return;
      }

      el.exportStageLabel.textContent = 'Menyusun file WebM...';
      el.exportProgressBar.style.width = '100%';
      el.exportPercentLabel.textContent = '100%';

      await new Promise((r) => setTimeout(r, 120));
      if (recorder.state !== 'inactive') recorder.stop();
      await recordingFinished;

      const outputBlob = new Blob(chunks, { type: mimeType || 'video/webm' });
      if (outputBlob.size === 0) {
        throw new Error('Hasil rekaman kosong (0 bytes).');
      }

      if (state.exportDownloadUrl) {
        URL.revokeObjectURL(state.exportDownloadUrl);
      }
      const downloadUrl = URL.createObjectURL(outputBlob);
      state.exportDownloadUrl = downloadUrl;
      const filename = `techreview-clip-9x16-${Math.round(state.trimStart)}s-${Math.round(state.trimEnd)}s.webm`;

      el.manualDownloadLink.href = downloadUrl;
      el.manualDownloadLink.download = filename;
      el.exportOutputMeta.textContent = `${formatBytes(outputBlob.size)} · ${clipDuration.toFixed(1)}s`;
      el.exportSuccessBox.classList.remove('hidden');

      const a = document.createElement('a');
      a.href = downloadUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();

      cleanupExportState();
      setStatus('ready', 'Export selesai!');
    } catch (err) {
      console.error('Export error:', err);
      if (recorder && recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch (_) {}
      }
      cleanupExportState();
      el.exportProgressWrap.classList.add('hidden');
      setStatus('error', 'Export gagal');
      showAlert(
        'error',
        'Proses export gagal',
        err.message || 'Terjadi kesalahan saat merender atau merekam video.'
      );
    }
  }

  window.ClipperApp.exporter = {
    exportClip,
  };
})();
