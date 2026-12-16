import me from "../../assets/images/me.jpg";
import badge from "../../assets/images/practitioner_badge.png";
import { useTranslation } from "react-i18next";
import "../../styles/components/about/About.css";
const About = () => {
    const { t } = useTranslation();
    return (<section id="about" className="about-section">
      <div className="about-inner">
        <h2 className="section-heading">{t("navbar.about")}</h2>
        <p className="section-subtext">{t("about.subtext")}</p>

        <div className="about-layout"><div className="about-portrait"><img src={me} alt="Gabriel Habermann" loading="lazy"/><div><strong>Gabriel Habermann</strong><span>Software Engineer</span></div><div className="certification"><img src={badge} alt="AWS Certified Cloud Practitioner" loading="lazy"/><span>AWS Certified<br /><strong>Cloud Practitioner</strong></span></div></div><div className="about-paragraphs">
          <div className="note-card about-intro">
            <p>{t("about.p1")}</p>
          </div>

          <div className="about-body">
            <p>{t("about.p2")}</p>
          </div>
        </div></div>
      </div>
    </section>);
};
export default About;
