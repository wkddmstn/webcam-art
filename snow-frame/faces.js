// 얼굴의 어느 부분을 보정할지 색으로 칠한 지도(마스크)를 만드는 파일입니다.
//   빨강: 피부   초록: 입술   파랑: 볼(피부와 겹치는 곳)과 눈(겹치지 않는 곳)
// 메이크업용 지도도 하나 더 만듭니다.
//   빨강: 음영(코 옆, 눈두덩, 얼굴선)   초록: 윤광(콧대, 광대, 눈동자)   파랑: 아이라인
// film.js가 두 지도를 보고 부위마다 다른 보정을 합니다.

import { makeCanvas } from './sprites.js';

// MediaPipe 얼굴 점 478개 중, 이으면 각 부위의 윤곽이 되는 번호들
const OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377,
  152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];
const LIPS = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185];
const MOUTH = [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308, 415, 310, 311, 312, 13, 82, 81, 80, 191];
const EYES = [
  [263, 249, 390, 373, 374, 380, 381, 382, 362, 398, 384, 385, 386, 387, 388, 466],
  [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246],
];
const BROWS = [
  [276, 283, 282, 295, 285, 336, 296, 334, 293, 300],
  [46, 53, 52, 65, 55, 107, 66, 105, 63, 70],
];
const CHEEKS = [50, 280];
const FACE_SIDES = [234, 454];

// 메이크업 선: [지나는 점들, 굵기(얼굴 너비의 배수), 진하기]
const SHADOWS = [
  [[193, 245, 188, 174, 217, 198], 0.05, 0.55],            // 코 옆
  [[417, 465, 412, 399, 437, 420], 0.05, 0.55],
  [[226, 247, 30, 29, 27], 0.07, 0.6],                     // 눈두덩, 바깥쪽일수록 진하게
  [[446, 467, 260, 259, 257], 0.07, 0.6],
  [[226, 247], 0.07, 0.5],
  [[446, 467], 0.07, 0.5],
  [[234, 93, 132, 58, 172], 0.09, 0.4],                    // 얼굴선
  [[454, 323, 361, 288, 397], 0.09, 0.4],
];
const LIGHTS = [
  [[168, 6, 197, 195, 5], 0.055, 0.28],                     // 콧대
  [[116, 117, 118], 0.06, 0.45],                           // 광대
  [[345, 346, 347], 0.06, 0.45],
  [[17, 17], 0.035, 0.5],                                  // 아랫입술 가운데
];
const LINERS = [
  [[33, 246, 161, 160, 159, 158, 157, 173], 0.024, 1],
  [[263, 466, 388, 387, 386, 385, 384, 398], 0.024, 1],
];
const IRISES = [468, 473];
const NOSE = 1;
const GLITTER_FROM = [[117, 118], [346, 347]];             // 눈 밑 반짝이를 뿌릴 구간

const WIDTH = 640;   // 지도는 부드럽게 번진 모양이면 충분해서 영상보다 작게 만듭니다.

export class FaceMask {
  constructor() {
    this.sharp = makeCanvas(WIDTH, 360);
    this.canvas = makeCanvas(WIDTH, 360);
    this.sharpMakeup = makeCanvas(WIDTH, 360);
    this.makeup = makeCanvas(WIDTH, 360);
    this.faceWidth = 0;   // 가장 큰 얼굴의 너비(영상 픽셀). 0이면 얼굴이 없습니다.
    this.spots = [];      // 얼굴마다 { x, y, radius }
    this.glitter = [];    // 얼굴마다 반짝이를 뿌릴 { x, y, size, tilt } 두 곳
    this.version = 0;     // 지도가 바뀔 때마다 1씩 커집니다.
  }

