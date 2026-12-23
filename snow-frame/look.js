// 네모 안의 풍경과 글씨를 그리는 파일입니다.
// 좌표는 모두 영상 픽셀 기준이라, 화면과 사진에 똑같은 함수를 씁니다.

import { makeTitle } from './sprites.js';

const TITLE = 'Christmas';
const ABOVE_TITLE = 'MERRY';
const CAPTION = 'SNOW FLAKE';
const SMALL_CAPTION = 'a quiet night, wrapped in falling snow';

let title = null;

// 글씨체를 다 불러온 뒤에 제목 그림을 만듭니다.
export async function loadLettering() {
  await Promise.all([
    document.fonts.load('100px "Imperial Script"', TITLE),
    document.fonts.load('500 20px "Cormorant Garamond"', CAPTION),
  ]);
  title = makeTitle(TITLE);
}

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

// 꼭짓점 4개를 가운데, 너비, 높이, 기울기로 바꿉니다.
// 글씨가 눕거나 뒤집히지 않도록 가장 오른쪽을 향하는 변을 윗변으로 삼습니다.
export function boxOf(corners) {
  let top = 0;
  let best = -Infinity;
  for (let i = 0; i < 4; i++) {
    const next = corners[(i + 1) % 4];
    const length = Math.hypot(next.x - corners[i].x, next.y - corners[i].y) || 1;
    const rightward = (next.x - corners[i].x) / length;
    if (rightward > best) {
      best = rightward;
      top = i;
    }
  }
  const [a, b, c, d] = [0, 1, 2, 3].map((i) => corners[(top + i) % 4]);
  const across = { x: (b.x - a.x + c.x - d.x) / 2, y: (b.y - a.y + c.y - d.y) / 2 };
  const down = { x: (d.x - a.x + c.x - b.x) / 2, y: (d.y - a.y + c.y - b.y) / 2 };
  return {
    center: { x: (a.x + b.x + c.x + d.x) / 4, y: (a.y + b.y + c.y + d.y) / 4 },
    width: Math.hypot(across.x, across.y),
    height: Math.hypot(down.x, down.y),
    angle: Math.atan2(across.y, across.x),
  };
}

export function pathOf(corners) {
  const path = new Path2D();
  corners.forEach((p) => path.lineTo(p.x, p.y));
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

// 네모 안의 크리스마스: 필름 색감, 눈, 글씨
export function drawChristmas(ctx, { video, film, snow, corners, now }) {
  const box = boxOf(corners);
  ctx.save();
  ctx.clip(pathOf(corners));
  const picture = film.render(video, box, now);
  if (picture) ctx.drawImage(picture, 0, 0);
  else drawMirrored(ctx, video);
  snow.draw(ctx, video.videoWidth, video.videoHeight, boundsOf(corners), film.faces.spots);
  drawGlitter(ctx, film.faces.glitter, now);
  drawLettering(ctx, box);
  ctx.restore();
}

// 눈 밑에 뿌린 작은 반짝이. 저마다 다른 박자로 깜빡입니다.
function drawGlitter(ctx, places, now) {
  const alpha = ctx.globalAlpha;
  ctx.fillStyle = '#fff';
  places.forEach(({ x, y, size, tilt }, place) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tilt);
    for (let i = 0; i < 9; i++) {
      // 난수 대신 번호로 자리를 정해서, 얼굴이 움직여도 같은 곳에 붙어 있습니다.
      const across = Math.sin(i * 12.9 + place * 4.1) * 0.07;
      const down = Math.sin(i * 7.3 + place * 2.7) * 0.03;
      const twinkle = 0.5 + 0.5 * Math.sin(now / 260 + i * 2.1 + place);
      ctx.globalAlpha = alpha * (0.15 + 0.75 * twinkle ** 3);
      ctx.beginPath();
      ctx.arc(across * size, down * size, size * (0.0018 + 0.0012 * (i % 3)), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  });
  ctx.globalAlpha = alpha;
}

function drawLettering(ctx, box) {
  if (!title) return;
  const side = Math.min(box.width, box.height);
  ctx.save();
  ctx.translate(box.center.x, box.center.y);
  ctx.rotate(box.angle);
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#fff';
  const alpha = ctx.globalAlpha;

  // 제목은 위쪽에, 너비의 76%를 넘지 않게 놓습니다.
  // 옆으로 아주 긴 네모에서는 가운데 있는 얼굴을 가리지 않도록 왼쪽으로 보냅니다.
  const scale = Math.min(side * 0.2 / title.height, box.width * 0.76 / title.width);
  const width = title.width * scale;
  const height = title.height * scale;
  const top = -box.height / 2 + side * 0.075;
  const isLong = box.width > box.height * 2;
  const x = isLong ? -box.width / 2 + side * 0.25 + width / 2 : 0;
  ctx.save();
  ctx.translate(x, top + height / 2);
  ctx.rotate(-0.05);
  ctx.drawImage(
    title.canvas,
    -width / 2 - title.pad * scale, -height / 2 - title.pad * scale,
    title.canvas.width * scale, title.canvas.height * scale,
  );
  ctx.restore();

  ctx.globalAlpha = alpha * 0.9;
  drawSmall(ctx, ABOVE_TITLE, x - width * 0.47, top + height * 0.08, height * 0.13, 0.22);
  drawSmall(ctx, CAPTION, 0, box.height / 2 - side * 0.085, side * 0.034, 0.22);
  ctx.globalAlpha = alpha * 0.75;
  drawSmall(ctx, SMALL_CAPTION, 0, box.height / 2 - side * 0.05, side * 0.023, 0.08);
  ctx.restore();
}

function drawSmall(ctx, text, x, y, size, spacing) {
  ctx.font = `500 ${size}px "Cormorant Garamond", serif`;
  ctx.letterSpacing = `${size * spacing}px`;
  ctx.textAlign = 'center';
  ctx.fillText(text, x, y);
}

// 네모가 고정됐다는 것을 알려 주는 가는 선. 사진에는 찍히지 않습니다.
export function drawLockLine(ctx, corners) {
  ctx.strokeStyle = 'rgb(255 255 255 / 75%)';
  ctx.lineWidth = 1.5;
  ctx.stroke(pathOf(corners));
}
