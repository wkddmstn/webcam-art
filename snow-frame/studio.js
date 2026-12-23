// 사진관의 진행 순서를 맡는 파일입니다. 지금이 어느 단계인지 기억하고,
// 손동작에 따라 다음 단계로 넘깁니다. 그리는 일은 하지 않습니다.
//
//   live ──주먹──> closing ──폄──> locked ──주먹 쥐었다 폄──> countdown ──3초──> live
//   (네모 만들기)   (주먹 쥔 중)    (네모 고정)                 (타이머)      (사진 남음)

import { FrameTracker, findFrame } from './frame.js';
import { FistWatcher, SwipeWatcher } from './gestures.js';

const COUNTDOWN = 3000;

export class Studio {
  // onShoot(corners): 사진을 찍을 때, onDiscard(): 마지막 사진을 날릴 때 불립니다.
  constructor({ onShoot, onDiscard }) {
    this.onShoot = onShoot;
    this.onDiscard = onDiscard;
    this.tracker = new FrameTracker();
    this.fist = new FistWatcher();
    this.swipe = new SwipeWatcher();
    this.state = 'live';
    this.shootAt = 0;
    this.waitForRelease = false;
  }

  // 손 인식 결과가 새로 나올 때마다 부릅니다.
  observe(hands, poses, now) {
    const fist = this.fist.observe(poses, now);
    const swiped = this.swipe.observe(hands, poses, now);

    switch (this.state) {
      case 'live':
        if (this.waitForRelease) {
          // 방금 찍은 손 모양 그대로면 새 네모가 사진을 바로 덮으므로, 한 번 풀 때까지 기다립니다.
          if (!findFrame(hands)) this.waitForRelease = false;
          break;
        }
        this.tracker.observe(hands, now);
        if (fist === 'closed' && this.tracker.canFreeze(now)) {
          this.tracker.freeze(now);
          this.state = 'closing';
        } else if (swiped && !this.tracker.active) {
          this.onDiscard();
        }
        break;

      case 'closing':
        if (fist === 'opened') this.state = 'locked';
        if (fist === 'lost') this.release();
        break;

      case 'locked':
        if (fist === 'opened') {
          this.state = 'countdown';
          this.shootAt = now + COUNTDOWN;
        } else if (swiped) {
          this.release();
        }
        break;
    }
  }

  // 화면을 그릴 때마다 부릅니다.
  update(dt, now) {
    this.tracker.update(dt);
    if (this.state === 'countdown' && now >= this.shootAt) {
      this.onShoot(this.tracker.corners.map((p) => ({ ...p })));
      this.tracker.clear();
      this.release();
    }
  }

  // 고정한 네모를 놓고 처음 단계로 돌아갑니다.
  release() {
    this.tracker.active = false;
    this.fist.reset();
    this.state = 'live';
    this.waitForRelease = true;
  }

  // 남은 시간(초). 타이머가 돌지 않으면 0입니다.
  secondsLeft(now) {
    return this.state === 'countdown' ? Math.max(0, (this.shootAt - now) / 1000) : 0;
  }
}
