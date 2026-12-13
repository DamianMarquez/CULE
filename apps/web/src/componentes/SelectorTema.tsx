import { useEffect, useState } from "react";

// Modo claro u oscuro. Sin elección guardada sigue al sistema; el index.html aplica la guardada antes de pintar, sin parpadeo.
type Tema = "claro" | "oscuro";
const CLAVE = "cule.tema";
const sistema = window.matchMedia("(prefers-color-scheme: dark)");
const guardado = (): Tema | null => {
  const valor = localStorage.getItem(CLAVE);
  return valor === "claro" || valor === "oscuro" ? valor : null;
};

export function SelectorTema() {
  const [tema, setTema] = useState<Tema>(() => guardado() ?? (sistema.matches ? "oscuro" : "claro"));

  // Mientras el usuario no elija, si cambia el sistema (por ejemplo, de noche) el botón lo acompaña.
  useEffect(() => {
    const seguirAlSistema = () => {
      if (!guardado()) setTema(sistema.matches ? "oscuro" : "claro");
    };
    sistema.addEventListener("change", seguirAlSistema);
    return () => sistema.removeEventListener("change", seguirAlSistema);
  }, []);

  const cambiar = () => {
    const nuevo: Tema = tema === "oscuro" ? "claro" : "oscuro";
    localStorage.setItem(CLAVE, nuevo);
    document.documentElement.dataset.tema = nuevo;
    setTema(nuevo);
  };

  return (
    <button type="button" className="atajo selector-tema" onClick={cambiar} aria-label={tema === "oscuro" ? "Pasar a modo claro" : "Pasar a modo oscuro"}>
      {tema === "oscuro" ? "☀️ Claro" : "🌙 Oscuro"}
    </button>
  );
}
