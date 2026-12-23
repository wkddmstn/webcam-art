// 찍은 사진을 쌓아 두고, 그리고, 날려 보내는 파일입니다.

import { boundsOf, centerOf, drawBorder, drawPaper, drawWinter, shortSide } from './look.js';
import { makeCanvas } from './sprites.js';

const FLASH_TIME = 450;   // 찰칵 하고 하얗게 번쩍이는 시간(밀리초)
const FLY_TIME = 650;     // 사진이 날아가는 시간

export class Photos {
  constructor() {
    this.list = [];   // 뒤에 있을수록 나중에 찍은 사진이고 위에 그려집니다.
  }

  // 네모 안의 모습을 별도의 캔버스에 그려 멈춘 사진으로 남깁니다.
  // scale은 화면이 영상보다 몇 배 큰지입니다. 그만큼 선명하게 찍습니다.
  shoot(video, snow, corners, scale) {
    const margin = shortSide(corners) * 0.05;
    const pad = margin * 4;   // 테두리와 그림자가 들어갈 자리
    const box = boundsOf(corners);
    const x = box.left - pad;
    const y = box.top - pad;
    const width = box.right - box.left + pad * 2;
    const height = box.bottom - box.top + pad * 2;

    const image = makeCanvas(width * scale, height * scale);
    const ctx = image.getContext('2d');
    ctx.scale(scale, scale);
    ctx.translate(-x, -y);
    drawPaper(ctx, corners, margin);
    drawWinter(ctx, video, snow, corners);
    drawBorder(ctx, corners);

    this.list.push({ image, x, y, width, height, corners, center: centerOf(corners), flash: 1, flying: null });
  }

  // 아직 날아가지 않은 사진 중 가장 최근 것을 날립니다.
  discardLast() {
    const last = this.list.findLast((photo) => photo.flying === null);
    if (last) last.flying = 0;
  }

  get count() {
    return this.list.filter((photo) => photo.flying === null).length;
  }

  update(dt) {
    for (const photo of this.list) {
      photo.flash = Math.max(0, photo.flash - dt / FLASH_TIME);
      if (photo.flying !== null) photo.flying += dt / FLY_TIME;
    }
    this.list = this.list.filter((photo) => photo.flying === null || photo.flying < 1);
  }

  draw(ctx) {
    for (const photo of this.list) {
      ctx.save();
      if (photo.flying !== null) {
        // 제곱하면 천천히 떠나 점점 빨라집니다(이징).
        const t = photo.flying ** 2;
        const distance = photo.x + photo.width + photo.height;
        ctx.translate(photo.center.x - distance * t, photo.center.y - photo.height * 0.4 * t);
        ctx.rotate(-0.9 * t);
        ctx.translate(-photo.center.x, -photo.center.y);
      }
      ctx.drawImage(photo.image, photo.x, photo.y, photo.width, photo.height);
      if (photo.flash > 0) {
        ctx.globalAlpha = photo.flash;
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        photo.corners.forEach((p) => ctx.lineTo(p.x, p.y));
        ctx.fill();
      }
      ctx.restore();
    }
  }
}
