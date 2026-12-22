# The math behind Room Analyzer

These are the formulas the app uses, with distances in meters. The examples use its sample club: 49.2 × 32.8 × 13.1 ft (15 × 10 × 4 m), at 68 °F (20 °C). Open **The math** at the bottom of the app to see them worked with your own room.

This file is made from `src/advice/formulas.ts`, and a test keeps the two the same.

**Limits:** the standing wave formulas assume a box-shaped room with hard walls. Curved, sloped or L-shaped rooms get rough guidance only.

## Speed of sound

### Speed of sound in air

Sound travels a little faster in warm air. Pitches and delays both depend on it.

```text
speed = 331.3 × √(1 + (temperature in °F − 32) / 491.67)
```

**Example:** At 68 °F (20 °C): 331.3 × √(1 + (68 − 32) / 491.67) = 343.2 m/s, or 1126 ft/s.

**Source:** [Omni Calculator, Speed of sound](https://omnicalculator.com/physics/speed-of-sound)

## Standing waves and booms

### Pitch of a standing wave

Sound bouncing between facing walls builds up at certain pitches. Bigger rooms boom at lower ones. Here x, y and z are whole numbers (0, 1, 2…), one for each direction, and each set of three gives one wave.

```text
pitch = (speed / 2) × √((x / length)² + (y / width)² + (z / height)²)
```

**Example:** Your floor and ceiling are 13.1 ft (4 m) apart. With x = 0, y = 0 and z = 1, that is (343.2 / 2) × (1 / 4) = 42.9 Hz.

**Source:** [Sengpiel Audio, Room modes calculator](https://sengpielaudio.com/calculator-roommodes.htm)

### How loud it is at one spot

A standing wave is loudest at the walls and nearly silent at spots in between. The x is the wave’s whole number from the formula above.

```text
loudness = |cos(π × x × distance / length)|, multiplied for all three directions
```

**Example:** At ear height in the audience, 5.2 ft (1.6 m) above the floor, the 42.9 Hz wave has 31% of its full pressure.

**Source:** Follows from the standing wave formula, for hard, parallel walls

### Where it is quiet

A subwoofer placed at a quiet spot barely sets that wave off, which is why moving one can work better than EQ.

```text
distance from the wall = (1, 3, 5…) × length / (2 × x)
```

**Example:** The 42.9 Hz wave between your floor and ceiling is quietest 6.6 ft (2 m) above the floor.

**Source:** Follows from the loudness formula above, where the cosine is zero

### How narrow each boom is

The longer sound lingers, the narrower and stronger each boom. The bass graphs add up every standing wave, each this wide.

```text
width in Hz = 2.2 / decay time
```

**Example:** With 1.2 seconds of decay at 125 Hz, each boom is about 2.2 / 1.2 = 1.8 Hz wide.

**Source:** [University of Trieste, Room acoustics course notes](https://moodle2.units.it/pluginfile.php/850603/mod_resource/content/3/Room%20Acoustics.html)

### Where single booms stop mattering

Below this pitch, you hear booms one at a time. Above it, there are so many that they blur together. It is called the Schroeder frequency.

```text
pitch = 2000 × √(decay time / volume)
```

**Example:** Your room holds 600 m³ and sound lingers for 1.2 seconds: 2000 × √(1.2 / 600) = 89.4 Hz.

**Source:** [Schroeder and Kuttruff, J. Acoust. Soc. Am. 34, 76–80 (1962), as given by Arup](https://strutt.arup.com/help/Building_Acoustics/SchroederFreq.htm)

## How long sound lingers

### Decay time (Sabine)

Bigger rooms ring longer. Soft surfaces shorten it. Decay time, or RT60, is how long sound takes to fall by 60 dB.

```text
decay time = 0.161 × volume / (surface area × average absorption)
```

**Example:** Your surfaces absorb about 18% of the sound at 1000 Hz: 0.161 × 600 / (500 × 0.182) = 1.1 seconds. You typed 1.2 seconds on Predict, so the app uses that instead.

**Source:** [Sengpiel Audio, RT60 calculator](https://sengpielaudio.com/calculator-RT60.htm)

### Decay time in soft rooms (Eyring)

Sabine’s formula gives times that are too long in very absorbent rooms. This one corrects that.

```text
decay time = 0.161 × volume / (−surface area × ln(1 − average absorption))
```

**Example:** Your surfaces absorb about 18% of the sound at 1000 Hz, so your room doesn’t need this.

**Source:** [Eyring, Reverberation time in “dead” rooms, J. Acoust. Soc. Am. 1, 217–241 (1930)](https://doi.org/10.1121/1.1915175)

### How much absorption to add

This is Sabine’s formula turned around, to find how much soft material brings the decay time down to a target.

```text
absorption to add = 0.161 × volume × (1 / target time − 1 / time now)
```

**Example:** Your room is at 1.2 seconds, and the target is 1.2 or less, so it needs none.

**Source:** Follows from Sabine’s formula

## Delay and reflections

### Delay between speakers

The closer speaker is heard first. Delaying it by this much lets both arrive together.

```text
delay in ms = 1000 × (far distance − near distance) / speed
```

**Example:** In your room, a speaker 3.3 ft (1 m) closer arrives 1000 × 1 / 343.2 = 2.9 ms early.

**Source:** Follows from the speed of sound

### Pitches canceled by a late arrival

When the same sound arrives twice, some pitches cancel and it turns hollow. This is called comb filtering.

```text
pitch = (1, 3, 5…) × 1000 / (2 × delay in ms)
```

**Example:** That 2.9 ms gap cancels 171.6 Hz, 514.8 Hz, 858.0 Hz and so on.

**Source:** [Biamp, Comb filters](https://support.biamp.com/General/Audio/Comb_filters)

### Lowest pitch canceled by the wall behind a speaker

Bass travels backward too, bounces off the wall and returns out of step. EQ can’t fill the gap it leaves.

```text
pitch = speed / (4 × distance to the wall)
```

**Example:** A speaker 3.3 ft (1 m) from the wall loses 343.2 / (4 × 1) = 85.8 Hz.

**Source:** [Genelec, Back wall cancellation](https://support.genelec.com/hc/en-us/articles/360013434539-I-am-not-getting-enough-bass-do-I-have-a-backwall-cancellation)

### First bounce off each surface

A wall acts like a mirror. The app places a mirror image of the speaker behind it, then compares the two distances.

```text
level in dB = 20 × log₁₀(direct distance / bounced distance)
```

**Example:** Left main is 24.4 ft (7.44 m) from the middle of the audience. Its ceiling bounce arrives 2.7 ms later and 1.0 dB quieter, before counting what the ceiling absorbs.

**Source:** [Allen and Berkley, Image method for efficiently simulating small-room acoustics, J. Acoust. Soc. Am. 65, 943–950 (1979)](https://doi.org/10.1121/1.382599)

## EQ

### What an EQ cut does at each pitch

A cut is deepest at its own pitch and fades out on both sides. A higher Q makes it narrower. These are the filter’s building blocks, and the source has the rest. Your equalizer may use a slightly different filter.

```text
A = 10^(gain / 40),  α = sin(ω) / (2 × Q),  ω = 2π × pitch / sample rate
```

**Example:** A 6 dB cut at 100 Hz with a Q of 5 takes 6.0 dB off 100 Hz, but only 1.4 dB off 120 Hz.

**Source:** [Robert Bristow-Johnson, Audio EQ Cookbook, published by the W3C](https://www.w3.org/TR/audio-eq-cookbook)

## Measuring with a microphone

### The test sweep

The tone climbs by the same number of octaves every second, so bass gets as much time as treble.

```text
pitch = 20 × (20000 / 20)^(time / 6)
```

**Example:** It passes 100 Hz after 1.4 seconds and 1000 Hz after 3.4.

**Source:** [Farina, Simultaneous measurement of impulse response and distortion with a swept-sine technique, AES (2000)](https://aes2.org/publications/elibrary-page/?id=10211)

### The room’s response

Dividing what the microphone heard by what was played leaves only what the room, speakers and microphone added. A fast Fourier transform (FFT) splits both into pitches first.

```text
response = FFT(recording) / FFT(sweep)
```

**Example:** If the sweep plays two pitches equally and one comes back twice as strong, the graph shows it 6 dB higher.

**Source:** [The same paper by Farina describes working back from the sweep](https://aes2.org/publications/elibrary-page/?id=10211)

### Measured decay time

The app adds up the energy still to come at each moment, which gives a smooth fade. It reads the slope from 5 dB down to 35 dB down (T30), or to 25 dB down (T20) in a noisier room. It times a ringing boom the same way, at that one pitch.

```text
decay time = 60 / dB lost per second
```

**Example:** Sound that fades by 50 dB per second has a decay time of 60 / 50 = 1.2 seconds.

**Source:** [Schroeder, New method of measuring reverberation time, J. Acoust. Soc. Am. 37, 409–412 (1965)](https://doi.org/10.1121/1.1909343)

### Measured timing between speakers

Both speakers play in one recording, so the unknown delay in the computer cancels out. Chirps before, between and after show whether its clocks drift, and the app corrects for that. If the sound jumped partway through, the app asks you to repeat.

```text
gap in ms = 1000 × (right arrival − left arrival) / sample rate
```

**Example:** At 48,000 samples per second, a gap of 48 samples is 1 ms, or 1.1 ft (0.34 m) of travel.

**Source:** This app’s own method, built on the sweep and response above

## Limits we chose

These cutoffs are this project’s own. We found no published figure for how they are used here.

- Decay time switches from Sabine to Eyring once surfaces absorb more than 20% on average.
- A measured boom matches a predicted one when their pitches are within 3%.
- “Confirmed by both” needs three seats at least 3.3 ft (1 m) apart, and a prediction that follows the measured bass with a correlation of 0.6 or more. In simulated rooms, about 1 wrong room in 20 still passed.
- Predicted and measured decay times agree when they are within 30%. For timing, within 30% or 1 ms.
- EQ advice is limited to six cuts of up to 12 dB, and needs a peak that at least two thirds of the seats share.
- A boom counts as ringing when it takes at least 1.3 times as long to fade as the rest of the sound. It is timed only when it stands at least 30 dB above the noise.
- Previews stop at 300 Hz, because standing waves overlap too much above it.
