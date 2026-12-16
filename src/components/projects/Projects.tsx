import Icon from "../Icon";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import "../../styles/components/projects/Projects.css";
import { parseRepositories, type Repo } from "../../lib/repositories";
const Projects = () => {
    const { t } = useTranslation();
    const [repos, setRepos] = useState<Repo[]>([]);
    const [selectedLanguage, setSelectedLanguage] = useState<string>("All");
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(false);
    const filteredRepos = selectedLanguage === "All" ? repos : repos.filter((repo) => repo.language === selectedLanguage);
    const languages = Array.from(new Set(repos.map((repo) => repo.language).filter((lang): lang is string => Boolean(lang))));
    useEffect(() => {
        const controller = new AbortController();
        fetch("https://api.github.com/users/gabrielfranh/repos", { signal: controller.signal })
            .then((res) => {
            if (!res.ok)
                throw new Error("Repository request failed");
            return res.json() as Promise<unknown>;
        })
            .then((data) => {
            if (controller.signal.aborted)
                return;
            setRepos(parseRepositories(data));
            setLoading(false);
        })
            .catch(() => {
            if (controller.signal.aborted)
                return;
            setError(true);
            setLoading(false);
        });
        return () => controller.abort();
    }, []);
    const filterProjects = (language: string) => setSelectedLanguage(language);
    return (<section className="projects-section" id="projects">
      <h2 className="section-heading">{t("projects.title")}</h2>
      <p className="section-subtext">{t("projects.subtext")}</p>

      {loading && <p className="projects-loading" role="status">{t("projects.loading")}</p>}
      {error && <p className="projects-error" role="status">{t("projects.error")} <a href="https://github.com/gabrielfranh" target="_blank" rel="noreferrer">GitHub ↗</a></p>}
      {!loading && !error && <>
      <div className="projects-filter" role="group" aria-label={t("projects.filter")}>
        <button className={`lang-filter-btn ${selectedLanguage === "All" ? "lang-filter-btn--active" : ""}`} aria-pressed={selectedLanguage === "All"} onClick={() => filterProjects("All")}>
          {t("projects.all")}
        </button>
        {languages.map((lang) => (<button key={lang} className={`lang-filter-btn ${selectedLanguage === lang ? "lang-filter-btn--active" : ""}`} aria-pressed={selectedLanguage === lang} onClick={() => filterProjects(lang)}>
            {lang}
          </button>))}
      </div>

      {filteredRepos.length === 0 && <p role="status">{t("projects.empty")}</p>}
      <div className="projects-grid">
        {filteredRepos.map((repo) => (<article className="project-card" key={repo.id}>

              <div className="project-card-header">
                <Icon className="fa-solid fa-file-code project-card-icon"/>
                <h3 className="project-card-filename">{repo.name}</h3>
              </div>
              {repo.language && (<span className="project-lang-tag">{repo.language}</span>)}
              <p className="project-description">
                {repo.description || t("projects.noDescription")}
              </p>
              <a className="project-link" href={repo.html_url} target="_blank" rel="noopener noreferrer">
                <Icon className="fa-brands fa-github"/>
                {t("projects.github")} →
              </a>
          </article>))}
      </div>
      <a className="all-projects-link" href="https://github.com/gabrielfranh?tab=repositories" target="_blank" rel="noreferrer">{t("projects.github")} ↗</a>
      </>}
    </section>);
};
export default Projects;
