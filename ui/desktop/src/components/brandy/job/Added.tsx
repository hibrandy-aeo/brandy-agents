import { Icon, IconBtn } from '../ui';

/** A file, folder or picture that goes along with the message. */
export function Added({
  name,
  folder = false,
  picture,
  loading = false,
  error,
  onRemove,
}: {
  name: string;
  folder?: boolean;
  picture?: string;
  loading?: boolean;
  error?: string;
  onRemove: () => void;
}) {
  return (
    <li className={error ? 'b-bad' : undefined}>
      {picture ? <img src={picture} alt="" /> : <Icon name={folder ? 'folder' : 'file'} />}
      <span>
        <b title={name}>{name}</b>
        {(loading || error) && <small>{error ?? 'Reading it'}</small>}
      </span>
      {!loading && <IconBtn icon="x" label={`Remove ${name}`} onClick={onRemove} />}
    </li>
  );
}
