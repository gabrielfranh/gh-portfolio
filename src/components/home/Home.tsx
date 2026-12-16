import { useState } from "react";
import { useTranslation } from "react-i18next";
import Icon from "../Icon";
import "../../styles/components/home/Home.css";
const layers = ["application", "data", "infrastructure", "delivery"] as const;
export default function Home() {
    const { t } = useTranslation();
    const [layer, setLayer] = useState<typeof layers[number]>("application");
    return <section id="home" className="home-section" aria-labelledby="hero-title">
    <div className="hero-copy">
      <p className="eyebrow"><span className="status-dot"/> SOFTWARE ENGINEER · .NET & CLOUD</p>
      <h1 id="hero-title">{t("design.headline")}<br /><span>{t("design.headlineAccent")}</span></h1>
      <p className="hero-description">{t("design.intro")}</p>
      <div className="hero-actions"><a className="button-primary" href="#projects">{t("design.explore")} <span aria-hidden="true">↗</span></a><a className="button-text" href="#contact">{t("design.talk")} <span aria-hidden="true">→</span></a></div>
      <div className="home-links"><a href="https://github.com/gabrielfranh" target="_blank" rel="noreferrer"><Icon className="fa-brands fa-github"/> GitHub ↗</a><a href="https://www.linkedin.com/in/gabrielfranh/" target="_blank" rel="noreferrer"><Icon className="fa-brands fa-linkedin"/> LinkedIn ↗</a></div>
    </div>
    <div className="architecture-panel">
      <div className="panel-top"><span><span className="status-dot"/> {t("design.overview")}</span><span aria-hidden="true">↗</span></div>
      <div className="architecture-canvas">
        <div className="client-node"><span aria-hidden="true">⌘</span> {t("design.client")} <small>React / TypeScript</small></div>
        <div className="connector" aria-hidden="true"><span>HTTPS / JSON</span></div>
        <div className="architecture-layers" role="group" aria-label={t("design.layerLabel")}>
          {layers.map((item, index) => <button key={item} aria-pressed={layer === item} className={`architecture-node ${layer === item ? "selected" : ""}`} onClick={() => setLayer(item)}><span className="node-index">0{index + 1}</span><span><strong>{t(`design.layers.${item}.title`)}</strong><small>{t(`design.layers.${item}.stack`)}</small></span><span className="node-symbol" aria-hidden="true">{["◇", "▤", "⌘", "↗"][index]}</span></button>)}
        </div>
        <div className="infra-line"><span>Docker</span><span>Kubernetes</span><span>AWS</span></div>
      </div>
      <div className="architecture-detail" aria-live="polite"><span className="eyebrow">{t("design.detail")}</span><p>{t(`design.layers.${layer}.description`)}</p></div>
      <div className="panel-bottom"><span>{t("design.illustrative")}</span><span aria-hidden="true">01 — 04</span></div>
    </div>
    <div className="hero-baseline"><span>{t("design.focus")}</span><a href="#projects">{t("design.scroll")} <span aria-hidden="true">↓</span></a></div>
  </section>;
}
