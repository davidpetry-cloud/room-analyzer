import type { Venue } from '../acoustics/types';

type Place = { x: number; y: number };

/** Which third of a span a value falls in. */
const third = (value: number, from: number, to: number) => Math.min(2, Math.max(0, Math.floor((3 * (value - from)) / (to - from)))) as 0 | 1 | 2;

const STAGE_AREAS = [
  ['upstage right', 'upstage center', 'upstage left'],
  ['stage right', 'center stage', 'stage left'],
  ['downstage right', 'downstage center', 'downstage left'],
] as const;
const HOUSE_AREAS = ['house left', 'house center', 'house right'] as const;

export const hasStage = ({ stage }: Venue) => stage.x1 > stage.x0 && stage.y1 > stage.y0;

/** The nine areas, upstage first, each from stage right to stage left. */
export { STAGE_AREAS };

/**
 * Names a place the way a theater crew would. Stage left and right are the performer's, facing the
 * audience. House left and right are the audience's, facing the stage. So house left is stage right.
 */
export function areaOf(venue: Venue, { x, y }: Place): string {
  const { stage, room } = venue;
  if (!hasStage(venue) || x > stage.x1) return HOUSE_AREAS[third(y, 0, room.widthM)];
  if (x < stage.x0) return 'behind the stage';
  if (y < stage.y0) return 'offstage right';
  if (y > stage.y1) return 'offstage left';
  return STAGE_AREAS[third(x, stage.x0, stage.x1)][third(y, stage.y0, stage.y1)];
}

export const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
