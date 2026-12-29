import { useEffect, useState } from 'react';
import { acpGetProviderDetails } from '../../../acp/providers';
import type { ProviderDetails } from '../../../types/providers';
import { toastError } from '../../../toasts';
import { errorMessage } from '../../../utils/conversionUtils';
import { Icon } from '../ui';
import { ToolLogo, modelLogo } from '../ToolLogo';
import { byRank, isFirst, moreServices, serviceAbout, serviceName, useServices } from './services';
import { useKept } from '../kept';

const matches = (service: ProviderDetails, query: string) =>
  `${serviceName(service)} ${service.metadata.display_name} ${serviceAbout(service)}`
    .toLowerCase()
    .includes(query.toLowerCase());

function Rows({
  services,
  onPick,
}: {
  services: ProviderDetails[];
  onPick: (service: ProviderDetails) => void;
}) {
  return (
    <ul className="b-hits b-tall b-flat">
      {services.map((service) => (
        <li key={service.name}>
          <button type="button" onClick={() => onPick(service)}>
            <ToolLogo name={serviceName(service)} picture={modelLogo(service.name)} />
            <span>
              <b>{serviceName(service)}</b>
              <small>{serviceAbout(service)}</small>
            </span>
            {service.is_configured && <small className="b-is">Connected</small>}
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Every service a key or an account can be used with, the well-known ones first. */
export function ServiceList({
  onPick,
  onOwn,
}: {
  onPick: (service: ProviderDetails) => void;
  onOwn: () => void;
}) {
  const known = useServices();
  const [extra, setExtra] = useKept<ProviderDetails[]>('more services', []);
  const [query, setQuery] = useState('');
  const [all, setAll] = useState(false);
  useEffect(() => {
    moreServices().then(setExtra, () => {});
  }, [setExtra]);

  const pick = async (service: ProviderDetails) => {
    if (service.provider_type !== 'Catalog') return onPick(service);
    try {
      onPick(await acpGetProviderDetails(service.name));
    } catch (e) {
      toastError({ title: `Could not open ${serviceName(service)}`, msg: errorMessage(e) });
    }
  };

  const names = new Set(known?.map((service) => serviceName(service).toLowerCase()));
  const rest = extra.filter((service) => !names.has(serviceName(service).toLowerCase()));
  const everything = [...(known ?? []), ...rest].sort(byRank);
  const words = query.trim();
  const shown = everything.filter((service) =>
    words ? matches(service, words) : all || isFirst(service)
  );

  return (
    <>
      <label className="b-searchbox">
        <Icon name="search" />
        <input
          data-first
          type="search"
          aria-label="Search services"
          placeholder="Search services"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      <div className="b-sheet-scroll b-tallest">
        <Rows services={shown} onPick={(service) => void pick(service)} />
        {words && shown.length === 0 && (
          <p className="b-none">
            No service is called “{words}”.{' '}
            <button type="button" className="b-link" onClick={onOwn}>
              Add it by its address
            </button>
          </p>
        )}
      </div>
      {!words && (
        <div className="b-act">
          {!all && known && (
            <button type="button" className="b-link" onClick={() => setAll(true)}>
              Show all {everything.length}
            </button>
          )}
          <span className="b-grow" />
          <button type="button" className="b-link" onClick={onOwn}>
            Add your own server
          </button>
        </div>
      )}
    </>
  );
}
