import React from 'react';
import {
  AbsoluteFill,
  Audio,
  OffthreadVideo,
  Sequence,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import {TransitionSeries, linearTiming} from '@remotion/transitions';
import {fade} from '@remotion/transitions/fade';
import {slide} from '@remotion/transitions/slide';
import {wipe} from '@remotion/transitions/wipe';

export const FPS = 30;
const T_DUR = 14; // ~0.46s smooth transition

// Scene durations in frames (30 fps)
const D_INTRO = 84;        // 2.8s
const D_GREET = 324;       // 10.8s (src 0.2 -> 11.0)
const D_TIMELAPSE = 411;   // 13.7s (src 11.0 -> 41.2 @ 2.2x)
const D_REVEAL = 279;      // 9.3s  (src 42.2 -> 51.5)
const D_CLOSEUP = 132;     // 4.4s  (src 61.4 -> 65.8)
const D_BAG = 126;         // 4.2s  (src 66.8 -> 71.0)
const D_GIFT1 = 300;       // 10.0s (src 77.5 -> 87.5)
const D_GIFT2 = 414;       // 13.8s (src 107.2 -> 121.0)
const D_GIFT3 = 540;       // 18.0s (src 125.5 -> 143.5)
const D_WAVE = 495;        // 16.5s (src 150.0 -> 166.5)
const D_OUTRO = 105;       // 3.5s

// 11 scenes, 10 transitions of T_DUR frames
export const TOTAL_DURATION_FRAMES =
  D_INTRO + D_GREET + D_TIMELAPSE + D_REVEAL + D_CLOSEUP + D_BAG +
  D_GIFT1 + D_GIFT2 + D_GIFT3 + D_WAVE + D_OUTRO - 10 * T_DUR;

const FONT_STACK = "'Segoe UI', 'Arial', sans-serif";

// --- Decorative Top Festive Fairy Lights ---
const FairyLights: React.FC = () => {
  const frame = useCurrentFrame();
  const colors = ['#FFD166', '#EF476F', '#06D6A0', '#72EFDD', '#FF9F1C'];
  const bulbs = Array.from({length: 15}, (_, i) => i);
  return (
    <svg
      width={1280}
      height={70}
      style={{position: 'absolute', top: 0, left: 0, pointerEvents: 'none', zIndex: 30}}
    >
      <path
        d="M 0 10 Q 160 36 320 14 T 640 16 T 960 14 T 1280 12"
        stroke="rgba(35,25,20,0.65)"
        strokeWidth={2.5}
        fill="none"
      />
      {bulbs.map((i) => {
        const x = 44 + i * 85;
        const y = 18 + Math.sin(i * 1.1) * 8;
        const glow = 0.55 + 0.45 * Math.sin(frame * 0.14 + i * 1.3);
        const col = colors[i % colors.length];
        return (
          <g key={i}>
            <circle cx={x} cy={y} r={14} fill={col} opacity={glow * 0.28} />
            <circle cx={x} cy={y} r={5.5} fill={col} opacity={0.75 + glow * 0.25} />
            <circle cx={x - 1.5} cy={y - 1.5} r={1.8} fill="#FFFFFF" opacity={0.85} />
          </g>
        );
      })}
    </svg>
  );
};

// --- Crisp Vector Falling Snowflakes ---
const SnowOverlay: React.FC = () => {
  const frame = useCurrentFrame();
  const flakes = React.useMemo(() => {
    const arr = [];
    for (let i = 0; i < 38; i++) {
      const seed = (i * 9301 + 49297) % 233280;
      const r1 = seed / 233280;
      const r2 = ((seed * 3 + 17) % 233280) / 233280;
      const r3 = ((seed * 7 + 31) % 233280) / 233280;
      arr.push({
        x0: r1 * 1280,
        y0: r2 * 720,
        size: 3 + r3 * 6.5,
        speed: 1.1 + r3 * 1.9,
        sway: 14 + r1 * 24,
        phase: r2 * Math.PI * 2,
        opacity: 0.25 + r3 * 0.42,
        warm: i % 4 === 0,
      });
    }
    return arr;
  }, []);

  return (
    <AbsoluteFill style={{pointerEvents: 'none', zIndex: 25, overflow: 'hidden'}}>
      <svg width={1280} height={720}>
        {flakes.map((fl, i) => {
          const y = (fl.y0 + frame * fl.speed) % 740 - 10;
          const x = fl.x0 + Math.sin(frame * 0.035 + fl.phase) * fl.sway;
          return (
            <circle
              key={i}
              cx={x}
              cy={y}
              r={fl.size}
              fill={fl.warm ? '#FFE5A3' : '#FFFFFF'}
              opacity={fl.opacity}
            />
          );
        })}
      </svg>
    </AbsoluteFill>
  );
};

// --- Radial Sparkle Burst on Gift Reveals ---
const SparkleBurst: React.FC<{x: number; y: number; color: string}> = ({x, y, color}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const prog = spring({frame, fps, config: {damping: 14, stiffness: 120}});
  const opacity = interpolate(frame, [0, 6, 26], [0, 1, 0], {extrapolateRight: 'clamp'});
  const rays = Array.from({length: 10}, (_, i) => i);
  return (
    <svg
      width={240}
      height={240}
      style={{
        position: 'absolute',
        left: x - 120,
        top: y - 120,
        pointerEvents: 'none',
        zIndex: 28,
        opacity,
      }}
    >
      {rays.map((i) => {
        const ang = (i * Math.PI * 2) / rays.length;
        const dist = 20 + prog * 72;
        const px = 120 + Math.cos(ang) * dist;
        const py = 120 + Math.sin(ang) * dist;
        const r = i % 2 === 0 ? 7 : 4.5;
        return <circle key={i} cx={px} cy={py} r={r * (1 - prog * 0.35)} fill={i % 2 === 0 ? color : '#FFF7D6'} />;
      })}
    </svg>
  );
};

// --- Kinetic Viral Caption Pill (CapCut / MrBeast style) ---
const KineticCaption: React.FC<{
  words: string[];
  highlightIndex: number;
  emoji?: string;
  accent?: string;
  durationFrames: number;
}> = ({words, highlightIndex, emoji, accent = '#FFD166', durationFrames}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const enter = spring({frame, fps, config: {damping: 11, stiffness: 210, mass: 0.7}});
  const exit = interpolate(frame, [durationFrames - 10, durationFrames], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const scale = interpolate(enter, [0, 1], [0.72, 1]);
  const ty = interpolate(enter, [0, 1], [28, 0]);

  return (
    <div
      style={{
        position: 'absolute',
        bottom: 42,
        left: 0,
        right: 0,
        display: 'flex',
        justifyContent: 'center',
        zIndex: 26,
        pointerEvents: 'none',
        opacity: exit,
        transform: `translateY(${ty}px) scale(${scale})`,
      }}
    >
      <div
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 10,
          padding: '12px 26px',
          borderRadius: 22,
          background: 'rgba(18, 12, 10, 0.78)',
          border: `2.5px solid ${accent}`,
          boxShadow: '0 12px 32px rgba(0,0,0,0.45)',
          fontFamily: FONT_STACK,
        }}
      >
        {emoji && <span style={{fontSize: 30}}>{emoji}</span>}
        {words.map((w, idx) => {
          const isHi = idx === highlightIndex;
          const wordPop = spring({
            frame: Math.max(0, frame - idx * 3),
            fps,
            config: {damping: 10, stiffness: 240},
          });
          return (
            <span
              key={idx}
              style={{
                display: 'inline-block',
                fontSize: isHi ? 33 : 29,
                fontWeight: 900,
                letterSpacing: '0.3px',
                padding: isHi ? '3px 12px' : '0px 2px',
                borderRadius: isHi ? 12 : 0,
                background: isHi ? accent : 'transparent',
                color: isHi ? '#1A110E' : '#FFFDF8',
                textShadow: isHi ? 'none' : '0 3px 10px rgba(0,0,0,0.85)',
                transform: `scale(${interpolate(wordPop, [0, 1], [0.85, 1])})`,
              }}
            >
              {w}
            </span>
          );
        })}
      </div>
    </div>
  );
};

