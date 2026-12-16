import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
const items = ["about", "projects", "skills", "contact"];
export default function Sidebar() {
    const { t, i18n } = useTranslation();
    const [open, setOpen] = useState(false);
    const [active, setActive] = useState("home");
    useEffect(() => {
        const observer = new IntersectionObserver(entries => {
            for (const entry of entries)
                if (entry.isIntersecting)
                    setActive(entry.target.id);
        }, { rootMargin: "-15% 0px -55% 0px" });
        document.querySelectorAll("main section[id]").forEach(section => observer.observe(section));
        return () => observer.disconnect();
    }, []);
    useEffect(() => {
        const close = (event: KeyboardEvent) => { if (event.key === "Escape") {
            setOpen(false);
            document.getElementById("menu-toggle")?.focus();
        } };
        if (open)
            document.addEventListener("keydown", close);
        return () => document.removeEventListener("keydown", close);
    }, [open]);
    return <header className="site-header">
    <a className="brand" href="#home" aria-label="Gabriel Habermann — home"><span className="brand-mark">gh<span>.</span></span><span className="brand-name">Gabriel Habermann<span>Software Engineer</span></span></a>
    <button id="menu-toggle" className="menu-toggle" aria-label={t("design.menu")} aria-expanded={open} aria-controls="site-navigation" onClick={() => setOpen(!open)}>{open ? "×" : "☰"}</button>
    <nav id="site-navigation" className={`header-nav ${open ? "is-open" : ""}`} aria-label={t("design.navigation")}>
      {items.map(item => <a key={item} href={`#${item}`} aria-current={active === item ? "location" : undefined} onClick={() => setOpen(false)}>{t(`navbar.${item}`)}{item === "contact" && <span aria-hidden="true"> ↗</span>}</a>)}
    </nav>
    <div className="language-switch" aria-label={t("navbar.language")}>{["en", "pt"].map(lang => <button key={lang} className="sidebar-lang-btn" aria-pressed={i18n.resolvedLanguage?.startsWith(lang)} onClick={() => { void i18n.changeLanguage(lang); setOpen(false); }}>{lang.toUpperCase()}</button>)}</div>
  </header>;
}
