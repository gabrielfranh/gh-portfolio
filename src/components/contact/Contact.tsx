import Icon from "../Icon";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import emailjs from "@emailjs/browser";
import Recaptcha from "./Recaptcha";
import "../../styles/components/contact/Contact.css";

import { CONTACT_LIMITS, validateContact, type ContactData, type ContactErrors as FormErrors } from "../../lib/contact";

const Contact = () => {
  const { t } = useTranslation();
  const [showToast, setShowToast] = useState(false);
  const [sending, setSending] = useState(false);
  const [errors, setErrors] = useState<FormErrors>({ name: "", email: "", message: "" });
  const [touched, setTouched] = useState({ name: false, email: false, message: false });
  const form = useRef<HTMLFormElement>(null);
  const inFlight = useRef(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [sendError, setSendError] = useState(false);
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaRequired, setCaptchaRequired] = useState(false);
  const [captchaResetKey, setCaptchaResetKey] = useState(0);
  const handleCaptchaToken = useCallback((token: string) => {
    setCaptchaToken(token);
    if (token) setCaptchaRequired(false);
  }, []);
  useEffect(() => () => clearTimeout(toastTimer.current), []);

  const translateErrors = (data: ContactData): FormErrors => {
    const result = validateContact(data);
    return {
      name: result.name ? t(`contact.errors.${result.name}`) : "",
      email: result.email ? t(`contact.errors.${result.email}`) : "",
      message: result.message ? t(`contact.errors.${result.message}`) : "",
    };
  };

  const fieldError = (field: keyof FormErrors, value: string) =>
    translateErrors({ name: "", email: "", message: "", [field]: value })[field];

  const handleBlur = (field: keyof FormErrors, value: string) => {
    setTouched((prev) => ({ ...prev, [field]: true }));
    setErrors((prev) => ({ ...prev, [field]: fieldError(field, value) }));
  };

  const handleChange = (field: keyof FormErrors, value: string) => {
    if (!touched[field]) return;
    setErrors((prev) => ({ ...prev, [field]: fieldError(field, value) }));
  };

  const sendEmail = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.current || inFlight.current) return;

    const formData = new FormData(form.current);
    if (formData.get("website")) return;
    const data = {
      name: formData.get("user_name") as string ?? "",
      email: formData.get("user_email") as string ?? "",
      message: formData.get("message") as string ?? "",
    };

    const newErrors = translateErrors(data);
    setErrors(newErrors);
    setTouched({ name: true, email: true, message: true });

    setCaptchaRequired(!captchaToken);
    if (Object.values(newErrors).some(Boolean) || !captchaToken) return;

    inFlight.current = true;
    setShowToast(false);
    setSendError(false);
    setSending(true);
    emailjs
      .send("service_g0tbslt", "template_l2e6cjg", {
        user_name: data.name.trim(),
        user_email: data.email.trim(),
        message: data.message.trim(),
        "g-recaptcha-response": captchaToken,
      }, {
        publicKey: "j22QuQ7tut3HcbBN9",
        limitRate: { id: "portfolio-contact", throttle: 60000 },
      })
      .then(() => {
        setShowToast(true);
        form.current?.reset();
        setTouched({ name: false, email: false, message: false });
        setErrors({ name: "", email: "", message: "" });
        clearTimeout(toastTimer.current);
        toastTimer.current = setTimeout(() => setShowToast(false), 4000);
      })
      .catch(() => setSendError(true))
      .finally(() => {
        inFlight.current = false;
        setSending(false);
        setCaptchaToken("");
        setCaptchaResetKey((value) => value + 1);
      });
  };

  return (
    <section className="contact-section" id="contact">
      <h2 className="section-heading">{t("contact.title")}</h2>
      <p className="section-subtext">{t("contact.subTitle")}</p>

      <div className="contact-layout">
        {/* ── Info column ── */}
        <div className="contact-info">
          <div className="note-card contact-info-card">
            <p className="contact-email">
              <Icon className="fa-solid fa-envelope" />
              dev@gabrielhabermann.com
            </p>

            <div className="contact-socials">
              <a
                href="https://github.com/gabrielfranh"
                target="_blank"
                rel="noopener noreferrer"
                className="contact-social-link"
                aria-label="GitHub"
              >
                <Icon className="fa-brands fa-github" />
                <span>GitHub</span>
              </a>
              <a
                href="https://linkedin.com/in/gabrielfranh"
                target="_blank"
                rel="noopener noreferrer"
                className="contact-social-link"
                aria-label="LinkedIn"
              >
                <Icon className="fa-brands fa-linkedin" />
                <span>LinkedIn</span>
              </a>
            </div>
          </div>
        </div>

        {/* ── Form column ── */}
        <div className="contact-form-wrapper">
          <div className="compose-header">
            <Icon className="fa-solid fa-file-lines" />
            <span>// new-message.md</span>
          </div>

          <form ref={form} onSubmit={sendEmail} className="compose-form" noValidate>
            <div className="contact-honeypot" aria-hidden="true">
              <label htmlFor="website">Website</label>
              <input id="website" name="website" type="text" tabIndex={-1} autoComplete="off" />
            </div>

            {/* Name */}
            <div className="form-group">
              <label htmlFor="user_name" className="form-label">
                <span className="form-label-key">from:</span>
              </label>
              <input
                aria-label={t("contact.name")}
                aria-invalid={Boolean(errors.name)}
                aria-describedby={errors.name ? "user_name-error" : undefined}
                id="user_name"
                type="text"
                maxLength={CONTACT_LIMITS.name}
                autoComplete="name"
                name="user_name"
                className={`form-input ${errors.name ? "form-input--error" : ""}`}
                placeholder={t("contact.namePlaceholder")}
                onBlur={(e) => handleBlur("name", e.target.value)}
                onChange={(e) => handleChange("name", e.target.value)}
              />
              {errors.name && (
                <span className="form-error" id="user_name-error">
                  <Icon className="fa-solid fa-triangle-exclamation" /> {errors.name}
                </span>
              )}
            </div>

            {/* Email */}
            <div className="form-group">
              <label htmlFor="user_email" className="form-label">
                <span className="form-label-key">email:</span>
              </label>
              <input
                aria-label={t("contact.email")}
                aria-invalid={Boolean(errors.email)}
                aria-describedby={errors.email ? "user_email-error" : undefined}
                id="user_email"
                type="email"
                maxLength={CONTACT_LIMITS.email}
                autoComplete="email"
                name="user_email"
                className={`form-input ${errors.email ? "form-input--error" : ""}`}
                placeholder={t("contact.emailPlaceholder")}
                onBlur={(e) => handleBlur("email", e.target.value)}
                onChange={(e) => handleChange("email", e.target.value)}
              />
              {errors.email && (
                <span className="form-error" id="user_email-error">
                  <Icon className="fa-solid fa-triangle-exclamation" /> {errors.email}
                </span>
              )}
            </div>

            {/* Message */}
            <div className="form-group">
              <label htmlFor="message" className="form-label">
                <span className="form-label-key">body:</span>
              </label>
              <textarea
                aria-label={t("contact.message")}
                aria-invalid={Boolean(errors.message)}
                aria-describedby={errors.message ? "message-error" : undefined}
                id="message"
                maxLength={CONTACT_LIMITS.message}
                name="message"
                className={`form-input form-textarea ${errors.message ? "form-input--error" : ""}`}
                placeholder={t("contact.messagePlaceholder")}
                rows={6}
                onBlur={(e) => handleBlur("message", e.target.value)}
                onChange={(e) => handleChange("message", e.target.value)}
              />
              {errors.message && (
                <span className="form-error" id="message-error">
                  <Icon className="fa-solid fa-triangle-exclamation" /> {errors.message}
                </span>
              )}
            </div>

            <Recaptcha onToken={handleCaptchaToken} resetKey={captchaResetKey} />
            {captchaRequired && <p className="form-error" role="alert">{t("contact.captchaRequired")}</p>}
            {sendError && <p className="form-error" role="alert">{t("contact.sendError")}</p>}
            <button type="submit" className="btn-send" disabled={sending}>
              {sending ? (
                <><Icon className="fa-solid fa-spinner fa-spin" /> {t("contact.sending")}</>
              ) : (
                <><Icon className="fa-solid fa-paper-plane" /> {t("contact.submit")} →</>
              )}
            </button>
          </form>
        </div>
      </div>

      {/* Toast */}
      {showToast && (
        <div className="toast-success" role="status">
          <Icon className="fa-solid fa-circle-check" />
          {t("contact.messageSent")}
        </div>
      )}
    </section>
  );
};

export default Contact;
