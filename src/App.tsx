import "./App.css";
import { useTranslation } from "react-i18next";
import Sidebar from "./components/navbar/Sidebar";
import Home from "./components/home/Home";
import About from "./components/about/About";
import Skills from "./components/skills/Skills";
import Projects from "./components/projects/Projects";
// import Notes from "./components/notes/Notes"; // hidden until content is ready
import Contact from "./components/contact/Contact";
function App() {
    const { i18n } = useTranslation();
    return (<div className="app-layout">
      <a className="skip-link" href="#main-content">{i18n.resolvedLanguage?.startsWith("pt") ? "Saltar para o conteúdo" : "Skip to content"}</a>
      <Sidebar />
      <main className="main-content" id="main-content" tabIndex={-1}>
        <Home />
        <About />
        <Projects />
        <Skills />
        {/* <Notes /> */}{/* hidden until content is ready */}
        <Contact />
      </main>
      <footer className="site-footer"><a href="#home">Gabriel Habermann<span>Software Engineer</span></a><span>© {new Date().getFullYear()} · React + TypeScript</span><a href="#home">{i18n.resolvedLanguage?.startsWith("pt") ? "Voltar ao topo ↑" : "Back to top ↑"}</a></footer>
    </div>);
}
export default App;
