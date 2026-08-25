import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  PoseLandmarker,
  FaceLandmarker,
  FilesetResolver,
  DrawingUtils,
  type NormalizedLandmark,
  type Category
} from '@mediapipe/tasks-vision';
import { Play, Square, AlertCircle, Upload, Video, Camera } from 'lucide-react';
import { classifyActivity } from '../utils/activityClassifier';

const FACE_INDICES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const LEFT_HAND_INDICES = [15, 17, 19, 21];
const RIGHT_HAND_INDICES = [16, 18, 20, 22];

/** Blend raw landmark toward previous frame (lower = less jitter, more lag). */
const LANDMARK_BLEND = 0.28;
const LANDMARK_BLEND_LOW_VIS = 0.14;
const VISIBILITY_SOFT = 0.45;

function smoothLandmarks(
  previous: NormalizedLandmark[] | null,
  raw: NormalizedLandmark[]
): NormalizedLandmark[] {
  if (!previous || previous.length !== raw.length) {
    return raw.map((p) => ({ x: p.x, y: p.y, z: p.z, visibility: p.visibility }));
  }
  return raw.map((p, i) => {
    const q = previous[i];
    const blend = p.visibility < VISIBILITY_SOFT ? LANDMARK_BLEND_LOW_VIS : LANDMARK_BLEND;
    return {
      x: blend * p.x + (1 - blend) * q.x,
      y: blend * p.y + (1 - blend) * q.y,
      z: blend * p.z + (1 - blend) * q.z,
      visibility: p.visibility
    };
  });
}

interface PoseDetectionProps {
  isDetecting: boolean;
  setIsDetecting: (value: boolean) => void;
  onActivityDetected: (activity: string) => void;
  onEmotionDetected: (emotion: string) => void;
  onHeartRiskDetected: () => void;
  onSessionUpdate: (duration: number) => void;
  onFpsUpdate: (fps: number) => void;
}

