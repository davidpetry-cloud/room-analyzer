import type { Venue } from '../acoustics/types';
import { demoVenue } from './demoVenue';

/** Starting point for a new room: typical surfaces, nothing on stage. */
const { knownDecayS: _, ...sample } = demoVenue;
export const emptyVenue: Venue = { ...sample, name: 'New room', speakers: [], instruments: [] };
