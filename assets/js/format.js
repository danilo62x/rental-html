/* ===== Money / date formatting helpers — mirrors React lib/format.ts =====
   Currency follows the active i18n language (BRL/USD/EUR). Exposes global.Format. */
(function (global) {
  const LOCALE_MAP = {
    'pt-BR': { locale: 'pt-BR', currency: 'BRL' },
    en: { locale: 'en-US', currency: 'USD' },
    es: { locale: 'es-ES', currency: 'EUR' },
  };

  function cfgFor(lang) {
    return LOCALE_MAP[lang] || LOCALE_MAP['pt-BR'];
  }

  /** Format a currency value respecting the active i18n language. */
  function formatCurrency(value, lang) {
    const cfg = cfgFor(lang);
    return new Intl.NumberFormat(cfg.locale, {
      style: 'currency',
      currency: cfg.currency,
      maximumFractionDigits: 0,
    }).format(value);
  }

  /** Compact number format, e.g. 2840 -> 2.8k */
  function formatCompact(value, lang) {
    const cfg = cfgFor(lang);
    return new Intl.NumberFormat(cfg.locale, { notation: 'compact', maximumFractionDigits: 1 }).format(value);
  }

  /** Plain number with thousands separators. */
  function formatNumber(value, lang) {
    const cfg = cfgFor(lang);
    return new Intl.NumberFormat(cfg.locale).format(value);
  }

  /** Locale-aware date format. */
  function formatDate(iso, lang) {
    const cfg = cfgFor(lang);
    return new Intl.DateTimeFormat(cfg.locale, { dateStyle: 'medium' }).format(new Date(iso));
  }

  /** Locale-aware date + time format. */
  function formatDateTime(iso, lang) {
    const cfg = cfgFor(lang);
    return new Intl.DateTimeFormat(cfg.locale, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));
  }

  /** Just the time portion, e.g. 10:00. */
  function formatTime(iso, lang) {
    const cfg = cfgFor(lang);
    return new Intl.DateTimeFormat(cfg.locale, { timeStyle: 'short' }).format(new Date(iso));
  }

  /** Relative time from an ISO timestamp (rough, mock-friendly). */
  function fromNow(iso, lang) {
    const cfg = cfgFor(lang);
    const rtf = new Intl.RelativeTimeFormat(cfg.locale, { numeric: 'auto' });
    const diff = Date.now() - new Date(iso).getTime();
    const mins = Math.round(diff / 60000);
    if (Math.abs(mins) < 60) return rtf.format(-mins, 'minute');
    const hours = Math.round(mins / 60);
    if (Math.abs(hours) < 24) return rtf.format(-hours, 'hour');
    const days = Math.round(hours / 24);
    return rtf.format(-days, 'day');
  }

  /** Short month label (used by chart x-axis). */
  function monthShort(iso, lang) {
    const cfg = cfgFor(lang);
    return new Intl.DateTimeFormat(cfg.locale, { month: 'short' }).format(new Date(iso));
  }

  global.Format = {
    formatCurrency,
    formatCompact,
    formatNumber,
    formatDate,
    formatDateTime,
    formatTime,
    fromNow,
    monthShort,
  };
})(window);
