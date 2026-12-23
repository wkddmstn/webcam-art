// 겨울 분위기 보정과 프레임 장식을 그리는 파일입니다.
// 좌표는 모두 영상 픽셀 기준이라, 화면과 사진에 똑같은 함수를 씁니다.

import { makeCanvas, makeCrystal, makeFrost } from './sprites.js';

const frost = makeFrost();
const crystal = makeCrystal();
const tiny = makeCanvas(48, 27);   // 뽀얀 빛 번짐을 만들 아주 작은 영상
const tinyCtx = tiny.getContext('2d');

export function boundsOf(corners) {
  const xs = corners.map((p) => p.x);
  const ys = corners.map((p) => p.y);
  return {
    left: Math.min(...xs),
    right: Math.max(...xs),
    top: Math.min(...ys),
    bottom: Math.max(...ys),
  };
}

export function centerOf(corners) {
  return {
    x: corners.reduce((sum, p) => sum + p.x, 0) / 4,
    y: corners.reduce((sum, p) => sum + p.y, 0) / 4,
  };
}

export function shortSide(corners) {
  const side = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  return Math.min(side(corners[0], corners[1]), side(corners[1], corners[2]));
}

function pathOf(corners) {
  const path = new Path2D();
  corners.forEach((p, i) => (i ? path.lineTo(p.x, p.y) : path.moveTo(p.x, p.y)));
  path.closePath();
  return path;
}

// 웹캠 영상을 거울처럼 뒤집어 그립니다.
export function drawMirrored(ctx, video) {
  ctx.save();
  ctx.translate(video.videoWidth, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(video, 0, 0);
  ctx.restore();
}

function fillWith(ctx, bounds, mode, style, alpha) {
  const before = ctx.globalAlpha;
  ctx.globalCompositeOperation = mode;
  ctx.globalAlpha = before * alpha;
  ctx.fillStyle = style;
  ctx.fillRect(bounds.left, bounds.top, bounds.right - bounds.left, bounds.bottom - bounds.top);
  ctx.globalAlpha = before;
  ctx.globalCompositeOperation = 'source-over';
}

// 네모 안의 겨울: 보정한 영상, 눈, 서리
export function drawWinter(ctx, video, snow, corners) {
  const width = video.videoWidth;
  const height = video.videoHeight;
  const bounds = boundsOf(corners);
  const center = centerOf(corners);
  const radius = Math.hypot(bounds.right - bounds.left, bounds.bottom - bounds.top) / 2;
  const alpha = ctx.globalAlpha;

  ctx.save();
  ctx.clip(pathOf(corners));
  ctx.imageSmoothingQuality = 'high';

  drawMirrored(ctx, video);

  // 1. 뽀얗게: 48픽셀로 줄였다 늘린 흐린 영상을 겹칩니다.
  tinyCtx.save();
  tinyCtx.scale(tiny.width / width, tiny.height / height);
  drawMirrored(tinyCtx, video);
  tinyCtx.restore();
  ctx.globalCompositeOperation = 'soft-light';
  ctx.globalAlpha = alpha * 0.55;
  ctx.drawImage(tiny, 0, 0, width, height);
  ctx.globalAlpha = alpha;

  // 2. 색을 빼고, 푸른빛을 입히고, 어두운 곳을 남색으로 띄웁니다.
  fillWith(ctx, bounds, 'saturation', '#808080', 0.5);
  fillWith(ctx, bounds, 'multiply', '#b4d0f0', 0.8);
  fillWith(ctx, bounds, 'screen', '#1c2c4c', 0.7);

  // 3. 가장자리를 어둡게 해서 가운데로 눈길을 모읍니다(비네트).
  const vignette = ctx.createRadialGradient(center.x, center.y, radius * 0.35, center.x, center.y, radius);
  vignette.addColorStop(0, 'rgb(16 30 60 / 0%)');
  vignette.addColorStop(1, 'rgb(16 30 60 / 100%)');
  fillWith(ctx, bounds, 'source-over', vignette, 0.55);

  snow.draw(ctx, width, height, bounds);

  // 4. 네 모서리에 서리를 뒤집어 가며 붙입니다.
  const size = shortSide(corners) * 0.55;
  corners.forEach((corner, i) => {
    const next = corners[(i + 1) % 4];
    const previous = corners[(i + 3) % 4];
    const u = Math.hypot(next.x - corner.x, next.y - corner.y) || 1;
    const v = Math.hypot(previous.x - corner.x, previous.y - corner.y) || 1;
    ctx.save();
    // 그림의 가로축과 세로축을 모서리에서 만나는 두 변에 맞춥니다.
    ctx.transform(
      (next.x - corner.x) / u, (next.y - corner.y) / u,
      (previous.x - corner.x) / v, (previous.y - corner.y) / v,
      corner.x, corner.y,
    );
    ctx.drawImage(frost, 0, 0, size, size);
    ctx.restore();
  });
  ctx.restore();
}

// 은은하게 빛나는 두 겹 테두리와 모서리의 눈 결정
export function drawBorder(ctx, corners, highlight = 0) {
  const side = shortSide(corners);
  const line = Math.max(1.5, side * 0.008);
  const path = pathOf(corners);
  const center = centerOf(corners);

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgb(170 215 255)';
  const alpha = ctx.globalAlpha;
  for (const [width, strength] of [[9, 0.12], [5, 0.2]]) {
    ctx.globalAlpha = alpha * strength * (1 + highlight);
    ctx.lineWidth = line * width;
    ctx.stroke(path);
  }
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = '#f4faff';
  ctx.lineWidth = line;
  ctx.stroke(path);

  // 안쪽의 가는 선: 꼭짓점을 가운데 쪽으로 대각선만큼 당깁니다.
  const inset = side * 0.045;
  const inner = corners.map((p, i) => {
    const next = corners[(i + 1) % 4];
    const previous = corners[(i + 3) % 4];
    const u = Math.hypot(next.x - p.x, next.y - p.y) || 1;
    const v = Math.hypot(previous.x - p.x, previous.y - p.y) || 1;
    return {
      x: p.x + ((next.x - p.x) / u + (previous.x - p.x) / v) * inset,
      y: p.y + ((next.y - p.y) / u + (previous.y - p.y) / v) * inset,
    };
  });
  ctx.globalAlpha = alpha * 0.7;
  ctx.lineWidth = line * 0.45;
  ctx.stroke(pathOf(inner));

  ctx.globalAlpha = alpha;
  const size = side * 0.13;
  for (const p of corners) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(Math.atan2(p.y - center.y, p.x - center.x));
    ctx.shadowColor = 'rgb(60 110 180 / 80%)';
    ctx.shadowBlur = size * 0.3;
    ctx.drawImage(crystal, -size / 2, -size / 2, size, size);
    ctx.restore();
  }
  ctx.restore();
}

// 인화지처럼 두꺼운 흰 테두리와 그림자
export function drawPaper(ctx, corners, margin) {
  ctx.save();
  ctx.lineJoin = 'miter';
  ctx.strokeStyle = ctx.fillStyle = '#f7fafc';
  ctx.lineWidth = margin * 2;
  ctx.shadowColor = 'rgb(8 16 32 / 55%)';
  ctx.shadowBlur = margin * 1.5;
  ctx.shadowOffsetY = margin * 0.5;
  const path = pathOf(corners);
  ctx.stroke(path);
  ctx.restore();
}
