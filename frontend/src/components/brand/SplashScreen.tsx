import { useEffect, useRef, useState } from "react";

interface SplashScreenProps {
  onFinish: () => void;
}

export function SplashScreen({ onFinish }: SplashScreenProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [exiting, setExiting] = useState(false);
  const [showSkip, setShowSkip] = useState(false);
  const finishedRef = useRef(false);

  const triggerExit = () => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    setExiting(true);
    window.setTimeout(() => {
      onFinish();
    }, 600);
  };

  useEffect(() => {
    // Allow subtle skip option shortly after splash starts
    const skipTimer = window.setTimeout(() => setShowSkip(true), 1200);
    // Hard safety fallback in case video stalls or autoplay is blocked
    const fallbackTimer = window.setTimeout(() => triggerExit(), 4800);

    const videoEl = videoRef.current;
    if (videoEl) {
      const playPromise = videoEl.play();
      if (playPromise && typeof playPromise.catch === "function") {
        playPromise.catch(() => {
          // If browser blocks autoplay even muted, keep branding visible briefly then enter cleanly
          window.setTimeout(() => triggerExit(), 1100);
        });
      }
    }

    return () => {
      window.clearTimeout(skipTimer);
      window.clearTimeout(fallbackTimer);
    };
  }, []);

  return (
    <div
      className={`fixed inset-0 z-[99999] flex flex-col items-center justify-center bg-black text-white select-none transition-all duration-600 ease-out ${
        exiting ? "opacity-0 scale-[1.03] pointer-events-none" : "opacity-100 scale-100"
      }`}
      aria-label="Loading HostelDesk"
    >
      <div className="relative flex flex-col items-center justify-center w-full max-w-md sm:max-w-lg px-6">
        <video
          ref={videoRef}
          src="/logo_black.mp4"
          autoPlay
          muted
          playsInline
          preload="auto"
          onEnded={triggerExit}
          onError={triggerExit}
          className="w-full max-h-[68vh] object-contain rounded-2xl pointer-events-none"
        />

        <div className="mt-6 flex items-center gap-2 text-xs text-white/50 tracking-widest uppercase">
          <span className="inline-block w-1.5 h-1.5 rounded-full bg-[#EEFF2E] animate-pulse" />
          <span>Entering HostelDesk</span>
        </div>
      </div>

      {showSkip && !exiting && (
        <button
          type="button"
          onClick={triggerExit}
          className="absolute bottom-8 right-8 px-3.5 py-1.5 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-medium text-white/80 hover:text-white transition-all backdrop-blur-sm animate-in fade-in duration-300"
        >
          Skip
        </button>
      )}
    </div>
  );
}
