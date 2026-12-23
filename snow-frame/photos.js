// 찍은 사진을 쌓아 두고, 그리고, 날려 보내는 파일입니다.

import { boundsOf, boxOf, pathOf } from './look.js';
import { makeCanvas } from './sprites.js';

const FLASH_TIME = 450;   // 찰칵 하고 하얗게 번쩍이는 시간(밀리초)
const FLY_TIME = 650;     // 사진이 날아가는 시간

export class Photos {
  constructor() {
    this.list = [];   // 뒤에 있을수록 나중에 찍은 사진이고 위에 그려집니다.
  }

  // paint(ctx)가 그려 주는 네모 안의 모습을 별도의 캔버스에 담아 멈춘 사진으로 남깁니다.
  // scale은 화면이 영상보다 몇 배 큰지입니다. 그만큼 선명하게 찍습니다.
  shoot(corners, scale, paint) {
    const box = boxOf(corners);
    const pad = Math.min(box.width, box.height) * 0.12;   // 그림자가 들어갈 자리
    const bounds = boundsOf(corners);
    const x = bounds.left - pad;
    const y = bounds.top - pad;
    const width = bounds.right - bounds.left + pad * 2;
    const height = bounds.bottom - bounds.top + pad * 2;

    const image = makeCanvas(width * scale, height * scale);
    const ctx = image.getContext('2d');
    ctx.scale(scale, scale);
    ctx.translate(-x, -y);
    ctx.save();
    ctx.shadowColor = 'rgb(0 0 0 / 55%)';
    ctx.shadowBlur = pad * 0.6 * scale;
    ctx.shadowOffsetY = pad * 0.2 * scale;
    ctx.fillStyle = '#07080b';
    ctx.fill(pathOf(corners));
    ctx.restore();
    paint(ctx);

    this.list.push({ image, x, y, width, height, corners, center: box.center, flash: 1, flying: null });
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
        ctx.fill(pathOf(photo.corners));
      }
      ctx.restore();
    }
  }
}
