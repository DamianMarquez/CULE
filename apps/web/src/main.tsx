import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { ProveedorMontos } from "./componentes/montos";
import "./estilos.css";

createRoot(document.getElementById("raiz")!).render(
  <StrictMode>
    <ProveedorMontos>
      <App />
    </ProveedorMontos>
  </StrictMode>,
);
