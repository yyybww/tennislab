import {resetWorkspace,indexClip,sync} from './workspace.js';
import {measure} from './geometry.js';
import {PoseLandmarker, FilesetResolver} from './vision_bundle.js';
Object.assign(window, {PoseLandmarker, FilesetResolver});
window.tennisAngles=(raw,width,height)=>{
  const right=measure(raw,{width,height,hand:'right'});
  return {right_elbow:right.elbow,left_elbow:measure(raw,{width,height,hand:'left'}).elbow,
    right_knee:right.rightKnee,left_knee:right.leftKnee,hip_shoulder_separation:right.alignment};
};
const $ = id => document.getElementById(id);
const video = document.querySelector('video');
const canvas = document.querySelector('canvas');
const ctx = canvas.getContext('2d');
// WebKit can expose a video texture before the first composited frame, especially after a file switch.
const frame = document.createElement('canvas');
const pixels = frame.getContext('2d', {alpha:false});
const controls = ['play','seek','speed'];
let selectedFile, objectURL, engine, busy = false, demoAvailable = false, demo = false;
let generation = 0, callback, lastFrame = -1;
const time = s => [Math.floor(s/60), Math.floor(s%60)].map(v=>String(v).padStart(2,'0')).join(':');
function status(message, ok=false) {
  $('status').textContent = message;
  $('status').toggleAttribute('data-ok',ok);
}
function clear() {
  canvas.hidden = true;
  ctx.clearRect(0,0,canvas.width,canvas.height);
}
async function loadEngine() {
  try {
    return await _getImageLandmarker();
  } catch (gpuError) {
    console.warn('GPU 不可用，切换到 CPU',gpuError);
    return PoseLandmarker.createFromOptions(await _getFileset(), {
      baseOptions:{modelAssetPath:_MODEL_URL,delegate:'CPU'},
      runningMode:'IMAGE',numPoses:5,minPoseDetectionConfidence:0.3,minPosePresenceConfidence:0.3
    });
  }
}
async function preview(t=video.currentTime) {
  if (!video.seeking && sync(t)) return;
  if (busy || !$('toggle').checked || video.readyState<2 || video.seeking || video.error) return;
  const token = generation;
  busy = true;
  try {
    if (!engine) {
      status('正在加载本地模型…');
      engine = await loadEngine();
    }
    if (token!==generation || !$('toggle').checked || video.seeking || video.readyState<2) return;
    clear();
    pixels.drawImage(video,0,0,frame.width,frame.height);
    const result = engine.detect(frame);
    if (result.landmarks.length!==1) {
      status(result.landmarks.length ? '检测到多人，请选择单人画面' : '未检测到人体');
      return;
    }
    const raw = result.landmarks[0];
    const points = poseToArray(raw).map((p,i) =>
      i>=11 && i<=28 && (i<=16 || i>=23) && raw[i].visibility>=0.6 &&
      p[0]>=0 && p[0]<=1 && p[1]>=0 && p[1]<=1 ? p : null);
    if (!POSE_CONNECTIONS.some(([a,b])=>points[a] && points[b])) {
      status('可见关节不足');
      return;
    }
    ctx.lineCap = 'round';
    ctx.shadowColor = '#111a';
    ctx.shadowBlur = 3;
    drawSkeleton(ctx,points,canvas.width,canvas.height,'#d4ff39',Math.max(2,canvas.height/230));
    canvas.hidden = false;
    status('已检测到单人骨骼',true);
  } catch (err) {
    clear();
    status('骨骼预览失败，请重新启动并检查模型');
    console.error(err);
  } finally {
    busy = false;
    if (token!==generation) void preview();
  }
}
function clock() {
  $('clock').textContent = time(video.currentTime);
  $('seek').value = video.currentTime;
}
function next(now, meta) {
  callback = null;
  if (video.paused || video.ended) return;
  clock();
  if (meta.mediaTime!==lastFrame) {
    lastFrame = meta.mediaTime;
    void preview(meta.mediaTime);
  }
  callback = video.requestVideoFrameCallback(next);
}
function reset(message) {
  generation++;
  resetWorkspace();
  video.pause();
  clear();
  $('placeholder').hidden = false;
  $('placeholder').textContent = message;
  $('clock').textContent = $('end').textContent = '--:--';
  $('size').textContent = $('duration').textContent = '—';
  $('seek').value = 0;
  for (const id of controls) $(id).disabled = true;
}
function openClip(file) {
  reset('正在打开视频…');
  selectedFile=file;
  demo = !file;
  $('sample').hidden = !demoAvailable || demo;
  $('credit').hidden = !demo;
  if (objectURL) URL.revokeObjectURL(objectURL);
  objectURL = file ? URL.createObjectURL(file) : null;
  $('filename').textContent = file?.name || '正手示例.mp4';
  status('正在读取画面…');
  video.src = objectURL || './demo.mp4';
  video.load();
}
video.onloadedmetadata = () => {
  const w = video.videoWidth, h = video.videoHeight;
  if (!w || !h || !Number.isFinite(video.duration) || video.duration<=0) {
    reset('视频没有可用的画面或时长，请更换文件');
    status('无法读取视频');
    return;
  }
  const scale = Math.min(1, 960/Math.max(w,h));
  canvas.width = frame.width = Math.round(w*scale);
  canvas.height = frame.height = Math.round(h*scale);
  $('size').textContent = w+' × '+h;
  $('duration').textContent = video.duration.toFixed(2)+' 秒';
  $('end').textContent = time(video.duration);
  $('seek').max = video.duration;
  $('placeholder').hidden = true;
  video.playbackRate = Number($('speed').value);
  for (const id of controls) $(id).disabled = false;
  void indexClip(selectedFile);
  if(demo) video.currentTime = 0.52;
  clock();
};
video.onloadeddata = () => {
  const token = generation;
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
    if (token===generation && video.paused) refreshStill();
  }));
};
video.onseeked = refreshStill;
function refreshStill() {
  clock();
  void preview();
};
video.onseeking = () => {
  clear();
  if ($('toggle').checked) status('正在定位画面…');
};
video.onerror = () => {
  reset('无法解码此视频，请尝试 H.264 编码的 MP4 文件');
  status('视频打开失败');
};
function playing(value) {
  $('play').setAttribute('aria-label',value?'暂停':'播放');
  $('symbol').setAttribute('d',value?'M6 4H9V20H6ZM15 4H18V20H15Z':'M6 3L21 12 6 21Z');
}
video.onplay = () => {
  playing(true);
  lastFrame = -1;
  if (video.requestVideoFrameCallback && callback==null) callback = video.requestVideoFrameCallback(next);
};
video.ontimeupdate = () => {
  if (video.readyState>=2) clock();
  if (!video.requestVideoFrameCallback && !video.paused) void preview();
};
video.onpause = () => {
  playing(false);
  if (callback!=null) video.cancelVideoFrameCallback(callback);
  callback = null;
  void preview();
};
$('play').onclick = () => video.paused ? video.play().catch(()=>status('无法播放视频')) : video.pause();
$('toggle').onchange = () => {
  clear();
  if (!$('toggle').checked) status('已关闭骨骼显示');
  else if (video.readyState>=2) void preview();
  else status('等待可用视频');
};
$('speed').onchange = () => {video.playbackRate=Number($('speed').value)};
$('seek').oninput = () => {clear();video.currentTime = Number($('seek').value)};
$('pick').onclick = () => $('file').click();
$('file').onchange = () => {
  if ($('file').files[0]) openClip($('file').files[0]);
  $('file').value = '';
};
$('sample').onclick = () => openClip(null);
document.ondragover = e=>e.preventDefault();
document.ondrop = e=>{
  e.preventDefault();
  if (e.dataTransfer.files.length) openClip(e.dataTransfer.files[0]);
};
demoAvailable = false;
if (demoAvailable && !generation) openClip(null);
else $('sample').hidden = !demoAvailable;
