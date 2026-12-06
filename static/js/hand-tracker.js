// Opens the laptop webcam with getUserMedia and finds hand landmarks with
// MediaPipe Hand Landmarker (runs in the browser, no images leave your PC).
import {
  HandLandmarker,
  FilesetResolver,
} from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs";

const WASM_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm";
const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

const CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20], [0, 17],
];

export class HandTracker {
  /**
   * @param {{video: HTMLVideoElement, canvas: HTMLCanvasElement,
   *          onFrame: (flat: number[]|null) => void}} opts
   * onFrame gets 63 numbers (x,y,z for 21 landmarks) or null when no hand.
   */
  constructor({ video, canvas, onFrame }) {
    this.video = video;
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.onFrame = onFrame;
    this.landmarker = null;
    this.stream = null;
    this.running = false;
    this.lastVideoTime = -1;
  }

  async _initModel() {
    if (this.landmarker) return;
    const fileset = await FilesetResolver.forVisionTasks(WASM_URL);
    const options = (delegate) => ({
      baseOptions: { modelAssetPath: MODEL_URL, delegate },
      runningMode: "VIDEO",
      numHands: 1,
      minHandDetectionConfidence: 0.6,
      minHandPresenceConfidence: 0.6,
      minTrackingConfidence: 0.5,
    });
    try {
      this.landmarker = await HandLandmarker.createFromOptions(fileset, options("GPU"));
    } catch (e) {
      this.landmarker = await HandLandmarker.createFromOptions(fileset, options("CPU"));
    }
  }

  async start(onStage = () => {}) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error("UNSUPPORTED");
    }
    onStage("camera");
    this.stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 960 }, height: { ideal: 720 }, facingMode: "user" },
      audio: false,
    });
    this.video.srcObject = this.stream;
    await this.video.play();
    onStage("model");
    try {
      await this._initModel();
    } catch (e) {
      this.stop();
      throw new Error("MODEL_LOAD");
    }
    this.running = true;
    this.lastVideoTime = -1;
    requestAnimationFrame(() => this._loop());
  }

  stop() {
    this.running = false;
    if (this.stream) this.stream.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.video.srcObject = null;
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  _loop() {
    if (!this.running) return;
    const v = this.video;
    if (v.readyState >= 2 && v.currentTime !== this.lastVideoTime) {
      this.lastVideoTime = v.currentTime;
      if (this.canvas.width !== v.videoWidth) {
        this.canvas.width = v.videoWidth;
        this.canvas.height = v.videoHeight;
      }
      const result = this.landmarker.detectForVideo(v, performance.now());
      const hand = result.landmarks && result.landmarks[0];
      this._draw(hand);
      this.onFrame(hand ? hand.flatMap((p) => [p.x, p.y, p.z]) : null);
    }
    requestAnimationFrame(() => this._loop());
  }

  _draw(hand) {
    const { ctx, canvas } = this;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!hand) return;
    const w = canvas.width, h = canvas.height;
    ctx.lineWidth = Math.max(2, w / 240);
    ctx.strokeStyle = "#5fd6c4";
    ctx.beginPath();
    for (const [a, b] of CONNECTIONS) {
      ctx.moveTo(hand[a].x * w, hand[a].y * h);
      ctx.lineTo(hand[b].x * w, hand[b].y * h);
    }
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    for (const p of hand) {
      ctx.beginPath();
      ctx.arc(p.x * w, p.y * h, Math.max(3, w / 190), 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

export function cameraErrorMessage(err) {
  const name = err && (err.name || err.message);
  switch (name) {
    case "NotAllowedError":
    case "PermissionDeniedError":
      return "Camera access is blocked. Click the camera icon in Chrome's address bar, choose Allow, then press Start camera again.";
    case "NotFoundError":
      return "No camera was found. Check that your webcam is connected and enabled.";
    case "NotReadableError":
      return "The camera is being used by another app (Zoom, Teams, another tab). Close it and try again.";
    case "UNSUPPORTED":
      return "This browser cannot open the camera here. Use Google Chrome and open the site at http://127.0.0.1:5000.";
    case "MODEL_LOAD":
      return "The hand-tracking model could not be downloaded. Check your internet connection and try again.";
    default:
      return "The camera could not be started (" + name + ").";
  }
}
