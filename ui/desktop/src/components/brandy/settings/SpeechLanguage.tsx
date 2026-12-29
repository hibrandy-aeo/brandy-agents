import { Row } from './rows';
import { useEngineSetting } from './useSetting';

/** The languages that the speech model writes down well, by how many people speak them. */
const CODES = [
  'en',
  'zh',
  'hi',
  'es',
  'ar',
  'fr',
  'bn',
  'pt',
  'ru',
  'ur',
  'id',
  'de',
  'ja',
  'tr',
  'ko',
  'vi',
  'it',
  'pl',
  'uk',
  'nl',
  'th',
  'fa',
  'ro',
  'el',
  'cs',
  'hu',
  'sv',
  'he',
  'da',
  'fi',
  'no',
];
const names = new Intl.DisplayNames(['en'], { type: 'language' });

export function SpeechLanguage() {
  const language = useEngineSetting<string>('LOCAL_WHISPER_LANGUAGE');
  return (
    <Row title="The language you speak">
      <select
        className="b-input b-short"
        aria-label="The language you speak"
        value={language.value ?? 'en'}
        disabled={!language.ready}
        onChange={(event) => void language.save(event.target.value)}
      >
        {CODES.map((code) => (
          <option key={code} value={code}>
            {names.of(code)}
          </option>
        ))}
      </select>
    </Row>
  );
}
