import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { assetUrl, examples, type Example, type ShowcaseLanguage } from './catalog';

const copy = {
  en: { title: 'Explore the examples', previous: 'Previous examples', next: 'Next examples', count: 'examples', hint: 'Swipe or use the arrows to explore.' },
  tr: { title: 'Örnekleri keşfedin', previous: 'Önceki örnekler', next: 'Sonraki örnekler', count: 'örnek', hint: 'Kaydırarak veya oklarla keşfedin.' },
};
const motion = (): ScrollBehavior => matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';

export function ExampleGallery({ selected, language, onSelect }: {
  selected: Example; language: ShowcaseLanguage; onSelect: (example: Example) => void;
}) {
  const rail = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: true, end: false });
  const t = copy[language];
  useEffect(() => {
    const element = rail.current!;
    const update = () => setEdges({ start: element.scrollLeft < 2, end: element.scrollWidth - element.clientWidth - element.scrollLeft < 2 });
    const observer = new ResizeObserver(update);
    observer.observe(element);
    element.addEventListener('scroll', update, { passive: true });
    update();
    return () => { observer.disconnect(); element.removeEventListener('scroll', update); };
  }, []);
  useEffect(() => {
    const element = rail.current!;
    const card = element.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
    if (!card) return;
    const bounds = element.getBoundingClientRect(), target = card.getBoundingClientRect();
    const delta = target.left < bounds.left ? target.left - bounds.left - 4 : target.right > bounds.right ? target.right - bounds.right + 4 : 0;
    if (delta) element.scrollBy({ left: delta, behavior: motion() });
  }, [selected.id]);
  const scroll = (direction: number) => rail.current?.scrollBy({ left: direction * (rail.current.clientWidth + 18), behavior: motion() });
  return <section className="gallery-shell" aria-labelledby="gallery-title">
    <div className="gallery-heading"><div><h2 id="gallery-title">{t.title}<span>{examples.length} {t.count}</span></h2><p>{t.hint}</p></div>
      <div className="gallery-navigation"><button type="button" aria-label={t.previous} aria-controls="example-gallery" disabled={edges.start} onClick={() => scroll(-1)}><ChevronLeft size={20}/></button>
        <button type="button" aria-label={t.next} aria-controls="example-gallery" disabled={edges.end} onClick={() => scroll(1)}><ChevronRight size={20}/></button></div>
    </div>
    <div ref={rail} id="example-gallery" className="gallery" onKeyDown={event => {
      if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
      const buttons = [...rail.current!.querySelectorAll<HTMLButtonElement>('.example-card')];
      const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
      if (current < 0) return;
      event.preventDefault();
      const index = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : Math.max(0, Math.min(buttons.length - 1, current + (event.key === 'ArrowRight' ? 1 : -1)));
      const target = buttons[index];
      target.focus({ preventScroll: true });
      const bounds = rail.current!.getBoundingClientRect(), card = target.getBoundingClientRect();
      const delta = card.left < bounds.left ? card.left - bounds.left - 4 : card.right > bounds.right ? card.right - bounds.right + 4 : 0;
      rail.current!.scrollBy({ left: delta, behavior: motion() });
    }}>
      {examples.map(example => <button key={example.id} type="button" className={`example-card ${selected.id === example.id ? 'selected' : ''}`} aria-pressed={selected.id === example.id}
        onClick={() => onSelect(example)} style={{ '--example-color': example.color } as React.CSSProperties}>
        <div className="card-image"><img src={assetUrl(example.id, 'png')} alt={example[language].question} width="1200" height="650" loading={example.id === 'checkout' ? 'eager' : 'lazy'} /><span className="card-arrow"><ArrowDown size={17}/></span></div>
        <div className="card-copy"><span>{example[language].category}</span><h3>{example[language].title}</h3><p>{example[language].features.slice(0,2).join(' · ')}</p></div>
      </button>)}
    </div>
  </section>;
}
