(() => {
  'use strict';

  const { el } = window.ClipperApp;

  /**
   * Lazily binds MediaElementAudioSourceNode once on user gesture.
   * Keeps video.muted = false so Chromium does not zero out Web Audio samples.
   */
  const audioEngine = {
    ctx: null,
    sourceNode: null,
    monitorGain: null,
    recordGain: null,
    streamDest: null,
    initialized: false,
    failed: false,

    ensureInitialized() {
      if (this.initialized || this.failed) return !this.failed;
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) {
        this.failed = true;
        return false;
      }
      try {
        this.ctx = new AudioCtx();
        this.sourceNode = this.ctx.createMediaElementSource(el.video);
        this.monitorGain = this.ctx.createGain();
        this.recordGain = this.ctx.createGain();
        this.streamDest = this.ctx.createMediaStreamDestination();

        this.monitorGain.gain.value = 1;
        this.recordGain.gain.value = 1;

        this.sourceNode.connect(this.monitorGain);
        this.monitorGain.connect(this.ctx.destination);

        this.sourceNode.connect(this.recordGain);
        this.recordGain.connect(this.streamDest);

        this.initialized = true;
        return true;
      } catch (err) {
        console.warn('Web Audio init failed:', err);
        this.failed = true;
        return false;
      }
    },

    async resumeIfNeeded() {
      if (!this.ensureInitialized()) return false;
      if (this.ctx.state === 'suspended') {
        await this.ctx.resume();
      }
      return true;
    },

    setMonitorMuted(muted) {
      if (this.monitorGain && this.ctx) {
        this.monitorGain.gain.setValueAtTime(muted ? 0 : 1, this.ctx.currentTime);
      }
    },

    getAudioTracks() {
      if (!this.initialized || !this.streamDest) return [];
      return this.streamDest.stream.getAudioTracks();
    },
  };

  window.ClipperApp.audioEngine = audioEngine;
})();
