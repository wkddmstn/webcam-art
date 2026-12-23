import { centerOf, drawBorder, drawMirrored, drawWinter, shortSide } from './look.js';
import { Photos } from './photos.js';
import { Snow } from './snow.js';
import { Studio } from './studio.js';

const VISION_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0';
const MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

const video = document.querySelector('#webcam');
const canvas = document.querySelector('#stage');
const ctx = canvas.getContext('2d');
const intro = document.querySelector('#intro');
const message = document.querySelector('#message');
const startButton = document.querySelector('#start');
const statusText = document.querySelector('#status');

const snow = new Snow();
const photos = new Photos();
const studio = new Studio({
  onShoot: (corners) => photos.shoot(video, snow, corners, Math.max(1, view.scale)),
  onDiscard: () => photos.discardLast(),
});
let landmarker = null;
let hands = [];
let view = { x: 0, y: 0, scale: 1 };
let showHands = false;    // D 키로 손 점과 속도 표시를 켜고 끕니다.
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

// 영상이 화면을 빈틈없이 채우도록 확대 배율과 위치를 정합니다.
function fitVideo() {
  const scale = Math.max(canvas.width / video.videoWidth, canvas.height / video.videoHeight);
  view = {
    scale,
    x: (canvas.width - video.videoWidth * scale) / 2,
    y: (canvas.height - video.videoHeight * scale) / 2,
  };
}

function loop(now) {
  requestAnimationFrame(loop);
  const elapsed = now - lastDraw;
  lastDraw = now;
  frameTime += (elapsed - frameTime) * 0.05;
  if (video.readyState < 2) return;

  // 웹캠에 새 장면이 들어왔을 때만 손을 찾습니다.
  if (video.currentTime !== lastVideoTime) {
    lastVideoTime = video.currentTime;
    const result = landmarker.detectForVideo(video, now);
    // 0~1로 나오는 좌표를 거울처럼 뒤집어 영상 픽셀 좌표로 바꿉니다.
    hands = result.landmarks.map((hand) => hand.map((p) => ({
      x: (1 - p.x) * video.videoWidth,
      y: p.y * video.videoHeight,
    })));
    studio.observe(hands, result.worldLandmarks, now);
  }
  // 탭을 바꿨다 돌아오면 elapsed가 아주 커지므로 제한합니다.
  const dt = Math.min(elapsed, 100);
  snow.update(dt);
  photos.update(dt);
  studio.update(dt, now);

  draw(now);
  showStatus(now);
}

function draw(now) {
  // 여기서부터는 영상 픽셀 좌표로 그리면 화면에 맞게 확대됩니다.
  fitVideo();
  ctx.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);

  const { corners, opacity } = studio.tracker;
  drawMirrored(ctx, video);
  if (corners) {
    // 네모 바깥을 살짝 어둡게 해서 안쪽이 돋보이게 합니다.
    ctx.fillStyle = `rgb(10 14 24 / ${28 * opacity}%)`;
    ctx.fillRect(0, 0, video.videoWidth, video.videoHeight);
  }
  photos.draw(ctx);
  if (corners) {
    ctx.globalAlpha = opacity;
    drawWinter(ctx, video, snow, corners);
    drawBorder(ctx, corners, studio.state === 'live' ? 0 : 1);
    ctx.globalAlpha = 1;
    drawCountdown(corners, studio.secondsLeft(now));
  }
  if (showHands) drawHands();
}

function drawCountdown(corners, seconds) {
  if (seconds <= 0) return;
  const center = centerOf(corners);
  const fresh = seconds % 1;   // 숫자가 막 바뀌었을 때 1에 가깝고 점점 0이 됩니다.
  ctx.save();
  ctx.translate(center.x, center.y);
  ctx.scale(0.85 + 0.25 * fresh, 0.85 + 0.25 * fresh);
  ctx.globalAlpha = 0.35 + 0.65 * fresh;
  ctx.fillStyle = '#fff';
  ctx.shadowColor = 'rgb(20 50 100 / 80%)';
  ctx.shadowBlur = 20;
  ctx.font = `700 ${shortSide(corners) * 0.5}px "Pretendard", "Malgun Gothic", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(Math.ceil(seconds), 0, 0);
  ctx.restore();
}

function drawHands() {
  ctx.fillStyle = 'rgb(255 255 255 / 80%)';
  for (const hand of hands) {
    for (const p of hand) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, video.videoHeight * 0.004, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function showStatus(now) {
  let text = guide(now);
  if (showHands) text += ` · 초당 ${Math.round(1000 / frameTime)}장`;
  if (statusText.textContent !== text) statusText.textContent = text;
}

function guide(now) {
  switch (studio.state) {
    case 'closing': return '이제 손을 펴 주세요';
    case 'locked': return '네모를 고정했어요. 주먹을 한 번 더 쥐었다 펴면 3초 뒤에 찍어요';
    case 'countdown': return `${Math.ceil(studio.secondsLeft(now))}초 뒤에 찍어요`;
  }
  if (studio.tracker.active) return '주먹을 쥐었다 펴면 네모가 고정돼요';
  if (photos.count) return '찰칵! 마음에 안 들면 한 손을 오른쪽에서 왼쪽으로 휙 넘겨 주세요';
  if (hands.length) return '양손의 엄지와 검지를 벌려 서로 마주 보게 해 주세요';
  return '두 손을 화면에 보여 주세요';
}