  // faces: 얼굴마다 점 478개가 든 배열(거울처럼 뒤집은 영상 픽셀 좌표)
  update(faces, videoWidth, videoHeight) {
    if (faces.length === 0 && this.faceWidth === 0) return;
    this.version++;
    const height = Math.round(WIDTH * videoHeight / videoWidth);
    if (this.canvas.height !== height) {
      for (const canvas of [this.sharp, this.canvas, this.sharpMakeup, this.makeup]) canvas.height = height;
    }
    const scale = WIDTH / videoWidth;

    const ctx = clear(this.sharp, scale);
    const makeup = clear(this.sharpMakeup, scale);

    this.faceWidth = 0;
    this.spots = [];
    this.glitter = [];
    for (const face of faces) {
      const [left, right] = FACE_SIDES.map((i) => face[i]);
      const size = Math.hypot(left.x - right.x, left.y - right.y);
      this.faceWidth = Math.max(this.faceWidth, size);

      this.spots.push({ x: (left.x + right.x) / 2, y: (left.y + right.y) / 2, radius: size * 0.75 });

      paint(ctx, face, OVAL, 'lighter', '#f00');
      ctx.save();
      ctx.clip(outline(face, OVAL));   // 볼 색이 얼굴 밖으로 나가지 않게
      for (const i of CHEEKS) {
        const { x, y } = face[i];
        const blush = ctx.createRadialGradient(x, y, 0, x, y, size * 0.17);
        blush.addColorStop(0, '#00f');
        blush.addColorStop(1, '#000');
        ctx.fillStyle = blush;
        ctx.fillRect(x - size, y - size, size * 2, size * 2);
      }
      ctx.restore();
      // 눈, 눈썹, 입술은 피부에서 빼야 또렷함이 남습니다.
      // 청록색(#0ff)을 곱하면 빨강만 0이 됩니다.
      for (const brow of BROWS) paint(ctx, face, brow, 'multiply', '#0ff', size * 0.03);
      for (const eye of EYES) {
        paint(ctx, face, eye, 'multiply', '#0ff', size * 0.05);
        paint(ctx, face, eye, 'lighter', '#00f');
      }
      paint(ctx, face, LIPS, 'multiply', '#0ff', size * 0.015);
      paint(ctx, face, LIPS, 'lighter', '#0f0');
      paint(ctx, face, MOUTH, 'multiply', '#f0f');

      for (const line of SHADOWS) stroke(makeup, face, line, size, [255, 0, 0]);
      for (const line of LIGHTS) stroke(makeup, face, line, size, [0, 255, 0]);
      for (const line of LINERS) stroke(makeup, face, line, size, [0, 0, 255]);
      for (const i of IRISES) {
        // 눈동자 위쪽에 맺히는 작은 빛
        const spot = { x: face[i].x + size * 0.008, y: face[i].y - size * 0.012 };
        makeup.fillStyle = '#0f0';
        makeup.beginPath();
        makeup.arc(spot.x, spot.y, size * 0.012, 0, Math.PI * 2);
        makeup.fill();
      }
      const tilt = Math.atan2(right.y - left.y, right.x - left.x);
      GLITTER_FROM.forEach(([i, j], side) => {
        // 고개를 돌려 거의 안 보이는 쪽 볼에는 뿌리지 않습니다.
        const edge = face[FACE_SIDES[side]];
        if (Math.hypot(edge.x - face[NOSE].x, edge.y - face[NOSE].y) < size * 0.42) return;
        this.glitter.push({ x: (face[i].x + face[j].x) / 2, y: (face[i].y + face[j].y) / 2, size, tilt });
      });
    }

    // 경계를 흐리게 해서 보정한 티가 나지 않게 합니다.
    soften(this.sharp, this.canvas, this.faceWidth * scale * 0.015);
    soften(this.sharpMakeup, this.makeup, this.faceWidth * scale * 0.006);
  }
}

function clear(canvas, scale) {
  const ctx = canvas.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.scale(scale, scale);
  ctx.lineJoin = ctx.lineCap = 'round';
  ctx.globalCompositeOperation = 'lighter';
  return ctx;
}

function soften(from, to, radius) {
  const ctx = to.getContext('2d');
  ctx.filter = `blur(${Math.max(0.4, radius)}px)`;
  ctx.drawImage(from, 0, 0);
}

// 가운데가 진하고 가장자리로 갈수록 옅은 선: 굵기를 줄여 가며 여러 번 겹쳐 그립니다.
function stroke(ctx, face, [indices, width, strength], size, [r, g, b]) {
  const layers = 5;
  const share = strength / layers;
  ctx.strokeStyle = `rgb(${r * share} ${g * share} ${b * share})`;
  const path = new Path2D();
  for (const i of indices) path.lineTo(face[i].x, face[i].y);
  for (let i = 1; i <= layers; i++) {
    ctx.lineWidth = size * width * i / layers;
    ctx.stroke(path);
  }
}

function outline(face, indices) {
  const path = new Path2D();
  for (const i of indices) path.lineTo(face[i].x, face[i].y);
  path.closePath();
  return path;
}

function paint(ctx, face, indices, mode, color, grow = 0) {
  ctx.globalCompositeOperation = mode;
  ctx.fillStyle = ctx.strokeStyle = color;
  const path = outline(face, indices);
  ctx.fill(path);
  if (grow) {
    ctx.lineWidth = grow * 2;
    ctx.stroke(path);
  }
  ctx.globalCompositeOperation = 'lighter';
}
