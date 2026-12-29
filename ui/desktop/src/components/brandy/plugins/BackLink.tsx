import { Icon } from '../ui';

export const BackLink = ({ label, onClick }: { label: string; onClick: () => void }) => (
  <div className="b-uplink">
    <button type="button" onClick={onClick}>
      <Icon name="back" />
      {label}
    </button>
  </div>
);
