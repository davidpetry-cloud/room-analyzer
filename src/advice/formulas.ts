import { absorptionNeededM2, decayTimes, midDecay, schroederHz, surfaceAlpha, surfaceAreaM2, SURFACES, volumeM3 } from '../acoustics/decay';
import { peakGainDb } from '../acoustics/eq';
import { nullPositions, roomModes, speedOfSound } from '../acoustics/modes';
import { combNulls, delayMs, distance, firstReflections, wallCancellationHz } from '../acoustics/paths';
import type { Venue } from '../acoustics/types';
import { formatArea, formatLength, type Units } from '../app/units';
import { demoVenue } from '../data/demoVenue';
import { SWEEP } from '../measure/types';
import { audienceCenter, DECAY_TARGET, fitToRoom } from './problems';

export type Formula = {
  id: string;
  name: string;
  /** What it tells you, for someone who never wants to see the formula. */
  plain: string;
  /** Written with named quantities, so nobody has to look up a letter. */
  formula: string;
  /** The same formula to be read aloud. */
  words: string;
  example: string;
  source: { text: string; url?: string };
};
export type FormulaSection = { id: string; title: string; formulas: Formula[] };

/** Limits this project picked. No published figure was found for how they are used here. */
export const OWN_LIMITS = [
  'Decay time switches from Sabine to Eyring once surfaces absorb more than 20% on average.',
  'A measured boom matches a predicted one when their pitches are within 3%.',
  '“Confirmed by both” needs three seats at least 3.3 ft (1 m) apart, and a prediction that follows the measured bass with a correlation of 0.6 or more. In simulated rooms, about 1 wrong room in 20 still passed.',
  'Predicted and measured decay times agree when they are within 30%. For timing, within 30% or 1 ms.',
  'EQ advice is limited to six cuts of up to 12 dB, and needs a peak that at least two thirds of the seats share.',
  'A boom counts as ringing when it takes at least 1.3 times as long to fade as the rest of the sound. It is timed only when it stands at least 30 dB above the noise.',
  'Previews stop at 300 Hz, because standing waves overlap too much above it.',
];

const fixed = (v: number, places = 1) => v.toFixed(places);
const short = (v: number, places = 2) => String(Number(v.toFixed(places)));

