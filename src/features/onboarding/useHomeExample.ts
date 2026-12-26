import { useMemo, useState } from 'react';
import { buildYadaEmbedUrl, useYadaDiagram } from 'yada-preview';
import type { YadaDiagramData } from 'yada-preview';
import type { Language, Theme } from '../../i18n/translations';
import { createStarterDiagram } from './starterDiagram';
import checkout from './checkout.png';

export type HomeDiagram = ReturnType<typeof createStarterDiagram>;

// Only the bundled poster is used here. Its metadata is checked against the
// downloadable project in the onboarding tests.
function isDiagram(data: YadaDiagramData | null): data is YadaDiagramData & HomeDiagram {
  return !!(data?.logicalData?.nodes?.length && data.logicalData.edges?.length &&
    data.logicalData.sequences?.length && data.visualData?.layoutNodes &&
    data.visualData.layoutEdges && data.visualData.timelines && data.visualData.canvas);
}

export function useHomeExample(language: Language, theme: Theme) {
  const [selected, select] = useState<'checkout' | 'request'>('checkout');
  const yadaUrl = new URL(import.meta.env.BASE_URL, typeof document === 'undefined' ? 'http://localhost/' : document.baseURI).href;
  const { projectData, embedUrl, error, rawBytes } = useYadaDiagram({ src: checkout, yadaUrl, theme, lang: language });
  const request = useMemo(() => createStarterDiagram(language), [language]);
  const requestUrl = useMemo(() => buildYadaEmbedUrl({
    yadaUrl, theme, lang: language, projectData: request as unknown as YadaDiagramData,
  }), [request, language, theme, yadaUrl]);

  const ready = isDiagram(projectData);
  const failed = !!error || (!!rawBytes && !ready);
  const checkoutSelected = selected === 'checkout' && !failed;
  const diagram = checkoutSelected ? (ready ? projectData : null) : request;
  const url = new URL(checkoutSelected ? embedUrl : requestUrl);
  url.searchParams.set('homePreview', '1');
  return { checkoutSelected, select, failed, diagram, poster: checkout, url: url.href };
}
