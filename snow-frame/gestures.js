// 주먹과 손짓을 알아보는 파일입니다.
// pose는 MediaPipe의 worldLandmarks(실제 크기의 3D 관절 21개)입니다.
// 화면 좌표와 달리 손이 카메라 쪽으로 기울어도 손가락 길이가 짧아 보이지 않습니다.

const WRIST = 0;
const MIDDLE_BASE = 9;
const FINGERS = [[6, 8], [10, 12], [14, 16], [18, 20]];  // 검지~새끼의 [가운데 마디, 끝]

const FIST_HOLD = 120;     // 주먹이 이만큼(밀리초) 이어져야 인정
const OPEN_HOLD = 100;     // 편 손이 이만큼 이어져야 인정
const LOST_AFTER = 1500;   // 주먹을 쥔 채 손이 사라지면 이만큼 기다렸다 취소

const SWIPE_TIME = 600;    // 이 시간 안에
const SWIPE_PALMS = 2.2;   // 손바닥 크기의 이 배수만큼 움직이면 손짓
const SWIPE_REST = 800;    // 한 번 넘긴 뒤 쉬는 시간

const dist3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

// 손목에서 손끝까지가 가운데 마디까지보다 얼마나 먼지. 굽히면 1보다 작아집니다.
function reach(pose, [middle, tip]) {
  return dist3(pose[WRIST], pose[tip]) / dist3(pose[WRIST], pose[middle]);
}

export const isFist = (pose) => FINGERS.every((finger) => reach(pose, finger) < 1);
export const isOpenPalm = (pose) => FINGERS.filter((finger) => reach(pose, finger) > 1.15).length >= 3;

// "주먹을 쥐었다 폈다"를 한 번의 신호로 바꿉니다.
export class FistWatcher {
  constructor() {
    this.reset();
  }

  reset() {
    this.closed = false;
    this.closedSince = null;
    this.openSince = null;
    this.lastFist = 0;
  }

  // 'closed'(쥠), 'opened'(폄), 'lost'(쥔 채 사라짐), null 중 하나를 돌려줍니다.
  observe(poses, now) {
    if (poses.some(isFist)) {
      this.closedSince ??= now;
      this.openSince = null;
      this.lastFist = now;
      if (!this.closed && now - this.closedSince >= FIST_HOLD) {
        this.closed = true;
        return 'closed';
      }
      return null;
    }

    if (!this.closed) {
      if (now - this.lastFist > 100) this.closedSince = null;
      return null;
    }

    if (poses.length === 0) {
      this.openSince = null;
      if (now - this.lastFist < LOST_AFTER) return null;
      this.reset();
      return 'lost';
    }

    this.openSince ??= now;
    if (now - this.openSince < OPEN_HOLD) return null;
    this.reset();
    return 'opened';
  }
}

// 편 손 하나가 오른쪽에서 왼쪽으로 빠르게 지나갔는지 봅니다.
export class SwipeWatcher {
  constructor() {
    this.trail = [];
    this.restUntil = 0;
  }

  // hands는 거울처럼 뒤집은 화면 좌표입니다. 손짓을 알아보면 true를 돌려줍니다.
  observe(hands, poses, now) {
    // 두 손이 보이면 네모를 만드는 중일 수 있으니 처음부터 다시 봅니다.
    if (hands.length > 1 || now < this.restUntil) {
      this.trail = [];
      return false;
    }
    this.trail = this.trail.filter((point) => now - point.time <= SWIPE_TIME);
    if (hands.length === 0) return false;

    const [hand] = hands;
    const current = {
      time: now,
      x: hand[MIDDLE_BASE].x,
      y: hand[MIDDLE_BASE].y,
      palm: Math.hypot(hand[WRIST].x - hand[MIDDLE_BASE].x, hand[WRIST].y - hand[MIDDLE_BASE].y),
      open: isOpenPalm(poses[0]),
    };
    this.trail.push(current);

    // 최근 자취에서 가장 오른쪽이었던 곳을 출발점으로 봅니다.
    const start = this.trail.reduce((right, point) => (point.x > right.x ? point : right));
    const moved = start.x - current.x;
    const palm = Math.max(...this.trail.map((point) => point.palm));
    const openCount = this.trail.filter((point) => point.open).length;
    if (moved < palm * SWIPE_PALMS) return false;
    if (Math.abs(current.y - start.y) > moved * 0.5) return false;
    if (openCount < this.trail.length * 0.6) return false;

    this.trail = [];
    this.restUntil = now + SWIPE_REST;
    return true;
  }
}