/** Worked with the given room's own numbers, by the same functions the rest of the app uses. */
export function formulas(input: Venue, units: Units): FormulaSection[] {
  const { venue } = fitToRoom(input);
  const { room, temperatureC } = venue;
  const length = (m: number) => (units === 'ft' ? `${formatLength(m, 'ft')} (${short(m)} m)` : `${short(m)} m`);
  const c = speedOfSound(temperatureC);
  const speed = fixed(c);
  const celsius = short(temperatureC, 1);
  const fahrenheit = short(temperatureC * 1.8 + 32, 1);
  const volume = volumeM3(room);
  const ear = audienceCenter(venue);
  const decay = decayTimes(venue);
  const mid = midDecay(venue);

  const { knownDecayS, ...open } = venue;
  const area = SURFACES.reduce((sum, s) => sum + surfaceAreaM2(room, s), 0);
  const absorbed = SURFACES.reduce((sum, s) => sum + surfaceAreaM2(room, s) * surfaceAlpha(venue, s)[1000], 0) / area;
  const worked = fixed(decayTimes(open)[1000]);
  const share = `Your surfaces absorb about ${fixed(absorbed * 100, 0)}% of the sound at 1000 Hz`;
  const eyring = absorbed > 0.2;
  const typed = knownDecayS === undefined ? '' : ` You typed ${knownDecayS} seconds on Predict, so the app uses that instead.`;

  const wave = roomModes(room, c, (1.01 * c) / (2 * room.heightM)).find((m) => m.n.join() === '0,0,1')!;
  const quiet = nullPositions(room.heightM, 1)[0]!;
  const needed = absorptionNeededM2(volume, mid, DECAY_TARGET.maxS);
  const main = venue.speakers.find((s) => s.kind === 'main');
  const ceiling = main && firstReflections(room, c, main.pos, ear).find((r) => r.surface === 'ceiling')!;
  const cut = { hz: 100, gainDb: -6, q: 5 };
  const gap = delayMs(0, 1, c);

  return [
    {
      id: 'sound',
      title: 'Speed of sound',
      formulas: [
        {
          id: 'speed',
          name: 'Speed of sound in air',
          plain: 'Sound travels a little faster in warm air. Pitches and delays both depend on it.',
          // 273.15 kelvins are 491.67 Fahrenheit-sized steps, so both versions give exactly the same speed.
          ...(units === 'ft'
            ? {
                formula: 'speed = 331.3 × √(1 + (temperature in °F − 32) / 491.67)',
                words: 'Speed, in meters per second, is 331.3 times the square root of, one plus the temperature in degrees Fahrenheit minus 32, divided by 491.67.',
                example: `At ${fahrenheit} °F (${celsius} °C): 331.3 × √(1 + (${fahrenheit} − 32) / 491.67) = ${speed} m/s, or ${fixed(c / 0.3048, 0)} ft/s.`,
              }
            : {
                formula: 'speed = 331.3 × √(1 + temperature in °C / 273.15)',
                words: 'Speed, in meters per second, is 331.3 times the square root of, one plus the temperature in degrees Celsius divided by 273.15.',
                example: `At ${celsius} °C: 331.3 × √(1 + ${celsius} / 273.15) = ${speed} m/s.`,
              }),
          source: { text: 'Omni Calculator, Speed of sound', url: 'https://omnicalculator.com/physics/speed-of-sound' },
        },
      ],
    },
    {
      id: 'waves',
      title: 'Standing waves and booms',
      formulas: [
        {
          id: 'waves',
          name: 'Pitch of a standing wave',
          plain: 'Sound bouncing between facing walls builds up at certain pitches. Bigger rooms boom at lower ones. Here x, y and z are whole numbers (0, 1, 2…), one for each direction, and each set of three gives one wave.',
          formula: 'pitch = (speed / 2) × √((x / length)² + (y / width)² + (z / height)²)',
          words: 'Pitch, in hertz, is the speed of sound divided by two, times the square root of the sum of three squares: x divided by the length, y divided by the width, and z divided by the height. X, y and z are whole numbers starting at zero, and at least one is above zero.',
          example: `Your floor and ceiling are ${length(room.heightM)} apart. With x = 0, y = 0 and z = 1, that is (${speed} / 2) × (1 / ${short(room.heightM)}) = ${fixed(wave.hz)} Hz.`,
          source: { text: 'Sengpiel Audio, Room modes calculator', url: 'https://sengpielaudio.com/calculator-roommodes.htm' },
        },
        {
          id: 'pressure',
          name: 'How loud it is at one spot',
          plain: 'A standing wave is loudest at the walls and nearly silent at spots in between. The x is the wave’s whole number from the formula above.',
          formula: 'loudness = |cos(π × x × distance / length)|, multiplied for all three directions',
          words: 'Loudness, from zero to one, is the size of the cosine of pi times x times the distance from the wall, divided by the room length. Do the same for width and height, then multiply the three together.',
          example: `At ear height in the audience, ${length(ear.z)} above the floor, the ${fixed(wave.hz)} Hz wave has ${fixed(Math.abs(Math.cos((Math.PI * ear.z) / room.heightM)) * 100, 0)}% of its full pressure.`,
          source: { text: 'Follows from the standing wave formula, for hard, parallel walls' },
        },
        {
          id: 'quiet',
          name: 'Where it is quiet',
          plain: 'A subwoofer placed at a quiet spot barely sets that wave off, which is why moving one can work better than EQ.',
          formula: 'distance from the wall = (1, 3, 5…) × length / (2 × x)',
          words: 'The distance from the wall is an odd number times the room length, divided by twice x, the wave’s whole number in that direction.',
          example: `The ${fixed(wave.hz)} Hz wave between your floor and ceiling is quietest ${length(quiet)} above the floor.`,
          source: { text: 'Follows from the loudness formula above, where the cosine is zero' },
        },
        {
          id: 'width',
          name: 'How narrow each boom is',
          plain: 'The longer sound lingers, the narrower and stronger each boom. The bass graphs add up every standing wave, each this wide.',
          formula: 'width in Hz = 2.2 / decay time',
          words: 'The width of the boom, in hertz, is 2.2 divided by the decay time in seconds.',
          example: `With ${fixed(decay[125])} seconds of decay at 125 Hz, each boom is about 2.2 / ${fixed(decay[125])} = ${fixed(2.2 / decay[125])} Hz wide.`,
          source: { text: 'University of Trieste, Room acoustics course notes', url: 'https://moodle2.units.it/pluginfile.php/850603/mod_resource/content/3/Room%20Acoustics.html' },
        },
        {
          id: 'schroeder',
          name: 'Where single booms stop mattering',
          plain: 'Below this pitch, you hear booms one at a time. Above it, there are so many that they blur together. It is called the Schroeder frequency.',
          formula: 'pitch = 2000 × √(decay time / volume)',
          words: 'Pitch, in hertz, is 2000 times the square root of the decay time in seconds divided by the volume in cubic meters.',
          example: `Your room holds ${short(volume, 0)} m³ and sound lingers for ${fixed(mid)} seconds: 2000 × √(${fixed(mid)} / ${short(volume, 0)}) = ${fixed(schroederHz(mid, volume))} Hz.`,
          source: { text: 'Schroeder and Kuttruff, J. Acoust. Soc. Am. 34, 76–80 (1962), as given by Arup', url: 'https://strutt.arup.com/help/Building_Acoustics/SchroederFreq.htm' },
        },
      ],
    },
    {
      id: 'decay',
      title: 'How long sound lingers',
      formulas: [
        {
          id: 'sabine',
          name: 'Decay time (Sabine)',
          plain: 'Bigger rooms ring longer. Soft surfaces shorten it. Decay time, or RT60, is how long sound takes to fall by 60 dB.',
          formula: 'decay time = 0.161 × volume / (surface area × average absorption)',
          words: 'Decay time, in seconds, is 0.161 times the volume in cubic meters, divided by the surface area in square meters times the average absorption, from zero to one.',
          example: eyring ? `${share}, so it needs the more accurate formula below.` : `${share}: 0.161 × ${short(volume, 0)} / (${short(area, 0)} × ${fixed(absorbed, 3)}) = ${worked} seconds.${typed}`,
          source: { text: 'Sengpiel Audio, RT60 calculator', url: 'https://sengpielaudio.com/calculator-RT60.htm' },
        },
        {
          id: 'eyring',
          name: 'Decay time in soft rooms (Eyring)',
          plain: 'Sabine’s formula gives times that are too long in very absorbent rooms. This one corrects that.',
          formula: 'decay time = 0.161 × volume / (−surface area × ln(1 − average absorption))',
          words: 'Decay time, in seconds, is 0.161 times the volume, divided by the surface area times minus the natural logarithm of one minus the average absorption.',
          example: eyring ? `${share}: 0.161 × ${short(volume, 0)} / (−${short(area, 0)} × ln(1 − ${fixed(absorbed, 3)})) = ${worked} seconds.${typed}` : `${share}, so your room doesn’t need this.`,
          source: { text: 'Eyring, Reverberation time in “dead” rooms, J. Acoust. Soc. Am. 1, 217–241 (1930)', url: 'https://doi.org/10.1121/1.1915175' },
        },
        {
          id: 'absorption',
          name: 'How much absorption to add',
          plain: 'This is Sabine’s formula turned around, to find how much soft material brings the decay time down to a target.',
          formula: 'absorption to add = 0.161 × volume × (1 / target time − 1 / time now)',
          words: 'The absorption to add, in square meters, is 0.161 times the volume, times the difference between one divided by the target time and one divided by the time now.',
          example: needed > 0
            ? `To go from ${fixed(mid)} to ${DECAY_TARGET.maxS} seconds, your room needs about ${formatArea(needed, units)} of perfect absorption. Real panels absorb less, so plan for more.`
            : `Your room is at ${fixed(mid)} seconds, and the target is ${DECAY_TARGET.maxS} or less, so it needs none.`,
          source: { text: 'Follows from Sabine’s formula' },
        },
      ],
    },
    {
      id: 'arrivals',
      title: 'Delay and reflections',
      formulas: [
        {
          id: 'delay',
          name: 'Delay between speakers',
          plain: 'The closer speaker is heard first. Delaying it by this much lets both arrive together.',
          formula: 'delay in ms = 1000 × (far distance − near distance) / speed',
          words: 'The delay, in milliseconds, is 1000 times the difference between the far and near distances, divided by the speed of sound.',
          example: `In your room, a speaker ${length(1)} closer arrives 1000 × 1 / ${speed} = ${fixed(gap)} ms early.`,
          source: { text: 'Follows from the speed of sound' },
        },
        {
          id: 'comb',
          name: 'Pitches canceled by a late arrival',
          plain: 'When the same sound arrives twice, some pitches cancel and it turns hollow. This is called comb filtering.',
          formula: 'pitch = (1, 3, 5…) × 1000 / (2 × delay in ms)',
          words: 'The canceled pitches, in hertz, are odd numbers times 1000, divided by twice the delay in milliseconds.',
          example: `That ${fixed(gap)} ms gap cancels ${combNulls(gap, 3).map((hz) => `${fixed(hz)} Hz`).join(', ')} and so on.`,
          source: { text: 'Biamp, Comb filters', url: 'https://support.biamp.com/General/Audio/Comb_filters' },
        },
        {
          id: 'wall',
          name: 'Lowest pitch canceled by the wall behind a speaker',
          plain: 'Bass travels backward too, bounces off the wall and returns out of step. EQ can’t fill the gap it leaves.',
          formula: 'pitch = speed / (4 × distance to the wall)',
          words: 'The canceled pitch, in hertz, is the speed of sound divided by four times the distance to the wall.',
          example: `A speaker ${length(1)} from the wall loses ${speed} / (4 × 1) = ${fixed(wallCancellationHz(1, c))} Hz.`,
          source: { text: 'Genelec, Back wall cancellation', url: 'https://support.genelec.com/hc/en-us/articles/360013434539-I-am-not-getting-enough-bass-do-I-have-a-backwall-cancellation' },
        },
        {
          id: 'bounce',
          name: 'First bounce off each surface',
          plain: 'A wall acts like a mirror. The app places a mirror image of the speaker behind it, then compares the two distances.',
          formula: 'level in dB = 20 × log₁₀(direct distance / bounced distance)',
          words: 'The level of the bounce, in decibels compared with the direct sound, is 20 times the base ten logarithm of the direct distance divided by the bounced distance.',
          example: main && ceiling
            ? `${main.name || 'Your main speaker'} is ${length(distance(main.pos, ear))} from the middle of the audience. Its ceiling bounce arrives ${fixed(ceiling.extraMs)} ms later and ${fixed(-ceiling.relativeDb)} dB quieter, before counting what the ceiling absorbs.`
            : 'Add a main speaker on Predict to see this for your room.',
          source: { text: 'Allen and Berkley, Image method for efficiently simulating small-room acoustics, J. Acoust. Soc. Am. 65, 943–950 (1979)', url: 'https://doi.org/10.1121/1.382599' },
        },
      ],
    },
    {
      id: 'eq',
      title: 'EQ',
      formulas: [
        {
          id: 'eq',
          name: 'What an EQ cut does at each pitch',
          plain: 'A cut is deepest at its own pitch and fades out on both sides. A higher Q makes it narrower. These are the filter’s building blocks, and the source has the rest. Your equalizer may use a slightly different filter.',
          formula: 'A = 10^(gain / 40),  α = sin(ω) / (2 × Q),  ω = 2π × pitch / sample rate',
          words: 'The filter uses three numbers. A is ten to the power of the gain divided by 40. Alpha is the sine of omega, divided by twice Q. Omega is two pi times the pitch, divided by the sample rate.',
          example: `A 6 dB cut at 100 Hz with a Q of 5 takes ${fixed(-peakGainDb(cut, 100, 48000))} dB off 100 Hz, but only ${fixed(-peakGainDb(cut, 120, 48000))} dB off 120 Hz.`,
          source: { text: 'Robert Bristow-Johnson, Audio EQ Cookbook, published by the W3C', url: 'https://www.w3.org/TR/audio-eq-cookbook' },
        },
      ],
    },
    {
      id: 'microphone',
      title: 'Measuring with a microphone',
      formulas: [
        {
          id: 'sweep',
          name: 'The test sweep',
          plain: 'The tone climbs by the same number of octaves every second, so bass gets as much time as treble.',
          formula: `pitch = ${SWEEP.fromHz} × (${SWEEP.toHz} / ${SWEEP.fromHz})^(time / ${SWEEP.seconds})`,
          words: `Pitch, in hertz, is ${SWEEP.fromHz} times ${SWEEP.toHz / SWEEP.fromHz} raised to the power of the time in seconds divided by ${SWEEP.seconds}.`,
          example: `It passes 100 Hz after ${fixed((SWEEP.seconds * Math.log(100 / SWEEP.fromHz)) / Math.log(SWEEP.toHz / SWEEP.fromHz))} seconds and 1000 Hz after ${fixed((SWEEP.seconds * Math.log(1000 / SWEEP.fromHz)) / Math.log(SWEEP.toHz / SWEEP.fromHz))}.`,
          source: { text: 'Farina, Simultaneous measurement of impulse response and distortion with a swept-sine technique, AES (2000)', url: 'https://aes2.org/publications/elibrary-page/?id=10211' },
        },
        {
          id: 'response',
          name: 'The room’s response',
          plain: 'Dividing what the microphone heard by what was played leaves only what the room, speakers and microphone added. A fast Fourier transform (FFT) splits both into pitches first.',
          formula: 'response = FFT(recording) / FFT(sweep)',
          words: 'The response is the Fourier transform of the recording, divided by the Fourier transform of the sweep.',
          example: 'If the sweep plays two pitches equally and one comes back twice as strong, the graph shows it 6 dB higher.',
          source: { text: 'The same paper by Farina describes working back from the sweep', url: 'https://aes2.org/publications/elibrary-page/?id=10211' },
        },
        {
          id: 'fade',
          name: 'Measured decay time',
          plain: 'The app adds up the energy still to come at each moment, which gives a smooth fade. It reads the slope from 5 dB down to 35 dB down (T30), or to 25 dB down (T20) in a noisier room. It times a ringing boom the same way, at that one pitch.',
          formula: 'decay time = 60 / dB lost per second',
          words: 'Decay time, in seconds, is 60 divided by the number of decibels lost each second.',
          example: 'Sound that fades by 50 dB per second has a decay time of 60 / 50 = 1.2 seconds.',
          source: { text: 'Schroeder, New method of measuring reverberation time, J. Acoust. Soc. Am. 37, 409–412 (1965)', url: 'https://doi.org/10.1121/1.1909343' },
        },
        {
          id: 'timing',
          name: 'Measured timing between speakers',
          plain: 'Both speakers play in one recording, so the unknown delay in the computer cancels out. Chirps before, between and after show whether its clocks drift, and the app corrects for that. If the sound jumped partway through, the app asks you to repeat.',
          formula: 'gap in ms = 1000 × (right arrival − left arrival) / sample rate',
          words: 'The gap, in milliseconds, is 1000 times the difference between the right and left arrivals, counted in samples, divided by the sample rate.',
          example: `At 48,000 samples per second, a gap of 48 samples is 1 ms, or ${length(c / 1000)} of travel.`,
          source: { text: 'This app’s own method, built on the sweep and response above' },
        },
      ],
    },
  ];
}

