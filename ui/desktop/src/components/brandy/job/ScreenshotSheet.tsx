import { useCallback, useEffect, useState } from 'react';
import type { CapturePlace } from '../../../brandy/api';
import { Btn, Problem, Sheet } from '../ui';

function Places({
  title,
  places,
  onPick,
}: {
  title: string;
  places: CapturePlace[];
  onPick: (place: CapturePlace) => void;
}) {
  if (places.length === 0) return null;
  return (
    <section>
      <h3 className="b-day-h">{title}</h3>
      <ul className="b-places">
        {places.map((place) => (
          <li key={place.id}>
            <button type="button" onClick={() => onPick(place)}>
              <img src={place.preview} alt="" draggable={false} />
              <span title={place.name}>{place.name}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Takes a picture of a screen or a window and adds it to the message. */
export function ScreenshotSheet({
  onTaken,
  onClose,
}: {
  onTaken: (picture: string) => void;
  onClose: () => void;
}) {
  const [places, setPlaces] = useState<CapturePlace[]>();
  const [forbidden, setForbidden] = useState(false);
  const [problem, setProblem] = useState('');

  const look = useCallback(async () => {
    try {
      const found = await window.electron.brandy.capture.places();
      setForbidden(!found);
      setPlaces(found ?? []);
      if (found?.length === 0) setProblem('There is no window to take a picture of.');
    } catch {
      setPlaces([]);
      setProblem('Your computer did not let the app see the screen.');
    }
  }, []);
  useEffect(() => void look(), [look]);

  const take = async (place: CapturePlace) => {
    setProblem('');
    const picture = await window.electron.brandy.capture.take(place.id).catch(() => null);
    if (picture) {
      onTaken(picture);
      onClose();
      return;
    }
    setProblem(`“${place.name}” is closed or hidden. Pick another one.`);
    void look();
  };

  return (
    <Sheet label="Take a screenshot" size="wide" onClose={onClose}>
      <h2 className="b-h2">Take a screenshot</h2>
      <p className="b-sheet-p">Pick what the agent should see. Only this one picture is added.</p>
      {problem && <Problem>{problem}</Problem>}
      {forbidden && (
        <Problem>
          Your Mac asks you to allow this first. Turn on Brandy Agents under Screen Recording, then
          open the app again.{' '}
          <button
            type="button"
            className="b-link"
            onClick={() => void window.electron.brandy.capture.allow()}
          >
            Open that setting
          </button>
        </Problem>
      )}
      <div className="b-sheet-scroll b-tallest">
        {!places && (
          <i className="b-run-dots" role="status" aria-label="Looking for screens and windows" />
        )}
        <Places
          title="Whole screen"
          places={places?.filter((place) => place.screen) ?? []}
          onPick={(place) => void take(place)}
        />
        <Places
          title="One window"
          places={places?.filter((place) => !place.screen) ?? []}
          onPick={(place) => void take(place)}
        />
      </div>
      <div className="b-act">
        <Btn onClick={onClose}>Cancel</Btn>
      </div>
    </Sheet>
  );
}
