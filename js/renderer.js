(() => {
  'use strict';

  const { CANVAS_W, CANVAS_H, SAFE_MARGIN, state, el, ctx, utils } = window.ClipperApp;
  const { clamp, hexToRgba } = utils;

  /**
   * Breaks caption text into wrapped lines respecting explicit newlines
   * and forcing mid-word breaks only if a single word exceeds maxWidth.
   */
  function wrapTextLines(context, text, maxWidth) {
    if (!text || !text.trim()) return [];
    const paragraphs = text.split(/\r?\n/);
    const lines = [];

    for (const para of paragraphs) {
      if (para.trim() === '') {
        lines.push('');
        continue;
      }
      const words = para.split(/\s+/);
      let current = '';

      for (const word of words) {
        const candidate = current ? `${current} ${word}` : word;
        if (context.measureText(candidate).width <= maxWidth) {
          current = candidate;
        } else {
          if (current) {
            lines.push(current);
            current = '';
          }
          if (context.measureText(word).width <= maxWidth) {
            current = word;
          } else {
            let chunk = '';
            for (const ch of word) {
              if (context.measureText(chunk + ch).width > maxWidth && chunk) {
                lines.push(chunk);
                chunk = ch;
              } else {
                chunk += ch;
              }
            }
            current = chunk;
          }
        }
      }
      if (current) lines.push(current);
    }
    return lines;
  }

  function drawRoundedRect(context, x, y, w, h, radius) {
    const r = Math.min(radius, w / 2, h / 2);
    context.beginPath();
    context.moveTo(x + r, y);
    context.arcTo(x + w, y, x + w, y + h, r);
    context.arcTo(x + w, y + h, x, y + h, r);
    context.arcTo(x, y + h, x, y, r);
    context.arcTo(x, y, x + w, y, r);
    context.closePath();
  }

  function getActiveCaptionText() {
    if (state.captionMode !== 'subtitle') {
      return state.caption.text;
    }
    const t = state.videoLoaded ? el.video.currentTime : state.trimStart;
    const match = state.subtitles.find((seg) => t >= seg.start && t <= seg.end);
    return match ? match.text : '';
  }

  function drawCaption(context) {
    const cap = state.caption;
    const activeText = getActiveCaptionText();
    if (!activeText || !activeText.trim()) return;

    context.save();
    const fontWeight = ['Bebas Neue', 'Anton', 'Impact'].includes(cap.fontFamily) ? '400' : '700';
    context.font = `${fontWeight} ${cap.fontSize}px "${cap.fontFamily}", Arial, sans-serif`;
    context.textBaseline = 'middle';

    const hasBg = cap.bgMode !== 'none';
    const padX = hasBg ? Math.round(cap.fontSize * 0.44) : 0;
    const padY = hasBg ? Math.round(cap.fontSize * 0.28) : 0;

    const maxAreaWidth = clamp(CANVAS_W * (cap.widthPct / 100), 200, CANVAS_W - SAFE_MARGIN * 2);
    const innerMaxWidth = Math.max(120, maxAreaWidth - padX * 2);
    const lines = wrapTextLines(context, activeText, innerMaxWidth);
    if (lines.length === 0) {
      context.restore();
      return;
    }

    let maxLineWidth = 0;
    for (const line of lines) {
      const w = context.measureText(line).width;
      if (w > maxLineWidth) maxLineWidth = w;
    }

    const lineHeight = cap.fontSize * 1.25;
    const textBlockHeight = lines.length * lineHeight;
    const boxWidth = Math.min(maxAreaWidth, maxLineWidth + padX * 2);
    const boxHeight = textBlockHeight + padY * 2;

    const areaLeft = SAFE_MARGIN + (CANVAS_W - SAFE_MARGIN * 2 - maxAreaWidth) * (cap.posX / 100);
    const boxTop = SAFE_MARGIN + (CANVAS_H - SAFE_MARGIN * 2 - boxHeight) * (cap.posY / 100);

    let boxLeft;
    if (cap.align === 'left') {
      boxLeft = areaLeft;
      context.textAlign = 'left';
    } else if (cap.align === 'right') {
      boxLeft = areaLeft + maxAreaWidth - boxWidth;
      context.textAlign = 'right';
    } else {
      boxLeft = areaLeft + (maxAreaWidth - boxWidth) / 2;
      context.textAlign = 'center';
    }

    boxLeft = clamp(boxLeft, SAFE_MARGIN, CANVAS_W - SAFE_MARGIN - boxWidth);
    let textX;
    if (cap.align === 'left') textX = boxLeft + padX;
    else if (cap.align === 'right') textX = boxLeft + boxWidth - padX;
    else textX = boxLeft + boxWidth / 2;

    if (hasBg) {
      const alpha = cap.bgMode === 'solid' ? 1 : cap.bgOpacity / 100;
      context.fillStyle = hexToRgba(cap.bgColor, alpha);
      drawRoundedRect(context, boxLeft, boxTop, boxWidth, boxHeight, Math.round(cap.fontSize * 0.28));
      context.fill();
    }

    context.lineJoin = 'round';
    context.miterLimit = 2;

    lines.forEach((line, idx) => {
      if (!line) return;
      const lineY = boxTop + padY + lineHeight * (idx + 0.5);

      if (cap.outlineSize > 0) {
        context.lineWidth = cap.outlineSize * 2;
        context.strokeStyle = cap.outlineColor;
        context.strokeText(line, textX, lineY);
      }

      context.fillStyle = cap.color;
      context.fillText(line, textX, lineY);
    });

    context.restore();
  }

  /**
   * Renders current video frame (with aspect-preserving 9:16 crop) + caption
   * onto #renderCanvas. Never renders safe-zone guides.
   */
  function renderFrame() {
    const isDark = document.documentElement.classList.contains('dark');
    ctx.fillStyle = isDark ? '#09090b' : '#f4f4f5';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    if (state.videoLoaded && el.video.readyState >= 2 && state.videoWidth > 0 && state.videoHeight > 0) {
      const srcW = state.videoWidth;
      const srcH = state.videoHeight;
      const srcAspect = srcW / srcH;
      const targetAspect = CANVAS_W / CANVAS_H;

      let sx = 0;
      let sy = 0;
      let sw = srcW;
      let sh = srcH;

      if (srcAspect > targetAspect) {
        sh = srcH;
        sw = srcH * targetAspect;
        sx = (srcW - sw) * (state.cropX / 100);
        sy = 0;
      } else {
        sw = srcW;
        sh = srcW / targetAspect;
        sx = 0;
        sy = Math.max(0, (srcH - sh) / 2);
      }

      ctx.drawImage(el.video, sx, sy, sw, sh, 0, 0, CANVAS_W, CANVAS_H);
    } else {
      ctx.fillStyle = isDark ? '#09090b' : '#fafafa';
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

      ctx.save();
      ctx.strokeStyle = isDark ? '#27272a' : '#e4e4e7';
      ctx.lineWidth = 3;
      ctx.strokeRect(36, 36, CANVAS_W - 72, CANVAS_H - 72);
      ctx.fillStyle = isDark ? '#a1a1aa' : '#3f3f46';
      ctx.font = '600 34px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('PREVIEW 9:16 (1080 × 1920)', CANVAS_W / 2, CANVAS_H / 2 - 36);
      ctx.fillStyle = '#71717a';
      ctx.font = '400 26px Inter, sans-serif';
      ctx.fillText('Unggah video untuk memulai editing', CANVAS_W / 2, CANVAS_H / 2 + 16);
      ctx.restore();
    }

    drawCaption(ctx);
  }

  window.ClipperApp.renderer = {
    wrapTextLines,
    drawCaption,
    renderFrame,
  };
})();
