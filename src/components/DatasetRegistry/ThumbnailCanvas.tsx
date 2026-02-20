import { useRef, useEffect } from 'react';

// ── Annotation types ──────────────────────────────────────────────────────────

export interface Annotation {
  id: number;
  class_name: string;
  class_id: number;
  bbox_xywh: [number, number, number, number] | null; // [x, y, w, h] COCO convention
  polygon: number[][] | null;  // [[x, y], ...] coordinate pairs
  keypoints: Array<{ x: number; y: number; v: number }> | null; // v: 0=not labeled, 1=occluded, 2=visible
  segmentation_type: 'polygon' | 'rle' | null;
  color: string; // deterministic per-class color
}

interface ThumbnailCanvasProps {
  annotations: Annotation[];
  imageWidth: number;
  imageHeight: number;
  canvasWidth: number;
  canvasHeight: number;
  showBboxes: boolean;
  showMasks: boolean;
  showKeypoints: boolean;
}

// ── ThumbnailCanvas ───────────────────────────────────────────────────────────

export function ThumbnailCanvas({
  annotations,
  imageWidth,
  imageHeight,
  canvasWidth,
  canvasHeight,
  showBboxes,
  showMasks,
  showKeypoints,
}: ThumbnailCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Clear previous frame
    ctx.clearRect(0, 0, canvasWidth, canvasHeight);

    if (imageWidth <= 0 || imageHeight <= 0) return;

    const scaleX = canvasWidth / imageWidth;
    const scaleY = canvasHeight / imageHeight;

    for (const ann of annotations) {
      const color = ann.color;

      // ── Segmentation masks (polygon) ──────────────────────────────────────
      if (showMasks && ann.polygon && ann.polygon.length >= 3) {
        ctx.save();
        ctx.beginPath();
        const [firstX, firstY] = ann.polygon[0];
        ctx.moveTo(firstX * scaleX, firstY * scaleY);
        for (let i = 1; i < ann.polygon.length; i++) {
          const [px, py] = ann.polygon[i];
          ctx.lineTo(px * scaleX, py * scaleY);
        }
        ctx.closePath();

        // Fill with ~30% opacity (locked decision)
        ctx.globalAlpha = 0.30;
        ctx.fillStyle = color;
        ctx.fill();

        // Stroke outline at full opacity
        ctx.globalAlpha = 1.0;
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.0;
        ctx.stroke();
        ctx.restore();
      }

      // ── Bounding boxes ────────────────────────────────────────────────────
      if (showBboxes && ann.bbox_xywh) {
        const [bx, by, bw, bh] = ann.bbox_xywh;
        const sx = bx * scaleX;
        const sy = by * scaleY;
        const sw = bw * scaleX;
        const sh = bh * scaleY;

        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(sx, sy, sw, sh);

        // Label: small text above bbox on colored background
        const label = ann.class_name;
        ctx.font = '10px sans-serif';
        const textMetrics = ctx.measureText(label);
        const textW = textMetrics.width + 4;
        const textH = 12;
        const labelY = Math.max(sy - textH, 0);

        ctx.fillStyle = color;
        ctx.fillRect(sx, labelY, textW, textH);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(label, sx + 2, labelY + 9);
        ctx.restore();
      }

      // ── Keypoints ─────────────────────────────────────────────────────────
      if (showKeypoints && ann.keypoints) {
        for (const kp of ann.keypoints) {
          if (kp.v === 0) continue; // not labeled, skip

          const kx = kp.x * scaleX;
          const ky = kp.y * scaleY;
          const opacity = kp.v === 1 ? 0.5 : 1.0; // occluded=50%, visible=100%

          ctx.save();
          ctx.globalAlpha = opacity;
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(kx, ky, 3, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
    }
  }, [annotations, imageWidth, imageHeight, canvasWidth, canvasHeight, showBboxes, showMasks, showKeypoints]);

  return (
    <canvas
      ref={canvasRef}
      width={canvasWidth}
      height={canvasHeight}
      className="absolute inset-0 pointer-events-none"
      style={{ width: canvasWidth, height: canvasHeight }}
    />
  );
}
