import { expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { PreferencesModal } from './PreferencesModal';

for (const language of ['tr', 'en'] as const) it(`keeps all three preference tab targets present in ${language}`, () => {
  const markup = renderToStaticMarkup(<PreferencesModal isOpen onClose={() => {}} language={language} theme="nord" onChangeLanguage={() => {}} onChangeTheme={() => {}} />);
  const targets = [...markup.matchAll(/role="tab"[^>]*aria-controls="([^"]+)"/g)].map(match => match[1]);
  expect(targets).toHaveLength(3);
  for (const target of targets) expect(markup).toContain(`id="${target}"`);
  expect(markup.match(/role="tabpanel"/g)).toHaveLength(3);
  expect(markup.match(/aria-selected="false" tabindex="-1"/g)).toHaveLength(2);
  expect(markup.match(/aria-selected="true" tabindex="0"/g)).toHaveLength(1);
  for (const label of language === 'tr' ? ['Depolama', 'Görünüm', 'Entegrasyonlar'] : ['Storage', 'Appearance', 'Integrations']) {
    expect(markup).toContain('>' + label + '<');
  }
});
