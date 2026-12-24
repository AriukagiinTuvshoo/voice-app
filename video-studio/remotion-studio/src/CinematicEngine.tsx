import React from 'react';
import {
  AbsoluteFill,
  Audio,
  Easing,
  OffthreadVideo,
  Sequence,
  interpolate,
  staticFile,
  useCurrentFrame,
} from 'remotion';
import timelineData from './cinematic_timeline.json';

export const CINEMA_FPS = timelineData.fps;
export const CINEMA_TOTAL_FRAMES = timelineData.totalFrames;

type Shot = (typeof timelineData.shots)[number];

const FONT_SANS = "'Segoe UI', 'Helvetica Neue', Arial, sans-serif";

// Smooth cubic ease-out helper
const easeOutCubic = Easing.bezier(0.22, 1, 0.36, 1);

// --- Subtle Organic Warm Christmas Light Atmosphere (blended into room, NOT an overlay layer) ---
const WarmRoomAtmosphere: React.FC = () => {
  const frame = useCurrentFrame();
  const breathe = 0.10 + 0.05 * Math.sin(frame * 0.025);
  const driftX = Math.sin(frame * 0.014) * 18;
  return (
    <AbsoluteFill style={{pointerEvents: 'none', zIndex: 15, overflow: 'hidden'}}>
      {/* Warm tree-side golden halation glow */}
      <div
        style={{
          position: 'absolute',
          top: -120,
          right: -80 + driftX,
          width: 680,
          height: 520,
          borderRadius: '50%',
          background:
            'radial-gradient(circle, rgba(255,205,125,0.45) 0%, rgba(255,155,75,0.14) 45%, rgba(0,0,0,0) 72%)',
          mixBlendMode: 'screen',
          opacity: breathe,
        }}
      />
      {/* Gentle optical cinema vignette */}
      <AbsoluteFill
        style={{
          background:
            'radial-gradient(ellipse at 48% 48%, rgba(0,0,0,0) 56%, rgba(12,7,5,0.42) 100%)',
        }}
      />
    </AbsoluteFill>
  );
};

// --- Cold-Open Editorial Film Title (NO box, integrated directly into negative space) ---
const EditorialTitle: React.FC<{
  eyebrow: string;
  headline: string;
  durFrames: number;
  align?: 'right' | 'center';
}> = ({eyebrow, headline, durFrames, align = 'right'}) => {
  const frame = useCurrentFrame();
  const inP = interpolate(frame, [0, 26], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: easeOutCubic,
  });
  const outP = interpolate(frame, [durFrames - 22, durFrames], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const opacity = inP * outP;
  const ty = interpolate(inP, [0, 1], [16, 0]);
  const ruleW = interpolate(inP, [0, 1], [0, 56]);

  const isCenter = align === 'center';

  return (
    <AbsoluteFill
      style={{
        pointerEvents: 'none',
        zIndex: 20,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: isCenter ? 'center' : 'flex-start',
        alignItems: isCenter ? 'center' : 'flex-end',
        padding: isCenter ? '0 80px' : '74px 64px',
        fontFamily: FONT_SANS,
        opacity,
        transform: `translateY(${ty}px)`,
      }}
    >
      <div
        style={{
          textAlign: isCenter ? 'center' : 'right',
          textShadow: '0 4px 26px rgba(0,0,0,0.72), 0 1px 4px rgba(0,0,0,0.85)',
        }}
      >
        <div
          style={{
            fontSize: 14,
            fontWeight: 600,
            letterSpacing: '4px',
            color: '#F6E0B5',
            textTransform: 'uppercase',
            marginBottom: 10,
          }}
        >
          {eyebrow}
        </div>
        <div
          style={{
            fontSize: isCenter ? 52 : 44,
            fontWeight: 300,
            letterSpacing: '1.2px',
            color: '#FFFDF8',
            lineHeight: 1.15,
          }}
        >
          {headline}
        </div>
        <div
          style={{
            height: 2,
            width: ruleW,
            background: 'rgba(246,224,181,0.85)',
            marginTop: 14,
            marginLeft: isCenter ? 'auto' : 'auto',
            marginRight: isCenter ? 'auto' : 0,
          }}
        />
      </div>
    </AbsoluteFill>
  );
};

