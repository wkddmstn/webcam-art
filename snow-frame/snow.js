// 화면 전체에 내리는 눈입니다. 어디까지 보일지는 look.js가 네모로 잘라서 정합니다.
// 위치는 0~1(화면 비율)로 저장해서 화면 크기가 달라도 그대로 쓸 수 있습니다.

import { makeCrystal, makeDot } from './sprites.js';

const COUNT = 900;         // 화면 전체의 눈송이 수
const FALL_SPEED = 0.16;   // 가장 가까운 눈이 1초에 떨어지는 거리 (화면 높이의 비율)
const SWAY = 0.012;        // 좌우로 흔들리는 폭 (화면 너비의 비율)
const CRYSTAL_RATE = 0.05; // 육각 결정 모양 눈의 비율
const BLUR_RATE = 0.02;    // 카메라 바로 앞의 크고 흐릿한 눈의 비율

export class Snow {
  constructor() {
    this.dot = makeDot();
    this.crystal = makeCrystal();
    this.time = 0;
    this.flakes = Array.from({ length: COUNT }, () => this.makeFlake());
  }

  makeFlake() {
    // 0이면 멀리, 1이면 가까이 있는 눈. 제곱해서 먼 눈을 더 많이 만듭니다.
    const depth = Math.random() ** 2;
    const flake = {
      x: Math.random(),
      y: Math.random(),
      speed: FALL_SPEED * (0.35 + 0.65 * depth),
      size: 0.006 + 0.016 * depth,           // 화면 높이의 비율
      alpha: 0.55 + 0.45 * depth,
      sprite: this.dot,
      swaySpeed: 0.5 + Math.random(),
      swayStart: Math.random() * Math.PI * 2,
      spin: 0,
    };
    const kind = Math.random();
    if (kind < BLUR_RATE) {
      flake.size = 0.05 + 0.05 * Math.random();
      flake.speed = FALL_SPEED * 1.6;
      flake.alpha = 0.22;
    } else if (kind < BLUR_RATE + CRYSTAL_RATE) {
      flake.sprite = this.crystal;
      flake.size = 0.02 + 0.018 * Math.random();
      flake.alpha = 0.9;
      flake.spin = Math.random() - 0.5;
    }
    return flake;
  }

  // dt는 지난 화면 이후 흐른 시간(밀리초)입니다.
  update(dt) {
    const seconds = dt / 1000;
    this.time += seconds;
    for (const flake of this.flakes) {
      flake.y += flake.speed * seconds;
      // 바닥을 지나면 새로 만들지 않고 위로 돌려보내 다시 씁니다.
      if (flake.y > 1.06) {
        flake.y = -0.06;
        flake.x = Math.random();
      }
    }
  }

  // bounds { left, top, right, bottom } 근처의 눈만 그립니다.
  draw(ctx, width, height, bounds) {
    const alpha = ctx.globalAlpha;
    for (const flake of this.flakes) {
      const sway = Math.sin(this.time * flake.swaySpeed + flake.swayStart) * SWAY;
      const size = flake.size * height;
      const x = (flake.x + sway) * width;
      const y = flake.y * height;
      if (x - size > bounds.right || x + size < bounds.left) continue;
      if (y - size > bounds.bottom || y + size < bounds.top) continue;
      ctx.globalAlpha = alpha * flake.alpha;
      if (flake.spin) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(flake.swayStart + this.time * flake.spin);
        ctx.drawImage(flake.sprite, -size / 2, -size / 2, size, size);
        ctx.restore();
      } else {
        ctx.drawImage(flake.sprite, x - size / 2, y - size / 2, size, size);
      }
    }
    ctx.globalAlpha = alpha;
  }
}
