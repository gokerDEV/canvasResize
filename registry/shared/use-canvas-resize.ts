import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  canvasResize,
  clampPanToCropBox,
  fitCropBoxInRect,
  formatBytes,
  getRotatedBoundingBox,
  parseAspectRatio,
  resizeCropBoxByHandle,
  viewportToSourceCropArea,
  type CanvasAspectPreset,
  type CanvasCropArea,
  type CanvasCropHandle,
  type CanvasCropShape,
  type CanvasResizeFormat,
  type CanvasResizeResult,
  type CanvasResizeRotation,
} from '@goker/canvasresize';

export { formatBytes };
export type ResizeFormat = Exclude<CanvasResizeFormat, 'auto'>;
export type ResizeRotation = CanvasResizeRotation;
export type ResizeOutput = CanvasResizeResult;

export interface ResizeConfig {
  width: number;
  height: number;
  quality: number; // 10..100
  format: ResizeFormat;
  aspect: CanvasAspectPreset;
  cropShape: CanvasCropShape;
  rotate: ResizeRotation;
  straighten: number;
  flipX: boolean;
  flipY: boolean;
  zoom: number;
}

export function useCanvasResize(initial?: Partial<ResizeConfig>) {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const bitmapRef = useRef<ImageBitmap | null>(null);
  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const dragRef = useRef<{
    handle: CanvasCropHandle | null;
    startX: number;
    startY: number;
    panX: number;
    panY: number;
    startBox: CanvasCropArea;
    pinchDist?: number;
    pinchZoom?: number;
  } | null>(null);

  const [source, setSource] = useState<File | Blob | null>(null);
  const [stageSize, setStageSize] = useState({ width: 520, height: 320 });
  const [imgSize, setImgSize] = useState<{ width: number; height: number } | null>(null);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [cropBox, setCropBox] = useState<CanvasCropArea>({ x: 40, y: 24, width: 220, height: 180 });
  const [config, setConfig] = useState<ResizeConfig>({
    width: initial?.width ?? 800,
    height: initial?.height ?? 0,
    quality: initial?.quality ?? 82,
    format: initial?.format ?? 'image/webp',
    aspect: initial?.aspect ?? 'free',
    cropShape: initial?.cropShape ?? 'rect',
    rotate: initial?.rotate ?? 0,
    straighten: initial?.straighten ?? 0,
    flipX: initial?.flipX ?? false,
    flipY: initial?.flipY ?? false,
    zoom: initial?.zoom ?? 1,
  });
  const [result, setResult] = useState<ResizeOutput | null>(null);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const aspectNum = config.cropShape === 'circle' ? 1 : parseAspectRatio(config.aspect);
  const totalAngle = config.rotate + config.straighten;

  const getBbox = useCallback(() => {
    if (!imgSize) return { width: 1, height: 1 };
    return getRotatedBoundingBox(imgSize.width, imgSize.height, totalAngle);
  }, [imgSize, totalAngle]);

  const getBaseScale = useCallback(
    (bboxW: number, bboxH: number) =>
      Math.min(Math.max(20, stageSize.width - 40) / bboxW, Math.max(20, stageSize.height - 40) / bboxH),
    [stageSize]
  );

  // Measure interactive stage
  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) setStageSize({ width: r.width, height: r.height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Decode source image for 60fps canvas rendering
  useEffect(() => {
    if (!source) return;
    let cancelled = false;
    createImageBitmap(source, { imageOrientation: 'from-image' })
      .then((bmp) => {
        if (cancelled) {
          bmp.close();
          return;
        }
        bitmapRef.current?.close();
        bitmapRef.current = bmp;
        setImgSize({ width: bmp.width, height: bmp.height });
        setPan({ x: 0, y: 0 });
        setConfig((prev) => ({ ...prev, zoom: 1, rotate: 0, straighten: 0, flipX: false, flipY: false }));
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to decode image.');
      });
    return () => {
      cancelled = true;
    };
  }, [source]);

  // Refit crop box when image, rotation, aspect, or stage size changes
  useEffect(() => {
    if (!imgSize) return;
    const bbox = getBbox();
    const scale = getBaseScale(bbox.width, bbox.height);
    const dispW = bbox.width * scale;
    const dispH = bbox.height * scale;
    const rect: CanvasCropArea = {
      x: (stageSize.width - dispW) / 2,
      y: (stageSize.height - dispH) / 2,
      width: dispW,
      height: dispH,
    };
    setCropBox(fitCropBoxInRect(rect, aspectNum, 0.84));
    setPan({ x: 0, y: 0 });
  }, [imgSize, stageSize, aspectNum, config.rotate, getBbox, getBaseScale]);

  // Render DPR-aware interactive canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    const bmp = bitmapRef.current;
    if (!canvas || !bmp || !imgSize) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(stageSize.width * dpr));
    canvas.height = Math.max(1, Math.round(stageSize.height * dpr));
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const bbox = getBbox();
    const scale = getBaseScale(bbox.width, bbox.height) * config.zoom;
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, stageSize.width, stageSize.height);
    ctx.translate(stageSize.width / 2 + pan.x, stageSize.height / 2 + pan.y);
    if (totalAngle !== 0) ctx.rotate((totalAngle * Math.PI) / 180);
    if (config.flipX || config.flipY) ctx.scale(config.flipX ? -1 : 1, config.flipY ? -1 : 1);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(
      bmp,
      (-imgSize.width * scale) / 2,
      (-imgSize.height * scale) / 2,
      imgSize.width * scale,
      imgSize.height * scale
    );
    ctx.restore();
  }, [imgSize, stageSize, pan, config.zoom, config.flipX, config.flipY, totalAngle, getBbox, getBaseScale]);

  // Debounced WYSIWYG export
  useEffect(() => {
    if (!source || !imgSize) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      const bbox = getBbox();
      const baseScale = getBaseScale(bbox.width, bbox.height);
      const cropArea = viewportToSourceCropArea(
        stageSize.width,
        stageSize.height,
        baseScale,
        config.zoom,
        pan.x,
        pan.y,
        cropBox,
        bbox.width,
        bbox.height
      );
      setProcessing(true);
      setError(null);
      canvasResize(source, {
        width: config.width,
        height: config.height,
        cropArea,
        cropShape: config.cropShape,
        rotate: config.rotate,
        straighten: config.straighten,
        flipX: config.flipX,
        flipY: config.flipY,
        format: config.format,
        quality: config.quality,
      })
        .then((res) => {
          if (!cancelled) setResult(res);
        })
        .catch((err) => {
          if (!cancelled) setError(err instanceof Error ? err.message : 'Resize failed.');
        })
        .finally(() => {
          if (!cancelled) setProcessing(false);
        });
    }, 150);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [source, imgSize, stageSize, pan, cropBox, config, getBbox, getBaseScale]);

  const setZoom = useCallback(
    (nextZoom: number) => {
      const clamped = Math.min(5, Math.max(1, Math.round(nextZoom * 100) / 100));
      setConfig((prev) => ({ ...prev, zoom: clamped }));
      if (!imgSize) return;
      const bbox = getBbox();
      const scale = getBaseScale(bbox.width, bbox.height) * clamped;
      setPan((p) => {
        const c = clampPanToCropBox(p.x, p.y, stageSize.width, stageSize.height, bbox.width * scale, bbox.height * scale, cropBox);
        return { x: c.panX, y: c.panY };
      });
    },
    [imgSize, stageSize, cropBox, getBbox, getBaseScale]
  );

  const onPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (!imgSize) return;
      const handle = (e.target as HTMLElement).dataset.handle as CanvasCropHandle | undefined;
      e.currentTarget.setPointerCapture?.(e.pointerId);
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (pointersRef.current.size === 2) {
        const [p1, p2] = Array.from(pointersRef.current.values());
        if (p1 && p2) {
          dragRef.current = {
            handle: null,
            startX: (p1.x + p2.x) / 2,
            startY: (p1.y + p2.y) / 2,
            panX: pan.x,
            panY: pan.y,
            startBox: cropBox,
            pinchDist: Math.max(10, Math.hypot(p2.x - p1.x, p2.y - p1.y)),
            pinchZoom: config.zoom,
          };
        }
        return;
      }

      dragRef.current = {
        handle: handle ?? null,
        startX: e.clientX,
        startY: e.clientY,
        panX: pan.x,
        panY: pan.y,
        startBox: cropBox,
      };
    },
    [imgSize, pan, cropBox, config.zoom]
  );

  const onPointerMove = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (!imgSize || !pointersRef.current.has(e.pointerId) || !dragRef.current) return;
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const d = dragRef.current;
      const bbox = getBbox();

      if (pointersRef.current.size === 2 && d.pinchDist && d.pinchZoom) {
        const [p1, p2] = Array.from(pointersRef.current.values());
        if (p1 && p2) {
          const dist = Math.max(10, Math.hypot(p2.x - p1.x, p2.y - p1.y));
          const nextZoom = Math.min(5, Math.max(1, Math.round(d.pinchZoom * (dist / d.pinchDist) * 100) / 100));
          const scale = getBaseScale(bbox.width, bbox.height) * nextZoom;
          const clamped = clampPanToCropBox(
            d.panX + (p1.x + p2.x) / 2 - d.startX,
            d.panY + (p1.y + p2.y) / 2 - d.startY,
            stageSize.width,
            stageSize.height,
            bbox.width * scale,
            bbox.height * scale,
            cropBox
          );
          setConfig((prev) => ({ ...prev, zoom: nextZoom }));
          setPan({ x: clamped.panX, y: clamped.panY });
        }
        return;
      }

      const dx = e.clientX - d.startX;
      const dy = e.clientY - d.startY;
      const scale = getBaseScale(bbox.width, bbox.height) * config.zoom;
      const imgW = bbox.width * scale;
      const imgH = bbox.height * scale;

      if (d.handle) {
        const imgLeft = stageSize.width / 2 + pan.x - imgW / 2;
        const imgTop = stageSize.height / 2 + pan.y - imgH / 2;
        const bounds: CanvasCropArea = {
          x: Math.max(8, imgLeft),
          y: Math.max(8, imgTop),
          width: Math.min(stageSize.width - 8, imgLeft + imgW) - Math.max(8, imgLeft),
          height: Math.min(stageSize.height - 8, imgTop + imgH) - Math.max(8, imgTop),
        };
        setCropBox(resizeCropBoxByHandle(d.startBox, d.handle, dx, dy, bounds, aspectNum));
      } else {
        const clamped = clampPanToCropBox(d.panX + dx, d.panY + dy, stageSize.width, stageSize.height, imgW, imgH, cropBox);
        setPan({ x: clamped.panX, y: clamped.panY });
      }
    },
    [imgSize, stageSize, pan, cropBox, config.zoom, aspectNum, getBbox, getBaseScale]
  );

  const onPointerUp = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size === 0) dragRef.current = null;
  }, []);

  const updateConfig = useCallback((patch: Partial<ResizeConfig>) => {
    setConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const rotateNext = useCallback((delta = 90) => {
    setConfig((prev) => ({
      ...prev,
      rotate: ((((prev.rotate + delta) % 360) + 360) % 360) as ResizeRotation,
    }));
  }, []);

  const resetView = useCallback(() => {
    setPan({ x: 0, y: 0 });
    setConfig((prev) => ({ ...prev, zoom: 1, rotate: 0, straighten: 0, flipX: false, flipY: false }));
  }, []);

  const download = useCallback(() => {
    if (!result) return;
    const url = URL.createObjectURL(result.blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = result.file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, [result]);

  return {
    stageRef,
    canvasRef,
    source,
    setSource,
    hasImage: Boolean(imgSize),
    cropBox,
    config,
    updateConfig,
    setZoom,
    rotateNext,
    resetView,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    result,
    processing,
    error,
    download,
  };
}
