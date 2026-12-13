import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { loadRecaptcha, RECAPTCHA_SITE_KEY, type RecaptchaApi } from '../../lib/recaptcha';

export default function Recaptcha({ onToken, resetKey }: {
  onToken: (token: string) => void;
  resetKey: number;
}) {
  const { t } = useTranslation();
  const container = useRef<HTMLDivElement>(null);
  const widget = useRef<{ api: RecaptchaApi; id: number } | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    const host = container.current;
    if (!host) return;
    // Google has no destroy API: each render gets its own element.
    const target = document.createElement('div');
    host.append(target);
    loadRecaptcha().then((api) => {
      if (!active) return;
      const id = api.render(target, {
        sitekey: RECAPTCHA_SITE_KEY,
        theme: 'dark',
        size: 'compact',
        callback: (token) => { if (active) { onToken(token); setStatus('ready'); } },
        'expired-callback': () => { if (active) onToken(''); },
        'error-callback': () => { if (active) { onToken(''); setStatus('error'); } },
      });
      widget.current = { api, id };
      setStatus('ready');
    }).catch(() => {
      if (active) { onToken(''); setStatus('error'); }
    });
    return () => {
      active = false;
      if (widget.current) widget.current.api.reset(widget.current.id);
      widget.current = null;
      target.remove();
    };
  }, [attempt, onToken]);

  useEffect(() => {
    if (widget.current) widget.current.api.reset(widget.current.id);
  }, [resetKey]);

  return (
    <div className="contact-captcha">
      <div ref={container} aria-label={t('contact.captchaLabel')} />
      {status === 'loading' && <p role="status">{t('contact.captchaLoading')}</p>}
      {status === 'error' && (
        <div role="alert">
          <p className="form-error">{t('contact.captchaFailed')}</p>
          <button type="button" className="captcha-retry" onClick={() => {
            onToken('');
            setStatus('loading');
            setAttempt((value) => value + 1);
          }}>{t('contact.captchaRetry')}</button>
        </div>
      )}
    </div>
  );
}
