import { Spark } from '../ui';

/** Drawn from the parts of the app, so they follow its colors in light and dark. */
export const ChromePicture = () => (
  <div className="b-app-pic b-pic-chrome" aria-hidden="true">
    <div className="b-pic-tabs">
      <i />
      <b>Brandy</b>
      <i className="b-pic-tab">Spring campaign</i>
      <i />
    </div>
    <div className="b-pic-page">
      <span />
      <span />
      <span />
      <em>
        <Spark />
        Brandy is filling in the form
      </em>
    </div>
  </div>
);

export const TerminalPicture = ({ command }: { command: string }) => (
  <div className="b-app-pic b-pic-term" aria-hidden="true">
    <p>
      <i>&gt;</i> {command}
    </p>
    <p>
      <Spark /> I read your brand notes. Here are three openings for the spring campaign:
    </p>
    <p>
      <i>1</i> The first harvest is here
    </p>
    <p>
      <i>2</i> Two weeks, then it is gone
    </p>
  </div>
);
