import { useRef, useState } from 'react';
import { Activity, Camera, Users, Clock, Gauge, AlertTriangle } from 'lucide-react';
import PoseDetection from './components/PoseDetection';
import StatsCard from './components/StatsCard';
import ActivityLog from './components/ActivityLog';
import FPSGraph from './components/FPSGraph';

function App() {
  const [isDetecting, setIsDetecting] = useState(false);
  const [currentActivity, setCurrentActivity] = useState('Standing');
  const [currentEmotion, setCurrentEmotion] = useState('Neutral');
  const [heartRiskAlert, setHeartRiskAlert] = useState(false);
  const [activityLog, setActivityLog] = useState<Array<{activity: string, timestamp: Date}>>([]);
  const [sessionStats, setSessionStats] = useState({
    totalDetections: 0,
    sessionDuration: 0,
    activities: {} as Record<string, number>
  });
  const [fpsHistory, setFpsHistory] = useState<number[]>([]);
  const [currentFps, setCurrentFps] = useState(0);
  const [fallAlert, setFallAlert] = useState(false);
  const lastStableActivityRef = useRef<string>('Standing');
  const audioContextRef = useRef<AudioContext | null>(null);
  const lastFallBuzzAtRef = useRef(0);
  const lastHeartRiskBuzzAtRef = useRef(0);

  const playAlertBuzz = () => {
    const AudioCtx = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!audioContextRef.current) {
      audioContextRef.current = new AudioCtx();
    }
    const context = audioContextRef.current;
    if (!context) return;

    const playTone = (startOffset: number) => {
      const oscillator = context.createOscillator();
      const gainNode = context.createGain();
      oscillator.type = 'square';
      oscillator.frequency.setValueAtTime(185, context.currentTime + startOffset);
      gainNode.gain.setValueAtTime(0.0001, context.currentTime + startOffset);
      gainNode.gain.exponentialRampToValueAtTime(0.2, context.currentTime + startOffset + 0.01);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + startOffset + 0.14);
      oscillator.connect(gainNode);
      gainNode.connect(context.destination);
      oscillator.start(context.currentTime + startOffset);
      oscillator.stop(context.currentTime + startOffset + 0.15);
    };

    void context.resume();
    // 3-second buzzer pattern (12 short beeps).
    for (let i = 0; i < 12; i += 1) {
      playTone(i * 0.25);
    }
  };

  const handleActivityDetected = (activity: string) => {
    setCurrentActivity(activity);
    const activityChanged = activity !== lastStableActivityRef.current;
    if (!activityChanged) {
      return;
    }

    lastStableActivityRef.current = activity;
    setActivityLog(prev => [{activity, timestamp: new Date()}, ...prev.slice(0, 9)]);

    if (activity === 'Fall Detected') {
      setFallAlert(true);
      const now = Date.now();
      if (now - lastFallBuzzAtRef.current > 3200) {
        playAlertBuzz();
        lastFallBuzzAtRef.current = now;
      }
      window.setTimeout(() => setFallAlert(false), 3500);
    }
    setSessionStats(prev => ({
      ...prev,
      totalDetections: prev.totalDetections + 1,
      activities: {
        ...prev.activities,
        [activity]: (prev.activities[activity] || 0) + 1
      }
    }));
  };

  const handleFpsUpdate = (fps: number) => {
    const roundedFps = Number(fps.toFixed(1));
    setCurrentFps(roundedFps);
    setFpsHistory((prev) => [...prev.slice(-59), roundedFps]);
  };

  const handleHeartRiskDetected = () => {
    const now = Date.now();
    setHeartRiskAlert(true);
    if (now - lastHeartRiskBuzzAtRef.current > 3200) {
      playAlertBuzz();
      lastHeartRiskBuzzAtRef.current = now;
    }
    window.setTimeout(() => setHeartRiskAlert(false), 4000);
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900">
      {fallAlert && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
          <div className="w-full max-w-md rounded-2xl border border-red-500 bg-slate-900 p-6 text-center shadow-2xl">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-red-500/20">
              <AlertTriangle className="h-7 w-7 text-red-400" />
            </div>
            <h2 className="mb-2 text-2xl font-bold text-red-300">Fall Detected</h2>
            <p className="mb-6 text-sm text-slate-300">
              Immediate attention required. Please check the person right now.
            </p>
            <button
              type="button"
              onClick={() => setFallAlert(false)}
              className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-red-700"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}
      {heartRiskAlert && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
          <div className="w-full max-w-md rounded-2xl border border-amber-500 bg-slate-900 p-6 text-center shadow-2xl">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-amber-500/20">
              <AlertTriangle className="h-7 w-7 text-amber-300" />
            </div>
            <h2 className="mb-2 text-2xl font-bold text-amber-300">Heart Risk Warning</h2>
            <p className="mb-6 text-sm text-slate-300">
              Hand-on-heart posture detected for 3 seconds. Check the person immediately.
            </p>
            <button
              type="button"
              onClick={() => setHeartRiskAlert(false)}
              className="rounded-lg bg-amber-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-amber-700"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}
      <div className="container mx-auto px-4 py-6">
        <header className="mb-8">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="p-3 bg-blue-600 rounded-xl">
                <Activity className="w-8 h-8 text-white" />
              </div>
              <div>
                <h1 className="text-3xl font-bold text-white">Human Activity Recognition</h1>
                <p className="text-slate-400 text-sm">Real-time pose detection with MediaPipe</p>
              </div>
            </div>
            <div className="flex items-center gap-2 px-4 py-2 bg-slate-800 rounded-lg border border-slate-700">
              <div className={`w-2 h-2 rounded-full ${isDetecting ? 'bg-green-500 animate-pulse' : 'bg-slate-600'}`} />
              <span className="text-slate-300 text-sm font-medium">
                {isDetecting ? 'Detecting' : 'Stopped'}
              </span>
            </div>
          </div>
        </header>

        {fallAlert && (
          <div className="mb-6 rounded-xl border border-red-500 bg-red-900/30 px-4 py-3">
            <p className="font-semibold text-red-300">Fall detected! Please check the person immediately.</p>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 mb-6">
          <StatsCard
            icon={<Camera className="w-5 h-5" />}
            title="Current Activity"
            value={currentActivity}
            color="blue"
          />
          <StatsCard
            icon={<Users className="w-5 h-5" />}
            title="Total Detections"
            value={sessionStats.totalDetections.toString()}
            color="green"
          />
          <StatsCard
            icon={<Clock className="w-5 h-5" />}
            title="Session Time"
            value={`${Math.floor(sessionStats.sessionDuration / 60)}m ${sessionStats.sessionDuration % 60}s`}
            color="purple"
          />
          <StatsCard
            icon={<Gauge className="w-5 h-5" />}
            title="Face Emotion"
            value={isDetecting ? currentEmotion : 'Neutral'}
            color="amber"
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2">
            <PoseDetection
              isDetecting={isDetecting}
              setIsDetecting={setIsDetecting}
              onActivityDetected={handleActivityDetected}
              onEmotionDetected={setCurrentEmotion}
              onHeartRiskDetected={handleHeartRiskDetected}
              onSessionUpdate={(duration) => setSessionStats(prev => ({...prev, sessionDuration: duration}))}
              onFpsUpdate={handleFpsUpdate}
            />
          </div>

          <div className="space-y-6">
            <FPSGraph values={fpsHistory} />
            <div className="bg-slate-800 rounded-xl p-6 border border-slate-700 shadow-xl">
              <h3 className="text-lg font-semibold text-white mb-3">Facial State</h3>
              <p className="text-2xl font-bold text-cyan-300">{isDetecting ? currentEmotion : 'Neutral'}</p>
              <p className="text-xs text-slate-400 mt-2">
                Based on MediaPipe face blendshapes (happy / sad / tension).
              </p>
              <p className="text-xs text-slate-500 mt-1">FPS: {isDetecting ? currentFps.toFixed(1) : '0.0'}</p>
            </div>
            <div className="bg-slate-800 rounded-xl p-6 border border-slate-700 shadow-xl">
              <h3 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
                <Activity className="w-5 h-5 text-blue-500" />
                Activity Distribution
              </h3>
              <div className="space-y-3">
                {sessionStats.totalDetections > 0 ? (
                  (() => {
                    const count = sessionStats.activities[currentActivity] || 0;
                    const percentage = sessionStats.totalDetections > 0
                      ? (count / sessionStats.totalDetections) * 100
                      : 0;
                    return (
                      <div key={currentActivity}>
                        <div className="flex justify-between text-sm mb-1">
                          <span className={currentActivity === 'Fall Detected' ? 'text-red-300 font-semibold' : 'text-slate-300'}>
                            {currentActivity}
                          </span>
                          <span className="text-slate-400">{count} ({percentage.toFixed(1)}%)</span>
                        </div>
                        <div className="w-full bg-slate-700 rounded-full h-2">
                          <div
                            className="bg-gradient-to-r from-blue-500 to-cyan-500 h-2 rounded-full transition-all duration-300"
                            style={{width: `${Math.max(4, percentage)}%`}}
                          />
                        </div>
                      </div>
                    );
                  })()
                ) : (
                  <p className="text-slate-400 text-sm text-center py-4">No activities detected yet</p>
                )}
              </div>
            </div>

            <ActivityLog activities={activityLog} />
          </div>
        </div>
      </div>
    </div>
  );
}

export default App;
