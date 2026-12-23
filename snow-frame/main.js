import { FrameTracker } from './frame.js';
import { Snow } from './snow.js';

const VISION_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0';
const MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

const video = document.querySelector('#webcam');
const canvas = document.querySelector('#stage');
const ctx = canvas.getContext('2d');
const intro = document.querySelector('#intro');
const message = document.querySelector('#message');
const startButton = document.querySelector('#start');
const statusText = document.querySelector('#status');

const tracker = new FrameTracker();
const snow = new Snow();
let landmarker = null;
let hands = [];
let showHands = true;     // D 키로 손 점과 속도 표시를 켜고 끕니다.
let lastVideoTime = -1;
let lastDraw = 0;
let frameTime = 16;       // 화면 한 장을 그리는 데 걸리는 평균 시간(밀리초)

startButton.addEventListener('click', start);

window.addEventListener('resize', fitCanvas);

window.addEventListener('keydown', (event) => {
  if (event.code === 'KeyD' && !event.repeat) showHands = !showHands;
});

async function start() {
  startButton.disabled = true;
  try {
    message.textContent = '웹캠을 켜는 중이에요. 브라우저가 물어보면 허용을 눌러 주세요.';
    await openWebcam();
    message.textContent = '손 인식 AI를 불러오는 중이에요. 처음에는 조금 걸려요.';
    landmarker ??= await loadLandmarker();
  } catch (error) {
    console.error(error);
    message.textContent = explain(error);
    video.srcObject?.getTracks().forEach((track) => track.stop());
    video.srcObject = null;
    startButton.disabled = false;
    startButton.textContent = '다시 시도하기';
    return;
  }

  intro.hidden = true;
  statusText.hidden = false;
  fitCanvas();
  lastDraw = performance.now();
  requestAnimationFrame(loop);
}

async function openWebcam() {
  if (!navigator.mediaDevices) throw new Error('insecure-page');
  video.srcObject = await navigator.mediaDevices.getUserMedia({
    video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
    audio: false,
  });
  await video.play();
}

async function loadLandmarker() {
  const { FilesetResolver, HandLandmarker } = await import(`${VISION_URL}/vision_bundle.mjs`);
  const files = await FilesetResolver.forVisionTasks(`${VISION_URL}/wasm`);
  const create = (delegate) => HandLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: MODEL_URL, delegate },
    runningMode: 'VIDEO',
    numHands: 2,
  });
  try {
    return await create('GPU');
  } catch (error) {
    console.warn('그래픽 카드를 쓸 수 없어 CPU로 실행합니다.', error);
    return create('CPU');
  }
}

function explain(error) {
  if (error.message === 'insecure-page') {
    return '이 주소에서는 웹캠을 쓸 수 없어요. VS Code의 Live Server로 열어 주세요.';
  }
  switch (error.name) {
    case 'NotAllowedError':
      return '웹캠이 차단되어 있어요. 주소창 왼쪽 아이콘에서 카메라를 허용한 뒤 다시 시도해 주세요.';
    case 'NotFoundError':
      return '웹캠을 찾지 못했어요. 연결을 확인한 뒤 다시 시도해 주세요.';
    case 'NotReadableError':
      return '웹캠을 켤 수 없어요. Zoom처럼 웹캠을 쓰는 다른 프로그램을 끄고 다시 시도해 주세요.';
    default:
      return '손 인식 AI를 불러오지 못했어요. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.';
  }
}

function fitCanvas() {
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(window.innerWidth * ratio);
  canvas.height = Math.round(window.innerHeight * ratio);
}

// 영상이 화면을 빈틈없이 채우도록 크기와 위치를 정합니다.
function videoArea() {
  const scale = Math.max(canvas.width / video.videoWidth, canvas.height / video.videoHeight);
  const width = video.videoWidth * scale;
  const height = video.videoHeight * scale;
  return { x: (canvas.width - width) / 2, y: (canvas.height - height) / 2, width, height };
}

function loop(now) {
  requestAnimationFrame(loop);
  const elapsed = now - lastDraw;
  lastDraw = now;
  frameTime += (elapsed - frameTime) * 0.05;
  if (video.readyState < 2) return;

  const area = videoArea();

  // 웹캠에 새 장면이 들어왔을 때만 손을 찾습니다.
  if (video.currentTime !== lastVideoTime) {
    lastVideoTime = video.currentTime;
    const result = landmarker.detectForVideo(video, now);
    // 0~1로 나오는 좌표를 거울처럼 뒤집어 화면 좌표로 바꿉니다.
    hands = result.landmarks.map((hand) => hand.map((p) => ({
      x: area.x + (1 - p.x) * area.width,
      y: area.y + p.y * area.height,
    })));
    tracker.observe(hands, now);
  }
  // 탭을 바꿨다 돌아오면 elapsed가 아주 커지므로 제한합니다.
  const dt = Math.min(elapsed, 100);
  tracker.update(dt);
  snow.update(dt);

  drawVideo(area);
  if (showHands) drawHands();
  drawFrame();
  showStatus();
}

function drawVideo(area) {
  ctx.save();
  ctx.translate(canvas.width, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(video, area.x, area.y, area.width, area.height);
  ctx.restore();
}

function drawHands() {
  ctx.fillStyle = 'rgb(255 255 255 / 80%)';
  const radius = canvas.height * 0.004;
  for (const hand of hands) {
    for (const p of hand) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawFrame() {
  if (!tracker.corners) return;
  const path = new Path2D();
  tracker.corners.forEach((p, i) => (i ? path.lineTo(p.x, p.y) : path.moveTo(p.x, p.y)));
  path.closePath();

  ctx.save();
  ctx.globalAlpha = tracker.opacity;

  // 네모 모양으로 오려 낸 안쪽에만 겨울을 그립니다.
  ctx.save();
  ctx.clip(path);
  ctx.fillStyle = 'rgb(28 58 98 / 42%)';   // 차가운 색을 깔아 흰 눈이 잘 보이게
  ctx.fill(path);
  const xs = tracker.corners.map((p) => p.x);
  const ys = tracker.corners.map((p) => p.y);
  snow.draw(ctx, canvas.width, canvas.height, {
    left: Math.min(...xs),
    right: Math.max(...xs),
    top: Math.min(...ys),
    bottom: Math.max(...ys),
  });
  ctx.restore();

  ctx.lineJoin = 'round';
  // 넓고 흐린 선 위에 가는 선을 겹쳐 빛나는 느낌을 냅니다.
  const thin = canvas.height * 0.005;
  ctx.strokeStyle = 'rgb(150 215 255 / 25%)';
  ctx.lineWidth = thin * 4;
  ctx.stroke(path);
  ctx.strokeStyle = '#f2faff';
  ctx.lineWidth = thin;
  ctx.stroke(path);
  ctx.restore();
}

function showStatus() {
  let text;
  if (tracker.active) text = '네모를 찾았어요!';
  else if (hands.length === 2) text = '양손의 엄지와 검지를 벌려 서로 마주 보게 해 주세요';
  else if (hands.length === 1) text = '한 손이 보여요. 다른 손도 보여 주세요';
  else text = '두 손을 화면에 보여 주세요';
  if (showHands) text += ` · 초당 ${Math.round(1000 / frameTime)}장`;
  if (statusText.textContent !== text) statusText.textContent = text;
}