// --- Modern Boxless Editorial Caption (Clean Hierarchy, Soft Scrim, Zero Cartoon Clutter) ---
const EditorialCaption: React.FC<{
  small: string;
  big: string;
  durFrames: number;
}> = ({small, big, durFrames}) => {
  const frame = useCurrentFrame();
  const inP = interpolate(frame, [0, 18], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: easeOutCubic,
  });
  const outP = interpolate(frame, [durFrames - 16, durFrames], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const opacity = inP * outP;
  const ty = interpolate(inP, [0, 1], [14, 0]);

  return (
    <AbsoluteFill style={{pointerEvents: 'none', zIndex: 20, opacity}}>
      {/* Whisper-soft bottom gradient scrim only while caption is visible */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          height: 200,
          background: 'linear-gradient(to top, rgba(12,7,5,0.68) 0%, rgba(12,7,5,0) 100%)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          left: 56,
          bottom: 44,
          fontFamily: FONT_SANS,
          transform: `translateY(${ty}px)`,
          textShadow: '0 4px 22px rgba(0,0,0,0.8), 0 1px 4px rgba(0,0,0,0.9)',
        }}
      >
        <div
          style={{
            fontSize: 15,
            fontWeight: 600,
            letterSpacing: '2.6px',
            color: '#F4DCA8',
            textTransform: 'uppercase',
            marginBottom: 4,
          }}
        >
          {small}
        </div>
        <div
          style={{
            fontSize: 36,
            fontWeight: 700,
            letterSpacing: '0.3px',
            color: '#FFFDF8',
            lineHeight: 1.15,
          }}
        >
          {big}
        </div>
      </div>
    </AbsoluteFill>
  );
};

// --- Minimalist Corner Craft Indicator (for montage only) ---
const SubtleCraftTag: React.FC<{label: string; durFrames: number}> = ({label, durFrames}) => {
  const frame = useCurrentFrame();
  const op = interpolate(frame, [0, 15, durFrames - 15, durFrames], [0, 0.85, 0.85, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const progress = Math.min(1, frame / Math.max(1, durFrames));

  return (
    <div
      style={{
        position: 'absolute',
        top: 34,
        right: 42,
        zIndex: 20,
        opacity: op,
        fontFamily: FONT_SANS,
        textAlign: 'right',
        textShadow: '0 2px 12px rgba(0,0,0,0.85)',
      }}
    >
      <div style={{fontSize: 12, fontWeight: 600, letterSpacing: '3px', color: '#F6E0B5', marginBottom: 6}}>
        {label}
      </div>
      <div style={{width: 92, height: 2, background: 'rgba(255,255,255,0.22)', marginLeft: 'auto'}}>
        <div style={{width: `${progress * 100}%`, height: '100%', background: '#F6E0B5'}} />
      </div>
    </div>
  );
};

// --- Single Motivated Camera Shot driven by real AI-tracked anchor ---
const CinematicShot: React.FC<{shot: Shot; isLast: boolean}> = ({shot, isLast}) => {
  const frame = useCurrentFrame();
  const dur = shot.durationFrames;

  // Smooth motivated camera push-in or pull-out (no jitter, no artificial bounce)
  const scale = interpolate(frame, [0, dur], [shot.scaleStart, shot.scaleEnd], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.inOut(Easing.sin),
  });

  // Dissolve-in if director specified dissolve cut
  const fadeIn =
    shot.dissolveFrames > 0
      ? interpolate(frame, [0, shot.dissolveFrames], [0, 1], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        })
      : 1;

  // Gentle cinema fade to black at the very end of the final shot
  const fadeOut = isLast
    ? interpolate(frame, [dur - 28, dur], [1, 0], {
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
      })
    : 1;

  const origin = `${(shot.anchorX * 100).toFixed(1)}% ${(shot.anchorY * 100).toFixed(1)}%`;

  return (
    <AbsoluteFill style={{opacity: fadeIn * fadeOut, overflow: 'hidden', backgroundColor: '#0E0806'}}>
      <AbsoluteFill
        style={{
          transform: `scale(${scale})`,
          transformOrigin: origin,
        }}
      >
        <OffthreadVideo
          src={staticFile('source_cinema.mp4')}
          startFrom={Math.round(shot.srcStart * CINEMA_FPS)}
          endAt={Math.round(shot.srcEnd * CINEMA_FPS)}
          playbackRate={shot.speed}
          muted
          style={{width: '100%', height: '100%', objectFit: 'cover'}}
        />
      </AbsoluteFill>

      {/* Cold-Open Title if directed */}
      {'titleOverlay' in shot && shot.titleOverlay && (
        <Sequence
          from={Math.round(shot.titleOverlay.startSec * CINEMA_FPS)}
          durationInFrames={Math.round(shot.titleOverlay.durSec * CINEMA_FPS)}
        >
          <EditorialTitle
            eyebrow={shot.titleOverlay.eyebrow}
            headline={shot.titleOverlay.headline}
            durFrames={Math.round(shot.titleOverlay.durSec * CINEMA_FPS)}
            align={shot.titleOverlay.align as 'right' | 'center'}
          />
        </Sequence>
      )}

      {/* Editorial Story Caption if directed */}
      {'caption' in shot && shot.caption && (
        <Sequence
          from={Math.round(shot.caption.startSec * CINEMA_FPS)}
          durationInFrames={Math.round(shot.caption.durSec * CINEMA_FPS)}
        >
          <EditorialCaption
            small={shot.caption.small}
            big={shot.caption.big}
            durFrames={Math.round(shot.caption.durSec * CINEMA_FPS)}
          />
        </Sequence>
      )}

      {/* Minimalist Craft Tag if directed */}
      {'subtleTag' in shot && shot.subtleTag && (
        <SubtleCraftTag label={shot.subtleTag} durFrames={dur} />
      )}

      {/* Soft Film End Credit integrated over the final wave pull-out */}
      {'endCredit' in shot && shot.endCredit && (
        <Sequence
          from={Math.round(shot.endCredit.startSec * CINEMA_FPS)}
          durationInFrames={Math.round(shot.endCredit.durSec * CINEMA_FPS)}
        >
          <AbsoluteFill style={{background: 'rgba(10,6,5,0.42)', zIndex: 19}} />
          <EditorialTitle
            eyebrow={shot.endCredit.eyebrow}
            headline={shot.endCredit.headline}
            durFrames={Math.round(shot.endCredit.durSec * CINEMA_FPS)}
            align="center"
          />
        </Sequence>
      )}
    </AbsoluteFill>
  );
};