/** The same content as a document, worked with the sample room. */
export function formulaDocument(): string {
  const parts = formulas(demoVenue, 'ft').flatMap((s) => [
    `## ${s.title}`,
    ...s.formulas.flatMap((f) => [
      `### ${f.name}`,
      f.plain,
      `\`\`\`text\n${f.formula}\n\`\`\``,
      `**Example:** ${f.example}`,
      `**Source:** ${f.source.url ? `[${f.source.text}](${f.source.url})` : f.source.text}`,
    ]),
  ]);
  return `${[
    '# The math behind Room Analyzer',
    'These are the formulas the app uses, with distances in meters. The examples use its sample club: 49.2 × 32.8 × 13.1 ft (15 × 10 × 4 m), at 68 °F (20 °C). Open **The math** at the bottom of the app to see them worked with your own room.',
    'This file is made from `src/advice/formulas.ts`, and a test keeps the two the same.',
    '**Limits:** the standing wave formulas assume a box-shaped room with hard walls. Curved, sloped or L-shaped rooms get rough guidance only.',
    ...parts,
    '## Limits we chose',
    'These cutoffs are this project’s own. We found no published figure for how they are used here.',
    OWN_LIMITS.map((l) => `- ${l}`).join('\n'),
  ].join('\n\n')}\n`;
}