// --- Gift Unboxing Pop-In Card with Counter ---
const GiftCard: React.FC<{
  step: string;
  title: string;
  subtitle: string;
  accent: string;
  icon: string;
  durationFrames: number;
}> = ({step, title, subtitle, accent, icon, durationFrames}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const pop = spring({frame, fps, config: {damping: 10, stiffness: 180, mass: 0.75}});
  const exit = interpolate(frame, [durationFrames - 12, durationFrames], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const tx = interpolate(pop, [0, 1], [-90, 0]);
  const scale = interpolate(pop, [0, 1], [0.75, 1]);
  const rot = interpolate(pop, [0, 1], [-4, 0]);

  return (
    <>
      <SparkleBurst x={210} y={130} color={accent} />
      <div
        style={{
          position: 'absolute',
          top: 78,
          left: 38,
          zIndex: 27,
          opacity: exit,
          transform: `translateX(${tx}px) scale(${scale}) rotate(${rot}deg)`,
          fontFamily: FONT_STACK,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 16,
            padding: '14px 24px 14px 18px',
            borderRadius: 24,
            background: 'linear-gradient(135deg, rgba(28,16,14,0.92), rgba(45,22,18,0.88))',
            border: `3px solid ${accent}`,
            boxShadow: `0 14px 36px rgba(0,0,0,0.5), 0 0 22px ${accent}55`,
          }}
        >
          <div
            style={{
              width: 56,
              height: 56,
              borderRadius: 16,
              background: accent,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 30,
              boxShadow: 'inset 0 2px 6px rgba(255,255,255,0.45)',
            }}
          >
            {icon}
          </div>
          <div>
            <div
              style={{
                fontSize: 15,
                fontWeight: 800,
                color: accent,
                letterSpacing: '1.2px',
                textTransform: 'uppercase',
              }}
            >
              {step}
            </div>
            <div style={{fontSize: 28, fontWeight: 900, color: '#FFFDF8', lineHeight: 1.15}}>
              {title}
            </div>
            <div style={{fontSize: 16, fontWeight: 600, color: '#EADBD0', marginTop: 2}}>
              {subtitle}
            </div>
          </div>
        </div>
      </div>
    </>
  );
};

// --- Timelapse Live Progress Pill ---
const TimelapseHUD: React.FC<{durationFrames: number}> = ({durationFrames}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const pop = spring({frame, fps, config: {damping: 12, stiffness: 160}});
  const pct = Math.min(100, Math.round((frame / Math.max(1, durationFrames - 10)) * 100));
  const spin = frame * 6;

  return (
    <div
      style={{
        position: 'absolute',
        top: 76,
        right: 38,
        zIndex: 27,
        transform: `scale(${interpolate(pop, [0, 1], [0.8, 1])})`,
        fontFamily: FONT_STACK,
      }}
    >
      <div
        style={{
          width: 310,
          padding: '14px 20px',
          borderRadius: 20,
          background: 'rgba(22, 14, 12, 0.86)',
          border: '2.5px solid #FFD166',
          boxShadow: '0 12px 30px rgba(0,0,0,0.45)',
        }}
      >
        <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8}}>
          <div style={{display: 'flex', alignItems: 'center', gap: 8}}>
            <span style={{display: 'inline-block', transform: `rotate(${spin}deg)`, fontSize: 18}}>❄️</span>
            <span style={{color: '#FFD166', fontWeight: 900, fontSize: 15, letterSpacing: '0.8px'}}>
              ХУРДАСГАСАН 2.2x
            </span>
          </div>
          <span style={{color: '#FFFDF8', fontWeight: 900, fontSize: 16}}>{pct}%</span>
        </div>
        <div style={{width: '100%', height: 10, borderRadius: 99, background: 'rgba(255,255,255,0.18)', overflow: 'hidden'}}>
          <div
            style={{
              width: `${pct}%`,
              height: '100%',
              borderRadius: 99,
              background: 'linear-gradient(90deg, #FF9F1C, #FFD166, #FFF3B0)',
            }}
          />
        </div>
      </div>
    </div>
  );
};

