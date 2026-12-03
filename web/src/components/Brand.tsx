import { Activity, Info } from 'lucide-react';
import { ICON } from './icon';

export const RESEARCH_NOTICE = 'Research prototype. Not a medical device. Do not use it to make treatment decisions.';

export function Wordmark({ large = false }: { large?: boolean }) {
  return (
    <span className={`wordmark${large ? ' wordmark-large' : ''}`}>
      <span className="wordmark-symbol" aria-hidden="true"><Activity size={26} strokeWidth={1.7} /></span>
      <span className="wordmark-name">Gluco<span>RAG</span></span>
    </span>
  );
}

export function ResearchNotice({ className = '' }: { className?: string }) {
  return (
    <p className={`notice ${className}`.trim()}>
      <Info {...ICON} />
      {RESEARCH_NOTICE}
    </p>
  );
}