// --- Dynamic Music Score Volume Curve (Smoothly follows Story Director's emotional pacing) ---
function getScoreVolume(globalFrame: number): number {
  const shots = timelineData.shots;
  let target = 0.14;
  for (let i = 0; i < shots.length; i++) {
    const sh = shots[i];
    const start = sh.timelineStartFrame;
    const end = start + sh.durationFrames;
    if (globalFrame >= start && globalFrame < end) {
      target = sh.musicLevel;
      // Smooth 18-frame ramp into next shot's emotional level
      if (i + 1 < shots.length && globalFrame > end - 18) {
        const nextLevel = shots[i + 1].musicLevel;
        target = interpolate(globalFrame, [end - 18, end], [sh.musicLevel, nextLevel], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        });
      }
      break;
    }
  }
  const fadeIn = interpolate(globalFrame, [0, 36], [0, 1], {extrapolateRight: 'clamp'});
  const fadeOut = interpolate(
    globalFrame,
    [CINEMA_TOTAL_FRAMES - 48, CINEMA_TOTAL_FRAMES],
    [1, 0],
    {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'}
  );
  return target * fadeIn * fadeOut;
}

export const CinematicEngine: React.FC = () => {
  const shots = timelineData.shots;

  return (
    <AbsoluteFill style={{backgroundColor: '#0E0806'}}>
      {/* 1. Emotional Music Score (with quiet breath before unboxing & smooth ducking) */}
      <Audio src={staticFile('bgm_christmas.wav')} volume={(f) => getScoreVolume(f)} />

      {/* 2. Video Layer — Driven purely by Story Director timeline.json */}
      {shots.map((shot, idx) => (
        <Sequence
          key={shot.id}
          from={shot.timelineStartFrame}
          durationInFrames={shot.durationFrames}
        >
          <CinematicShot shot={shot} isLast={idx === shots.length - 1} />
        </Sequence>
      ))}

      {/* 3. Authentic Voice Layer with REAL J-Cuts & L-Cuts */}
      {shots.map((shot) => {
        const leadFrames = Math.round((shot.audioLeadSec || 0) * CINEMA_FPS);
        const trailFrames = Math.round((shot.audioTrailSec || 0) * CINEMA_FPS);
        const audioStartTimeline = Math.max(0, shot.timelineStartFrame - leadFrames);
        const actualLead = shot.timelineStartFrame - audioStartTimeline;
        const srcAudioStartSec = Math.max(0, shot.srcStart - (actualLead / CINEMA_FPS) * shot.speed);
        const srcAudioEndSec = shot.srcEnd + (trailFrames / CINEMA_FPS) * shot.speed;
        const audioDurFrames = shot.durationFrames + actualLead + trailFrames;
        const baseVol = shot.voiceVol ?? 1.0;

        return (
          <Sequence
            key={`audio_${shot.id}`}
            from={audioStartTimeline}
            durationInFrames={audioDurFrames}
          >
            <Audio
              src={staticFile('source_cinema.mp4')}
              startFrom={Math.round(srcAudioStartSec * CINEMA_FPS)}
              endAt={Math.round(srcAudioEndSec * CINEMA_FPS)}
              playbackRate={shot.speed}
              volume={(f) => {
                const fin = interpolate(f, [0, 8], [0, 1], {extrapolateRight: 'clamp'});
                const fout = interpolate(f, [audioDurFrames - 10, audioDurFrames], [1, 0], {
                  extrapolateLeft: 'clamp',
                  extrapolateRight: 'clamp',
                });
                return baseVol * fin * fout;
              }}
            />
          </Sequence>
        );
      })}

      {/* 4. Subtle Organic Warm Room Atmosphere */}
      <WarmRoomAtmosphere />
    </AbsoluteFill>
  );
};