// --- Dynamic Camera Wrapper with Punch-In Zoom & Organic Motion ---
const DynamicCameraClip: React.FC<{
  startSec: number;
  endSec: number;
  playbackRate?: number;
  volume?: number;
  punchFrames?: number[];
  punchScale?: number;
  origin?: string;
  children?: React.ReactNode;
}> = ({
  startSec,
  endSec,
  playbackRate = 1,
  volume = 1,
  punchFrames = [],
  punchScale = 1.15,
  origin = '42% 45%',
  children,
}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();

  // Gentle organic breathing scale + tiny drift
  let scale = 1.03 + 0.015 * Math.sin(frame * 0.035);
  const driftX = Math.sin(frame * 0.025) * 6;
  const driftY = Math.cos(frame * 0.02) * 4;

  // Apply punch-in zoom on cue frames (holds ~55 frames then eases back smoothly)
  for (const pf of punchFrames) {
    if (frame >= pf && frame <= pf + 90) {
      const zoomIn = spring({frame: frame - pf, fps, config: {damping: 12, stiffness: 170}});
      const zoomOut =
        frame > pf + 55
          ? interpolate(frame, [pf + 55, pf + 90], [1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})
          : 1;
      scale += (punchScale - 1.03) * zoomIn * zoomOut;
    }
  }

  return (
    <AbsoluteFill style={{backgroundColor: '#120A08', overflow: 'hidden'}}>
      <AbsoluteFill
        style={{
          transform: `translate(${driftX}px, ${driftY}px) scale(${scale})`,
          transformOrigin: origin,
        }}
      >
        <OffthreadVideo
          src={staticFile('source_clean.mp4')}
          startFrom={Math.round(startSec * FPS)}
          endAt={Math.round(endSec * FPS)}
          playbackRate={playbackRate}
          volume={volume}
          style={{width: '100%', height: '100%', objectFit: 'cover'}}
        />
      </AbsoluteFill>
      {/* Subtle cinematic vignette */}
      <AbsoluteFill
        style={{
          background:
            'radial-gradient(circle at center, rgba(0,0,0,0) 58%, rgba(16,8,6,0.45) 100%)',
          pointerEvents: 'none',
        }}
      />
      {children}
    </AbsoluteFill>
  );
};