export default function PoseDetection({
  isDetecting,
  setIsDetecting,
  onActivityDetected,
  onEmotionDetected,
  onHeartRiskDetected,
  onSessionUpdate,
  onFpsUpdate
}: PoseDetectionProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const poseLandmarkerRef = useRef<PoseLandmarker | null>(null);
  const faceLandmarkerRef = useRef<FaceLandmarker | null>(null);
  const animationFrameRef = useRef<number>();
  const sessionStartRef = useRef<number>(0);
  const lastFrameTimeRef = useRef<number>(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const uploadedVideoUrlRef = useRef<string | null>(null);
  const activityWindowRef = useRef<string[]>([]);
  const stableActivityRef = useRef<string>('Standing');
  const candidateActivityRef = useRef<string>('Standing');
  const candidateCountRef = useRef(0);
  const [error, setError] = useState<string>('');
  const [isLoading, setIsLoading] = useState(false);
  const [sourceMode, setSourceMode] = useState<'camera' | 'upload'>('camera');
  const [videoLabel, setVideoLabel] = useState<string>('');
  const audioContextRef = useRef<AudioContext | null>(null);
  /** Bumps on effect cleanup so in-flight getUserMedia cannot attach after Stop / StrictMode remount. */
  const mediaSessionIdRef = useRef(0);
  const isDetectingRef = useRef(isDetecting);
  isDetectingRef.current = isDetecting;
  const smoothedLandmarksRef = useRef<NormalizedLandmark[] | null>(null);
  const emotionWindowRef = useRef<string[]>([]);
  const handOnHeartStartRef = useRef<number | null>(null);
  const heartRiskTriggeredRef = useRef(false);

  const playAlertBuzz = () => {
    const AudioCtx = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!audioContextRef.current) {
      audioContextRef.current = new AudioCtx();
    }
    const context = audioContextRef.current;
    if (!context) return;

    void context.resume();

    const playTone = (startOffset: number) => {
      const oscillator = context.createOscillator();
      const gainNode = context.createGain();
      oscillator.type = 'sawtooth';
      oscillator.frequency.setValueAtTime(210, context.currentTime + startOffset);
      gainNode.gain.setValueAtTime(0.0001, context.currentTime + startOffset);
      gainNode.gain.exponentialRampToValueAtTime(0.16, context.currentTime + startOffset + 0.01);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + startOffset + 0.14);
      oscillator.connect(gainNode);
      gainNode.connect(context.destination);
      oscillator.start(context.currentTime + startOffset);
      oscillator.stop(context.currentTime + startOffset + 0.15);
    };

    // 3-second buzzer pattern for alert errors.
    for (let i = 0; i < 12; i += 1) {
      playTone(i * 0.25);
    }
  };

  const getBlendshapeScore = (categories: Category[], name: string) =>
    categories.find((item) => item.categoryName === name)?.score ?? 0;

  const classifyEmotionFromBlendshapes = (categories: Category[]): string => {
    const smile =
      (getBlendshapeScore(categories, 'mouthSmileLeft') +
        getBlendshapeScore(categories, 'mouthSmileRight')) /
      2;
    const frown =
      (getBlendshapeScore(categories, 'mouthFrownLeft') +
        getBlendshapeScore(categories, 'mouthFrownRight')) /
      2;
    const innerBrowUp = getBlendshapeScore(categories, 'browInnerUp');
    const browDown =
      (getBlendshapeScore(categories, 'browDownLeft') +
        getBlendshapeScore(categories, 'browDownRight')) /
      2;
    const jawTense = getBlendshapeScore(categories, 'jawForward');
    const lipPress =
      (getBlendshapeScore(categories, 'mouthPressLeft') +
        getBlendshapeScore(categories, 'mouthPressRight')) /
      2;
    const eyeSquint =
      (getBlendshapeScore(categories, 'eyeSquintLeft') +
        getBlendshapeScore(categories, 'eyeSquintRight')) /
      2;

    if (smile > 0.35 && smile > frown + 0.08) {
      return 'Happy';
    }
    if (frown > 0.3 && innerBrowUp > 0.18) {
      return 'Sad';
    }
    if (browDown > 0.28 || lipPress > 0.32 || jawTense > 0.25 || eyeSquint > 0.35) {
      return 'Tension';
    }
    return 'Neutral';
  };

  const getSmoothedEmotion = (emotion: string): string => {
    emotionWindowRef.current.push(emotion);
    if (emotionWindowRef.current.length > 9) {
      emotionWindowRef.current.shift();
    }

    const counts = emotionWindowRef.current.reduce<Record<string, number>>((acc, label) => {
      acc[label] = (acc[label] || 0) + 1;
      return acc;
    }, {});

    return Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? emotion;
  };

  const detectHandOnHeart = (landmarks: NormalizedLandmark[]) => {
    const leftShoulder = landmarks[11];
    const rightShoulder = landmarks[12];
    const leftWrist = landmarks[15];
    const rightWrist = landmarks[16];
    const leftHip = landmarks[23];
    const rightHip = landmarks[24];

    if (!leftShoulder || !rightShoulder || !leftWrist || !rightWrist || !leftHip || !rightHip) {
      handOnHeartStartRef.current = null;
      heartRiskTriggeredRef.current = false;
      return;
    }

    const chestX = (leftShoulder.x + rightShoulder.x) / 2;
    const chestY = (leftShoulder.y + rightShoulder.y) / 2;
    const shoulderWidth = Math.abs(leftShoulder.x - rightShoulder.x);
    const torsoHeight = Math.abs(((leftHip.y + rightHip.y) / 2) - chestY);
    const heartZoneHalfWidth = Math.max(shoulderWidth * 0.35, 0.045);
    const heartZoneHalfHeight = Math.max(torsoHeight * 0.35, 0.06);

    const isWristInHeartZone = (wrist: NormalizedLandmark) =>
      Math.abs(wrist.x - chestX) <= heartZoneHalfWidth &&
      Math.abs(wrist.y - chestY) <= heartZoneHalfHeight &&
      (wrist.visibility ?? 1) > 0.45;

    const touchingHeart = isWristInHeartZone(leftWrist) || isWristInHeartZone(rightWrist);
    const now = Date.now();

    if (!touchingHeart) {
      handOnHeartStartRef.current = null;
      heartRiskTriggeredRef.current = false;
      return;
    }

    if (handOnHeartStartRef.current === null) {
      handOnHeartStartRef.current = now;
      return;
    }

    const holdMs = now - handOnHeartStartRef.current;
    if (holdMs >= 3000 && !heartRiskTriggeredRef.current) {
      heartRiskTriggeredRef.current = true;
      onHeartRiskDetected();
    }
  };

  const startProcessing = () => {
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
    }
    sessionStartRef.current = Date.now();
    lastFrameTimeRef.current = performance.now();
    activityWindowRef.current = [];
    stableActivityRef.current = 'Standing';
    candidateActivityRef.current = 'Standing';
    candidateCountRef.current = 0;
    smoothedLandmarksRef.current = null;
    emotionWindowRef.current = [];
    handOnHeartStartRef.current = null;
    heartRiskTriggeredRef.current = false;
    onEmotionDetected('Neutral');
    detectPose();
  };

  useEffect(() => {
    let mounted = true;

    const initializePoseLandmarker = async () => {
      try {
        setIsLoading(true);
        const vision = await FilesetResolver.forVisionTasks(
          'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm'
        );

        const poseLandmarker = await PoseLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath:
              'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task',
            delegate: 'CPU'
          },
          runningMode: 'VIDEO',
          numPoses: 1,
          minPoseDetectionConfidence: 0.5,
          minPosePresenceConfidence: 0.5,
          minTrackingConfidence: 0.55
        });
        const faceLandmarker = await FaceLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath:
              'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
            delegate: 'CPU'
          },
          runningMode: 'VIDEO',
          numFaces: 1,
          minFaceDetectionConfidence: 0.5,
          minFacePresenceConfidence: 0.5,
          minTrackingConfidence: 0.55,
          outputFaceBlendshapes: true
        });

        if (mounted) {
          poseLandmarkerRef.current = poseLandmarker;
          faceLandmarkerRef.current = faceLandmarker;
          setIsLoading(false);
        }
      } catch (err) {
        if (mounted) {
          setError('Failed to initialize pose detection: ' + (err as Error).message);
          setIsLoading(false);
        }
      }
    };

    initializePoseLandmarker();

    return () => {
      mounted = false;
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, []);

  const startCamera = async (sessionId: number) => {
    try {
      setError('');
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 1280 },
          height: { ideal: 720 }
        }
      });

      if (sessionId !== mediaSessionIdRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        const playPromise = videoRef.current.play();
        if (playPromise) {
          playPromise.catch(() => {
            if (sessionId !== mediaSessionIdRef.current) return;
            setError('Unable to start camera playback.');
            setIsDetecting(false);
          });
        }
        // Start immediately; loop waits until video dimensions are ready.
        startProcessing();
      }
    } catch (err) {
      if (sessionId !== mediaSessionIdRef.current) return;
      if (err instanceof DOMException && err.name === 'NotAllowedError') {
        setError('Camera access denied. Please allow camera permissions for this site.');
      } else if (err instanceof DOMException && err.name === 'NotFoundError') {
        setError('No camera found. Connect a webcam or enable it in system settings.');
      } else if (
        err instanceof DOMException &&
        (err.name === 'OverconstrainedError' || err.name === 'ConstraintNotSatisfiedError')
      ) {
        setError('Camera could not use the requested settings. Close other apps using the camera and try again.');
      } else {
        const message = err instanceof Error ? err.message : String(err);
        setError(`Camera error: ${message}`);
      }
      setIsDetecting(false);
    }
  };

  const startUploadedVideo = () => {
    if (!videoRef.current) return;
    if (!videoRef.current.src) {
      setError('Please upload a video first.');
      setIsDetecting(false);
      return;
    }

    videoRef.current.currentTime = 0;
    const playPromise = videoRef.current.play();
    if (playPromise) {
      playPromise.catch(() => {
        setError('Unable to play uploaded video.');
        setIsDetecting(false);
      });
    }
    // Start immediately; loop waits until video dimensions are ready.
    startProcessing();
  };

  const stopCamera = () => {
    if (videoRef.current && videoRef.current.srcObject) {
      const stream = videoRef.current.srcObject as MediaStream;
      stream.getTracks().forEach(track => track.stop());
      videoRef.current.srcObject = null;
    }
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
    }
    lastFrameTimeRef.current = 0;
    activityWindowRef.current = [];
    stableActivityRef.current = 'Standing';
    candidateActivityRef.current = 'Standing';
    candidateCountRef.current = 0;
    onFpsUpdate(0);
    smoothedLandmarksRef.current = null;
    emotionWindowRef.current = [];
    handOnHeartStartRef.current = null;
    heartRiskTriggeredRef.current = false;
    onEmotionDetected('Neutral');

    if (videoRef.current && sourceMode === 'upload') {
      videoRef.current.pause();
      videoRef.current.currentTime = 0;
    }

    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    }
  };

  const detectPose = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    const poseLandmarker = poseLandmarkerRef.current;
    const faceLandmarker = faceLandmarkerRef.current;

    if (!video || !canvas || !poseLandmarker || !isDetectingRef.current) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const detect = async () => {
      if (!isDetectingRef.current || !video.videoWidth) {
        animationFrameRef.current = requestAnimationFrame(detect);
        return;
      }

      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;

      const startTimeMs = performance.now();
      const delta = startTimeMs - lastFrameTimeRef.current;
      lastFrameTimeRef.current = startTimeMs;
      if (delta > 0) {
        onFpsUpdate(1000 / delta);
      }
      const results = poseLandmarker.detectForVideo(video, startTimeMs);
      const faceResults = faceLandmarker?.detectForVideo(video, startTimeMs);

      ctx.save();
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      if (results.landmarks && results.landmarks.length > 0) {
        const drawingUtils = new DrawingUtils(ctx);

        for (const rawLandmarks of results.landmarks) {
          const landmarks = smoothLandmarks(smoothedLandmarksRef.current, rawLandmarks);
          smoothedLandmarksRef.current = landmarks;

          drawingUtils.drawLandmarks(landmarks, {
            radius: 4,
            color: '#00FF00',
            fillColor: '#FF0000'
          });
          drawingUtils.drawConnectors(
            landmarks,
            PoseLandmarker.POSE_CONNECTIONS,
            { color: '#00FFFF', lineWidth: 3 }
          );
          FACE_INDICES.forEach((index) => {
            const point = landmarks[index];
            if (!point) return;
            ctx.beginPath();
            ctx.arc(point.x * canvas.width, point.y * canvas.height, 4, 0, 2 * Math.PI);
            ctx.fillStyle = '#facc15';
            ctx.fill();
          });
          LEFT_HAND_INDICES.forEach((index) => {
            const point = landmarks[index];
            if (!point) return;
            ctx.beginPath();
            ctx.arc(point.x * canvas.width, point.y * canvas.height, 5, 0, 2 * Math.PI);
            ctx.fillStyle = '#4ade80';
            ctx.fill();
          });
          RIGHT_HAND_INDICES.forEach((index) => {
            const point = landmarks[index];
            if (!point) return;
            ctx.beginPath();
            ctx.arc(point.x * canvas.width, point.y * canvas.height, 5, 0, 2 * Math.PI);
            ctx.fillStyle = '#f97316';
            ctx.fill();
          });

          ctx.font = '12px sans-serif';
          ctx.fillStyle = '#facc15';
          const nosePoint = landmarks[0];
          if (nosePoint) {
            ctx.fillText('Face', nosePoint.x * canvas.width + 8, nosePoint.y * canvas.height - 8);
          }
          const leftWristPoint = landmarks[15];
          if (leftWristPoint) {
            ctx.fillStyle = '#4ade80';
            ctx.fillText('Left hand', leftWristPoint.x * canvas.width + 8, leftWristPoint.y * canvas.height - 8);
          }
          const rightWristPoint = landmarks[16];
          if (rightWristPoint) {
            ctx.fillStyle = '#f97316';
            ctx.fillText('Right hand', rightWristPoint.x * canvas.width + 8, rightWristPoint.y * canvas.height - 8);
          }

          const activity = classifyActivity(landmarks);
          detectHandOnHeart(landmarks);
          activityWindowRef.current.push(activity);
          if (activityWindowRef.current.length > 7) {
            activityWindowRef.current.shift();
          }

          const counts = activityWindowRef.current.reduce<Record<string, number>>((acc, label) => {
            acc[label] = (acc[label] || 0) + 1;
            return acc;
          }, {});

          const smoothedActivity = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? activity;
          const stableActivity = stableActivityRef.current;

          if (smoothedActivity === 'Fall Detected') {
            stableActivityRef.current = smoothedActivity;
            candidateActivityRef.current = smoothedActivity;
            candidateCountRef.current = 0;
            onActivityDetected(smoothedActivity);
            continue;
          }

          if (smoothedActivity === stableActivity) {
            candidateActivityRef.current = smoothedActivity;
            candidateCountRef.current = 0;
            onActivityDetected(stableActivity);
            continue;
          }

          if (candidateActivityRef.current === smoothedActivity) {
            candidateCountRef.current += 1;
          } else {
            candidateActivityRef.current = smoothedActivity;
            candidateCountRef.current = 1;
          }

          const requiredStableFrames: Record<string, number> = {
            Sitting: 3,
            Standing: 3,
            Bending: 4,
            Walking: 5,
            Waving: 5,
            Squatting: 4,
            'Standing (Arms Raised)': 4
          };
          const threshold = requiredStableFrames[smoothedActivity] ?? 4;

          if (candidateCountRef.current >= threshold) {
            stableActivityRef.current = smoothedActivity;
            candidateCountRef.current = 0;
          }

          onActivityDetected(stableActivityRef.current);
        }
      }

      if (faceResults && faceResults.faceLandmarks.length > 0) {
        const drawingUtils = new DrawingUtils(ctx);
        for (const face of faceResults.faceLandmarks) {
          drawingUtils.drawConnectors(face, FaceLandmarker.FACE_LANDMARKS_TESSELATION, {
            color: '#fde047',
            lineWidth: 1
          });
          drawingUtils.drawConnectors(face, FaceLandmarker.FACE_LANDMARKS_FACE_OVAL, {
            color: '#f59e0b',
            lineWidth: 2
          });
        }
      }

      if (faceResults && faceResults.faceBlendshapes.length > 0) {
        const dominantEmotion = classifyEmotionFromBlendshapes(faceResults.faceBlendshapes[0].categories);
        onEmotionDetected(getSmoothedEmotion(dominantEmotion));
      } else {
        onEmotionDetected(getSmoothedEmotion('Neutral'));
      }

      ctx.restore();

      const elapsed = Math.floor((Date.now() - sessionStartRef.current) / 1000);
      onSessionUpdate(elapsed);

      animationFrameRef.current = requestAnimationFrame(detect);
    };

    detect();
  };

  useEffect(() => {
    if (!isDetecting) {
      stopCamera();
      return;
    }

    const sessionId = ++mediaSessionIdRef.current;
    if (sourceMode === 'camera') {
      void startCamera(sessionId);
    } else {
      startUploadedVideo();
    }

    return () => {
      mediaSessionIdRef.current += 1;
      stopCamera();
    };
  }, [isDetecting, sourceMode]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const handleLoadedData = () => {
      if (!isDetectingRef.current) return;
      startProcessing();
    };

    const handleEnded = () => {
      setIsDetecting(false);
    };

    video.addEventListener('loadeddata', handleLoadedData);
    video.addEventListener('ended', handleEnded);

    return () => {
      video.removeEventListener('loadeddata', handleLoadedData);
      video.removeEventListener('ended', handleEnded);
    };
  }, [isDetecting]);

  useEffect(() => {
    return () => {
      if (uploadedVideoUrlRef.current) {
        URL.revokeObjectURL(uploadedVideoUrlRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (error) {
      playAlertBuzz();
    }
  }, [error]);

  const handleVideoUpload = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (uploadedVideoUrlRef.current) {
      URL.revokeObjectURL(uploadedVideoUrlRef.current);
    }

    const objectUrl = URL.createObjectURL(file);
    uploadedVideoUrlRef.current = objectUrl;
    setVideoLabel(file.name);
    setSourceMode('upload');
    setError('');

    if (videoRef.current) {
      videoRef.current.srcObject = null;
      videoRef.current.src = objectUrl;
      videoRef.current.load();
    }
  };

  const handleModeChange = (mode: 'camera' | 'upload') => {
    if (isDetecting) {
      setIsDetecting(false);
    }
    setError('');
    setSourceMode(mode);
  };

  const handleToggle = () => {
    if (!poseLandmarkerRef.current && !isDetecting) {
      setError('Pose detection model is still loading...');
      return;
    }
    if (sourceMode === 'upload' && !videoRef.current?.src && !isDetecting) {
      setError('Upload a video before starting detection.');
      return;
    }
    setIsDetecting(!isDetecting);
  };

  return (
    <div className="bg-slate-800 rounded-xl p-6 border border-slate-700 shadow-xl">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-xl font-semibold text-white">Live Detection</h2>
        <button
          onClick={handleToggle}
          disabled={isLoading}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-all ${
            isDetecting
              ? 'bg-red-600 hover:bg-red-700 text-white'
              : 'bg-blue-600 hover:bg-blue-700 text-white'
          } disabled:opacity-50 disabled:cursor-not-allowed`}
        >
          {isDetecting ? (
            <>
              <Square className="w-4 h-4" />
              Stop
            </>
          ) : (
            <>
              <Play className="w-4 h-4" />
              {isLoading ? 'Loading...' : 'Start'}
            </>
          )}
        </button>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => handleModeChange('camera')}
          className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm transition-colors ${
            sourceMode === 'camera'
              ? 'bg-cyan-600 text-white'
              : 'bg-slate-900 text-slate-300 hover:bg-slate-700'
          }`}
        >
          <Camera className="h-4 w-4" />
          Camera
        </button>
        <button
          type="button"
          onClick={() => handleModeChange('upload')}
          className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm transition-colors ${
            sourceMode === 'upload'
              ? 'bg-cyan-600 text-white'
              : 'bg-slate-900 text-slate-300 hover:bg-slate-700'
          }`}
        >
          <Video className="h-4 w-4" />
          Upload Video
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="video/*,.mp4,.mov,.webm,.avi"
          onChange={handleVideoUpload}
          className="hidden"
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="flex items-center gap-2 rounded-lg bg-slate-900 px-3 py-2 text-sm text-slate-200 transition-colors hover:bg-slate-700"
        >
          <Upload className="h-4 w-4" />
          Select Video
        </button>
        {videoLabel && (
          <span className="truncate rounded bg-slate-900 px-3 py-2 text-xs text-slate-400">
            {videoLabel}
          </span>
        )}
      </div>

      {error && (
        <div className="mb-4 p-3 bg-red-900/30 border border-red-500 rounded-lg flex items-center gap-2">
          <AlertCircle className="w-5 h-5 text-red-400" />
          <p className="text-red-300 text-sm">{error}</p>
        </div>
      )}

      <div className="relative bg-slate-900 rounded-lg overflow-hidden aspect-video">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          controls={sourceMode === 'upload'}
          className="absolute inset-0 w-full h-full object-cover"
          style={{ display: isDetecting ? 'block' : 'none' }}
        />
        <canvas
          ref={canvasRef}
          className="absolute inset-0 w-full h-full"
          style={{ display: isDetecting ? 'block' : 'none' }}
        />
        {!isDetecting && (
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="text-center">
              <Play className="w-16 h-16 text-slate-600 mx-auto mb-3" />
              <p className="text-slate-400">
                {sourceMode === 'camera'
                  ? 'Click Start to begin camera detection'
                  : 'Select a video and click Start to analyze each frame'}
              </p>
            </div>
          </div>
        )}
      </div>

      <div className="mt-4 p-3 bg-slate-900 rounded-lg">
        <p className="text-slate-400 text-sm">
          <span className="font-semibold text-slate-300">Tip:</span> Make sure you are visible in the camera frame for accurate pose detection
        </p>
      </div>
    </div>
  );
}
