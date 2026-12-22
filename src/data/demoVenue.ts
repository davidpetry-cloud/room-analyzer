import type { Venue } from '../acoustics/types';

export const demoVenue: Venue = {
  name: 'Sample club',
  room: { lengthM: 15, widthM: 10, heightM: 4 },
  irregular: false,
  temperatureC: 20,
  knownDecayS: 1.2,
  surfaces: {
    floor: 'concrete_floor',
    ceiling: 'ceiling_plasterboard',
    stageWall: 'brickwork',
    backWall: 'brickwork',
    leftWall: 'brickwork',
    rightWall: 'brickwork',
  },
  patches: [],
  stage: { x0: 0, x1: 4, y0: 1, y1: 9, heightM: 1 },
  audience: { x0: 5, x1: 14, y0: 1, y1: 9, earHeightM: 1.6, materialId: 'audience_2_m2' },
  speakers: [
    { id: 'main-l', name: 'Left main', kind: 'main', pos: { x: 3, y: 1.5, z: 2.5 } },
    { id: 'main-r', name: 'Right main', kind: 'main', pos: { x: 3, y: 8.5, z: 2.5 } },
    { id: 'sub-l', name: 'Left sub', kind: 'sub', pos: { x: 2, y: 3.5, z: 0.3 } },
    { id: 'sub-r', name: 'Right sub', kind: 'sub', pos: { x: 2, y: 6.5, z: 0.3 } },
  ],
  instruments: [
    { id: 'bass', instrumentId: 'bass4', pos: { x: 1.5, y: 3, z: 1.5 } },
    { id: 'kick', instrumentId: 'kick', pos: { x: 1.5, y: 5, z: 1.2 } },
    { id: 'guitar', instrumentId: 'guitar', pos: { x: 1.5, y: 7, z: 1.5 } },
    { id: 'voice', instrumentId: 'lowVoice', pos: { x: 3, y: 5, z: 2.6 } },
  ],
};