// --- Spring 3D Intro / Outro Card ---
const FestiveCardScene: React.FC<{
  srcSec: number;
  eyebrow: string;
  line1: string;
  line2?: string;
  subtitle: string;
}> = ({srcSec, eyebrow, line1, line2, subtitle}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const cardSpring = spring({frame: Math.max(0, frame - 4), fps, config: {damping: 12, stiffness: 140}});
  const line1Spring = spring({frame: Math.max(0, frame - 12), fps, config: {damping: 10, stiffness: 190}});
  const line2Spring = spring({frame: Math.max(0, frame - 20), fps, config: {damping: 10, stiffness: 190}});

  const scale = interpolate(cardSpring, [0, 1], [0.82, 1]);
  const rotY = interpolate(cardSpring, [0, 1], [-12, 0]);

  return (
    <AbsoluteFill style={{backgroundColor: '#160B09', overflow: 'hidden'}}>
      <OffthreadVideo
        src={staticFile('source_clean.mp4')}
        startFrom={Math.round(srcSec * FPS)}
        endAt={Math.round((srcSec + 4) * FPS)}
        muted
        style={{
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          filter: 'blur(14px) brightness(0.62)',
          transform: `scale(${1.08 + frame * 0.0012})`,
        }}
      />
      <AbsoluteFill
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          perspective: 1000,
          fontFamily: FONT_STACK,
        }}
      >
        <div
          style={{
            width: 880,
            padding: '42px 54px',
            borderRadius: 34,
            background: 'linear-gradient(145deg, rgba(34,15,12,0.88), rgba(20,10,10,0.92))',
            border: '3px solid #FFD166',
            boxShadow: '0 26px 65px rgba(0,0,0,0.6), 0 0 40px rgba(255,209,102,0.22)',
            textAlign: 'center',
            transform: `scale(${scale}) rotateY(${rotY}deg)`,
          }}
        >
          <div
            style={{
              color: '#FFD166',
              fontSize: 20,
              fontWeight: 800,
              letterSpacing: '2.5px',
              marginBottom: 14,
            }}
          >
            ✨ {eyebrow} ✨
          </div>
          <div
            style={{
              color: '#FFFDF8',
              fontSize: 54,
              fontWeight: 900,
              lineHeight: 1.15,
              transform: `scale(${interpolate(line1Spring, [0, 1], [0.78, 1])})`,
              opacity: line1Spring,
              textShadow: '0 6px 20px rgba(0,0,0,0.55)',
            }}
          >
            {line1}
          </div>
          {line2 && (
            <div
              style={{
                color: '#FFE08A',
                fontSize: 52,
                fontWeight: 900,
                lineHeight: 1.18,
                marginTop: 6,
                transform: `scale(${interpolate(line2Spring, [0, 1], [0.78, 1])})`,
                opacity: line2Spring,
                textShadow: '0 6px 20px rgba(0,0,0,0.55)',
              }}
            >
              {line2}
            </div>
          )}
          <div
            style={{
              width: 240,
              height: 3,
              background: 'linear-gradient(90deg, transparent, #FFD166, transparent)',
              margin: '20px auto',
            }}
          />
          <div style={{color: '#F2E5DB', fontSize: 24, fontWeight: 600}}>{subtitle}</div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

