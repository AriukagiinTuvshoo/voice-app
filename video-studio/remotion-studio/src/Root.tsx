import React from 'react';
import {Composition} from 'remotion';
import {HandMadeV2, TOTAL_DURATION_FRAMES, FPS} from './HandMadeV2';
import {CinematicEngine, CINEMA_TOTAL_FRAMES, CINEMA_FPS} from './CinematicEngine';

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="HandMadeV2"
        component={HandMadeV2}
        durationInFrames={TOTAL_DURATION_FRAMES}
        fps={FPS}
        width={1280}
        height={720}
      />
      <Composition
        id="CinematicEngine"
        component={CinematicEngine}
        durationInFrames={CINEMA_TOTAL_FRAMES}
        fps={CINEMA_FPS}
        width={1280}
        height={720}
      />
    </>
  );
};
