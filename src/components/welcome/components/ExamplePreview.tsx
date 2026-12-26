import { useState } from 'react';
import { Maximize2 } from 'lucide-react';
import { YadaSimulationIframe } from 'yada-preview';
import type { useHomeExample } from '../../../features/onboarding/useHomeExample';
import { useExperienceCopy } from '../../../i18n/useExperienceCopy';
import { Dialog } from '../../ui/Dialog';
import { IconButton } from '../../ui/IconButton';

export function ExamplePreview({ example, disabled }: {
  example: ReturnType<typeof useHomeExample>; disabled: boolean;
}) {
  const copy = useExperienceCopy();
  const [expanded, setExpanded] = useState(false);
  const { checkoutSelected, select, failed, diagram, url, poster } = example;
  const title = checkoutSelected ? copy.checkout : copy.apiRequest;
  const player = diagram
    ? <YadaSimulationIframe key={url} embedUrl={url} title={title} />
    : <img src={poster} alt={title} />;
  return <section className="yada-flow-preview" aria-label={copy.example}>
    <div className="yada-example-header">
      <div role="group" aria-label={copy.example}>
        {!failed && <button type="button" disabled={disabled} aria-pressed={checkoutSelected}
          onClick={() => select('checkout')}>{copy.checkout}</button>}
        <button type="button" disabled={disabled} aria-pressed={!checkoutSelected}
          onClick={() => select('request')}>{copy.apiRequest}</button>
      </div>
      <IconButton label={copy.expandExample} disabled={!diagram} onClick={() => setExpanded(true)}>
        <Maximize2 size={16} aria-hidden="true" />
      </IconButton>
    </div>
    <div className="yada-example-stage">
      {expanded ? <Dialog title={title} onClose={() => setExpanded(false)}>
        <div className="yada-example-expanded">{player}</div>
      </Dialog> : player}
    </div>
  </section>;
}