// --- Master Composition ---
export const HandMadeV2: React.FC = () => {
  return (
    <AbsoluteFill style={{backgroundColor: '#120A08'}}>
      {/* Background Christmas Music with smooth ducking curve */}
      <Audio
        src={staticFile('bgm_christmas.wav')}
        volume={(f) => {
          // Swell slightly on intro, timelapse, and outro; gently duck during speaking scenes
          const fadeIn = interpolate(f, [0, 20], [0, 1], {extrapolateRight: 'clamp'});
          const fadeOut = interpolate(f, [TOTAL_DURATION_FRAMES - 45, TOTAL_DURATION_FRAMES], [1, 0], {
            extrapolateLeft: 'clamp',
            extrapolateRight: 'clamp',
          });
          const isIntro = f < D_INTRO;
          const tlStart = D_INTRO + D_GREET - 2 * T_DUR;
          const isTimelapse = f >= tlStart && f <= tlStart + D_TIMELAPSE;
          const isOutro = f > TOTAL_DURATION_FRAMES - D_OUTRO - 10;
          const baseVol = isIntro || isOutro ? 0.34 : isTimelapse ? 0.32 : 0.12;
          return baseVol * fadeIn * fadeOut;
        }}
      />

      {/* Scene Timeline with Smooth Remotion Transitions */}
      <TransitionSeries>
        {/* 0. INTRO */}
        <TransitionSeries.Sequence durationInFrames={D_INTRO}>
          <FestiveCardScene
            srcSec={45}
            eyebrow="MERRY CHRISTMAS • HAND MADE VLOG"
            line1="ЗУЛ САРЫН ГАР УРЛАЛ"
            line2="& БЭЛЭГ ЗАДЛАЛТ"
            subtitle="Хөөрхөн будалт ба баярын бэлгүүдийн задлалт 🎄"
          />
          <Sequence from={8}>
            <Audio src={staticFile('sfx_sparkle.wav')} volume={0.45} />
          </Sequence>
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition presentation={slide({direction: 'from-right'})} timing={linearTiming({durationInFrames: T_DUR})} />

        {/* 1. GREETING */}
        <TransitionSeries.Sequence durationInFrames={D_GREET}>
          <DynamicCameraClip startSec={0.2} endSec={11.0} punchFrames={[24]} punchScale={1.16} origin="30% 62%">
            <Sequence from={18} durationInFrames={115}>
              <KineticCaption
                words={['Сайн', 'байцгаана', 'уу!']}
                highlightIndex={0}
                emoji="👋"
                accent="#FFD166"
                durationFrames={115}
              />
              <Audio src={staticFile('sfx_pop.wav')} volume={0.35} />
            </Sequence>
            <Sequence from={150} durationInFrames={140}>
              <KineticCaption
                words={['Өнөөдөр', 'цасан ширхэг', 'будна!']}
                highlightIndex={1}
                emoji="🎨"
                accent="#FF9F1C"
                durationFrames={140}
              />
              <Audio src={staticFile('sfx_pop.wav')} volume={0.32} />
            </Sequence>
          </DynamicCameraClip>
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition presentation={wipe({direction: 'from-left'})} timing={linearTiming({durationInFrames: T_DUR})} />

        {/* 2. TIMELAPSE PAINTING 2.2x */}
        <TransitionSeries.Sequence durationInFrames={D_TIMELAPSE}>
          <DynamicCameraClip startSec={11.0} endSec={41.2} playbackRate={2.2} volume={0.14} origin="35% 60%">
            <TimelapseHUD durationFrames={D_TIMELAPSE} />
            <Sequence from={0}>
              <Audio src={staticFile('sfx_whoosh.wav')} volume={0.38} />
            </Sequence>
            <Sequence from={60} durationInFrames={130}>
              <KineticCaption
                words={['Өнгө', 'өнгөөр', 'нягт будаж байна!']}
                highlightIndex={2}
                emoji="🖌️"
                accent="#FFD166"
                durationFrames={130}
              />
            </Sequence>
          </DynamicCameraClip>
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition presentation={fade()} timing={linearTiming({durationInFrames: T_DUR})} />

        {/* 3. REVEAL FINISHED SNOWFLAKE */}
        <TransitionSeries.Sequence durationInFrames={D_REVEAL}>
          <DynamicCameraClip startSec={42.2} endSec={51.5} punchFrames={[24]} punchScale={1.18} origin="32% 55%">
            <Sequence from={20} durationInFrames={170}>
              <GiftCard
                step="ГАР УРЛАЛ БЭЛЭН!"
                title="Өнгөлөг цасан ширхэг"
                subtitle="Гараар будсан баярын чимэглэл"
                accent="#FF9F1C"
                icon="❄️"
                durationFrames={170}
              />
              <Audio src={staticFile('sfx_sparkle.wav')} volume={0.45} />
            </Sequence>
            <Sequence from={110} durationInFrames={130}>
              <KineticCaption
                words={['Ямар', 'гоё', 'болсон байна аа!']}
                highlightIndex={1}
                emoji="✨"
                accent="#FFD166"
                durationFrames={130}
              />
              <Audio src={staticFile('sfx_pop.wav')} volume={0.3} />
            </Sequence>
          </DynamicCameraClip>
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition presentation={slide({direction: 'from-bottom'})} timing={linearTiming({durationInFrames: T_DUR})} />

        {/* 4. CLOSE-UP */}
        <TransitionSeries.Sequence durationInFrames={D_CLOSEUP}>
          <DynamicCameraClip startSec={61.4} endSec={65.8} punchFrames={[10]} punchScale={1.15} origin="50% 50%">
            <Sequence from={12} durationInFrames={105}>
              <KineticCaption
                words={['Ойроос', 'харуулъя!']}
                highlightIndex={0}
                emoji="🔍"
                accent="#72EFDD"
                durationFrames={105}
              />
              <Audio src={staticFile('sfx_pop.wav')} volume={0.32} />
            </Sequence>
          </DynamicCameraClip>
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition presentation={fade()} timing={linearTiming({durationInFrames: T_DUR})} />

        {/* 5. REACH FOR GIFT BAG */}
        <TransitionSeries.Sequence durationInFrames={D_BAG}>
          <DynamicCameraClip startSec={66.8} endSec={71.0} origin="55% 60%">
            <Sequence from={10} durationInFrames={105}>
              <KineticCaption
                words={['Одоо', 'БЭЛГЭЭ', 'задалъя!']}
                highlightIndex={1}
                emoji="🎁"
                accent="#EF476F"
                durationFrames={105}
              />
              <Audio src={staticFile('sfx_whoosh.wav')} volume={0.36} />
            </Sequence>
          </DynamicCameraClip>
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition presentation={slide({direction: 'from-right'})} timing={linearTiming({durationInFrames: T_DUR})} />

        {/* 6. GIFT #1 — MINI TREE */}
        <TransitionSeries.Sequence durationInFrames={D_GIFT1}>
          <DynamicCameraClip startSec={77.5} endSec={87.5} punchFrames={[115]} punchScale={1.18} origin="48% 58%">
            <Sequence from={115} durationInFrames={165}>
              <GiftCard
                step="БЭЛЭГ 1 / 3 • UNBOXING"
                title="Бяцхан гацуур мод"
                subtitle="Хөөрхөн Зул сарын чимэглэл"
                accent="#06D6A0"
                icon="🎄"
                durationFrames={165}
              />
              <Audio src={staticFile('sfx_sparkle.wav')} volume={0.44} />
            </Sequence>
          </DynamicCameraClip>
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition presentation={slide({direction: 'from-right'})} timing={linearTiming({durationInFrames: T_DUR})} />

        {/* 7. GIFT #2 — SANTA MASK */}
        <TransitionSeries.Sequence durationInFrames={D_GIFT2}>
          <DynamicCameraClip startSec={107.2} endSec={121.0} punchFrames={[235]} punchScale={1.18} origin="46% 55%">
            <Sequence from={235} durationInFrames={160}>
              <GiftCard
                step="БЭЛЭГ 2 / 3 • UNBOXING"
                title="Өвлийн өвгөний маск"
                subtitle="Шинэ оны баярын маск"
                accent="#4CC9F0"
                icon="🎅"
                durationFrames={160}
              />
              <Audio src={staticFile('sfx_ding.wav')} volume={0.42} />
            </Sequence>
          </DynamicCameraClip>
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition presentation={slide({direction: 'from-right'})} timing={linearTiming({durationInFrames: T_DUR})} />

        {/* 8. GIFT #3 — ARIUKA CHOCOLATE */}
        <TransitionSeries.Sequence durationInFrames={D_GIFT3}>
          <DynamicCameraClip startSec={125.5} endSec={143.5} punchFrames={[185]} punchScale={1.2} origin="48% 52%">
            <Sequence from={185} durationInFrames={195}>
              <GiftCard
                step="БЭЛЭГ 3 / 3 • UNBOXING"
                title="Ариука сүүт шоколад"
                subtitle="Хамгийн амттай бэлэг!"
                accent="#EF476F"
                icon="🍫"
                durationFrames={195}
              />
              <Audio src={staticFile('sfx_sparkle.wav')} volume={0.46} />
            </Sequence>
          </DynamicCameraClip>
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition presentation={fade()} timing={linearTiming({durationInFrames: T_DUR})} />

        {/* 9. OUTRO WAVE */}
        <TransitionSeries.Sequence durationInFrames={D_WAVE}>
          <DynamicCameraClip startSec={150.0} endSec={166.5} punchFrames={[280]} punchScale={1.14} origin="35% 58%">
            <Sequence from={180} durationInFrames={160}>
              <KineticCaption
                words={['Шинэ', 'оны', 'МЭНД ХҮРГЭЕ!']}
                highlightIndex={2}
                emoji="🎉"
                accent="#FFD166"
                durationFrames={160}
              />
              <Audio src={staticFile('sfx_pop.wav')} volume={0.35} />
            </Sequence>
            <Sequence from={360} durationInFrames={115}>
              <KineticCaption
                words={['Баяртай!', 'Дараа', 'уулзъя!']}
                highlightIndex={0}
                emoji="👋"
                accent="#06D6A0"
                durationFrames={115}
              />
              <Audio src={staticFile('sfx_pop.wav')} volume={0.32} />
            </Sequence>
          </DynamicCameraClip>
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition presentation={fade()} timing={linearTiming({durationInFrames: T_DUR})} />

        {/* 10. END CARD */}
        <TransitionSeries.Sequence durationInFrames={D_OUTRO}>
          <FestiveCardScene
            srcSec={46}
            eyebrow="MERRY CHRISTMAS & HAPPY NEW YEAR"
            line1="ҮЗСЭНД БАЯРЛАЛАА!"
            subtitle="Шинэ оны мэнд хүргэе • Дараагийн бичлэгээр уулзъя 🎄✨"
          />
          <Sequence from={6}>
            <Audio src={staticFile('sfx_sparkle.wav')} volume={0.42} />
          </Sequence>
        </TransitionSeries.Sequence>
      </TransitionSeries>

      {/* Global Vector Snow & Top Fairy Lights */}
      <SnowOverlay />
      <FairyLights />
    </AbsoluteFill>
  );
};
