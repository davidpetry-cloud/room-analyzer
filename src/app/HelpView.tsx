const PREDICT = [
  ['Describe the room.', 'Under Your venue, type the length, width and height. If you know how long sound lingers (RT60), add it too.'],
  ['Choose the materials.', 'Open Surfaces and pick what the floor, ceiling and walls are made of.'],
  ['Place everything.', 'Open Stage to set its width, depth and height. Then open Speakers, or drag the markers on the room plan. You can also select a marker and move it with the arrow keys.'],
  ['Pick a problem.', 'The list starts with the most serious. The room plan then shows where a boom is loud and where it is quiet.'],
  ['Read the fixes in order.', 'Start with placement, because it is often free. EQ comes last, because it can’t change the room.'],
];
const MEASURE = [
  ['Connect your gear.', 'Use a laptop or desktop with a microphone, and connect it to your speakers. A measurement microphone with a calibration file gives the most trustworthy results.'],
  ['Turn on the microphone.', 'Your browser asks for permission first. Load the calibration file if you have one.'],
  ['Measure a seat.', 'Put the microphone at ear height, name the seat and press Measure this seat. Keep the room quiet until it finishes.'],
  ['Repeat in at least three seats.', 'One seat can mislead, so EQ advice waits until you have three measured with the same speakers.'],
  ['Compare timing.', 'Put the microphone the same distance from the left and right speakers, then press Compare timing. It shows which one arrives first.'],
  ['Read what to fix.', 'Make one change at a time, then measure again to see if it helped.'],
];
const PLAN = [
  ['Place your seats.', 'On Measure, add how far each seat is from the upstage wall and the house left wall. With three or more, at least 3.3 ft (1 m) apart, the app can check its prediction against your room.'],
  ['Open Fix.', 'It lists every problem, best supported first. Confirmed by both means the prediction and your measurements agree.'],
  ['Look at the previews.', 'Each one estimates what a change would do before you buy or move anything, and says so when it wouldn’t help.'],
];
const VERDICTS = [
  ['Treatment', 'The room needs bass traps, panels or curtains. EQ can’t shorten how long sound lingers.'],
  ['Delay', 'One speaker arrives early. Add the delay shown in your mixer or speaker processor.'],
  ['EQ', 'Most seats hear this pitch too loudly. Enter the cut shown in your equalizer.'],
  ['Leave alone', 'Sound cancels itself here. Boosting it wastes power and can overload the speaker.'],
];

const TERMS = [
  ['Upstage', 'Toward the back of the stage, away from the audience.'],
  ['Downstage', 'Toward the audience.'],
  ['Stage left and stage right', 'The performer’s left and right, facing the audience.'],
  ['Center stage', 'The middle of the stage.'],
  ['Offstage', 'Beside the stage, out of the playing area. In a theater, these spaces are the wings.'],
  ['Apron', 'The part of a theater stage in front of the proscenium, the frame around the stage opening. Include it when you enter the stage depth here, even if the theater’s own drawings measure from the frame.'],
  ['House', 'Where the audience sits.'],
  ['House left and house right', 'The audience’s left and right, facing the stage. House left is stage right, and it’s where the left main speaker goes.'],
];

const Steps = ({ steps }: { steps: string[][] }) => (
  <ol className="fixes">
    {steps.map(([what, how]) => <li key={what} className="fix"><p><strong>{what}</strong> {how}</p></li>)}
  </ol>
);

export function HelpView() {
  return (
    <main className="help">
      <div>
        <h2 tabIndex={-1}>How to use Room Analyzer</h2>
        <p>Predict finds likely problems from the room’s size. Measure tests the real room with a microphone. Fix brings both together in one plan. You can use Predict or Measure alone, but they work best together.</p>
      </div>
      <section className="panel" aria-labelledby="help-predict">
        <h3 id="help-predict">Predict problems without a microphone</h3>
        <Steps steps={PREDICT} />
        <p><a href="#predict">Go to Predict</a>. It opens with a sample club, so you can explore before entering your own room.</p>
      </section>
      <section className="panel" aria-labelledby="help-measure">
        <h3 id="help-measure">Measure the real room</h3>
        <p className="caution">Turn your system down before the first sweep, and protect your hearing. Press Stop or the Escape key to silence it at any time.</p>
        <Steps steps={MEASURE} />
        <p><a href="#measure">Go to Measure</a>. No microphone handy? Press Load sample measurements there to see what results look like.</p>
      </section>
      <section className="panel" aria-labelledby="help-plan">
        <h3 id="help-plan">Decide what to fix</h3>
        <Steps steps={PLAN} />
        <p><a href="#fix">Go to Fix</a>.</p>
      </section>
      <section className="panel" aria-labelledby="help-terms">
        <h3 id="help-terms">Stage directions</h3>
        <p>The app treats the stage as a rectangle with the audience on one side. For a thrust stage or theater in the round, treat the results as a rough guide.</p>
        <dl>
          {TERMS.map(([name, meaning]) => <div key={name}><dt>{name}</dt><dd>{meaning}</dd></div>)}
        </dl>
      </section>
      <section className="panel" aria-labelledby="help-verdicts">
        <h3 id="help-verdicts">What the results mean</h3>
        <dl>
          {VERDICTS.map(([name, meaning]) => <div key={name}><dt>{name}</dt><dd>{meaning}</dd></div>)}
        </dl>
      </section>
      <section className="panel" aria-labelledby="help-know">
        <h3 id="help-know">Good to know</h3>
        <ul>
          <li>Predictions are estimates. Measure before you buy treatment or set EQ.</li>
          <li>Your room and results are saved only in this browser. Press Export project to keep a copy or move it to another computer.</li>
          <li>Recordings are never saved, and nothing is sent anywhere. Leaving the Measure page turns the microphone off.</li>
          <li>Curious how it works? <a href="#math">See the math</a>, with examples from your own room.</li>
          <li>Have a qualified rigger install anything overhead, and check that materials meet local fire rules.</li>
        </ul>
      </section>
    </main>
  );
}
