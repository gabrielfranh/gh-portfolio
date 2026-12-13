// Public site key. The matching secret belongs only in the EmailJS dashboard.
export const RECAPTCHA_SITE_KEY = '6LemT0YuAAAAAG21hTGUm4Sqhez7U5t93Wui7Nu2';
export const RECAPTCHA_SCRIPT_URL = 'https://www.google.com/recaptcha/api.js?onload=__portfolioRecaptchaLoaded&render=explicit';

export type RecaptchaApi = {
  render: (container: HTMLElement, options: {
    sitekey: string;
    theme: 'dark';
    size: 'compact';
    callback: (token: string) => void;
    'expired-callback': () => void;
    'error-callback': () => void;
  }) => number;
  reset: (widgetId: number) => void;
};

type RecaptchaScope = {
  grecaptcha?: RecaptchaApi;
  __portfolioRecaptchaLoaded?: () => void;
};

declare global {
  interface Window {
    grecaptcha?: RecaptchaApi;
    __portfolioRecaptchaLoaded?: () => void;
  }
}

/** Share one load across StrictMode/remounts; allow retry after failure. */
export function createRecaptchaLoader(scope: RecaptchaScope, document: Document, timeoutMs = 15000) {
  let loading: Promise<RecaptchaApi> | undefined;
  return function loadRecaptcha(): Promise<RecaptchaApi> {
    if (typeof scope.grecaptcha?.render === 'function') return Promise.resolve(scope.grecaptcha);
    if (loading) return loading;
    loading = new Promise<RecaptchaApi>((resolve, reject) => {
      const script = document.createElement('script');
      let settled = false;
      const cleanup = () => {
        clearTimeout(timer);
        delete scope.__portfolioRecaptchaLoaded;
      };
      const fail = () => {
        if (settled) return;
        settled = true;
        cleanup();
        script.remove();
        loading = undefined;
        reject(new Error('Unable to load reCAPTCHA'));
      };
      const timer = setTimeout(fail, timeoutMs);
      scope.__portfolioRecaptchaLoaded = () => {
        if (settled) return;
        if (typeof scope.grecaptcha?.render !== 'function') { fail(); return; }
        settled = true;
        cleanup();
        resolve(scope.grecaptcha);
      };
      script.src = RECAPTCHA_SCRIPT_URL;
      script.async = true;
      script.defer = true;
      script.onerror = fail;
      document.head.append(script);
    });
    return loading;
  };
}

let browserLoader: (() => Promise<RecaptchaApi>) | undefined;
export function loadRecaptcha() {
  browserLoader ??= createRecaptchaLoader(window, document);
  return browserLoader();
}
